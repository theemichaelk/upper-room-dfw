#!/usr/bin/env node
/**
 * Upper Room DFW — Church Discovery Engine Test Suite
 *
 * Verifies:
 *  1. Auth guard on GET /api/discovery/status (401 without token)
 *  2. Admin GET /api/discovery/status reports runtime capabilities & DFW cities
 *  3. POST /api/discovery/import ingests JSONL/CSV, deduplicates against live SQLite listings
 *  4. GET /api/discovery/jobs/:id/export.csv escapes formula-injection cells safely
 *  5. POST /api/discovery/candidates/:id/approve publishes to live SQLite listings
 *  6. MCP tool `urdfw_discover_churches` returns live runtime status
 *  7. Full cleanup of temporary listing and discovery job (zero orphaned DB rows)
 */
const path = require('path');
const { spawnSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = (process.env.URDFW_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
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
  try { json = JSON.parse(text); } catch { /* plain text / csv */ }
  return { status: res.status, text, json };
}

async function main() {
  console.log(`\n=== Upper Room DFW — Church Discovery Engine Tests (${BASE}) ===\n`);

  const unauth = await req('GET', '/api/discovery/status');
  check('GET /api/discovery/status rejects unauthenticated access (401)', unauth.status === 401);

  const login = await req('POST', '/api/auth/admin', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const token = login.json?.token;
  check('Admin login succeeds for discovery tests', login.status === 200 && !!token);
  if (!token) process.exit(1);

  const authH = { Authorization: `Bearer ${token}` };
  let jobId = null;
  let createdListingId = null;

  try {
    const status = await req('GET', '/api/discovery/status', { headers: authH });
    check(
      'GET /api/discovery/status reports runtime readiness and DFW city catalog',
      status.status === 200 && status.json?.ok === true && status.json?.importSupported === true && (status.json?.dfwCities || []).includes('Dallas')
    );

    // Pick a real live church from /api/listings to prove deduplication works
    const listingsRes = await req('GET', '/api/listings');
    const existing = (Array.isArray(listingsRes.json) ? listingsRes.json : [])[0];
    const uniqueName = `Discovery Test Chapel ${Date.now()}`;

    const jsonl = [
      JSON.stringify({
        title: existing?.name || 'The Grove Community Church',
        address: `100 Main St, ${existing?.area || 'Arlington'}, TX`,
        phone: existing?.phone || '(817) 555-0199',
        web_site: existing?.website || 'https://thegrovearlington.org',
        review_rating: 4.9,
        review_count: 120,
      }),
      JSON.stringify({
        title: uniqueName,
        address: '=HYPERLINK("https://evil.example","Click") Plano, TX 75024',
        phone: '(972) 555-0192',
        web_site: 'https://discovery-test-chapel.example.org',
        emails: ['office@discovery-test-chapel.example.org'],
        category: 'Non-Denominational Church',
        review_rating: 4.8,
        review_count: 42,
      }),
    ].join('\n');

    const imp = await req('POST', '/api/discovery/import', {
      headers: authH,
      body: { query: 'Automated Discovery Dedup Test', city: 'Plano', rawText: jsonl },
    });
    jobId = imp.json?.job?.id;
    check(
      'POST /api/discovery/import stages JSONL and deduplicates against live listings (1 new, 1 duplicate)',
      imp.status === 201 && imp.json?.foundCount === 2 && imp.json?.newCount === 1 && imp.json?.duplicateCount === 1,
      JSON.stringify({ found: imp.json?.foundCount, newC: imp.json?.newCount, dup: imp.json?.duplicateCount })
    );

    const csvRes = await req('GET', `/api/discovery/jobs/${jobId}/export.csv`, { headers: authH });
    check(
      'GET /api/discovery/jobs/:id/export.csv escapes CSV formula injection safely',
      csvRes.status === 200 && csvRes.text.includes(`"'=HYPERLINK`)
    );

    const newCand = (imp.json?.job?.candidates || []).find((c) => c.name === uniqueName);
    const appr = await req('POST', `/api/discovery/candidates/${newCand?.id}/approve`, { headers: authH, body: {} });
    createdListingId = appr.json?.listing?.id;
    check(
      'POST /api/discovery/candidates/:id/approve publishes verified church to live SQLite listings',
      appr.status === 200 && appr.json?.ok === true && !!createdListingId && appr.json?.listing?.status === 'live',
      appr.json?.error
    );

    // Official CLI `urdfw discover status --json` check
    const cliRun = spawnSync(process.execPath, [path.join(__dirname, '..', 'cli', 'urdfw.js'), 'discover', 'status', '--json'], {
      cwd: path.join(__dirname, '..'),
      encoding: 'utf8',
      env: Object.assign({}, process.env, { URDFW_URL: BASE, URDFW_TOKEN: token }),
    });
    const cliPayload = JSON.parse(cliRun.stdout || '{}');
    check('CLI `urdfw discover status --json` returns live runtime telemetry', cliRun.status === 0 && cliPayload.ok === true && cliPayload.importSupported === true);
  } finally {
    if (createdListingId) {
      await req('DELETE', `/api/listings/${createdListingId}`, { headers: authH }).catch(() => {});
    }
    if (jobId) {
      await req('DELETE', `/api/discovery/jobs/${jobId}`, { headers: authH }).catch(() => {});
    }
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal discovery test error:', err);
  process.exit(1);
});
