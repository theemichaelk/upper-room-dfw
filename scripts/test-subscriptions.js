#!/usr/bin/env node
/**
 * Subscription Tier & Feature Entitlement Verification Suite (`npm run test:subscriptions`)
 *
 * Verifies every advertised feature across:
 *   - Free for Families ($0 Forever)
 *   - Standard for Churches ($29/mo · 30-Day Free Trial)
 *   - Premium for Churches ($79/mo · 30-Day Free Trial)
 * Cleans up all synthetic SQLite rows automatically on exit.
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
        resolve({ status: res.statusCode, body: parsed, raw: data });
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

  const tag = `sub-${Date.now()}`;
  const freeEmail = `${tag}-free@example.com`;
  const stdEmail = `${tag}-std@example.com`;
  const created = { users: [], clients: [], listings: [], events: [], locations: [], leads: [], tickets: [] };

  console.log(`\nSubscription Tier & Entitlement Verification at ${BASE}\n`);

  try {
    /* ─── 1. CONFIG & FRONTEND PRICING ALIGNMENT ─── */
    console.log('  [Config & Pricing Pages]');
    const cfg = await req('GET', '/api/config');
    check(
      '/api/config exposes 30-day free trial and 3 canonical plans ($0, $29, $79)',
      cfg.status === 200
        && cfg.body?.trialDays === 30
        && Array.isArray(cfg.body?.plans)
        && cfg.body.plans.some((p) => p.id === 'free' && p.price === 0)
        && cfg.body.plans.some((p) => p.id === 'standard' && p.price === 29 && p.trialDays === 30)
        && cfg.body.plans.some((p) => p.id === 'premium' && p.price === 79 && p.trialDays === 30),
      `trialDays=${cfg.body?.trialDays}`
    );

    const home = await req('GET', '/');
    check(
      'index.html has 3 aligned plans + featured homepage rotation',
      home.status === 200
        && home.raw.includes('Free for Families')
        && home.raw.includes('Standard for Churches')
        && home.raw.includes('Premium for Churches')
        && home.raw.includes('Start 30-Day Free Trial')
        && home.raw.includes('register.html?plan=Standard')
        && home.raw.includes('register.html?plan=Premium')
        && home.raw.includes('id="featured-homepage-rotation"')
    );

    const pricing = await req('GET', '/pricing.html');
    check(
      'pricing.html matches exact 3 tiers + 30-Day Free Trial + coupon field',
      pricing.status === 200
        && pricing.raw.includes('Free for Families')
        && pricing.raw.includes('$0 <span')
        && pricing.raw.includes('Standard for Churches')
        && pricing.raw.includes('MOST POPULAR')
        && pricing.raw.includes('Premium for Churches')
        && pricing.raw.includes('Multi-location support')
        && pricing.raw.includes('Start 30-Day Free Trial')
        && pricing.raw.includes('pricing-coupon')
    );

    const regPage = await req('GET', '/register.html');
    check(
      'register.html advertises 30-day free trial (not 14-day)',
      regPage.status === 200 && regPage.raw.includes('30-day free trial') && !regPage.raw.includes('14-day')
    );

    const eventsPage = await req('GET', '/events.html');
    check(
      'events.html loads live /api/events calendar & filter controls',
      eventsPage.status === 200 && eventsPage.raw.includes('/api/events') && eventsPage.raw.includes('id="events-search"')
    );

    /* ─── 2. FREE FOR FAMILIES ($0 FOREVER) ─── */
    console.log('\n  [Free for Families ($0 Forever)]');
    const dirList = await req('GET', '/api/listings');
    const featList = await req('GET', '/api/listings/featured?limit=6');
    const pubEvents = await req('GET', '/api/events');
    const rssFeed = await req('GET', '/feed.xml');
    check(
      'Free visitor access: directory, featured rotation, events calendar & RSS feed',
      dirList.status === 200 && Array.isArray(dirList.body) && dirList.body.length >= 89
        && featList.status === 200 && featList.body?.ok && featList.body.listings?.length > 0
        && pubEvents.status === 200 && pubEvents.body?.ok
        && rssFeed.status === 200 && rssFeed.raw.includes('<rss')
    );

    const freeReg = await req('POST', '/api/auth/register', {
      name: `Free Test Account ${tag}`,
      email: freeEmail,
      password: 'FreeUserPass123',
      area: 'Dallas',
      category: 'Church',
      description: 'Free account test',
      package: 'Free',
    });
    check(
      'Free package registration resolves to tier=free with church promotion locked',
      freeReg.status === 200 && freeReg.body?.entitlements?.tier === 'free' && freeReg.body?.entitlements?.features?.eventPromotion === false
    );
    const freeToken = freeReg.body?.token;
    if (freeReg.body?.user?.id) created.users.push(freeReg.body.user.id);
    if (freeReg.body?.client?.id) created.clients.push(freeReg.body.client.id);
    if (freeReg.body?.client?.listingId) created.listings.push(freeReg.body.client.listingId);

    const freeEvtBlock = await req('POST', '/api/events', { title: 'Blocked Free Event' }, freeToken);
    const freeLocBlock = await req('POST', '/api/locations', { name: 'Blocked Campus', area: 'Plano' }, freeToken);
    const freeOcrBlock = await req('POST', '/api/ocr/scan', {
      filename: 'blocked.png',
      mimeType: 'image/png',
      dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP4z8DAwMDAxEAQAAGqAQL3y31bAAAAAElFTkSuQmCC',
      mode: 'event',
    }, freeToken);
    check(
      'Free tier is blocked (403) from Standard event promotion, Smart Document Scanner OCR & Premium multi-location',
      freeEvtBlock.status === 403 && freeEvtBlock.body?.requiredPlan === 'standard'
        && freeOcrBlock.status === 403
        && freeLocBlock.status === 403 && freeLocBlock.body?.requiredPlan === 'premium',
      `evt=${freeEvtBlock.status} ocr=${freeOcrBlock.status} loc=${freeLocBlock.status}`
    );

    /* ─── 3. STANDARD FOR CHURCHES ($29/MO · 30-DAY FREE TRIAL) ─── */
    console.log('\n  [Standard for Churches ($29/mo · 30-Day Trial)]');
    const stdReg = await req('POST', '/api/auth/register', {
      name: `Standard Trial Church ${tag}`,
      email: stdEmail,
      password: 'StdUserPass123',
      area: 'Arlington',
      category: 'Church',
      description: 'Growing family church in Arlington with kids and youth programs.',
      times: 'Sundays 9:00am & 11:00am',
      phone: '(817) 555-0144',
      package: 'Standard',
    });
    const stdToken = stdReg.body?.token;
    const stdClientId = stdReg.body?.client?.id;
    const stdListingId = stdReg.body?.client?.listingId;
    if (stdReg.body?.user?.id) created.users.push(stdReg.body.user.id);
    if (stdClientId) created.clients.push(stdClientId);
    if (stdListingId) created.listings.push(stdListingId);

    check(
      'Standard registration starts 30-day free trial with Standard entitlements',
      stdReg.status === 200
        && stdReg.body?.entitlements?.tier === 'standard'
        && stdReg.body?.entitlements?.trial?.trialDays === 30
        && stdReg.body?.entitlements?.trial?.isTrial === true
        && stdReg.body?.entitlements?.trial?.daysLeft >= 29
        && stdReg.body?.entitlements?.features?.eventPromotion === true
        && stdReg.body?.entitlements?.features?.multiLocation === false
    );

    const adminLogin = await req('POST', '/api/auth/admin', {
      email: 'michaelk@tsbrenterprises.com',
      password: process.env.ADMIN_PASSWORD || 'admin123',
    });
    const adminToken = adminLogin.body?.token;

    const stdCharge = await req('POST', '/api/billing/charge', { plan: 'standard', amount: 29 }, stdToken);
    if (stdCharge.body?.checkoutUrl && adminToken) {
      await req('PATCH', `/api/clients/${stdClientId}`, { package: 'Standard', is_paid: true, status: 'approved' }, adminToken);
    }
    const stdMeAfter = await req('GET', '/api/auth/me', null, stdToken);
    const stdListingAfter = await req('GET', `/api/listings/${stdListingId}`);
    check(
      'Standard ($29/mo) checkout & activation sets isPaid=true WITHOUT granting Premium featured/sticky',
      stdCharge.status === 200 && stdCharge.body?.ok
        && (!!stdCharge.body?.checkoutUrl || !!stdCharge.body?.order)
        && stdMeAfter.body?.client?.isPaid === true
        && stdMeAfter.body?.entitlements?.tier === 'standard'
        && stdListingAfter.body?.featured === false
        && stdListingAfter.body?.sticky === false
    );

    // Standard UNLOCKED: Visitor inquiries
    const stdLead = await req('POST', '/api/leads', {
      listingId: stdListingId,
      churchEmail: stdEmail,
      name: 'Arlington Family',
      email: 'family@example.com',
      message: 'We would love to visit this Sunday!',
    });
    if (stdLead.body?.id) created.leads.push(stdLead.body.id);
    const stdLeadsGet = await req('GET', '/api/leads', null, stdToken);
    check(
      'Standard receives visitor inquiries in CRM',
      stdLead.status === 200 && Array.isArray(stdLeadsGet.body) && stdLeadsGet.body.some((l) => l.id === stdLead.body.id)
    );

    // Standard UNLOCKED: Basic Analytics (Advanced locked!)
    const stdAnalytics = await req('GET', '/api/analytics/member', null, stdToken);
    check(
      'Standard gets Basic Analytics dashboard with Advanced Insights locked',
      stdAnalytics.status === 200
        && stdAnalytics.body?.analyticsLevel === 'basic'
        && stdAnalytics.body?.advancedLocked === true
        && !stdAnalytics.body?.advancedInsights
        && stdAnalytics.body?.kpis?.totalLeads >= 1
    );

    // Standard UNLOCKED: Event Promotion (non-featured)
    const stdEvt = await req('POST', '/api/events', {
      title: `Arlington Worship Night ${tag}`,
      area: 'Arlington',
      eventDate: '2026-12-20',
      times: '7:00 PM',
      category: 'Worship Night',
      description: 'Open community worship night for Arlington families.',
    }, stdToken);
    if (stdEvt.body?.event?.id) created.events.push(stdEvt.body.event.id);
    const pubEventsAfterStd = await req('GET', '/api/events?area=Arlington');
    check(
      'Standard promotes live events to /api/events (non-featured)',
      stdEvt.status === 200 && stdEvt.body?.ok && stdEvt.body?.event?.featured === false
        && pubEventsAfterStd.body?.events?.some((e) => e.id === stdEvt.body.event.id)
    );

    // Standard LOCKED: All 5 Premium-only endpoints MUST return 403
    const stdLoc403 = await req('POST', '/api/locations', { name: 'North Campus', area: 'Frisco' }, stdToken);
    const stdLanding403 = await req('PATCH', '/api/listings/custom-landing', { headline: 'Custom Hero' }, stdToken);
    const stdCall403 = await req('POST', '/api/support/training-call', { preferredDate: '2026-12-18', preferredTime: '11:00 AM CT', topic: 'SEO' }, stdToken);
    const stdOpt403 = await req('POST', '/api/listings/optimize', { name: 'Standard Trial Church' }, stdToken);
    const stdDns403 = await req('POST', '/api/dns/sites', { domain: `${tag}.example.org` }, stdToken);
    check(
      'Standard is strictly blocked (403 requiredPlan=premium) on Multi-Location, Custom Landing, Training Calls, AI SEO Boost & Custom DNS',
      stdLoc403.status === 403 && stdLoc403.body?.requiredPlan === 'premium'
        && stdLanding403.status === 403 && stdLanding403.body?.requiredPlan === 'premium'
        && stdCall403.status === 403 && stdCall403.body?.requiredPlan === 'premium'
        && stdOpt403.status === 403 && stdOpt403.body?.requiredPlan === 'premium'
        && stdDns403.status === 403 && stdDns403.body?.requiredPlan === 'premium',
      `statuses=${stdLoc403.status},${stdLanding403.status},${stdCall403.status},${stdOpt403.status},${stdDns403.status}`
    );

    /* ─── 4. PREMIUM FOR CHURCHES ($79/MO · ALL FEATURES UNLOCKED) ─── */
    console.log('\n  [Premium for Churches ($79/mo · Full Upgrade)]');
    const premCharge = await req('POST', '/api/billing/charge', { plan: 'premium', amount: 79 }, stdToken);
    if (premCharge.body?.checkoutUrl && adminToken) {
      await req('PATCH', `/api/clients/${stdClientId}`, { package: 'Premium', is_paid: true, status: 'approved' }, adminToken);
    }
    const premMeAfter = await req('GET', '/api/auth/me', null, stdToken);
    const premListingAfter = await req('GET', `/api/listings/${stdListingId}`);
    check(
      'Upgrading to Premium ($79/mo) unlocks tier=premium + Featured placement + Homepage sticky rotation',
      premCharge.status === 200 && premCharge.body?.ok
        && (!!premCharge.body?.checkoutUrl || !!premCharge.body?.order)
        && premMeAfter.body?.entitlements?.tier === 'premium'
        && premListingAfter.body?.featured === true
        && premListingAfter.body?.sticky === true
        && premListingAfter.body?.level === 'premium'
    );

    const premAnalytics = await req('GET', '/api/analytics/member', null, stdToken);
    check(
      'Premium unlocks Advanced Analytics & Visitor Insights (area rank, SEO score, conversion funnel)',
      premAnalytics.status === 200
        && premAnalytics.body?.analyticsLevel === 'advanced'
        && premAnalytics.body?.advancedLocked === false
        && typeof premAnalytics.body?.advancedInsights?.seoScore === 'number'
        && Array.isArray(premAnalytics.body?.advancedInsights?.conversionFunnel)
        && premAnalytics.body.advancedInsights.conversionFunnel.length === 4
    );

    const premEvt = await req('POST', '/api/events', {
      title: `Premium Featured Conference ${tag}`,
      area: 'Arlington',
      eventDate: '2026-12-22',
      times: '6:30 PM',
      category: 'Conference',
      description: 'Featured leadership & family gathering.',
    }, stdToken);
    if (premEvt.body?.event?.id) created.events.push(premEvt.body.event.id);
    check(
      'Premium promoted events automatically get featured=true badge',
      premEvt.status === 200 && premEvt.body?.ok && premEvt.body?.event?.featured === true
    );

    const premLoc = await req('POST', '/api/locations', {
      name: 'South Arlington Campus',
      area: 'Arlington',
      address: '2100 S Cooper St, Arlington, TX',
      times: 'Sundays 10:30am',
    }, stdToken);
    if (premLoc.body?.location?.id) created.locations.push(premLoc.body.location.id);
    const locsList = await req('GET', '/api/locations', null, stdToken);
    const listingWithLoc = await req('GET', `/api/listings/${stdListingId}`);
    check(
      'Premium Multi-Location creates campus & surfaces it on /api/locations and /api/listings/:id',
      premLoc.status === 200 && premLoc.body?.ok
        && locsList.body?.locations?.some((l) => l.id === premLoc.body.location.id)
        && listingWithLoc.body?.locations?.some((l) => l.id === premLoc.body.location.id)
    );

    const premLanding = await req('PATCH', '/api/listings/custom-landing', {
      headline: 'Welcome Home to Standard Trial Church',
      welcomeBanner: 'First-time guests enjoy free coffee & kids check-in!',
      ctaLabel: 'Plan Your Visit',
      ctaUrl: 'https://example.org/visit',
      seoTitle: 'Top Family Church in Arlington TX',
      seoDescription: 'Join a welcoming Arlington church family this Sunday.',
    }, stdToken);
    const listingWithLanding = await req('GET', `/api/listings/${stdListingId}`);
    check(
      'Premium Custom Landing Page + SEO metadata persists and renders on /api/listings/:id',
      premLanding.status === 200 && premLanding.body?.ok
        && listingWithLanding.body?.customLanding?.headline === 'Welcome Home to Standard Trial Church'
        && listingWithLanding.body?.customLanding?.seoTitle === 'Top Family Church in Arlington TX'
    );

    const premOpt = await req('POST', '/api/listings/optimize', {
      name: `Standard Trial Church ${tag}`,
      area: 'Arlington',
      description: 'Welcoming family church in Arlington.',
    }, stdToken);
    check(
      'Premium AI SEO Boost (/api/listings/optimize) returns 200 with score & optimized copy',
      premOpt.status === 200 && premOpt.body?.ok && typeof premOpt.body.completenessScore === 'number'
    );

    const premCall = await req('POST', '/api/support/training-call', {
      preferredDate: '2026-12-19',
      preferredTime: '2:00 PM CT',
      topic: 'Multi-location SEO & visitor growth',
      phone: '(817) 555-0144',
    }, stdToken);
    if (premCall.body?.ticket?.id) created.tickets.push(premCall.body.ticket.id);
    const premSupport = await req('POST', '/api/support', {
      email: stdEmail,
      name: 'Pastor Test',
      topic: 'Homepage Spotlight Question',
      message: 'Checking our rotation schedule.',
    });
    if (premSupport.body?.id) created.tickets.push(premSupport.body.id);
    check(
      'Premium Priority Support (< 2hr SLA) & 1-on-1 Training Call booking work',
      premCall.status === 200 && premCall.body?.ok && String(premCall.body.ticket?.topic || '').includes('[PRIORITY TRAINING CALL]')
        && premSupport.status === 200 && premSupport.body?.priority === true,
      `call=${premCall.status}, support=${premSupport.status} priority=${premSupport.body?.priority}`
    );
  } finally {
    // Cleanup synthetic test records directly in SQLite
    try {
      const Database = require('better-sqlite3');
      const dbPath = process.env.DATABASE_PATH || path.join(ROOT, 'server', 'data', 'urdfw.db');
      const db = new Database(dbPath);
      for (const id of created.events) db.prepare('DELETE FROM church_events WHERE id = ?').run(id);
      for (const id of created.locations) db.prepare('DELETE FROM church_locations WHERE id = ?').run(id);
      for (const id of created.leads) db.prepare('DELETE FROM leads WHERE id = ?').run(id);
      for (const id of created.tickets) db.prepare('DELETE FROM support_tickets WHERE id = ?').run(id);
      for (const id of created.clients) {
        db.prepare('DELETE FROM invoices WHERE client_id = ?').run(id);
        db.prepare('DELETE FROM orders WHERE client_id = ?').run(id);
        db.prepare('DELETE FROM clients WHERE id = ?').run(id);
      }
      for (const id of created.listings) db.prepare('DELETE FROM listings WHERE id = ?').run(id);
      for (const id of created.users) db.prepare('DELETE FROM users WHERE id = ?').run(id);
      db.close();
    } catch (err) {
      console.warn('  ⚠ cleanup note:', err.message);
    }
  }

  console.log('\n--- SUBSCRIPTION TIERS RESULT ---');
  console.log(`PASS: ${pass}  FAIL: ${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
