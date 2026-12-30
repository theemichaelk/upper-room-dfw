#!/usr/bin/env node
/**
 * Automated verification for Pinecone semantic search, similar churches,
 * 404 suggest, grounded Ask, duplicate guardrails, and admin docs/audit APIs.
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BASE = (process.env.URDFW_URL || 'http://localhost:8000').replace(/\/$/, '');
const ROOT = path.join(__dirname, '..');

function httpClient(url) {
  return url.protocol === 'https:' ? https : http;
}

function request(method, reqPath, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE);
    const payload = body ? JSON.stringify(body) : null;
    const opts = {
      method,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) opts.headers.Authorization = 'Bearer ' + token;
    if (payload) opts.headers['Content-Length'] = Buffer.byteLength(payload);
    const req = httpClient(url).request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  let pass = 0;
  let fail = 0;
  const check = (name, ok, detail) => {
    if (ok) { console.log('  ✓', name); pass++; }
    else { console.log('  ✗', name, detail ? `(${detail})` : ''); fail++; }
  };

  console.log('Pinecone & Semantic API tests at', BASE);

  // 1. Health reports pinecone flag
  const health = await request('GET', '/api/health');
  check('health exposes envReady.pinecone boolean', health.status === 200 && typeof health.body?.envReady?.pinecone === 'boolean');

  // 2. Semantic church search — natural language + filters
  const sem1 = await request('GET', '/api/listings/semantic-search?q=' + encodeURIComponent('bilingual family youth church in Arlington'));
  check(
    'semantic search returns ranked DFW churches',
    sem1.status === 200 && sem1.body?.ok && Array.isArray(sem1.body?.results) && sem1.body.results.length > 0,
    `status=${sem1.status} count=${sem1.body?.results?.length}`
  );

  const sem2 = await request('GET', '/api/listings/semantic-search?q=' + encodeURIComponent('worship community') + '&area=Arlington');
  check(
    'semantic search respects area metadata filter',
    sem2.status === 200 && sem2.body?.ok && sem2.body.results.every((r) => (r.area || '').toLowerCase() === 'arlington'),
    `areas=${[...new Set((sem2.body?.results || []).map((r) => r.area))]}`
  );

  // 3. Similar churches endpoint
  const sim = await request('GET', '/api/listings/the-grove-community-church/similar?topK=3');
  check(
    'similar churches returns 3 distinct neighbors (excluding self)',
    sim.status === 200 && sim.body?.ok && sim.body.results.length === 3 && sim.body.results.every((r) => r.slug !== 'the-grove-community-church'),
    `count=${sim.body?.results?.length}`
  );

  const sim404 = await request('GET', '/api/listings/nonexistent-church-slug-999/similar');
  check('similar churches returns 404 for unknown slug', sim404.status === 404, `got ${sim404.status}`);

  // 4. 404 suggest endpoint
  const sug = await request('GET', '/api/platform/404-suggest?path=' + encodeURIComponent('/bilingual-family-church-plano'));
  check(
    '404-suggest returns semantic church and blog matches',
    sug.status === 200 && sug.body?.ok && (sug.body.churches?.length > 0) && (sug.body.blog?.length > 0),
    `churches=${sug.body?.churches?.length} blog=${sug.body?.blog?.length}`
  );

  // 5. Grounded Ask endpoint
  const askBad = await request('POST', '/api/platform/ask', { question: '' });
  check('POST /api/platform/ask rejects empty question (400)', askBad.status === 400, `got ${askBad.status}`);

  const ask = await request('POST', '/api/platform/ask', { question: 'Where can I find Catholic mass in Dallas?' });
  check(
    'POST /api/platform/ask returns grounded summary + citations',
    ask.status === 200 && ask.body?.ok && !!ask.body.summary && Array.isArray(ask.body.churches) && ask.body.churches.length > 0,
    ask.body?.summary
  );

  // 6. Admin RBAC on Pinecone endpoints
  const unauthStatus = await request('GET', '/api/platform/pinecone/status');
  const unauthSync = await request('POST', '/api/platform/pinecone/sync', { namespace: 'all' });
  const unauthDocs = await request('POST', '/api/platform/pinecone/search-docs', { query: 'Pinecone' });
  const unauthPlaybooks = await request('POST', '/api/platform/pinecone/search-playbooks', { query: 'Stripe' });
  const unauthCopilot = await request('POST', '/api/platform/seo-copilot', { topic: 'Youth churches' });
  const unauthOptimize = await request('POST', '/api/listings/optimize', { name: 'Test Church' });
  const unauthAudit = await request('GET', '/api/platform/pinecone/audit');
  check(
    'admin/member AI & Pinecone routes require authentication (401)',
    unauthStatus.status === 401 && unauthSync.status === 401 && unauthDocs.status === 401 && unauthPlaybooks.status === 401 && unauthCopilot.status === 401 && unauthOptimize.status === 401 && unauthAudit.status === 401,
    `statuses=${[unauthStatus.status, unauthSync.status, unauthDocs.status, unauthPlaybooks.status, unauthCopilot.status, unauthOptimize.status, unauthAudit.status]}`
  );

  // 7. Authenticated admin Pinecone checks
  const isRemote = BASE.startsWith('https://');
  const adminPass = process.env.ADMIN_PASSWORD || (isRemote ? '' : 'admin123');
  if (adminPass) {
    const login = await request('POST', '/api/auth/admin', {
      email: 'michaelk@tsbrenterprises.com',
      password: adminPass,
    });
    const token = login.body?.token;
    check('admin login for Pinecone endpoints', login.status === 200 && !!token);

    const status = await request('GET', '/api/platform/pinecone/status', null, token);
    check(
      'GET /api/platform/pinecone/status reports counts (churches, blog, docs)',
      status.status === 200 && status.body?.localCounts?.churches >= 89 && status.body?.localCounts?.blog >= 90 && status.body?.localCounts?.docs > 10,
      JSON.stringify(status.body?.localCounts)
    );

    const docsSearch = await request('POST', '/api/platform/pinecone/search-docs', { query: 'Pinecone namespaces integrated embeddings', topK: 5 }, token);
    check(
      'POST /api/platform/pinecone/search-docs finds docs/PINECONE-PLAN.md or AGENTS.md',
      docsSearch.status === 200 && docsSearch.body?.ok && docsSearch.body.results.some((r) => /PINECONE-PLAN\.md|AGENTS\.md/.test(r.path)),
      JSON.stringify((docsSearch.body?.results || []).map((r) => r.path))
    );

    const audit = await request('GET', '/api/platform/pinecone/audit', null, token);
    check(
      'GET /api/platform/pinecone/audit returns overlap report',
      audit.status === 200 && audit.body?.ok && Array.isArray(audit.body.blogOverlaps) && Array.isArray(audit.body.churchOverlaps)
    );

    const pbSearch = await request('POST', '/api/platform/pinecone/search-playbooks', { query: 'Stripe webhook idempotency payment processing', topK: 4 }, token);
    check(
      'POST /api/platform/pinecone/search-playbooks returns Upper Room DFW playbooks',
      pbSearch.status === 200 && pbSearch.body?.ok && Array.isArray(pbSearch.body.results) && pbSearch.body.results.length > 0,
      `source=${pbSearch.body?.source} count=${pbSearch.body?.results?.length}`
    );

    const copilot = await request('POST', '/api/platform/seo-copilot', { topic: 'Bilingual family churches', city: 'Arlington' }, token);
    check(
      'POST /api/platform/seo-copilot generates grounded SEO brief',
      copilot.status === 200 && copilot.body?.ok && !!copilot.body.brief?.metaTitle && !!copilot.body.brief?.metaDescription && Array.isArray(copilot.body.brief?.internalLinks),
      copilot.body?.brief?.metaTitle
    );

    const memberLogin = await request('POST', '/api/auth/member', { email: 'hello@thegrovearlington.org', password: 'demo1234' });
    const memberToken = memberLogin.body?.token;
    const opt = await request('POST', '/api/listings/optimize', { name: 'The Grove Community Church', area: 'Arlington', description: 'Great church.' }, memberToken);
    check(
      'POST /api/listings/optimize returns completenessScore, optimizedDescription, suggestedTags',
      opt.status === 200 && opt.body?.ok && typeof opt.body.completenessScore === 'number' && !!opt.body.optimizedDescription && Array.isArray(opt.body.suggestedTags),
      `score=${opt.body?.completenessScore} llm=${opt.body?.llm}`
    );
  }

  // 8. Secret leak scan (ensure no pcsk_ Pinecone key ever appears in tracked repo files)
  let pcSecretHits = 0;
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', '.amplify-hosting', 'upperroom-dfw-mobile'].includes(e.name)) continue;
      if ((e.name === 'superpowers' || e.name === 'urdfw-playbooks') && dir.endsWith('plugins')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(js|md|html|json|yml|example)$/.test(e.name) && e.name !== 'amplify-env.production.json') {
        const s = fs.readFileSync(full, 'utf8');
        if (/pcsk_[A-Za-z0-9_]{12,}/.test(s)) {
          pcSecretHits++;
          console.log('   SECRET HIT:', path.relative(ROOT, full));
        }
      }
    }
  }
  walk(ROOT);
  check('zero Pinecone API keys (pcsk_*) committed in repo files', pcSecretHits === 0, `hits=${pcSecretHits}`);

  console.log(`\n--- PINECONE RESULT ---\nPASS: ${pass}  FAIL: ${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
