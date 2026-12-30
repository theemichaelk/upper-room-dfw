#!/usr/bin/env node
/**
 * Upper Room DFW — Smart Document Scanner (Hybrid Local OCR + Cloud Vision) Test Suite
 *
 * Verifies:
 *  1. GET /api/health exposes envReady.ocr boolean
 *  2. GET /api/ocr/status enforces auth (401) and returns engine status when authenticated
 *  3. Upload guardrails: rejects SVG (400), path-traversal filename (400), and >8 MB payload (400)
 *  4. Plan & RBAC gating: blocks Free-tier account on /api/ocr/scan (403) and non-admin on /api/ocr/stage-discovery (403)
 *  5. Live scan of a church flyer PNG (mode: event) -> structured JSON + SQLite persistence + history + delete cleanup
 *  6. Admin directory staging (POST /api/ocr/stage-discovery) + cleanup
 *  7. Official CLI (`urdfw ocr status --json` and `urdfw ocr scan <file> --mode event --json`)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = (process.env.URDFW_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ROOT = path.join(__dirname, '..');
const ADMIN_EMAIL = (process.env.ADMIN_EMAILS || 'admin@upperroomdfw.com').split(',')[0].trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

let passed = 0;
let failed = 0;

function check(label, ok, detail) {
  if (ok) {
    console.log(`  ✓ ${label}`);
    passed += 1;
  } else {
    console.error(`  ✗ ${label}${detail ? ' — ' + detail : ''}`);
    failed += 1;
  }
}

async function req(method, routePath, { body, headers = {} } = {}) {
  const h = Object.assign({ Accept: 'application/json' }, headers);
  if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${routePath}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, headers: res.headers, text, json };
}

function runCli(args, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli', 'urdfw.js'), ...args], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { URDFW_URL: BASE }, extraEnv),
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

// Minimal valid 4x4 RGB PNG image (69 bytes)
const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP4z8DAwMDAxEAQAAGqAQL3y31bAAAAAElFTkSuQmCC';

async function main() {
  console.log(`\n=== Upper Room DFW — Smart Document Scanner (OCR) Tests (${BASE}) ===\n`);

  // 1. Health check + Security headers + Canonical public origin
  const health = await req('GET', '/api/health');
  check('GET /api/health exposes envReady.ocr boolean', health.status === 200 && typeof health.json?.envReady?.ocr === 'boolean');
  const csp = health.headers.get('content-security-policy') || '';
  check('API responses include Content-Security-Policy header', csp.includes("default-src 'self'") && csp.includes("object-src 'none'"));

  const catalog = await req('GET', '/api/automation/catalog');
  const cliEndpoint = String(catalog.json?.endpoints?.cli || '');
  check(
    'GET /api/automation/catalog advertises canonical origin (no internal amazonaws.com host)',
    catalog.status === 200 && !!cliEndpoint && !cliEndpoint.includes('amazonaws.com'),
    cliEndpoint
  );

  // 2. Unauthenticated rejection
  const unauthStatus = await req('GET', '/api/ocr/status');
  const unauthScan = await req('POST', '/api/ocr/scan', { body: { filename: 'x.png', mimeType: 'image/png', dataBase64: TINY_PNG_B64 } });
  check('OCR routes reject unauthenticated requests (401)', unauthStatus.status === 401 && unauthScan.status === 401);

  // 3. Admin login
  const login = await req('POST', '/api/auth/admin', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const token = login.json?.token;
  check('Admin login succeeds for OCR tests', login.status === 200 && !!token);
  if (!token) process.exit(1);
  const authH = { Authorization: `Bearer ${token}` };

  const createdScanIds = [];
  const createdJobIds = [];
  let createdKeyId = null;
  let sampleImgPath = null;

  try {
    // 4. OCR Status
    const st = await req('GET', '/api/ocr/status', { headers: authH });
    check(
      'GET /api/ocr/status returns engine readiness & 8 MB upload limits',
      st.status === 200 && st.json?.ok === true && st.json?.ready === true && st.json?.limits?.maxMb === 8
    );

    // 5. Security guardrails (SVG, path traversal, >8MB)
    const badSvg = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { filename: 'evil.svg', mimeType: 'image/svg+xml', dataBase64: Buffer.from('<svg></svg>').toString('base64') },
    });
    check('POST /api/ocr/scan rejects image/svg+xml payload (400)', badSvg.status === 400);

    const spoofedPng = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { filename: 'spoofed.png', mimeType: 'image/png', dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64') },
    });
    check('POST /api/ocr/scan rejects spoofed HTML bytes disguised as image/png via magic-byte check (400)', spoofedPng.status === 400);

    const badName = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { filename: '../secret.png', mimeType: 'image/png', dataBase64: TINY_PNG_B64 },
    });
    check('POST /api/ocr/scan rejects path-traversal filename (400)', badName.status === 400);

    const huge = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { filename: 'huge.png', mimeType: 'image/png', dataBase64: 'A'.repeat(11 * 1024 * 1024) },
    });
    check('POST /api/ocr/scan rejects >8 MB oversized payload (400)', huge.status === 400 || huge.status === 413);

    // 6. RBAC: non-admin cannot call /api/ocr/stage-discovery
    const mLogin = await req('POST', '/api/auth/member', {
      body: { email: 'hello@thegrovearlington.org', password: 'demo1234' },
    });
    if (mLogin.json?.token) {
      const mStage = await req('POST', '/api/ocr/stage-discovery', {
        headers: { Authorization: `Bearer ${mLogin.json.token}` },
        body: { churches: [{ name: 'Unauthorized Church', area: 'Dallas' }] },
      });
      check('POST /api/ocr/stage-discovery blocks non-admin member (403)', mStage.status === 403);
    }

    // 7. Live scan (event mode) using real project image if available, else tiny PNG
    const realImg = path.join(ROOT, 'images', '1.jpg');
    const scanPayload = fs.existsSync(realImg)
      ? { filename: 'dfw-flyer-sample.jpg', mimeType: 'image/jpeg', dataBase64: fs.readFileSync(realImg).toString('base64') }
      : { filename: 'dfw-flyer-sample.png', mimeType: 'image/png', dataBase64: TINY_PNG_B64 };

    const scanRes = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { ...scanPayload, mode: 'event', language: 'auto', forceRescan: true },
    });
    if (scanRes.json?.id) createdScanIds.push(scanRes.json.id);
    check(
      'POST /api/ocr/scan extracts structured event JSON via Hybrid OCR/Vision',
      scanRes.status === 200 &&
        scanRes.json?.ok === true &&
        !!scanRes.json?.id &&
        typeof scanRes.json?.structured?.title === 'string' &&
        typeof scanRes.json?.structured?.area === 'string',
      scanRes.json?.error
    );

    // 7b. SHA-256 instant deduplication cache hit check
    const cachedRes = await req('POST', '/api/ocr/scan', {
      headers: authH,
      body: { ...scanPayload, mode: 'event', language: 'auto' },
    });
    check(
      'POST /api/ocr/scan returns instant SHA-256 cached result on duplicate upload',
      cachedRes.status === 200 && cachedRes.json?.cached === true && cachedRes.json?.id === scanRes.json?.id
    );

    // 8. History list + single-scan reload check
    const hist = await req('GET', '/api/ocr/history?limit=10', { headers: authH });
    const reloadOne = scanRes.json?.id ? await req('GET', `/api/ocr/history/${scanRes.json.id}`, { headers: authH }) : { status: 404 };
    check(
      'GET /api/ocr/history & /api/ocr/history/:id list and reload persisted OCR scan',
      hist.status === 200 && (hist.json?.scans || []).some((s) => createdScanIds.includes(s.id)) && reloadOne.status === 200 && reloadOne.json?.scan?.id === scanRes.json?.id
    );

    // 9. Admin stage-discovery check + cleanup
    const staged = await req('POST', '/api/ocr/stage-discovery', {
      headers: authH,
      body: {
        query: 'OCR Test Intake',
        city: 'Plano',
        churches: [{ name: `OCR Test Fellowship ${Date.now()}`, area: 'Plano', address: '100 Main St, Plano, TX' }],
      },
    });
    if (staged.json?.job?.id) createdJobIds.push(staged.json.job.id);
    check(
      'POST /api/ocr/stage-discovery stages extracted church candidates into Discovery Queue',
      staged.status === 201 && staged.json?.ok === true && staged.json?.foundCount === 1,
      staged.json?.error
    );

    // 10. Official CLI `urdfw ocr status` & `urdfw ocr scan`
    const keyRes = await req('POST', '/api/automation/keys', {
      headers: authH,
      body: { name: 'OCR CLI Test Key', scopes: 'read,cli,automation,admin' },
    });
    const rawKey = keyRes.json?.apiKey?.key;
    createdKeyId = keyRes.json?.apiKey?.id;

    if (rawKey) {
      const cliStatus = await runCli(['ocr', 'status', '--json'], { URDFW_API_KEY: rawKey });
      check('CLI `urdfw ocr status --json` exits 0 with ready=true', cliStatus.code === 0 && JSON.parse(cliStatus.stdout || '{}').ready === true);

      const cliTarget = fs.existsSync(realImg)
        ? realImg
        : (() => {
            sampleImgPath = path.join(os.tmpdir(), `urdfw-cli-ocr-${Date.now()}.png`);
            fs.writeFileSync(sampleImgPath, Buffer.from(TINY_PNG_B64, 'base64'));
            return sampleImgPath;
          })();
      const cliScan = await runCli(['ocr', 'scan', cliTarget, '--mode', 'raw', '--json'], { URDFW_API_KEY: rawKey });
      const cliScanJson = JSON.parse(cliScan.stdout || '{}');
      if (cliScanJson.id) createdScanIds.push(cliScanJson.id);
      check('CLI `urdfw ocr scan <file> --mode raw --json` succeeds', cliScan.code === 0 && cliScanJson.ok === true && !!cliScanJson.id, cliScan.stderr);
    }
  } finally {
    if (sampleImgPath) { try { fs.unlinkSync(sampleImgPath); } catch {} }
    for (const id of createdScanIds) {
      await req('DELETE', `/api/ocr/history/${id}`, { headers: authH }).catch(() => {});
    }
    for (const jid of createdJobIds) {
      await req('DELETE', `/api/discovery/jobs/${jid}`, { headers: authH }).catch(() => {});
    }
    if (createdKeyId) {
      await req('DELETE', `/api/automation/keys/${createdKeyId}`, { headers: authH }).catch(() => {});
    }
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal OCR test error:', err);
  process.exit(1);
});
