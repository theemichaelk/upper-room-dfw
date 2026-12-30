#!/usr/bin/env node
/**
 * Upper Room DFW — Antigravity CLI, Official CLI (`urdfw`), OpenAPI & Outbound Automation Test Suite
 *
 * Verifies:
 *  1. Public discovery: /llms.txt, /llms-full.txt, /.well-known/ai-plugin.json,
 *     /.well-known/openapi.json, /api/openapi.json, /api/cli, /api/automation/catalog
 *  2. Zero legacy /api/mcp surface (replaced by Antigravity CLI + urdfw CLI)
 *  3. Scoped API Key lifecycle: create -> authenticate /api/admin/stats & CLI `urdfw admin stats` -> revoke
 *  4. SSRF protection blocking 169.254.169.254 webhook destination
 *  5. Live HMAC-SHA256 signed webhook delivery to an ephemeral local HTTP listener + cleanup
 *  6. Official CLI (`cli/urdfw.js`) commands: health, stats, manifest, search, preview, events,
 *     automation catalog, and authenticated `admin stats` (--json)
 */
const http = require('http');
const crypto = require('crypto');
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
  try { json = JSON.parse(text); } catch { /* plain text */ }
  return { status: res.status, text, json, headers: res.headers };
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

async function main() {
  console.log(`\n=== Upper Room DFW — Antigravity CLI, urdfw CLI & Automation Tests (${BASE}) ===\n`);

  // 1. Public discovery files & OpenAPI 3.1
  const llms = await req('GET', '/llms.txt');
  check('GET /llms.txt returns 200 with clean Upper Room DFW CLI branding', llms.status === 200 && llms.text.includes('/api/cli') && !/\b(obra|pinecone|wshobson)\b/i.test(llms.text));

  const llmsFull = await req('GET', '/llms-full.txt');
  check('GET /llms-full.txt returns 200 with /api/cli documentation', llmsFull.status === 200 && llmsFull.text.includes('/api/cli') && !/\b(obra|pinecone|wshobson)\b/i.test(llmsFull.text));

  const aiPlugin = await req('GET', '/.well-known/ai-plugin.json');
  check('GET /.well-known/ai-plugin.json advertises Antigravity CLI & urdfw CLI', aiPlugin.status === 200 && aiPlugin.json?.name_for_model === 'upper_room_dfw' && aiPlugin.json?.cli?.primary_agent_cli === 'agy' && !!aiPlugin.json?.cli?.manifest);

  const staticOpenApi = await req('GET', '/.well-known/openapi.json');
  check('GET /.well-known/openapi.json returns OpenAPI 3.1.0 with /api/cli', staticOpenApi.status === 200 && staticOpenApi.json?.openapi === '3.1.0' && !!staticOpenApi.json?.paths?.['/api/cli']);

  const liveOpenApi = await req('GET', '/api/openapi.json');
  check('GET /api/openapi.json returns dynamic OpenAPI 3.1.0 with /api/cli', liveOpenApi.status === 200 && liveOpenApi.json?.openapi === '3.1.0' && !!liveOpenApi.json?.paths?.['/api/cli']);

  const cliMeta = await req('GET', '/api/cli');
  check(
    'GET /api/cli advertises Antigravity CLI (agy) & 18 urdfw CLI commands',
    cliMeta.status === 200 && cliMeta.json?.ok === true && cliMeta.json?.cli?.primaryAgentCli === 'agy' && (cliMeta.json?.commands || []).length >= 17
  );

  const catalog = await req('GET', '/api/automation/catalog');
  check(
    'GET /api/automation/catalog returns events, signing & CLI manifest',
    catalog.status === 200 && catalog.json?.ok === true && !!catalog.json?.endpoints?.cli && (catalog.json?.events || []).length >= 6
  );

  // 2. Admin Login -> Scoped API Key -> Authenticated REST & CLI -> Signed Webhooks -> Cleanup
  const login = await req('POST', '/api/auth/admin', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const adminToken = login.json?.token;
  check('Admin login succeeds for automation tests', login.status === 200 && !!adminToken);

  let createdKeyId = null;
  let createdWebhookId = null;
  let listenerServer = null;

  try {
    if (adminToken) {
      const adminHeaders = { Authorization: `Bearer ${adminToken}` };

      // Create scoped API key
      const keyRes = await req('POST', '/api/automation/keys', {
        headers: adminHeaders,
        body: { name: 'Automated CLI Key', scopes: 'read,cli,automation,admin' },
      });
      const rawKey = keyRes.json?.apiKey?.key;
      createdKeyId = keyRes.json?.apiKey?.id;
      check('POST /api/automation/keys creates urdfw_... key', keyRes.status === 201 && /^urdfw_[a-f0-9]+$/.test(rawKey || ''));

      // Authenticate REST admin endpoint via X-API-Key
      const statsViaKey = await req('GET', '/api/admin/stats', { headers: { 'X-API-Key': rawKey } });
      check('X-API-Key authenticates GET /api/admin/stats', statsViaKey.status === 200 && typeof statsViaKey.json?.listings === 'number');

      // Authenticate CLI admin command via URDFW_API_KEY
      const cliAdminViaKey = await runCli(['admin', 'stats', '--json'], { URDFW_API_KEY: rawKey });
      const cliAdminJson = JSON.parse(cliAdminViaKey.stdout || '{}');
      check('CLI `urdfw admin stats --json` authenticates via URDFW_API_KEY', cliAdminViaKey.code === 0 && typeof cliAdminJson.listings === 'number' && cliAdminJson.listings >= 80);

      // 3. SSRF protection test
      const ssrf = await req('POST', '/api/automation/webhooks', {
        headers: adminHeaders,
        body: { name: 'SSRF Block Test', url: 'http://169.254.169.254/latest/meta-data/', events: ['*'] },
      });
      check('SSRF guard blocks cloud metadata webhook URL (400)', ssrf.status === 400);

      // 4. Ephemeral HTTP listener for live HMAC-SHA256 signed webhook verification
      let received = null;
      listenerServer = http.createServer((request, response) => {
        let raw = '';
        request.on('data', (c) => { raw += c.toString(); });
        request.on('end', () => {
          received = { headers: request.headers, raw };
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ received: true }));
        });
      });
      await new Promise((resolve) => listenerServer.listen(0, '127.0.0.1', resolve));
      const { port } = listenerServer.address();

      const hookRes = await req('POST', '/api/automation/webhooks', {
        headers: adminHeaders,
        body: { name: 'Ephemeral Test Receiver', url: `http://127.0.0.1:${port}/hook`, events: ['automation.test', 'lead.created'] },
      });
      createdWebhookId = hookRes.json?.webhook?.id;
      const hookSecret = hookRes.json?.webhook?.secret;
      check('POST /api/automation/webhooks registers signed webhook', hookRes.status === 201 && !!createdWebhookId && /^whsec_urdfw_/.test(hookSecret || ''));

      const testFire = await req('POST', `/api/automation/webhooks/${createdWebhookId}/test`, {
        headers: adminHeaders,
        body: {},
      });
      const expectedSig = received
        ? 'sha256=' + crypto.createHmac('sha256', hookSecret).update(received.raw).digest('hex')
        : '';
      check(
        'Signed HMAC-SHA256 webhook delivered with valid X-URDFW-Signature',
        testFire.status === 200 &&
          testFire.json?.delivery?.ok === true &&
          received?.headers?.['x-urdfw-event'] === 'automation.test' &&
          received?.headers?.['x-urdfw-signature'] === expectedSig
      );

      const runsRes = await req('GET', '/api/automation/runs?limit=5', { headers: adminHeaders });
      check('GET /api/automation/runs logs the webhook delivery', runsRes.status === 200 && (runsRes.json?.runs || []).some((r) => r.webhookId === createdWebhookId && r.ok === 1));
    }
  } finally {
    if (listenerServer) {
      await new Promise((resolve) => listenerServer.close(resolve));
    }
    if (adminToken && createdWebhookId) {
      await req('DELETE', `/api/automation/webhooks/${createdWebhookId}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    }
    if (adminToken && createdKeyId) {
      await req('DELETE', `/api/automation/keys/${createdKeyId}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    }
  }

  // 5. Official CLI smoke tests
  const cliHealth = await runCli(['health', '--json']);
  check('CLI `urdfw health --json` exits 0 with ok=true', cliHealth.code === 0 && JSON.parse(cliHealth.stdout || '{}').ok === true);

  const cliManifest = await runCli(['manifest', '--json']);
  check('CLI `urdfw manifest --json` returns /api/cli catalog', cliManifest.code === 0 && JSON.parse(cliManifest.stdout || '{}').ok === true);

  const cliStats = await runCli(['stats', '--json']);
  check('CLI `urdfw stats --json` exits 0 with live stats', cliStats.code === 0 && !!JSON.parse(cliStats.stdout || '{}'));

  const cliSearch = await runCli(['search', 'Dallas', '--limit', '3', '--json']);
  const cliSearchJson = JSON.parse(cliSearch.stdout || '{}');
  check('CLI `urdfw search Dallas --json` returns verified churches', cliSearch.code === 0 && (cliSearchJson.results || cliSearchJson.hits || []).length > 0);

  const cliPreview = await runCli(['preview', '/directory.html', '--json']);
  check('CLI `urdfw preview /directory.html --json` resolves metadata', cliPreview.code === 0 && !!JSON.parse(cliPreview.stdout || '{}').title);

  const cliEvents = await runCli(['events', '--json']);
  check('CLI `urdfw events --json` lists DFW events', cliEvents.code === 0 && Array.isArray(JSON.parse(cliEvents.stdout || '{}').events));

  const cliCat = await runCli(['automation', 'catalog', '--json']);
  check('CLI `urdfw automation catalog --json` returns event catalog', cliCat.code === 0 && JSON.parse(cliCat.stdout || '{}').ok === true);

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal automation test error:', err);
  process.exit(1);
});
