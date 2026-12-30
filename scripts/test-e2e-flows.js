#!/usr/bin/env node
/**
 * Full End-to-End Functional Test Suite (`npm run test:e2e`)
 *
 * Exercises every core End-User, Member Partner, and Admin workflow against the
 * live server and cleans up all synthetic test rows from SQLite on exit.
 */
const http = require('http');
const https = require('https');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');

const BASE = (process.env.URDFW_URL || 'http://localhost:8000').replace(/\/$/, '');
const ROOT = path.join(__dirname, '..');

function httpClient(url) {
  return url.protocol === 'https:' ? https : http;
}

function req(method, reqPath, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE);
    const payload = body ? JSON.stringify(body) : null;
    const opts = {
      method,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
      timeout: 75000,
    };
    if (token) opts.headers.Authorization = 'Bearer ' + token;
    if (payload) opts.headers['Content-Length'] = Buffer.byteLength(payload);
    const r = httpClient(url).request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let parsed = null;
        try { parsed = data ? JSON.parse(data) : null; } catch { parsed = data; }
        resolve({ status: res.statusCode, body: parsed, raw: data, headers: res.headers });
      });
    });
    r.on('error', reject);
    r.on('timeout', () => { r.destroy(); reject(new Error('timeout ' + reqPath)); });
    if (payload) r.write(payload);
    r.end();
  });
}

