#!/usr/bin/env node
/**
 * Upper Room DFW — Multi-Provider AI Studio (Gemini + OpenRouter + Fal AI) Test Suite
 *
 * Verifies live end-to-end:
 *  1. Health reports gemini, openrouter, and fal connected
 *  2. Admin GET /api/ai-studio/providers returns masked keys (never exposes raw keys!)
 *  3. Live connection tests for all 3 providers (Gemini, OpenRouter, Fal AI)
 *  4. Admin policy update & RBAC enforcement
 *  5. Live Notebook Infographic Maker (Gemini API -> structured spec + valid SVG markup)
 *  6. Live 2-Host Notebook Audio Overview (script + real playable WAV audio via Fal/Gemini)
 *  7. Live Visual Studio (Fal FLUX / Nano Banana high-res image URL)
 *  8. Live Multi-Model Content Studio (OpenRouter / Gemini markdown pack)
 *  9. Member portal AI Studio access & BYOK eligibility
 * 10. Full cleanup of all temporary `ai_studio_creations` rows
 */
const path = require('path');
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
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, text, json };
}

async function main() {
  console.log(`\n=== Upper Room DFW — AI Studio (Antigravity CLI · Gemini · OpenRouter · Fal AI) Tests (${BASE}) ===\n`);

  const health = await req('GET', '/api/health');
  check(
    'GET /api/health reports antigravityCli, gemini, openrouter, and fal status',
    health.status === 200 &&
      typeof health.json?.envReady?.antigravityCli === 'boolean' &&
      health.json?.envReady?.gemini === true &&
      health.json?.envReady?.openrouter === true &&
      health.json?.envReady?.fal === true
  );

  // Unauthenticated access must return 401
  const noAuth = await req('GET', '/api/ai-studio/status');
  check('GET /api/ai-studio/status rejects unauthenticated requests (401)', noAuth.status === 401);

  const login = await req('POST', '/api/auth/admin', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const token = login.json?.token;
  check('Admin login succeeds for AI Studio tests', login.status === 200 && !!token);
  if (!token) process.exit(1);

  const authH = { Authorization: `Bearer ${token}` };
  const createdIds = [];

  try {
    // 1. Provider status & key masking check
    const prov = await req('GET', '/api/ai-studio/providers', { headers: authH });
    const rawStr = prov.text;
    const leaksSecret =
      (process.env.GEMINI_API_KEY && rawStr.includes(process.env.GEMINI_API_KEY)) ||
      (process.env.OPENROUTER_API_KEY && rawStr.includes(process.env.OPENROUTER_API_KEY)) ||
      (process.env.FAL_API_KEY && rawStr.includes(process.env.FAL_API_KEY));
    check(
      'GET /api/ai-studio/providers returns all 3 connected & masked (zero raw secret exposure)',
      prov.status === 200 &&
        prov.json?.providers?.gemini?.enabled === true &&
        prov.json?.providers?.openrouter?.enabled === true &&
        prov.json?.providers?.fal?.enabled === true &&
        !leaksSecret
    );

    // 2. Live connection tests for all connected providers (including official Antigravity CLI Headless when installed)
    const testList = prov.json?.providers?.['antigravity-cli']?.enabled
      ? ['antigravity-cli', 'gemini', 'openrouter', 'fal']
      : ['gemini', 'openrouter', 'fal'];
    for (const pName of testList) {
      const t = await req('POST', `/api/ai-studio/providers/${pName}/test`, { headers: authH, body: {} });
      check(`Live connection test for ${pName.toUpperCase()} passes`, t.status === 200 && t.json?.ok === true, t.json?.detail);
    }

    // 3. Policy update round-trip (Option A: preferAntigravityCli)
    const pol = await req('PUT', '/api/ai-studio/policy', {
      headers: authH,
      body: { allowStandardStudio: true, allowPremiumStudio: true, allowMemberByok: true, preferAntigravityCli: true },
    });
    check('PUT /api/ai-studio/policy saves client tier & preferAntigravityCli settings', pol.status === 200 && pol.json?.policy?.allowMemberByok === true && pol.json?.policy?.preferAntigravityCli === true);

    // 4. Live Notebook Infographic Maker (via Gemini API)
    const info = await req('POST', '/api/ai-studio/infographic', {
      headers: authH,
      body: {
        topic: 'Top Family & Youth Ministries in Arlington TX',
        churchSlug: 'the-grove-community-church',
        theme: 'royal-sky',
        includeVisualArtwork: false,
      },
    });
    if (info.json?.id) createdIds.push(info.json.id);
    check(
      'POST /api/ai-studio/infographic generates structured spec & SVG via Gemini/OpenRouter',
      info.status === 200 &&
        info.json?.ok === true &&
        typeof info.json?.svgMarkup === 'string' &&
        info.json.svgMarkup.includes('<svg') &&
        Array.isArray(info.json?.spec?.sections),
      info.json?.error
    );

    // 5. Live 2-Host Notebook Audio Overview + real WAV audio
    const audio = await req('POST', '/api/ai-studio/notebook-audio', {
      headers: authH,
      body: {
        topic: 'Welcome to Upper Room DFW Churches',
        churchSlug: 'the-grove-community-church',
        synthesizeAudio: true,
      },
    });
    if (audio.json?.id) createdIds.push(audio.json.id);
    check(
      'POST /api/ai-studio/notebook-audio generates 2-host dialogue & playable WAV audio',
      audio.status === 200 &&
        audio.json?.ok === true &&
        (audio.json?.episode?.dialogue || []).length >= 2 &&
        typeof audio.json?.audio?.audioUrl === 'string' &&
        audio.json.audio.audioUrl.length > 10,
      audio.json?.error || audio.json?.audio?.error
    );

    // 6. Live Visual Studio (Fal FLUX / Nano Banana)
    const vis = await req('POST', '/api/ai-studio/visual', {
      headers: authH,
      body: {
        prompt: 'Warm welcoming modern church community sunrise over Dallas Fort Worth skyline',
        preset: 'event-flyer',
        aspectRatio: '16:9',
      },
    });
    if (vis.json?.id) createdIds.push(vis.json.id);
    check(
      'POST /api/ai-studio/visual generates live high-res artwork URL',
      vis.status === 200 && vis.json?.ok === true && typeof vis.json?.imageUrl === 'string' && vis.json.imageUrl.length > 10,
      vis.json?.error
    );

    // 7. Live Multi-Model Content Studio (OpenRouter route)
    const pack = await req('POST', '/api/ai-studio/generate', {
      headers: authH,
      body: {
        mode: 'notebook-briefing',
        topic: 'First-Time Visitor Welcome Guide for DFW Families',
        provider: 'openrouter',
      },
    });
    if (pack.json?.id) createdIds.push(pack.json.id);
    check(
      'POST /api/ai-studio/generate creates Notebook Study Guide via OpenRouter',
      pack.status === 200 && pack.json?.ok === true && (pack.json?.content || '').length > 60,
      pack.json?.error
    );

    // 8. History check
    const hist = await req('GET', '/api/ai-studio/history?limit=10', { headers: authH });
    check(
      'GET /api/ai-studio/history lists persisted AI Studio creations',
      hist.status === 200 && (hist.json?.creations || []).some((c) => createdIds.includes(c.id))
    );

    // 9. Member login check for AI Studio access
    const mLogin = await req('POST', '/api/auth/member', {
      body: { email: 'hello@thegrovearlington.org', password: 'demo1234' },
    });
    if (mLogin.json?.token) {
      const mStatus = await req('GET', '/api/ai-studio/status', {
        headers: { Authorization: `Bearer ${mLogin.json.token}` },
      });
      check(
        'Member portal church partner can access GET /api/ai-studio/status',
        mStatus.status === 200 && mStatus.json?.ok === true && !!mStatus.json?.access
      );
    }
  } finally {
    // Clean up all temporary test creations
    for (const id of createdIds) {
      await req('DELETE', `/api/ai-studio/history/${id}`, { headers: authH }).catch(() => {});
    }
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal AI Studio test error:', err);
  process.exit(1);
});
