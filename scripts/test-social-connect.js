#!/usr/bin/env node
/**
 * Upper Room DFW — 16-Platform Social Connect Test Suite
 *
 * Verifies:
 *  1. GET /api/platform/social exposes all 16 requested platforms
 *  2. XSS/unsafe URL scheme rejection (javascript:alert(1) -> 400)
 *  3. SSRF/loopback host rejection (http://127.0.0.1/ -> 400)
 *  4. Forgiving @handle & URL normalization across all 16 platforms (Admin save + restore)
 *  5. Signed `social.publish` webhook syndication dispatch (HMAC-SHA256 verified)
 *  6. Member church partner 16-platform social save/read/restore (/api/member/social)
 */
const http = require('http');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = (process.env.URDFW_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ADMIN_EMAIL = (process.env.ADMIN_EMAILS || 'admin@upperroomdfw.com').split(',')[0].trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

const EXPECTED_16 = [
  'facebookBusinessPage',
  'facebookPages',
  'instagram',
  'twitter',
  'youtubeChannel',
  'pinterest',
  'snapchat',
  'tiktok',
  'tumblr',
  'twitch',
  'flickr',
  'medium',
  'linkedin',
  'linkedinCompanyPage',
  'reddit',
  'quora',
];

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
  return { status: res.status, text, json };
}

async function main() {
  console.log(`\n=== Upper Room DFW — 16-Platform Social Connect Tests (${BASE}) ===\n`);

  // 1. Public GET /api/platform/social lists all 16 platforms
  const initial = await req('GET', '/api/platform/social');
  const keys = (initial.json?.catalog || []).map((c) => c.key);
  const all16Present = EXPECTED_16.every((k) => keys.includes(k));
  check('GET /api/platform/social returns all 16 social platforms', initial.status === 200 && initial.json?.totalPlatforms === 16 && all16Present);
  const originalLinks = {};
  for (const k of EXPECTED_16) originalLinks[k] = initial.json?.links?.[k] || '';

  // Admin login
  const login = await req('POST', '/api/auth/admin', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const token = login.json?.token;
  check('Admin login succeeds for social tests', login.status === 200 && !!token);
  if (!token) process.exit(1);
  const authH = { Authorization: `Bearer ${token}` };

  let hookId = null;
  let listener = null;

  try {
    // 2. Reject javascript: XSS scheme
    const xss = await req('PATCH', '/api/platform/social', {
      headers: authH,
      body: { instagram: 'javascript:alert(1)' },
    });
    check('PATCH /api/platform/social blocks javascript: XSS URL (400)', xss.status === 400);

    // 3. Reject internal/loopback host
    const ssrf = await req('PATCH', '/api/platform/social', {
      headers: authH,
      body: { tumblr: 'http://169.254.169.254/latest/meta-data/' },
    });
    check('PATCH /api/platform/social blocks internal/metadata host (400)', ssrf.status === 400);

    // 4. Connect all 16 platforms using a mix of full URLs & @handles
    const patchAll16 = {
      facebookBusinessPage: 'https://facebook.com/TheUpperRoomDFW',
      facebookPages: 'https://facebook.com/pages/UpperRoomDFW',
      instagram: '@TheUpperRoomDFW',
      twitter: '@TheUpperRoomDFW',
      youtubeChannel: 'UpperRoomDFW',
      pinterest: '@upperroomdfw',
      snapchat: 'upperroomdfw',
      tiktok: '@upperroomdfw',
      tumblr: 'https://upperroomdfw.tumblr.com',
      twitch: 'upperroomdfw',
      flickr: 'upperroomdfw',
      medium: '@upperroomdfw',
      linkedin: 'upperroomdfw',
      linkedinCompanyPage: 'https://www.linkedin.com/company/124723962/',
      reddit: 'https://reddit.com/r/upperroomdfw',
      quora: 'Upper-Room-DFW',
    };
    const saved = await req('PATCH', '/api/platform/social', { headers: authH, body: patchAll16 });
    check(
      'PATCH /api/platform/social normalizes and connects all 16/16 platforms',
      saved.status === 200 &&
        saved.json?.connectedCount === 16 &&
        saved.json?.links?.tiktok === 'https://tiktok.com/@upperroomdfw' &&
        saved.json?.links?.snapchat === 'https://snapchat.com/add/upperroomdfw' &&
        saved.json?.links?.quora === 'https://quora.com/profile/Upper-Room-DFW',
      saved.json?.error
    );

    // 5. Signed social.publish webhook delivery test
    let delivered = null;
    listener = http.createServer((request, response) => {
      let raw = '';
      request.on('data', (c) => { raw += c.toString(); });
      request.on('end', () => {
        delivered = { headers: request.headers, raw };
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
    const { port } = listener.address();

    const hook = await req('POST', '/api/automation/webhooks', {
      headers: authH,
      body: { name: 'Social Test Receiver', url: `http://127.0.0.1:${port}/social`, events: ['social.publish'] },
    });
    hookId = hook.json?.webhook?.id;
    const secret = hook.json?.webhook?.secret;

    const pub = await req('POST', '/api/platform/social/publish', {
      headers: authH,
      body: {
        platforms: ['facebookBusinessPage', 'instagram', 'tiktok', 'youtubeChannel', 'linkedinCompanyPage'],
        message: 'Join us across DFW for Sunday worship — explore 89+ verified churches!',
        url: 'https://upperroomdfw.com/directory.html',
      },
    });
    const expectedSig = delivered
      ? 'sha256=' + crypto.createHmac('sha256', secret).update(delivered.raw).digest('hex')
      : '';
    check(
      'POST /api/platform/social/publish dispatches signed HMAC-SHA256 webhook for selected socials',
      pub.status === 200 &&
        pub.json?.targetCount === 5 &&
        delivered?.headers?.['x-urdfw-event'] === 'social.publish' &&
        delivered?.headers?.['x-urdfw-signature'] === expectedSig
    );

    // 6. Member church partner 16-platform social connect round-trip
    const mLogin = await req('POST', '/api/auth/member', {
      body: { email: 'hello@thegrovearlington.org', password: 'demo1234' },
    });
    if (mLogin.json?.token) {
      const mH = { Authorization: `Bearer ${mLogin.json.token}` };
      const mOrig = await req('GET', '/api/member/social', { headers: mH });
      const mSave = await req('PATCH', '/api/member/social', {
        headers: mH,
        body: { instagram: '@thegrovearlington', tiktok: '@thegrovearlington', youtubeChannel: 'TheGroveArlington' },
      });
      check(
        'Member PATCH /api/member/social saves church social channels cleanly',
        mSave.status === 200 && mSave.json?.connectedCount >= 3 && mSave.json?.links?.instagram === 'https://instagram.com/thegrovearlington'
      );
      // Restore member social state
      const mRestore = {};
      for (const k of EXPECTED_16) mRestore[k] = mOrig.json?.links?.[k] || '';
      await req('PATCH', '/api/member/social', { headers: mH, body: mRestore });
    }
  } finally {
    if (listener) await new Promise((resolve) => listener.close(resolve));
    if (hookId) await req('DELETE', `/api/automation/webhooks/${hookId}`, { headers: authH }).catch(() => {});
    // Restore original platform social links
    await req('PATCH', '/api/platform/social', { headers: authH, body: originalLinks }).catch(() => {});
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal social test error:', err);
  process.exit(1);
});