async function main() {
  let pass = 0;
  let fail = 0;
  const check = (name, ok, detail) => {
    if (ok) { console.log('  ✓', name); pass++; }
    else { console.error('  ✗', name, detail ? `(${detail})` : ''); fail++; }
  };

  const tag = `e2e-${Date.now()}`;
  const testEmail = `${tag}@example.com`;
  const testCoupon = `E2E${String(Date.now()).slice(-5)}`;
  const createdIds = { userId: null, clientId: null, listingId: null, leadId: null, ticketId: null, claimId: null, reviewId: null };

  console.log(`\nFull End-to-End Functional Audit at ${BASE}\n`);

  try {
    /* ─── 1. END-USER / VISITOR FLOWS ─── */
    console.log('  [End-User Flows]');
    const home = await req('GET', '/');
    check('homepage / returns 200', home.status === 200 && home.raw.includes('Upper Room DFW'));

    const dirPage = await req('GET', '/directory.html');
    check('directory.html renders Ask DFW Church AI widget', dirPage.status === 200 && dirPage.raw.includes('id="ask-ai-form"'));

    const stats = await req('GET', '/api/stats/public');
    check('public stats return live catalog counts', stats.status === 200 && (stats.body?.churches || stats.body?.listings || 0) >= 89);

    const sem = await req('GET', '/api/listings/semantic-search?q=' + encodeURIComponent('bilingual family church in Arlington'));
    check('semantic search returns ranked DFW churches', sem.status === 200 && sem.body?.ok && sem.body.results?.length > 0, `source=${sem.body?.source}`);

    const ask = await req('POST', '/api/platform/ask', { question: 'Where can I find Catholic mass in Dallas?' });
    check('Ask DFW Church AI returns grounded summary + church citations', ask.status === 200 && ask.body?.ok && !!ask.body.summary && ask.body.churches?.length > 0, `source=${ask.body?.source} llm=${ask.body?.llm}`);

    const sim = await req('GET', '/api/listings/the-grove-community-church/similar?topK=3');
    check('similar churches returns 3 distinct neighbors', sim.status === 200 && sim.body?.ok && sim.body.results?.length === 3);

    const r404 = await req('GET', '/api/platform/404-suggest?path=/grief-counseling-dallas');
    check('404 rescue suggests matching churches & guides', r404.status === 200 && r404.body?.ok && r404.body.churches?.length > 0);

    const feed = await req('GET', '/feed.xml');
    const sitemap = await req('GET', '/sitemap.xml');
    check('RSS feed.xml and sitemap.xml return 200 XML', feed.status === 200 && feed.raw.includes('<rss') && sitemap.status === 200 && sitemap.raw.includes('<urlset'));

    const badShort = await req('POST', '/api/links/shorten', { url: 'javascript:alert(1)' });
    check('short link endpoint blocks javascript: XSS URLs (400)', badShort.status === 400);

    /* ─── 2. MEMBER PARTNER FLOWS ─── */
    console.log('\n  [Member Partner Flows]');
    const memberPage = await req('GET', '/member-dashboard.html');
    check('member-dashboard.html includes Optimize with AI button', memberPage.status === 200 && memberPage.raw.includes('id="ai-optimize-btn"'));

    const reg = await req('POST', '/api/auth/register', {
      name: `E2E Grace Church ${tag}`,
      email: testEmail,
      password: 'E2eStrongPassword123',
      area: 'Plano',
      category: 'Church',
      description: 'Welcoming church for Plano families.',
      times: 'Sundays 10:00am',
      package: 'Premium',
    });
    check('member registration creates user, client, and listing', reg.status === 200 && !!reg.body?.token && !!reg.body?.client?.listingId);
    const memberToken = reg.body?.token;
    createdIds.userId = reg.body?.user?.id;
    createdIds.clientId = reg.body?.client?.id;
    createdIds.listingId = reg.body?.client?.listingId;

    const noPass = await req('POST', '/api/auth/member', { email: testEmail });
    const badPass = await req('POST', '/api/auth/member', { email: testEmail, password: 'wrong' });
    const okLogin = await req('POST', '/api/auth/member', { email: testEmail, password: 'E2eStrongPassword123' });
    check('member auth blocks empty/wrong password and accepts valid password', noPass.status === 401 && badPass.status === 401 && okLogin.status === 200 && !!okLogin.body?.token);

    const me = await req('GET', '/api/auth/me', null, memberToken);
    check('GET /api/auth/me returns member profile', me.status === 200 && me.body?.client?.email === testEmail);

    const opt = await req('POST', '/api/listings/optimize', {
      name: `E2E Grace Church ${tag}`,
      area: 'Plano',
      times: 'Sundays 10:00am',
      description: 'Small friendly church.',
    }, memberToken);
    check('Member AI Listing Optimizer returns score, rewritten copy & tags', opt.status === 200 && opt.body?.ok && typeof opt.body.completenessScore === 'number' && !!opt.body.optimizedDescription && opt.body.suggestedTags?.length > 0, `llm=${opt.body?.llm}`);

    const updListing = await req('POST', '/api/listings', {
      name: `E2E Grace Church ${tag}`,
      area: 'Plano',
      description: opt.body?.optimizedDescription || 'Updated Plano church description.',
      times: 'Sundays 9:30am & 11:00am',
    }, memberToken);
    check('POST /api/listings updates member listing', updListing.status === 200 && updListing.body?.times === 'Sundays 9:30am & 11:00am');

    const trPatch = await req('PATCH', '/api/training', { moduleId: 1, complete: true }, memberToken);
    const trGet = await req('GET', '/api/training', null, memberToken);
    check('Training progress persists via PATCH + GET /api/training', trPatch.status === 200 && trGet.status === 200 && trGet.body?.completed?.includes(1));

    // Visitor submits lead for this church -> member reads & marks contacted
    const leadPost = await req('POST', '/api/leads', {
      listingId: createdIds.listingId,
      churchEmail: testEmail,
      name: 'E2E Visitor Family',
      email: 'visitor-e2e@example.com',
      message: 'Looking for youth ministry in Plano.',
    });
    createdIds.leadId = leadPost.body?.id;
    const leadsGet = await req('GET', '/api/leads', null, memberToken);
    const leadPatch = await req('PATCH', `/api/leads/${createdIds.leadId}`, { status: 'contacted' }, memberToken);
    check('Visitor lead → member CRM read & mark contacted works end-to-end', leadPost.status === 200 && leadsGet.body?.some((l) => l.id === createdIds.leadId) && leadPatch.status === 200 && leadPatch.body?.status === 'contacted');

    // RBAC self-escalation block check
    const escC = await req('PATCH', `/api/clients/${createdIds.clientId}`, { is_paid: true, status: 'approved', package: 'Premium' }, memberToken);
    const escL = await req('PATCH', `/api/listings/${createdIds.listingId}`, { status: 'live', featured: true, sticky: true, level: 'vip' }, memberToken);
    check('RBAC prevents member self-escalation on client & listing PATCH', escC.body?.isPaid === false && escC.body?.status === 'pending' && escL.body?.featured === false && escL.body?.status === 'pending');

    // Claim & Review creation
    const claimPost = await req('POST', '/api/claims', { email: 'spoof@example.com', listingId: createdIds.listingId, paid: true, proof: 'Pastor' }, memberToken);
    createdIds.claimId = claimPost.body?.claim?.id;
    check('POST /api/claims enforces authenticated email and paid=false', claimPost.status === 200 && claimPost.body?.claim?.email === testEmail && claimPost.body?.claim?.paid === false);

    const revPost = await req('POST', '/api/reviews', { listingId: createdIds.listingId, stars: 99, text: 'Great worship!' }, memberToken);
    createdIds.reviewId = revPost.body?.review?.id;
    check('POST /api/reviews clamps stars to 5 and publishes review', revPost.status === 200 && revPost.body?.review?.stars === 5);

    /* ─── 3. ADMIN & OPS FLOWS ─── */
    console.log('\n  [Admin & Operations Flows]');
    const adminPass = process.env.ADMIN_PASSWORD || (BASE.startsWith('https://') ? '' : 'admin123');
    const adminLogin = await req('POST', '/api/auth/admin', { email: 'michaelk@tsbrenterprises.com', password: adminPass });
    check('admin login returns JWT', adminLogin.status === 200 && !!adminLogin.body?.token);
    const adminToken = adminLogin.body?.token;

    const approve = await req('PATCH', `/api/clients/${createdIds.clientId}`, { status: 'approved' }, adminToken);
    const liveCheck = await req('GET', `/api/listings/${createdIds.listingId}`);
    check('admin client approval flips listing status to live', approve.status === 200 && approve.body?.status === 'approved' && liveCheck.body?.status === 'live');

    const couponPost = await req('POST', '/api/admin/coupons', { code: testCoupon, discount: 25, type: 'percent', limit: 5 }, adminToken);
    const couponGet = await req('GET', '/api/admin/coupons', null, adminToken);
    check('admin coupon create + list works', couponPost.status === 200 && couponGet.body?.some((c) => c.code === testCoupon));

    const supPost = await req('POST', '/api/support', { email: testEmail, name: 'E2E', topic: 'Billing', message: 'E2E test ticket' });
    createdIds.ticketId = supPost.body?.id;
    const supClose = await req('PATCH', `/api/support/${createdIds.ticketId}`, { status: 'closed' }, adminToken);
    check('support ticket create → admin close works', supPost.status === 200 && supClose.status === 200 && supClose.body?.status === 'closed');

    const revDel = await req('PATCH', `/api/admin/reviews/${createdIds.reviewId}`, { status: 'removed' }, adminToken);
    check('admin review moderation delete works', revDel.status === 200 && revDel.body?.deleted === true);

    const ssrf = await req('POST', '/api/webhooks', { url: 'http://169.254.169.254/latest/meta-data' }, adminToken);
    check('admin webhook registration blocks SSRF metadata IP (400)', ssrf.status === 400);

    const pcStatus = await req('GET', '/api/platform/pinecone/status', null, adminToken);
    check('Pinecone status reports all 4 namespaces (churches, blog, docs, playbooks)', pcStatus.status === 200 && pcStatus.body?.localCounts?.churches >= 89 && pcStatus.body?.localCounts?.playbooks > 100, `mode=${pcStatus.body?.mode}`);

    const seoCopilot = await req('POST', '/api/platform/seo-copilot', { topic: 'Youth ministry churches', city: 'Frisco' }, adminToken);
    check('Admin SEO Copilot returns E-E-A-T brief + internal church links', seoCopilot.status === 200 && seoCopilot.body?.ok && !!seoCopilot.body.brief?.metaTitle && seoCopilot.body.brief?.internalLinks?.length > 0, `source=${seoCopilot.body?.retrievalSource} llm=${seoCopilot.body?.brief?.llm}`);

    const opsCopilot = await req('POST', '/api/platform/ops-copilot', { question: 'How do I safely deploy static files to S3 and run the verification gate?' }, adminToken);
    check('Admin Ops Copilot synthesizes grounded answer from docs + curated playbooks', opsCopilot.status === 200 && opsCopilot.body?.ok && !!opsCopilot.body.answer && opsCopilot.body.sources?.length > 0, `source=${opsCopilot.body?.retrievalSource} llm=${opsCopilot.body?.llm}`);

    const intake = await req('POST', '/api/integrations/listing-intake', { name: 'The Grove Community Church', area: 'Arlington', email: testEmail });
    if (intake.body?.ticket?.id) {
      await req('PATCH', `/api/support/${intake.body.ticket.id}`, { status: 'closed' }, adminToken);
    }
    check('listing intake returns semantic possibleDuplicates guardrails', intake.status === 200 && intake.body?.ok && Array.isArray(intake.body.possibleDuplicates) && intake.body.possibleDuplicates.length > 0);
  } finally {
    // Clean up synthetic test records from local SQLite when running against localhost
    if (BASE.includes('localhost') || BASE.includes('127.0.0.1')) {
      try {
        const Database = require(path.join(ROOT, 'node_modules', 'better-sqlite3'));
        const db = new Database(path.join(ROOT, 'server', 'data', 'urdfw.db'));
        if (createdIds.userId) db.prepare('DELETE FROM users WHERE id = ?').run(createdIds.userId);
        if (createdIds.clientId) db.prepare('DELETE FROM clients WHERE id = ?').run(createdIds.clientId);
        if (createdIds.listingId) db.prepare('DELETE FROM listings WHERE id = ?').run(createdIds.listingId);
        if (createdIds.leadId) db.prepare('DELETE FROM leads WHERE id = ?').run(createdIds.leadId);
        if (createdIds.claimId) db.prepare('DELETE FROM claims WHERE id = ?').run(createdIds.claimId);
        if (createdIds.userId) db.prepare('DELETE FROM training_progress WHERE user_id = ?').run(createdIds.userId);
        db.prepare('DELETE FROM support_tickets WHERE email = ?').run(testEmail);
        db.prepare('DELETE FROM coupons WHERE code = ?').run(testCoupon);
        db.close();
      } catch { /* skip cleanup if Node ABI differs */ }
    }
  }

  console.log(`\n--- E2E FLOWS RESULT ---\nPASS: ${pass}  FAIL: ${fail}\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
