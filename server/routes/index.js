const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const { signToken, verifyToken, authRequired, adminRequired } = require('../middleware/auth');
const { uuid, uniqueSlug, clientToApi, listingToApi, leadToApi, claimToApi, reviewToApi } = require('../utils');
const { sendPasswordReset } = require('../services/email');
const { listCampaigns, sendCampaign } = require('../services/campaigns');
const { shortenUrl } = require('../services/tinyurl');
const { getEvents } = require('../services/events');
const { registerWebhook, listWebhooks, deactivateWebhook } = require('../services/webhook-dispatcher');
const { isProduction } = require('../middleware/security');
const { isStripeEnabled, stripeMode, resolveStripePublishableKey, createCheckoutSession, createPortalSession } = require('../services/stripe');
const { integrationConfig, verifyAll, verifyMailchimp, verifyVbout, verifyAcumbamail } = require('../services/integrations');
const { verifyRecaptcha, recaptchaSiteKey } = require('../services/recaptcha');
const { backupNow } = require('../db-persist');
const { buildAdminAnalytics, buildMemberAnalytics, buildPublicStats } = require('../services/analytics');
const { fetchGoogleTraffic, configStatus: googleTrafficConfig } = require('../services/google-traffic');
const { syncEmailToProviders, syncToMailchimp, syncToVbout, syncToAcumbamail } = require('../services/newsletter-sync');
const {
  getIntegrationSettings, setIntegrationSettings, getSocialLinks, setSocialLinks,
} = require('../services/platform-settings');
const { sendEmail } = require('../services/email');
const dnsService = require('../services/dns');
const { uploadMedia, deleteMediaKey, assetToApi } = require('../services/media-storage');
const { getSeoPages, getSeoPage, setSeoPage } = require('../services/seo-settings');
const {
  getSiteSettings, setSiteSettings, getPublicSiteSettings, exportSiteSettingsJson,
} = require('../services/site-settings');
const { verifyLiveSite, buildDashboardStatus } = require('../services/telemetry');
const { runRebuild } = require('../services/rebuild');
const {
  scanDuplicates, getRedirects, setRedirects, mergeRedirectsFromAudit, loadRedirectsFile,
} = require('../services/duplicate-pages');
const { invalidateAll } = require('../services/cache-invalidation');
const {
  listPages, getPage, createPage, updatePage, deletePage, loadControlSchema,
} = require('../services/page-lifecycle');
const { probeEdgeDns } = require('../services/edge-dns');
const { getBlogPosts, setBlogPosts, getBlogPost } = require('../services/blog');
const { buildAuditReport } = require('../services/site-audit');
const pineconeService = require('../services/pinecone');
const geminiService = require('../services/gemini');
const aiProviders = require('../services/ai-providers');
const aiStudio = require('../services/ai-studio');
const socialConnect = require('../services/social-connect');
const mapsDiscovery = require('../services/maps-discovery');
const ocrEngine = require('../services/ocr-engine');
const { buildOpenApiSpec } = require('../services/openapi');
const automation = require('../services/automation');
const { registerAutomationRoutes } = require('./automation');
const { createStudioAccessResolver, registerAiStudioRoutes } = require('./ai-studio');
const { registerDiscoveryRoutes } = require('./discovery');
const { registerOcrRoutes } = require('./ocr');
const {
  TRIAL_DAYS,
  PLAN_CATALOG,
  normalizePlan,
  getEntitlements,
  findClientForUser,
  requireFeature,
} = require('../services/entitlements');
const {
  getAdminPlatformIntegrations,
  getMemberIntegrations,
  setMemberIntegration,
  updateAdminProviderSettings,
  PROVIDERS,
} = require('../services/platform-integrations');

function allowDevBilling() {
  return !isStripeEnabled() && !isProduction();
}

function createRouter(db, limiters = {}) {
  const router = express.Router();
  const events = getEvents(db);
  geminiService.setDb(db);
  const authLimiter = limiters.authLimiter || ((req, res, next) => next());
  const formLimiter = limiters.formLimiter || ((req, res, next) => next());
  const ocrLimiter = limiters.ocrLimiter || ((req, res, next) => next());

  // Resolve scoped X-API-Key (urdfw_...) into req.user so CLI, n8n, Make, Zapier, and LLM agents can authenticate cleanly
  router.use((req, res, next) => {
    const rawKey = req.headers['x-api-key'];
    if (rawKey && !req.headers.authorization) {
      const keyAuth = automation.verifyApiKey(db, rawKey);
      if (keyAuth) {
        req.apiKeyAuth = keyAuth;
        req.user = {
          sub: `apikey:${keyAuth.id}`,
          email: `apikey+${keyAuth.id}@upperroomdfw.local`,
          role: keyAuth.role,
          scopes: keyAuth.scopes,
          via: 'api_key',
        };
      }
    }
    next();
  });

  function resolveRequestAuth(req) {
    if (req.user) return req.user;
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      try { return verifyToken(token); } catch { /* ignore */ }
    }
    return null;
  }

  function requestOrigin(req) {
    const appUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:8000');
    const isInternalOrigin = /\.amazonaws\.com(:\d+)?$/i.test(rawHost);
    if (appUrl && (isProduction() || isInternalOrigin)) return appUrl;
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    return `${proto}://${rawHost}`;
  }

  // Wrap async route handlers so rejected promises forward to Express error middleware instead of crashing/hanging
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const orig = router[method].bind(router);
    router[method] = function (routePath, ...handlers) {
      const wrapped = handlers.map((fn) => {
        if (typeof fn !== 'function' || fn.length === 4) return fn;
        return function (req, res, next) {
          try {
            const ret = fn(req, res, next);
            if (ret && typeof ret.catch === 'function') ret.catch(next);
          } catch (err) {
            next(err);
          }
        };
      });
      return orig(routePath, ...wrapped);
    };
  }

  router.get('/health', (req, res) => {
    res.json({
      ok: true,
      service: 'urdfw-api',
      version: '1.0.0',
      stripe: isStripeEnabled(),
      stripeMode: stripeMode(),
      dbBackup: !!(process.env.DB_BACKUP_BUCKET && process.env.DB_BACKUP_KEY),
      mode: process.env.NODE_ENV || 'development',
      envReady: {
        stripe: !!(process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY_LIVE),
        smtp: !!(process.env.SMTP_HOST && process.env.SMTP_USER),
        smtpProvider: process.env.SMTP_PROVIDER
          || (process.env.SMTP_HOST?.includes('acumbamail') ? 'acumbamail' : 'smtp'),
        acumbamail: !!process.env.ACUMBAMAIL_API_KEY,
        mailchimp: !!process.env.MAILCHIMP_API_KEY,
        vbout: !!process.env.VBOUT_API_KEY,
        pinecone: pineconeService.isPineconeEnabled(),
        gemini: aiProviders.resolveProviderConfig(db, 'gemini', { preferByok: false }).enabled,
        antigravityCli: aiProviders.resolveProviderConfig(db, 'antigravity-cli', { preferByok: false }).enabled,
        geminiModel: aiProviders.resolveProviderConfig(db, 'gemini', { preferByok: false }).model || null,
        openrouter: aiProviders.resolveProviderConfig(db, 'openrouter', { preferByok: false }).enabled,
        fal: aiProviders.resolveProviderConfig(db, 'fal', { preferByok: false }).enabled,
        ocr: ocrEngine.getOcrStatus(db).ready,
        appUrl: process.env.APP_URL || '',
      },
    });
  });

  router.get('/stats/public', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(buildPublicStats(db));
  });

  /* ─── SAFE LOCAL LINK PREVIEW API (cached, zero SSRF) ─── */
  const LINK_PREVIEW_PAGES = {
    'index.html': { title: 'Upper Room DFW — Home', subtitle: 'Interactive 3D Metroplex Directory', description: 'Explore 89+ verified churches across Dallas, Fort Worth, Arlington, Plano, Frisco & Irving.', image: 'images/36.jpg', badge: 'Home' },
    'directory.html': { title: 'DFW Church Directory & Map', subtitle: 'Free for Families · $0 Forever', description: 'Search verified DFW churches by city, worship style, youth ministry, or Ask US.', image: 'images/10.jpg', badge: 'Directory' },
    'events.html': { title: 'DFW Church Events Calendar', subtitle: 'Live Worship Nights & Gatherings', description: 'Upcoming worship nights, youth conferences, and community outreach across North Texas.', image: 'images/6.jpg', badge: 'Events' },
    'features.html': { title: 'Upper Room DFW Platform Features', subtitle: 'For Families & Growing Churches', description: 'AI church discovery, live event promotion, visitor CRM, advanced analytics, custom landing pages & multi-location support.', image: 'images/38.jpg', badge: 'Features' },
    'pricing.html': { title: 'Transparent Pricing — Free, $29, $79', subtitle: '30-Day Free Trial for Churches', description: 'Free forever for families. Standard ($29/mo) and Premium ($79/mo) church growth plans.', image: 'images/1.jpg', badge: 'Pricing' },
    'about.html': { title: 'About Upper Room DFW', subtitle: 'Serving North Texas Since 2017', description: 'Independent, verified local church directory connecting families across 20+ DFW cities.', image: 'images/18.jpg', badge: 'About' },
    'training.html': { title: 'Training & Onboarding Academy', subtitle: '7 Interactive Modules + 1-on-1 Calls', description: 'Step-by-step church growth playbooks, local SEO training, and Premium 1-on-1 strategy calls.', image: 'images/25.jpg', badge: 'Training' },
    'contact.html': { title: 'Contact & Submit a Listing', subtitle: 'Dallas, TX · (682) 358-3942', description: 'Reach our team or submit your church, ministry, or community event for verification.', image: 'images/5.jpg', badge: 'Contact' },
    'register.html': { title: 'Register Your Church', subtitle: 'Start 30-Day Free Trial', description: 'Create your church partner account with instant dashboard access, CRM, and event promotion.', image: 'images/18.jpg', badge: '30-Day Trial' },
    'member-dashboard.html': { title: 'Church Partner Portal', subtitle: 'Member Login & Management', description: 'Manage your verified profile, visitor leads, events, analytics, locations, and AI SEO boost.', image: 'images/10.jpg', badge: 'Portal' },
  };
  const previewCache = new Map();

  router.get('/platform/link-preview', (req, res) => {
    const rawHref = String(req.query.href || '').trim();
    if (!rawHref || /^https?:\/\//i.test(rawHref) || rawHref.startsWith('//') || rawHref.includes('..')) {
      return res.status(400).json({ ok: false, error: 'Local site path required' });
    }
    const clean = rawHref.split('#')[0].split('?')[0].replace(/^\/+/, '') || 'index.html';
    const cached = previewCache.get(clean);
    if (cached && Date.now() - cached.at < 300000) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json(cached.data);
    }

    let data = null;
    if (clean.startsWith('churches/') && clean.endsWith('.html')) {
      const slug = clean.slice('churches/'.length, -'.html'.length);
      const row = db.prepare('SELECT name, area, category, description, times, image, featured FROM listings WHERE slug = ?').get(slug);
      if (row) {
        data = {
          ok: true,
          href: clean,
          title: row.name,
          subtitle: [row.area, row.category, row.times].filter(Boolean).join(' · '),
          description: String(row.description || '').slice(0, 180),
          image: row.image || 'images/10.jpg',
          badge: row.featured ? 'Featured Church' : 'Verified Church',
        };
      }
    } else if (clean.startsWith('blog/') && clean.endsWith('.html')) {
      const slug = clean.slice('blog/'.length, -'.html'.length);
      const post = getBlogPost(db, slug);
      if (post) {
        data = {
          ok: true,
          href: clean,
          title: post.title,
          subtitle: [post.area || 'Dallas–Fort Worth', 'Local Church Guide'].join(' · '),
          description: String(post.excerpt || post.description || '').slice(0, 180),
          image: post.image || 'images/18.jpg',
          badge: 'DFW Guide',
        };
      }
    } else if (LINK_PREVIEW_PAGES[clean]) {
      data = { ok: true, href: clean, ...LINK_PREVIEW_PAGES[clean] };
    }

    if (!data) {
      return res.status(404).json({ ok: false, error: 'Preview not found' });
    }
    if (previewCache.size > 200) previewCache.clear();
    previewCache.set(clean, { at: Date.now(), data });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(data);
  });

  /* ─── MOBILE PUSH TOKENS ─── */
  router.post('/devices/push-token', formLimiter, (req, res) => {
    try {
      const token = String(req.body?.token || '').trim();
      if (!token || token.length < 20 || token.length > 512) {
        return res.status(400).json({ ok: false, error: 'Invalid token' });
      }
      const platform = String(req.body?.platform || '').slice(0, 32);
      const deviceName = String(req.body?.deviceName || '').slice(0, 120);
      const appVersion = String(req.body?.appVersion || '').slice(0, 32);
      const now = new Date().toISOString();
      const existing = db.prepare('SELECT id FROM push_devices WHERE token = ?').get(token);
      if (existing) {
        db.prepare(`
          UPDATE push_devices
          SET platform = ?, device_name = ?, app_version = ?, enabled = 1, updated_at = ?
          WHERE token = ?
        `).run(platform, deviceName, appVersion, now, token);
        return res.json({ ok: true, id: existing.id, updated: true });
      }
      const id = uuid();
      db.prepare(`
        INSERT INTO push_devices (id, token, platform, device_name, app_version, enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, token, platform, deviceName, appVersion, now, now);
      return res.json({ ok: true, id, updated: false });
    } catch (e) {
      return res.status(500).json({ ok: false, error: e.message || 'Failed to save token' });
    }
  });

  router.get('/devices/push-token/count', adminRequired, (req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS c FROM push_devices WHERE enabled = 1').get();
    res.json({ ok: true, count: row?.c || 0 });
  });

  router.get('/analytics/admin', adminRequired, async (req, res) => {
    const base = buildAdminAnalytics(db);
    let traffic = null;
    try {
      const days = Math.min(90, Math.max(7, parseInt(req.query.days, 10) || 28));
      traffic = await fetchGoogleTraffic({ days });
    } catch (e) {
      traffic = { ok: false, configured: false, error: e.message, config: googleTrafficConfig() };
    }
    res.json({ ...base, traffic });
  });

  router.get('/analytics/traffic', adminRequired, async (req, res) => {
    try {
      const days = Math.min(90, Math.max(7, parseInt(req.query.days, 10) || 28));
      const traffic = await fetchGoogleTraffic({ days });
      res.json(traffic);
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message, config: googleTrafficConfig() });
    }
  });

  router.get('/analytics/member', authRequired, (req, res) => {
    res.json(buildMemberAnalytics(db, req.user.email));
  });

  router.get('/platform/social', (req, res) => {
    res.json(socialConnect.getPlatformSocial(db));
  });

  router.patch('/platform/social', adminRequired, (req, res) => {
    try {
      const result = socialConnect.updatePlatformSocial(db, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message, details: err.details || [] });
    }
  });

  router.post('/platform/social/verify', adminRequired, async (req, res) => {
    const out = await socialConnect.verifySocialLinks(db, { keys: req.body?.keys || null });
    res.json(out);
  });

  router.post('/platform/social/publish', authRequired, async (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const clientRow = isAdmin ? null : findClientForUser(db, req.user);
    if (!isAdmin && !clientRow) {
      return res.status(403).json({ ok: false, error: 'Church partner account required to publish social updates.' });
    }
    try {
      const out = await socialConnect.publishToSocials(db, {
        platforms: req.body?.platforms || [],
        message: req.body?.message || '',
        url: req.body?.url || '',
        imageUrl: req.body?.imageUrl || '',
        ownerEmail: req.user.email,
        clientId: clientRow?.id || null,
      });
      res.json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  router.get('/member/social', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    if (!clientRow) return res.status(404).json({ ok: false, error: 'Client profile not found' });
    res.json(socialConnect.getMemberSocial(db, clientRow.id));
  });

  router.patch('/member/social', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    if (!clientRow) return res.status(404).json({ ok: false, error: 'Client profile not found' });
    try {
      const out = socialConnect.updateMemberSocial(db, clientRow.id, req.body || {});
      res.json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message, details: err.details || [] });
    }
  });

  router.get('/platform/connections', adminRequired, async (req, res) => {
    const checks = await verifyAll();
    const dnsStatus = await dnsService.verifyDns();
    const telemetryStatus = buildDashboardStatus(db, dnsService);
    const liveVerify = await verifyLiveSite(getSiteSettings(db));
    res.json({
      ok: true,
      appUrl: process.env.APP_URL || '',
      dbBackup: !!(process.env.DB_BACKUP_BUCKET && process.env.DB_BACKUP_KEY),
      recaptcha: !!process.env.RECAPTCHA_SITE_KEY,
      results: checks.results,
      config: checks.config,
      dns: { ready: dnsService.route53Ready(), route53: dnsStatus },
      telemetry: {
        ...telemetryStatus,
        live: { ok: liveVerify.ok, reason: liveVerify.reason, detected: liveVerify.detected },
      },
    });
  });

  router.get('/platform/site-settings/public', (req, res) => {
    res.json(getPublicSiteSettings(db));
  });

  router.get('/platform/site-settings', adminRequired, (req, res) => {
    res.json({ ok: true, settings: getSiteSettings(db) });
  });

  router.put('/platform/site-settings', adminRequired, async (req, res) => {
    try {
      const settings = setSiteSettings(db, req.body || {});
      let exported = null;
      try {
        exported = await exportSiteSettingsJson(db);
      } catch (err) {
        /* Never fail the save on read-only FS — SQLite is source of truth */
        exported = {
          ok: false,
          error: err.message,
          sourceOfTruth: 'sqlite',
          message: 'Settings saved in database; static JSON export skipped',
        };
      }
      res.json({
        ok: true,
        settings,
        exported,
        message: exported?.s3?.ok
          ? 'Settings saved and published to CDN (data/site-settings.json)'
          : 'Settings saved to database (live for API + JS telemetry)',
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post('/platform/telemetry/verify', adminRequired, async (req, res) => {
    const settings = getSiteSettings(db);
    const url = req.body?.url || process.env.APP_URL || 'https://upperroomdfw.com';
    const result = await verifyLiveSite(settings, url);
    res.json({ ok: result.ok, ...result });
  });

  router.get('/platform/duplicates', adminRequired, (req, res) => {
    const audit = scanDuplicates();
    const redirects = getRedirects(db);
    res.json({ ok: true, audit, redirects });
  });

  router.post('/platform/duplicates/apply', adminRequired, (req, res) => {
    const audit = scanDuplicates();
    const merged = mergeRedirectsFromAudit(audit, loadRedirectsFile());
    const saved = setRedirects(db, merged);
    res.json({
      ok: true,
      duplicateSetCount: audit.duplicateSetCount,
      redirectCount: saved.redirects?.length || 0,
      redirects: saved,
    });
  });

  router.get('/platform/redirects', (req, res) => {
    res.json({ ok: true, ...getRedirects(db) });
  });

  router.post('/platform/rebuild', adminRequired, async (req, res) => {
    try {
      const patch = req.body?.settings;
      const report = await runRebuild(db, {
        saveSettings: !!patch,
        settingsPatch: patch,
        invalidateCache: req.body?.invalidateCache !== false,
        deployS3: !!req.body?.deployS3,
      });
      res.json({ ok: report.ok, ...report });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post('/platform/404-log', (req, res) => {
    const body = req.body || {};
    const pathHit = String(body.path || '').slice(0, 500);
    if (!pathHit) return res.status(400).json({ ok: false, error: 'path required' });
    try {
      db.prepare('INSERT INTO event_log (event, payload_json, at) VALUES (?, ?, ?)').run(
        '404.rescue',
        JSON.stringify({
          path: pathHit,
          referrer: body.referrer || null,
          topIntent: body.topIntent || null,
          area: body.area || null,
          ua: (req.headers['user-agent'] || '').slice(0, 200),
        }),
        new Date().toISOString()
      );
    } catch { /* best effort */ }
    res.json({ ok: true });
  });

  router.get('/platform/blog', (req, res) => {
    res.json({ ok: true, ...getBlogPosts(db) });
  });

  /** Drip status must be registered before /platform/blog/:slug */
  router.get('/platform/blog/drip-status', adminRequired, (req, res) => {
    try {
      const { loadSummary } = require('../../scripts/publish-due-blog');
      res.json({ ok: true, ...loadSummary(), now: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  /** Promote due scheduled posts + regenerate HTML/RSS/sitemap (local writable hosts). */
  router.post('/platform/blog/publish-due', adminRequired, async (req, res) => {
    try {
      const { runPublishDue } = require('../services/blog-drip');
      const { loadSummary } = require('../../scripts/publish-due-blog');
      const before = loadSummary();
      const result = await runPublishDue(path.join(__dirname, '../..'));
      const after = loadSummary();
      res.json({
        ok: result.ok !== false,
        before,
        after,
        result,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/platform/blog/:slug', (req, res) => {
    const post = getBlogPost(db, decodeURIComponent(req.params.slug || ''));
    if (!post) return res.status(404).json({ ok: false, error: 'Post not found' });
    res.json({ ok: true, post });
  });

  router.put('/platform/blog', adminRequired, (req, res) => {
    try {
      const data = setBlogPosts(db, req.body || {});
      if (Array.isArray(data.posts) && data.posts.length) {
        pineconeService.upsertBlogPosts(data.posts).catch(() => {});
      }
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  /* ─── PINECONE SEMANTIC SEARCH, 404 SUGGEST, ASK & ADMIN SYNC ─── */
  router.get('/platform/404-suggest', async (req, res) => {
    const missedPath = String(req.query.path || '').slice(0, 300);
    const result = await pineconeService.suggestFor404(db, missedPath);
    res.json(result);
  });

  router.post('/platform/ask', formLimiter, async (req, res) => {
    const question = String(req.body?.question || req.body?.q || '').trim();
    if (!question) return res.status(400).json({ ok: false, error: 'Question required' });
    const result = await pineconeService.askDirectory(db, question, {
      area: req.body?.area,
      denomination: req.body?.denomination,
    });
    res.json(result);
  });

  router.get('/platform/pinecone/status', adminRequired, async (req, res) => {
    res.json(await pineconeService.pineconeStatus(db));
  });

  router.post('/platform/pinecone/sync', adminRequired, async (req, res) => {
    const namespace = String(req.body?.namespace || 'all').toLowerCase();
    if (!['all', 'churches', 'blog', 'docs', 'playbooks'].includes(namespace)) {
      return res.status(400).json({ ok: false, error: 'namespace must be all, churches, blog, docs, or playbooks' });
    }
    const result = await pineconeService.syncAll(db, { namespace });
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post('/platform/pinecone/search-docs', adminRequired, async (req, res) => {
    const query = String(req.body?.query || req.body?.q || '').trim();
    if (!query) return res.status(400).json({ ok: false, error: 'query required' });
    const topK = parseInt(req.body?.topK || '6', 10) || 6;
    res.json(await pineconeService.searchDocs({ query, topK }));
  });

  router.post('/platform/pinecone/search-playbooks', adminRequired, async (req, res) => {
    const query = String(req.body?.query || req.body?.q || '').trim();
    if (!query) return res.status(400).json({ ok: false, error: 'query required' });
    const topK = parseInt(req.body?.topK || '6', 10) || 6;
    res.json(await pineconeService.searchPlaybooks({ query, topK }));
  });

  router.post('/platform/ops-copilot', adminRequired, async (req, res) => {
    const question = String(req.body?.question || req.body?.q || req.body?.query || '').trim();
    if (!question) return res.status(400).json({ ok: false, error: 'question required' });

    const [docsHits, playbookHits] = await Promise.all([
      pineconeService.searchDocs({ query: question, topK: 4 }),
      pineconeService.searchPlaybooks({ query: question, topK: 4 }),
    ]);

    const result = await geminiService.synthesizeOpsAnswer({
      question,
      docs: docsHits.results || [],
      playbooks: playbookHits.results || [],
    });

    res.json({
      ok: true,
      question,
      retrievalSource: docsHits.source === 'pinecone' || playbookHits.source === 'pinecone' ? 'pinecone' : 'local-tfidf',
      ...result,
    });
  });

  router.post('/platform/seo-copilot', adminRequired, async (req, res) => {
    const topic = String(req.body?.topic || req.body?.title || '').trim();
    const city = String(req.body?.city || 'Dallas-Fort Worth').trim();
    if (!topic) return res.status(400).json({ ok: false, error: 'topic required' });

    const [blogHits, churchHits, playbookHits] = await Promise.all([
      pineconeService.searchBlog({ query: `${topic} ${city}`, topK: 4 }),
      pineconeService.searchChurches(db, { query: `${topic} ${city}`, area: /dallas-fort worth|dfw/i.test(city) ? undefined : city, topK: 4 }),
      pineconeService.searchPlaybooks({ query: `SEO content meta title description schema ${topic}`, topK: 3 }),
    ]);

    const brief = await geminiService.generateSeoCopilotBrief({
      topic,
      city,
      overlaps: blogHits.results || [],
      churches: churchHits.results || [],
      playbooks: playbookHits.results || [],
    });

    res.json({
      ok: true,
      topic,
      city,
      retrievalSource: blogHits.source,
      existingOverlaps: (blogHits.results || []).slice(0, 3),
      brief,
    });
  });

  router.get('/platform/pinecone/audit', adminRequired, async (req, res) => {
    res.json(await pineconeService.auditSemanticHealth(db));
  });

  router.get('/platform/site-audit', adminRequired, (req, res) => {
    res.json(buildAuditReport(db));
  });

  router.get('/platform/edge-dns', adminRequired, async (req, res) => {
    try {
      const domain = req.query.domain || process.env.APP_URL || 'https://upperroomdfw.com';
      const report = await probeEdgeDns(domain);
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/platform/control-schema', adminRequired, (req, res) => {
    res.json({ ok: true, schema: loadControlSchema() });
  });

  router.get('/platform/pages', adminRequired, (req, res) => {
    const filters = {
      q: req.query.q,
      status: req.query.status,
      type: req.query.type,
      shell: req.query.shell,
      noindex: req.query.noindex,
    };
    res.json(listPages(db, filters));
  });

  router.get('/platform/pages/:pageId', adminRequired, (req, res) => {
    const pageId = decodeURIComponent(req.params.pageId || '');
    const page = getPage(db, pageId);
    if (!page) return res.status(404).json({ ok: false, error: 'Page not found' });
    res.json({ ok: true, page });
  });

  router.post('/platform/pages', adminRequired, (req, res) => {
    try {
      const page = createPage(db, req.body || {});
      res.status(201).json({ ok: true, page });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.patch('/platform/pages/:pageId', adminRequired, (req, res) => {
    try {
      const pageId = decodeURIComponent(req.params.pageId || '');
      const page = updatePage(db, pageId, req.body || {});
      res.json({ ok: true, page });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/platform/pages/:pageId', adminRequired, (req, res) => {
    try {
      const pageId = decodeURIComponent(req.params.pageId || '');
      const result = deletePage(db, pageId, { hard: req.query.hard === 'true' });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.get('/platform/404-stats', adminRequired, (req, res) => {
    const rows = db.prepare(
      "SELECT payload_json, at FROM event_log WHERE event = '404.rescue' ORDER BY at DESC LIMIT 100"
    ).all();
    const hits = rows.map((r) => {
      try { return { ...JSON.parse(r.payload_json), at: r.at }; } catch { return { at: r.at }; }
    });
    const byPath = {};
    hits.forEach((h) => { byPath[h.path] = (byPath[h.path] || 0) + 1; });
    const topPaths = Object.entries(byPath).sort((a, b) => b[1] - a[1]).slice(0, 20);
    res.json({ ok: true, total: hits.length, recent: hits.slice(0, 25), topPaths });
  });

  router.post('/platform/cache/invalidate', adminRequired, async (req, res) => {
    const result = await invalidateAll({ paths: req.body?.paths || ['/*'] });
    res.json({ ok: result.ok, ...result });
  });

  router.post('/platform/telemetry/webhook', async (req, res) => {
    const secret = process.env.TELEMETRY_WEBHOOK_SECRET || process.env.ADMIN_PASSWORD;
    const provided = req.headers['x-urdfw-webhook-secret'] || req.body?.secret;
    if (!secret || provided !== secret) {
      return res.status(401).json({ ok: false, error: 'Invalid webhook secret' });
    }
    const patch = req.body?.settings || req.body || {};
    delete patch.secret;
    const settings = setSiteSettings(db, patch);
    let exported = null;
    try {
      exported = await exportSiteSettingsJson(db);
    } catch (err) {
      exported = { ok: false, error: err.message, sourceOfTruth: 'sqlite' };
    }
    res.json({
      ok: true,
      settings,
      exported,
      message: 'Site settings synced to database' +
        (exported?.s3?.ok ? ' and S3' : '') +
        ' — scrapers that need baked HTML tags still require npm run build:static && deploy:s3',
    });
  });

  router.get('/platform/integrations', adminRequired, (req, res) => {
    res.json({ ok: true, ...getAdminPlatformIntegrations(db) });
  });

  router.get('/billing/stripe-status', (req, res) => {
    const appUrl = process.env.APP_URL || 'https://upperroomdfw.com';
    res.json({
      ok: true,
      enabled: isStripeEnabled(),
      mode: stripeMode(),
      publishableKey: resolveStripePublishableKey() || null,
      webhookUrl: appUrl + '/api/billing/webhook',
      prices: {
        standard: process.env.STRIPE_PRICE_STANDARD || null,
        premium: process.env.STRIPE_PRICE_PREMIUM || null,
      },
      configured: !!(isStripeEnabled() && process.env.STRIPE_PRICE_STANDARD && process.env.STRIPE_PRICE_PREMIUM),
    });
  });

  router.get('/admin/stats', adminRequired, (req, res) => {
    const clients = db.prepare('SELECT COUNT(*) AS c FROM clients').get().c;
    const pending = db.prepare("SELECT COUNT(*) AS c FROM clients WHERE status = 'pending'").get().c;
    const paid = db.prepare('SELECT COUNT(*) AS c FROM clients WHERE is_paid = 1').get().c;
    const listings = db.prepare("SELECT COUNT(*) AS c FROM listings WHERE status = 'live'").get().c;
    const orders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
    const revenue = db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM orders').get().t;
    const tickets = db.prepare("SELECT COUNT(*) AS c FROM support_tickets WHERE status = 'open'").get().c;
    const subscribers = db.prepare('SELECT COUNT(*) AS c FROM subscribers').get().c;
    res.json({ clients, pending, paid, listings, orders, revenue, tickets, subscribers });
  });

  router.get('/admin/orders', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 100').all();
    res.json(rows.map((o) => ({
      id: o.id,
      clientId: o.client_id,
      email: o.email,
      gateway: o.gateway,
      amount: o.amount,
      plan: o.plan,
      status: o.status,
      ref: o.ref,
      coupon: o.coupon,
      createdAt: o.created_at,
    })));
  });

  router.get('/admin/invoices', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM invoices ORDER BY date DESC LIMIT 100').all();
    res.json(rows.map((i) => ({
      id: i.id,
      orderId: i.order_id,
      clientId: i.client_id,
      amount: i.amount,
      plan: i.plan,
      gateway: i.gateway,
      status: i.status,
      date: i.date,
    })));
  });

  router.get('/admin/coupons', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM coupons ORDER BY code').all();
    res.json(rows.map((c) => ({
      code: c.code,
      discount: c.discount,
      type: c.type,
      limit: c.limit_count,
      used: c.used,
      expires: c.expires,
    })));
  });

  router.post('/admin/coupons', adminRequired, (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const discount = Number(req.body?.discount || 0);
    const type = (req.body?.type || 'percent') === 'fixed' ? 'fixed' : 'percent';
    const limit = parseInt(req.body?.limit || '100', 10) || 100;
    const expires = req.body?.expires || '2027-12-31';
    if (!code || discount <= 0) {
      return res.status(400).json({ ok: false, error: 'code and positive discount required' });
    }
    try {
      db.prepare(`
        INSERT INTO coupons (code, discount, type, limit_count, used, expires)
        VALUES (?, ?, ?, ?, 0, ?)
        ON CONFLICT(code) DO UPDATE SET discount = excluded.discount, type = excluded.type, limit_count = excluded.limit_count, expires = excluded.expires
      `).run(code, discount, type, limit, expires);
      const row = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code);
      res.json({
        ok: true,
        coupon: {
          code: row.code,
          discount: row.discount,
          type: row.type,
          limit: row.limit_count,
          used: row.used,
          expires: row.expires,
        },
      });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.get('/admin/users', adminRequired, (req, res) => {
    const rows = db.prepare(`
      SELECT id, email, name, role, created_at
      FROM users
      ORDER BY
        CASE role WHEN 'admin' THEN 0 ELSE 1 END,
        created_at DESC
      LIMIT 500
    `).all();
    res.json(rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      createdAt: u.created_at,
    })));
  });

  router.post('/admin/backup-db', adminRequired, async (req, res) => {
    const dbPath = process.env.DATABASE_PATH || require('path').join(__dirname, '..', 'data', 'urdfw.db');
    const result = await backupNow(dbPath, { force: true });
    res.json({ ok: !!result.ok, ...result, bucket: process.env.DB_BACKUP_BUCKET, key: process.env.DB_BACKUP_KEY });
  });

  router.get('/admin/campaigns', adminRequired, (req, res) => {
    res.json({ ok: true, campaigns: listCampaigns() });
  });

  router.post('/admin/test-email', adminRequired, async (req, res) => {
    const to = (req.body?.email || req.user.email || '').trim();
    const template = req.body?.template || 'contact_auto_reply';
    if (!to) return res.status(400).json({ ok: false, error: 'Email required' });
    try {
      if (template === 'smtp_ping') {
        const relay = process.env.SMTP_PROVIDER || process.env.SMTP_HOST || 'SMTP';
        await sendEmail({
          to,
          subject: 'Upper Room DFW — SMTP Test',
          html: '<p>' + relay + ' is working. Sent at ' + new Date().toISOString() + '</p>',
          text: relay + ' is working.',
        });
        return res.json({ ok: true, to, template: 'smtp_ping' });
      }
      const result = await sendCampaign(template, {
        email: to,
        name: req.body?.name || 'Admin Test',
        message: 'This is a test message from the admin panel.',
        amount: 29,
        plan: 'Standard',
        gateway: 'stripe',
        token: 'test-reset-token',
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/config', (req, res) => {
    res.json({
      mode: 'remote',
      stripeEnabled: isStripeEnabled(),
      stripeMode: stripeMode(),
      stripePublishableKey: resolveStripePublishableKey() || '',
      recaptchaSiteKey: recaptchaSiteKey(),
      appUrl: process.env.APP_URL || '',
      trialDays: TRIAL_DAYS,
      integrations: integrationConfig(),
      plans: PLAN_CATALOG,
    });
  });

  async function requireRecaptcha(req, res) {
    const check = await verifyRecaptcha(req.body?.recaptchaToken);
    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error || 'reCAPTCHA failed' });
      return false;
    }
    return true;
  }

  /* ─── AUTH ─── */
  router.post('/auth/register', authLimiter, (req, res) => {
    const body = req.body || {};
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || uuid().slice(0, 12);
    const name = body.name || email.split('@')[0];

    if (!email || !body.name) return res.status(400).json({ ok: false, error: 'Name and email required' });

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) return res.status(409).json({ ok: false, error: 'Email already registered' });

    const userId = uuid();
    const clientId = uuid();
    const listingId = uuid();
    const slug = uniqueSlug(db, name);
    const now = new Date().toISOString();
    const hash = bcrypt.hashSync(password, 10);
    const normPkg = normalizePlan(body.package || 'Standard');
    const chosenPackage = normPkg === 'premium' ? 'Premium' : (normPkg === 'standard' ? 'Standard' : 'Free');
    const initialLevel = normPkg === 'premium' ? 'premium' : (normPkg === 'standard' ? 'standard' : 'free');

    const tx = db.transaction(() => {
      db.prepare('INSERT INTO users (id, email, password_hash, name, role, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        userId, email, hash, name, 'church-owner', 0, now
      );
      db.prepare(`
        INSERT INTO listings (id, client_id, slug, name, area, category, description, full_description, phone, email, website, times, address, denomination, tags_json, image, status, featured, sticky, level, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        listingId, clientId, slug, name, body.area || 'Dallas', body.category || 'Church',
        body.description || '', body.description || '', body.phone || '', email, body.website || '',
        body.times || '', (body.area || 'Dallas') + ', TX', body.denomination || 'Community',
        JSON.stringify([body.category || 'Church']), 'images/18.jpg', 'pending', 0, 0, initialLevel, 'registered', now
      );
      db.prepare(`
        INSERT INTO clients (id, user_id, email, name, area, category, description, phone, website, times, denomination, package, status, trial_start, is_paid, listing_id, registered_at, data_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        clientId, userId, email, name, body.area, body.category, body.description, body.phone || '',
        body.website || '', body.times || '', body.denomination || '', chosenPackage,
        'pending', now, 0, listingId, now, JSON.stringify({ keywords: [], payments: [] })
      );
    });
    tx();

    events.emit('user.registered', { email, name, area: body.area, clientId, package: chosenPackage }).catch(() => {});

    if (body.website) {
      dnsService.ensureClientSite(db, { id: clientId, name, website: body.website }).catch(() => {});
    }

    const clientRow = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    const client = clientToApi(clientRow);
    const entitlements = getEntitlements(clientRow);
    const token = signToken({ sub: userId, email, role: 'church-owner', clientId });
    res.json({ ok: true, client, entitlements, user: { id: userId, email, name, role: 'church-owner' }, token });
  });

  router.post('/auth/member', authLimiter, (req, res) => {
    const email = (req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(401).json({ ok: false, error: 'Email and password are required' });
    }

    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !user.password_hash || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ ok: false, error: 'Invalid email or password' });
    }

    let client = db.prepare('SELECT * FROM clients WHERE email = ?').get(email);
    if (!client) {
      const clientId = uuid();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO clients (id, user_id, email, name, area, status, trial_start, is_paid, registered_at, data_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(clientId, user.id, email, user.name, 'Dallas', 'approved', now, 0, now, '{}');
      client = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    }

    const token = signToken({ sub: user.id, email, role: user.role, clientId: client.id });
    res.json({ ok: true, client: clientToApi(client), entitlements: getEntitlements(client), user: { id: user.id, email, name: user.name, role: user.role }, token });
  });

  router.post('/auth/admin', authLimiter, (req, res) => {
    const password = req.body?.password || '';
    const email = (req.body?.email || '').trim().toLowerCase();
    const adminPass = isProduction() ? null : (process.env.ADMIN_PASSWORD || 'admin123');

    if (email) {
      const user = db.prepare('SELECT * FROM users WHERE email = ? AND role = ?').get(email, 'admin');
      if (user && password && bcrypt.compareSync(password, user.password_hash)) {
        const token = signToken({ sub: user.id, email: user.email, role: 'admin' });
        return res.json({ ok: true, role: 'admin', email: user.email, token });
      }
      return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    }

    const admins = db.prepare('SELECT * FROM users WHERE role = ?').all('admin');
    const matched = admins.find((u) => password && bcrypt.compareSync(password, u.password_hash));
    if (matched) {
      const token = signToken({ sub: matched.id, email: matched.email, role: 'admin' });
      return res.json({ ok: true, role: 'admin', email: matched.email, token });
    }

    if (adminPass && password === adminPass && admins.length > 0) {
      const user = admins[0];
      const token = signToken({ sub: user.id, email: user.email, role: 'admin' });
      return res.json({ ok: true, role: 'admin', email: user.email, token });
    }

    return res.status(401).json({ ok: false, error: 'Invalid credentials' });
  });

  router.post('/auth/forgot', authLimiter, async (req, res) => {
    const email = (req.body?.email || '').trim().toLowerCase();
    const user = db.prepare('SELECT email FROM users WHERE email = ?').get(email);
    if (user) {
      const token = uuid();
      const expires = new Date(Date.now() + 3600000).toISOString();
      db.prepare('INSERT OR REPLACE INTO password_resets (token, email, expires_at) VALUES (?, ?, ?)').run(token, email, expires);
      await sendCampaign('forgot_password', { email, token, name: email.split('@')[0] }).catch(() => sendPasswordReset(email, token));
    }
    res.json({ ok: true, message: 'If that email exists, a reset link has been sent.' });
  });

  router.post('/auth/reset', authLimiter, (req, res) => {
    const { token, password } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ ok: false, error: 'Reset token required' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ ok: false, error: 'Password must be at least 6 characters' });
    }
    const row = db.prepare('SELECT * FROM password_resets WHERE token = ?').get(token);
    if (!row || new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ ok: false, error: 'Invalid or expired reset token' });
    }
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hash, row.email);
    db.prepare('DELETE FROM password_resets WHERE token = ?').run(token);
    res.json({ ok: true, message: 'Password updated' });
  });

  router.get('/auth/me', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    const client = clientRow ? clientToApi(clientRow) : null;
    const entitlements = req.user.role === 'admin'
      ? getEntitlements({ package: 'Premium', is_paid: 1 })
      : getEntitlements(clientRow);
    res.json({ ok: true, user: req.user, client, entitlements });
  });

  router.get('/billing/entitlements', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    const entitlements = req.user.role === 'admin'
      ? getEntitlements({ package: 'Premium', is_paid: 1 })
      : getEntitlements(clientRow);
    res.json({ ok: true, ...entitlements, plans: PLAN_CATALOG });
  });

  /* ─── CLIENTS ─── */
  router.get('/clients', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM clients ORDER BY registered_at DESC').all();
    res.json(rows.map(clientToApi));
  });

  router.patch('/clients/:id', authRequired, (req, res) => {
    const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'admin' && row.id !== req.user.clientId) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const patch = req.body || {};
    const isAdmin = req.user.role === 'admin';
    const fields = [];
    const vals = [];
    const allowed = isAdmin
      ? ['name', 'area', 'category', 'description', 'phone', 'website', 'times', 'package', 'status', 'is_paid']
      : ['name', 'area', 'category', 'description', 'phone', 'website', 'times'];
    for (const k of allowed) {
      if (patch[k] !== undefined) {
        if (k === 'is_paid') {
          fields.push('is_paid = ?');
          vals.push(patch[k] ? 1 : 0);
        } else {
          fields.push(`${k} = ?`);
          vals.push(patch[k]);
        }
      }
    }
    if (fields.length) {
      vals.push(req.params.id);
      db.prepare(`UPDATE clients SET ${fields.join(', ')} WHERE id = ?`).run(...vals);
    }
    const updatedRow = db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id);
    if (isAdmin && updatedRow?.listing_id) {
      const ent = getEntitlements(updatedRow);
      if (patch.status === 'approved') {
        db.prepare('UPDATE listings SET status = ?, featured = ?, sticky = ?, level = ? WHERE id = ?').run(
          'live', ent.features.featuredPlacement ? 1 : 0, ent.features.homepageRotation ? 1 : 0, ent.tier, updatedRow.listing_id
        );
      } else if (patch.package !== undefined || patch.is_paid !== undefined) {
        db.prepare('UPDATE listings SET featured = ?, sticky = ?, level = ? WHERE id = ?').run(
          ent.features.featuredPlacement ? 1 : 0, ent.features.homepageRotation ? 1 : 0, ent.tier, updatedRow.listing_id
        );
      }
      const liveListing = db.prepare('SELECT * FROM listings WHERE id = ?').get(updatedRow.listing_id);
      if (liveListing && (liveListing.status === 'live' || liveListing.status === 'approved')) {
        pineconeService.upsertChurch(listingToApi(liveListing)).catch(() => {});
      }
    }
    const updated = clientToApi(updatedRow);
    if (isAdmin && patch.status === 'approved' && row.status !== 'approved') {
      events.emit('client.approved', { email: updated.email, name: updated.name, clientId: updated.id }).catch(() => {});
    }
    if (patch.website) {
      dnsService.ensureClientSite(db, { id: updated.id, name: updated.name, website: updated.website }).catch(() => {});
    }
    res.json(updated);
  });

  /* ─── LISTINGS ─── */
  router.get('/listings', (req, res) => {
    const status = req.query.status || 'live';
    let rows;
    if (status === 'all') {
      rows = db.prepare('SELECT * FROM listings ORDER BY name').all();
    } else if (status === 'live') {
      rows = db.prepare('SELECT * FROM listings WHERE status = ? OR status = ? ORDER BY featured DESC, name').all('live', 'approved');
    } else {
      rows = db.prepare('SELECT * FROM listings WHERE status = ? ORDER BY featured DESC, name').all(status);
    }
    res.json(rows.map(listingToApi));
  });

  router.get('/listings/semantic-search', async (req, res) => {
    const q = String(req.query.q || req.query.query || '').trim();
    const area = req.query.area ? String(req.query.area).trim() : undefined;
    const denomination = req.query.denomination ? String(req.query.denomination).trim() : undefined;
    const category = req.query.category ? String(req.query.category).trim() : undefined;
    const topK = parseInt(req.query.topK || req.query.limit || '12', 10) || 12;
    const result = await pineconeService.searchChurches(db, { query: q, area, denomination, category, topK, rerank: true });
    res.json(result);
  });

  router.get('/listings/featured', (req, res) => {
    const limit = Math.min(12, Math.max(1, parseInt(req.query.limit || '6', 10) || 6));
    let rows = db.prepare(`
      SELECT * FROM listings
      WHERE status IN ('live', 'approved') AND (featured = 1 OR sticky = 1 OR level = 'premium')
      ORDER BY sticky DESC, featured DESC, updated_at DESC
    `).all();
    if (rows.length < Math.min(3, limit)) {
      const fallback = db.prepare(`
        SELECT * FROM listings WHERE status IN ('live', 'approved') ORDER BY featured DESC, name LIMIT ?
      `).all(limit);
      const seen = new Set(rows.map((r) => r.id));
      for (const f of fallback) {
        if (!seen.has(f.id)) { rows.push(f); seen.add(f.id); }
        if (rows.length >= limit) break;
      }
    }
    // Rotate Premium homepage placement hourly (or on request) so all Premium churches get fair top exposure
    if (rows.length > 1) {
      const slot = Math.floor(Date.now() / 3600000) % rows.length;
      rows = rows.slice(slot).concat(rows.slice(0, slot));
    }
    res.json({ ok: true, count: rows.slice(0, limit).length, listings: rows.slice(0, limit).map(listingToApi) });
  });

  router.get('/listings/custom-landing', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    const ent = req.user.role === 'admin'
      ? getEntitlements({ package: 'Premium', is_paid: 1 })
      : getEntitlements(clientRow);
    let extra = {};
    try { extra = clientRow?.data_json ? JSON.parse(clientRow.data_json) || {} : {}; } catch { extra = {}; }
    const listing = clientRow?.listing_id
      ? db.prepare('SELECT slug, name FROM listings WHERE id = ?').get(clientRow.listing_id)
      : null;
    res.json({
      ok: true,
      allowed: ent.features.customLandingPage,
      tier: ent.tier,
      customLanding: extra.customLanding || {
        headline: listing?.name || clientRow?.name || '',
        subheadline: '',
        welcomeBanner: '',
        ctaLabel: 'Plan Your Visit',
        ctaUrl: clientRow?.website || '',
        seoTitle: '',
        seoDescription: '',
      },
      landingUrl: listing?.slug ? `/churches/${listing.slug}.html` : null,
    });
  });

  router.patch('/listings/custom-landing', authRequired, requireFeature(db, 'customLandingPage'), (req, res) => {
    const clientRow = req.clientRow || findClientForUser(db, req.user);
    if (!clientRow) return res.status(404).json({ ok: false, error: 'Client account required' });
    const body = req.body || {};
    let extra = {};
    try { extra = clientRow.data_json ? JSON.parse(clientRow.data_json) || {} : {}; } catch { extra = {}; }
    const nextCustom = {
      headline: String(body.headline ?? extra.customLanding?.headline ?? clientRow.name ?? '').trim().slice(0, 140),
      subheadline: String(body.subheadline ?? extra.customLanding?.subheadline ?? '').trim().slice(0, 260),
      welcomeBanner: String(body.welcomeBanner ?? extra.customLanding?.welcomeBanner ?? '').trim().slice(0, 400),
      ctaLabel: String(body.ctaLabel ?? extra.customLanding?.ctaLabel ?? 'Plan Your Visit').trim().slice(0, 60),
      ctaUrl: String(body.ctaUrl ?? extra.customLanding?.ctaUrl ?? clientRow.website ?? '').trim().slice(0, 300),
      seoTitle: String(body.seoTitle ?? extra.customLanding?.seoTitle ?? '').trim().slice(0, 120),
      seoDescription: String(body.seoDescription ?? extra.customLanding?.seoDescription ?? '').trim().slice(0, 220),
      updatedAt: new Date().toISOString(),
    };
    if (nextCustom.ctaUrl && !/^https?:\/\//i.test(nextCustom.ctaUrl) && !nextCustom.ctaUrl.startsWith('/')) {
      return res.status(400).json({ ok: false, error: 'CTA URL must start with http://, https://, or /' });
    }
    extra.customLanding = nextCustom;
    db.prepare('UPDATE clients SET data_json = ? WHERE id = ?').run(JSON.stringify(extra), clientRow.id);
    const listing = clientRow.listing_id
      ? db.prepare('SELECT slug FROM listings WHERE id = ?').get(clientRow.listing_id)
      : null;
    res.json({
      ok: true,
      customLanding: nextCustom,
      landingUrl: listing?.slug ? `/churches/${listing.slug}.html` : null,
    });
  });

  router.get('/listings/:id/similar', async (req, res) => {
    const topK = Math.min(12, Math.max(1, parseInt(req.query.topK || req.query.limit || '4', 10) || 4));
    const result = await pineconeService.findSimilarChurches(db, req.params.id, { topK });
    if (!result.ok) return res.status(404).json(result);
    res.json(result);
  });

  router.get('/listings/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM listings WHERE id = ? OR slug = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    const api = listingToApi(row);
    const locations = db.prepare('SELECT * FROM church_locations WHERE listing_id = ? OR (client_id IS NOT NULL AND client_id = ?) ORDER BY is_primary DESC, created_at ASC')
      .all(row.id, row.client_id || '__none__');
    const eventsList = db.prepare("SELECT * FROM church_events WHERE status = 'live' AND (listing_id = ? OR (client_id IS NOT NULL AND client_id = ?)) ORDER BY created_at DESC LIMIT 10")
      .all(row.id, row.client_id || '__none__');
    let customLanding = null;
    if (row.client_id) {
      const owner = db.prepare('SELECT * FROM clients WHERE id = ?').get(row.client_id);
      if (owner && getEntitlements(owner).features.customLandingPage && owner.data_json) {
        try { customLanding = JSON.parse(owner.data_json)?.customLanding || null; } catch { customLanding = null; }
      }
    }
    res.json({ ...api, locations, events: eventsList, customLanding });
  });

  router.post('/listings/optimize', authRequired, requireFeature(db, 'seoBoost'), formLimiter, async (req, res) => {
    const body = req.body || {};
    const client = req.user.clientId
      ? db.prepare('SELECT * FROM clients WHERE id = ?').get(req.user.clientId)
      : null;
    const listing = {
      name: body.name || client?.name || '',
      area: body.area || client?.area || 'Dallas-Fort Worth',
      denomination: body.denomination || client?.denomination || '',
      category: body.category || client?.category || 'Church',
      times: body.times || client?.times || '',
      phone: body.phone || client?.phone || '',
      website: body.website || client?.website || '',
      description: body.description || client?.description || '',
    };
    if (!listing.name) return res.status(400).json({ ok: false, error: 'Church name required' });

    const playbookHits = await pineconeService.searchPlaybooks({
      query: 'local SEO copywriting description conversion optimization',
      topK: 2,
    });
    const result = await geminiService.optimizeChurchListing({
      listing,
      playbooks: playbookHits.results || [],
    });
    res.json({ ok: true, ...result });
  });

  router.post('/listings', authRequired, (req, res) => {
    const { clientId, data } = req.body || {};
    const cid = clientId || req.user.clientId;
    if (!cid) return res.status(400).json({ error: 'clientId required' });
    if (req.user.role !== 'admin' && cid !== req.user.clientId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(cid);
    if (!client) return res.status(404).json({ error: 'Client not found' });

    const d = data || req.body.data || req.body || {};
    let listingId = client.listing_id;
    const now = new Date().toISOString();
    const nextName = d.name ?? client.name;
    const nextArea = d.area ?? client.area ?? 'Dallas';
    const nextDesc = d.description ?? d.desc ?? client.description ?? '';
    const nextPhone = d.phone ?? client.phone ?? '';
    const nextWebsite = d.website ?? client.website ?? '';
    const nextTimes = d.times ?? client.times ?? '';

    if (listingId) {
      db.prepare(`
        UPDATE listings SET name=?, area=?, description=?, full_description=?, phone=?, website=?, times=?, updated_at=?
        WHERE id=?
      `).run(nextName, nextArea, nextDesc, nextDesc, nextPhone, nextWebsite, nextTimes, now, listingId);
    } else {
      listingId = uuid();
      const slug = uniqueSlug(db, nextName);
      db.prepare(`
        INSERT INTO listings (id, client_id, slug, name, area, category, description, full_description, phone, email, website, times, address, denomination, tags_json, image, status, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        listingId, cid, slug, nextName, nextArea, client.category || 'Church',
        nextDesc, nextDesc, nextPhone, client.email || '', nextWebsite, nextTimes,
        nextArea + ', TX', client.denomination || 'Community', JSON.stringify([client.category || 'Church']),
        'images/18.jpg', client.status === 'approved' ? 'live' : 'pending', 'portal', now
      );
      db.prepare('UPDATE clients SET listing_id = ? WHERE id = ?').run(listingId, cid);
    }
    db.prepare(`
      UPDATE clients SET name=?, area=?, description=?, phone=?, website=?, times=?
      WHERE id=?
    `).run(nextName, nextArea, nextDesc, nextPhone, nextWebsite, nextTimes, cid);

    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId);
    if (listing && (listing.status === 'live' || listing.status === 'approved')) {
      pineconeService.upsertChurch(listingToApi(listing)).catch(() => {});
    }
    if (nextWebsite) {
      dnsService.ensureClientSite(db, { id: cid, name: nextName, website: nextWebsite }).catch(() => {});
    }
    res.json(listingToApi(listing));
  });

  router.delete('/listings/:id', adminRequired, (req, res) => {
    const row = db.prepare('SELECT id, slug FROM listings WHERE id = ? OR slug = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Listing not found' });
    db.prepare('DELETE FROM listings WHERE id = ?').run(row.id);
    res.json({ ok: true, id: row.id, slug: row.slug });
  });

  /* ─── BILLING ─── */
  router.post('/billing/checkout', authRequired, async (req, res) => {
    const client = clientToApi(db.prepare('SELECT * FROM clients WHERE id = ?').get(req.user.clientId));
    if (!client) return res.status(404).json({ ok: false, error: 'Client not found' });

    const plan = (req.body?.plan || 'standard').toLowerCase();
    const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const coupon = req.body?.coupon;

    if (isStripeEnabled()) {
      try {
        const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(client.id);
        const { session, customerId } = await createCheckoutSession({
          client: { ...client, stripe_customer_id: row.stripe_customer_id, is_paid: row.is_paid },
          plan,
          coupon,
          successUrl: `${appUrl}/member-dashboard.html?billing=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${appUrl}/member-dashboard.html?billing=cancel`,
        });
        if (customerId && !row.stripe_customer_id) {
          db.prepare('UPDATE clients SET stripe_customer_id = ? WHERE id = ?').run(customerId, client.id);
        }
        return res.json({ ok: true, checkoutUrl: session.url, sessionId: session.id });
      } catch (e) {
        return res.status(500).json({ ok: false, error: e.message });
      }
    }

    if (!allowDevBilling()) {
      return res.status(503).json({ ok: false, error: 'Billing unavailable — configure Stripe for production.' });
    }
    const amount = plan === 'premium' ? 79 : 29;
    const orderId = uuid();
    const now = new Date().toISOString();
    const ref = 'DEV-' + Date.now();
    db.prepare('INSERT INTO orders (id, client_id, email, gateway, amount, plan, status, ref, coupon, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      orderId, client.id, client.email, 'dev', amount, plan, 'success', ref, coupon || null, now
    );
    db.prepare('INSERT INTO invoices (id, order_id, client_id, amount, plan, gateway, status, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      'INV-' + Date.now() + '-' + uuid().slice(0, 6), orderId, client.id, amount, plan, 'dev', 'paid', now
    );
    db.prepare('UPDATE clients SET is_paid = 1, package = ?, subscription_status = ? WHERE id = ?').run(
      plan.charAt(0).toUpperCase() + plan.slice(1), 'active', client.id
    );
    if (client.listingId) {
      db.prepare('UPDATE listings SET featured = ?, sticky = ?, level = ? WHERE id = ?').run(
        plan === 'premium' ? 1 : 0, plan === 'premium' ? 1 : 0, plan, client.listingId
      );
    }
    events.emit('payment.completed', { email: client.email, amount, plan, clientId: client.id, gateway: 'dev' }).catch(() => {});
    const updatedRow = db.prepare('SELECT * FROM clients WHERE id = ?').get(client.id);
    const updated = clientToApi(updatedRow);
    res.json({ ok: true, order: { ref, amount, plan }, client: updated, entitlements: getEntitlements(updatedRow), devMode: true });
  });

  router.post('/billing/portal', authRequired, async (req, res) => {
    const row = db.prepare('SELECT stripe_customer_id FROM clients WHERE id = ?').get(req.user.clientId);
    if (!row?.stripe_customer_id) return res.status(400).json({ ok: false, error: 'No Stripe customer' });
    const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const url = await createPortalSession(row.stripe_customer_id, `${appUrl}/member-dashboard.html`);
    res.json({ ok: true, url });
  });

  router.get('/billing/invoices', authRequired, (req, res) => {
    const email = req.user.email;
    const invoices = db.prepare(`
      SELECT i.* FROM invoices i
      JOIN orders o ON o.id = i.order_id
      WHERE o.email = ? OR i.client_id = ?
      ORDER BY i.date DESC LIMIT 50
    `).all(email, req.user.clientId || '');
    res.json(invoices);
  });

  router.post('/billing/charge', authRequired, async (req, res) => {
    const plan = (req.body?.plan || (req.body?.amount >= 79 ? 'premium' : 'standard')).toLowerCase();
    req.body = { ...req.body, plan };
    const client = clientToApi(db.prepare('SELECT * FROM clients WHERE id = ?').get(req.user.clientId));
    if (!client) return res.status(404).json({ ok: false, error: 'Client not found' });
    const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    if (isStripeEnabled()) {
      try {
        const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(client.id);
        const { session, customerId } = await createCheckoutSession({
          client: { ...client, stripe_customer_id: row.stripe_customer_id, is_paid: row.is_paid },
          plan,
          coupon: req.body?.coupon,
          successUrl: `${appUrl}/member-dashboard.html?billing=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${appUrl}/member-dashboard.html?billing=cancel`,
        });
        if (customerId && !row.stripe_customer_id) {
          db.prepare('UPDATE clients SET stripe_customer_id = ? WHERE id = ?').run(customerId, client.id);
        }
        return res.json({ ok: true, checkoutUrl: session.url, order: { ref: session.id }, client });
      } catch (e) {
        return res.status(500).json({ ok: false, error: e.message });
      }
    }
    if (!allowDevBilling()) {
      return res.status(503).json({ ok: false, error: 'Billing unavailable — configure Stripe for production.' });
    }
    const amount = plan === 'premium' ? 79 : 29;
    const orderId = uuid();
    const now = new Date().toISOString();
    const ref = 'DEV-' + Date.now();
    db.prepare('INSERT INTO orders (id, client_id, email, gateway, amount, plan, status, ref, coupon, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      orderId, client.id, client.email, 'dev', amount, plan, 'success', ref, req.body?.coupon || null, now
    );
    db.prepare('INSERT INTO invoices (id, order_id, client_id, amount, plan, gateway, status, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      'INV-' + Date.now() + '-' + uuid().slice(0, 6), orderId, client.id, amount, plan, 'dev', 'paid', now
    );
    db.prepare('UPDATE clients SET is_paid = 1, package = ?, subscription_status = ? WHERE id = ?').run(
      plan.charAt(0).toUpperCase() + plan.slice(1), 'active', client.id
    );
    if (client.listingId) {
      db.prepare('UPDATE listings SET featured = ?, sticky = ?, level = ? WHERE id = ?').run(
        plan === 'premium' ? 1 : 0, plan === 'premium' ? 1 : 0, plan, client.listingId
      );
    }
    events.emit('payment.completed', { email: client.email, amount, plan, clientId: client.id, gateway: 'dev' }).catch(() => {});
    const updatedRow = db.prepare('SELECT * FROM clients WHERE id = ?').get(client.id);
    const updated = clientToApi(updatedRow);
    res.json({ ok: true, order: { ref, amount, plan }, client: updated, entitlements: getEntitlements(updatedRow) });
  });

  /* ─── LEADS ─── */
  router.post('/leads', formLimiter, (req, res) => {
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    const listing = body.listingId
      ? db.prepare('SELECT email FROM listings WHERE id = ? OR slug = ?').get(body.listingId, body.listingId)
      : null;
    const churchEmail = body.churchEmail || body.church_email || listing?.email || body.targetEmail || '';
    db.prepare('INSERT INTO leads (id, listing_id, church_email, name, email, phone, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, body.listingId || null, churchEmail, body.name || '', body.email || '', body.phone || '', body.message || '', 'new', now
    );
    events.emit('lead.created', { id, listingId: body.listingId, churchEmail, ...body }).catch(() => {});
    res.json({ ok: true, id });
  });

  router.get('/leads', authRequired, (req, res) => {
    const email = req.user.email;
    const rows = db.prepare('SELECT * FROM leads WHERE church_email = ? ORDER BY created_at DESC').all(email);
    res.json(rows.map(leadToApi));
  });

  router.patch('/leads/:id', authRequired, (req, res) => {
    const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
    if (!lead) return res.status(404).json({ ok: false, error: 'Lead not found' });
    if (lead.church_email !== req.user.email && req.user.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    const status = req.body?.status || 'contacted';
    db.prepare('UPDATE leads SET status = ? WHERE id = ?').run(status, req.params.id);
    res.json({ ok: true, id: req.params.id, status });
  });

  /* ─── MESSAGES ─── */
  router.get('/messages', authRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM messages WHERE user_id = ? ORDER BY created_at DESC').all(req.user.sub);
    res.json(rows.map((m) => ({
      id: m.id, from: m.from_name, subject: m.subject, body: m.body, read: !!m.read_flag, at: m.created_at,
    })));
  });

  router.post('/messages', authRequired, (req, res) => {
    const { to, from, subject, body } = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    if (to === 'admin') {
      const clientRow = findClientForUser(db, req.user);
      const isPriority = getEntitlements(clientRow).features.prioritySupport;
      const taggedSubject = isPriority && !String(subject || '').startsWith('[PRIORITY]')
        ? `[PRIORITY] ${subject || 'Message'}`
        : (subject || 'Message');
      db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        id, req.user.email, from || req.user.email, taggedSubject, body || '', 'open', now
      );
    } else {
      db.prepare('INSERT INTO messages (id, user_id, from_name, subject, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id, req.user.sub, from || 'Member', subject, body, now
      );
    }
    res.json({ ok: true });
  });

  /* ─── SUPPORT & PRIORITY TRAINING CALLS ─── */
  router.post('/support', formLimiter, (req, res) => {
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    const email = String(body.email || '').trim().toLowerCase();
    const clientRow = email ? db.prepare('SELECT * FROM clients WHERE email = ?').get(email) : null;
    const isPriority = clientRow ? getEntitlements(clientRow).features.prioritySupport : false;
    const rawTopic = String(body.topic || 'General');
    const topic = isPriority && !rawTopic.startsWith('[PRIORITY]') ? `[PRIORITY] ${rawTopic}` : rawTopic;
    db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id, body.email || '', body.name || '', topic, body.message || body.topic || '', 'open', now
    );
    events.emit('support.created', { id, ...body, topic, priority: isPriority }).catch(() => {});
    res.json({ ok: true, id, priority: isPriority, sla: isPriority ? 'Priority (< 2 business hours)' : 'Standard (1–2 business days)' });
  });

  router.post('/support/training-call', authRequired, requireFeature(db, 'trainingCalls'), (req, res) => {
    const body = req.body || {};
    const preferredDate = String(body.preferredDate || '').trim();
    const preferredTime = String(body.preferredTime || '').trim();
    const topic = String(body.topic || 'SEO & Growth Strategy').trim().slice(0, 120);
    const phone = String(body.phone || req.clientRow?.phone || '').trim().slice(0, 40);
    if (!preferredDate || !preferredTime) {
      return res.status(400).json({ ok: false, error: 'Preferred date and time are required' });
    }
    const id = uuid();
    const now = new Date().toISOString();
    const fullTopic = `[PRIORITY TRAINING CALL] ${topic}`;
    const message = [
      `Church: ${req.clientRow?.name || req.user.email}`,
      `Preferred Date: ${preferredDate}`,
      `Preferred Time: ${preferredTime}`,
      phone ? `Phone: ${phone}` : '',
      body.notes ? `Notes: ${String(body.notes).trim().slice(0, 500)}` : '',
    ].filter(Boolean).join('\n');
    db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id, req.user.email, req.clientRow?.name || req.user.email, fullTopic, message, 'open', now
    );
    events.emit('support.created', { id, email: req.user.email, topic: fullTopic, message, priority: true }).catch(() => {});
    res.json({
      ok: true,
      ticket: { id, topic: fullTopic, preferredDate, preferredTime, status: 'open', createdAt: now },
      sla: 'Priority (< 2 business hours)',
    });
  });

  /* ─── EVENTS (Free calendar view; Standard+ event promotion) ─── */
  router.get('/events', (req, res) => {
    const area = String(req.query.area || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    let rows = db.prepare("SELECT * FROM church_events WHERE status = 'live' ORDER BY featured DESC, event_date ASC, created_at DESC LIMIT 200").all();
    if (area) rows = rows.filter((e) => String(e.area || '').toLowerCase() === area.toLowerCase());
    if (q) {
      rows = rows.filter((e) =>
        `${e.title} ${e.church_name} ${e.area} ${e.category} ${e.description}`.toLowerCase().includes(q)
      );
    }
    res.json({
      ok: true,
      count: rows.length,
      events: rows.map((e) => ({
        id: e.id,
        clientId: e.client_id,
        listingId: e.listing_id,
        churchName: e.church_name,
        title: e.title,
        area: e.area,
        eventDate: e.event_date,
        times: e.times,
        category: e.category,
        description: e.description,
        location: e.location,
        registrationUrl: e.registration_url,
        image: e.image || 'images/18.jpg',
        featured: !!e.featured,
        promoted: true,
        status: e.status,
        createdAt: e.created_at,
      })),
    });
  });

  router.get('/events/mine', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    const ent = req.user.role === 'admin'
      ? getEntitlements({ package: 'Premium', is_paid: 1 })
      : getEntitlements(clientRow);
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM church_events ORDER BY created_at DESC LIMIT 100').all()
      : (clientRow
        ? db.prepare('SELECT * FROM church_events WHERE client_id = ? ORDER BY created_at DESC').all(clientRow.id)
        : []);
    res.json({
      ok: true,
      canPromote: ent.features.eventPromotion,
      tier: ent.tier,
      events: rows.map((e) => ({
        id: e.id,
        title: e.title,
        churchName: e.church_name,
        area: e.area,
        eventDate: e.event_date,
        times: e.times,
        category: e.category,
        description: e.description,
        location: e.location,
        registrationUrl: e.registration_url,
        featured: !!e.featured,
        status: e.status,
        createdAt: e.created_at,
      })),
    });
  });

  router.post('/events', authRequired, requireFeature(db, 'eventPromotion'), (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 140);
    if (!title) return res.status(400).json({ ok: false, error: 'Event title is required' });
    const clientRow = req.clientRow || findClientForUser(db, req.user);
    const id = uuid();
    const now = new Date().toISOString();
    const isFeatured = req.entitlements?.features?.featuredPlacement ? 1 : 0;
    const regUrl = String(body.registrationUrl || '').trim().slice(0, 300);
    if (regUrl && !/^https?:\/\//i.test(regUrl) && !regUrl.startsWith('/')) {
      return res.status(400).json({ ok: false, error: 'Registration URL must start with http://, https://, or /' });
    }
    db.prepare(`
      INSERT INTO church_events (id, client_id, listing_id, church_name, title, area, event_date, times, category, description, location, registration_url, image, featured, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      clientRow?.id || null,
      clientRow?.listing_id || null,
      String(body.churchName || clientRow?.name || 'DFW Church').slice(0, 140),
      title,
      String(body.area || clientRow?.area || 'Dallas').slice(0, 80),
      String(body.eventDate || '').slice(0, 40),
      String(body.times || '').slice(0, 80),
      String(body.category || 'Community Event').slice(0, 60),
      String(body.description || '').slice(0, 1200),
      String(body.location || '').slice(0, 200),
      regUrl,
      String(body.image || 'images/18.jpg').slice(0, 200),
      isFeatured,
      'live',
      now
    );
    const created = db.prepare('SELECT * FROM church_events WHERE id = ?').get(id);
    events.emit('event.created', {
      id: created.id,
      title: created.title,
      churchName: created.church_name,
      area: created.area,
      eventDate: created.event_date,
      category: created.category,
    }).catch(() => {});
    res.json({
      ok: true,
      event: {
        id: created.id,
        title: created.title,
        churchName: created.church_name,
        area: created.area,
        eventDate: created.event_date,
        times: created.times,
        category: created.category,
        description: created.description,
        location: created.location,
        registrationUrl: created.registration_url,
        featured: !!created.featured,
        promoted: true,
        status: created.status,
        createdAt: created.created_at,
      },
    });
  });

  router.delete('/events/:id', authRequired, (req, res) => {
    const row = db.prepare('SELECT * FROM church_events WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Event not found' });
    if (req.user.role !== 'admin' && row.client_id !== req.user.clientId) {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    db.prepare('DELETE FROM church_events WHERE id = ?').run(req.params.id);
    res.json({ ok: true, deleted: true });
  });

  /* ─── MULTI-LOCATION CAMPUSES (Premium) ─── */
  router.get('/locations', authRequired, (req, res) => {
    const clientRow = findClientForUser(db, req.user);
    const ent = req.user.role === 'admin'
      ? getEntitlements({ package: 'Premium', is_paid: 1 })
      : getEntitlements(clientRow);
    const rows = clientRow
      ? db.prepare('SELECT * FROM church_locations WHERE client_id = ? ORDER BY is_primary DESC, created_at ASC').all(clientRow.id)
      : [];
    res.json({
      ok: true,
      allowed: ent.features.multiLocation,
      tier: ent.tier,
      locations: rows.map((l) => ({
        id: l.id,
        name: l.name,
        area: l.area,
        address: l.address,
        phone: l.phone,
        times: l.times,
        isPrimary: !!l.is_primary,
        createdAt: l.created_at,
      })),
    });
  });

  router.post('/locations', authRequired, requireFeature(db, 'multiLocation'), (req, res) => {
    const clientRow = req.clientRow || findClientForUser(db, req.user);
    if (!clientRow) return res.status(404).json({ ok: false, error: 'Client account required' });
    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    const area = String(body.area || '').trim().slice(0, 80);
    if (!name || !area) return res.status(400).json({ ok: false, error: 'Campus name and DFW area are required' });
    const id = uuid();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO church_locations (id, client_id, listing_id, name, area, address, phone, times, is_primary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      clientRow.id,
      clientRow.listing_id || null,
      name,
      area,
      String(body.address || '').trim().slice(0, 220),
      String(body.phone || clientRow.phone || '').trim().slice(0, 40),
      String(body.times || clientRow.times || '').trim().slice(0, 120),
      body.isPrimary ? 1 : 0,
      now
    );
    const row = db.prepare('SELECT * FROM church_locations WHERE id = ?').get(id);
    res.json({
      ok: true,
      location: {
        id: row.id,
        name: row.name,
        area: row.area,
        address: row.address,
        phone: row.phone,
        times: row.times,
        isPrimary: !!row.is_primary,
        createdAt: row.created_at,
      },
    });
  });

  router.delete('/locations/:id', authRequired, requireFeature(db, 'multiLocation'), (req, res) => {
    const row = db.prepare('SELECT * FROM church_locations WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Location not found' });
    if (req.user.role !== 'admin' && row.client_id !== req.user.clientId) {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    db.prepare('DELETE FROM church_locations WHERE id = ?').run(req.params.id);
    res.json({ ok: true, deleted: true });
  });

  router.get('/support', adminRequired, (req, res) => {
    res.json(db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC').all());
  });

  router.patch('/support/:id', adminRequired, (req, res) => {
    const row = db.prepare('SELECT id FROM support_tickets WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Ticket not found' });
    const status = req.body?.status || 'closed';
    db.prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(status, req.params.id);
    res.json({ ok: true, id: req.params.id, status });
  });

  /* ─── CLAIMS ─── */
  router.get('/claims', authRequired, (req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM claims ORDER BY created_at DESC').all()
      : db.prepare('SELECT * FROM claims WHERE email = ? ORDER BY created_at DESC').all(req.user.email);
    res.json(rows.map(claimToApi));
  });

  router.post('/claims', authRequired, (req, res) => {
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    const isAdmin = req.user.role === 'admin';
    const email = (isAdmin && body.email ? body.email : req.user.email || '').trim().toLowerCase();
    const paidFlag = isAdmin && body.paid ? 1 : 0;
    db.prepare(`
      INSERT INTO claims (id, email, name, listing_id, proof, paid, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, email, body.name || req.user.email, body.listingId || body.listing_id || '',
      body.proof || '', paidFlag, 'pending', now
    );
    res.json({ ok: true, claim: claimToApi(db.prepare('SELECT * FROM claims WHERE id = ?').get(id)) });
  });

  router.patch('/claims/:id', adminRequired, (req, res) => {
    const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(req.params.id);
    if (!claim) return res.status(404).json({ ok: false, error: 'Claim not found' });
    const status = req.body?.status || 'approved';
    db.prepare('UPDATE claims SET status = ? WHERE id = ?').run(status, req.params.id);
    if (status === 'approved' && claim.listing_id) {
      const client = db.prepare('SELECT * FROM clients WHERE email = ?').get(claim.email);
      const listing = db.prepare('SELECT * FROM listings WHERE id = ? OR slug = ?').get(claim.listing_id, claim.listing_id);
      if (client && listing) {
        db.prepare('UPDATE clients SET listing_id = ? WHERE id = ?').run(listing.id, client.id);
        db.prepare('UPDATE listings SET client_id = ?, status = ? WHERE id = ?').run(client.id, 'live', listing.id);
        const updatedListing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listing.id);
        if (updatedListing) pineconeService.upsertChurch(listingToApi(updatedListing)).catch(() => {});
      }
    }
    res.json({ ok: true, claim: claimToApi(db.prepare('SELECT * FROM claims WHERE id = ?').get(req.params.id)) });
  });

  /* ─── REVIEWS ─── */
  router.get('/reviews', (req, res) => {
    const listingId = req.query.listingId || req.query.listing_id;
    if (!listingId) return res.status(400).json({ ok: false, error: 'listingId required' });
    const rows = db.prepare('SELECT * FROM reviews WHERE listing_id = ? AND status = ? ORDER BY created_at DESC').all(listingId, 'published');
    res.json(rows.map(reviewToApi));
  });

  router.get('/admin/reviews', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM reviews ORDER BY created_at DESC LIMIT 200').all();
    res.json(rows.map(reviewToApi));
  });

  router.patch('/admin/reviews/:id', adminRequired, (req, res) => {
    const row = db.prepare('SELECT * FROM reviews WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Review not found' });
    const status = String(req.body?.status || '').toLowerCase();
    if (!['published', 'hidden', 'pending', 'removed'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'status must be published, hidden, pending, or removed' });
    }
    if (status === 'removed') {
      db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id);
      return res.json({ ok: true, deleted: true });
    }
    db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, req.params.id);
    res.json({ ok: true, review: reviewToApi(db.prepare('SELECT * FROM reviews WHERE id = ?').get(req.params.id)) });
  });

  router.post('/reviews', authRequired, (req, res) => {
    const body = req.body || {};
    const listingId = body.listingId || body.listing_id;
    if (!listingId) return res.status(400).json({ ok: false, error: 'listingId required' });
    const id = uuid();
    const now = new Date().toISOString();
    const starsRaw = parseInt(body.stars ?? '5', 10);
    const stars = Math.min(5, Math.max(1, Number.isNaN(starsRaw) ? 5 : starsRaw));
    const status = req.user.role === 'admin' && ['published', 'hidden', 'pending'].includes(body.status)
      ? body.status
      : 'published';
    db.prepare(`
      INSERT INTO reviews (id, listing_id, author, email, stars, text, criteria_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, listingId, body.author || req.user.email, req.user.email,
      stars, String(body.text || '').slice(0, 2000), JSON.stringify(body.criteria || {}),
      status, now
    );
    res.json({ ok: true, review: reviewToApi(db.prepare('SELECT * FROM reviews WHERE id = ?').get(id)) });
  });

  router.get('/admin/leads', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 200').all();
    res.json(rows.map(leadToApi));
  });

  router.patch('/listings/:id', authRequired, (req, res) => {
    const row = db.prepare('SELECT * FROM listings WHERE id = ? OR slug = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Listing not found' });
    if (req.user.role !== 'admin' && row.client_id !== req.user.clientId) {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    const patch = req.body || {};
    const isAdmin = req.user.role === 'admin';
    const fields = [];
    const vals = [];
    const allowed = isAdmin
      ? ['name', 'area', 'description', 'phone', 'website', 'times', 'status', 'featured', 'sticky', 'level']
      : ['name', 'area', 'description', 'phone', 'website', 'times'];
    for (const k of allowed) {
      if (patch[k] !== undefined) {
        if (k === 'description') {
          fields.push('description = ?', 'full_description = ?');
          vals.push(patch[k], patch[k]);
        } else if (k === 'featured' || k === 'sticky') {
          fields.push(`${k} = ?`);
          vals.push(patch[k] ? 1 : 0);
        } else if (k === 'level') {
          const level = String(patch[k] || 'standard').toLowerCase();
          if (!['standard', 'premium', 'vip'].includes(level)) continue;
          fields.push('level = ?');
          vals.push(level);
        } else {
          fields.push(`${k} = ?`);
          vals.push(patch[k]);
        }
      }
    }
    if (fields.length) {
      fields.push('updated_at = ?');
      vals.push(new Date().toISOString(), row.id);
      db.prepare(`UPDATE listings SET ${fields.join(', ')} WHERE id = ?`).run(...vals);
    }
    const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(row.id);
    if (updated) {
      if (updated.status === 'live' || updated.status === 'approved') {
        pineconeService.upsertChurch(listingToApi(updated)).catch(() => {});
      } else {
        pineconeService.deleteChurch(updated.slug || updated.id).catch(() => {});
      }
    }
    res.json(listingToApi(updated));
  });

  /* ─── INTEGRATIONS ─── */
  router.get('/integrations', adminRequired, (req, res) => {
    const platform = getAdminPlatformIntegrations(db);
    res.json({
      ok: true,
      source: 'env',
      providers: PROVIDERS,
      config: integrationConfig(),
      providerConfig: platform.providers,
      platform: platform.platform,
      subscribers: db.prepare('SELECT COUNT(*) AS c FROM subscribers').get().c,
      subscriberEmails: db.prepare('SELECT email FROM subscribers ORDER BY created_at DESC LIMIT 100').all().map((r) => r.email),
    });
  });

  function memberIntegrationsGuard(req, res) {
    if (req.user.role === 'admin') {
      res.status(403).json({ ok: false, error: 'Admins use /api/platform/integrations (server .env credentials)' });
      return false;
    }
    if (!req.user.clientId) {
      res.status(400).json({ ok: false, error: 'Client account required' });
      return false;
    }
    return true;
  }

  router.get('/client/integrations', authRequired, (req, res) => {
    if (!memberIntegrationsGuard(req, res)) return;
    res.json(getMemberIntegrations(db, req.user.clientId));
  });

  router.patch('/client/integrations/:provider', authRequired, (req, res) => {
    if (!memberIntegrationsGuard(req, res)) return;
    const body = req.body || {};
    const result = setMemberIntegration(db, req.user.clientId, req.params.provider, {
      listId: body.listId,
      apiKey: body.apiKey,
      enabled: body.enabled,
      clearApiKey: body.clearApiKey,
    });
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  router.get('/integrations/status', adminRequired, async (req, res) => {
    try {
      const report = await verifyAll();
      res.json(report);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post('/integrations/subscribe', formLimiter, async (req, res) => {
    if (!(await requireRecaptcha(req, res))) return;
    const email = (req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ ok: false, error: 'Email required' });
    const now = new Date().toISOString();
    const inserted = db.prepare('INSERT OR IGNORE INTO subscribers (email, created_at) VALUES (?, ?)').run(email, now);
    if (inserted.changes > 0) {
      await events.emit('subscriber.added', { email });
    }
    const sync = await syncEmailToProviders(email, db);
    res.json({ ok: true, synced: sync.synced, email, results: sync.results });
  });

  router.get('/integrations/log', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM integration_log ORDER BY at DESC LIMIT 50').all();
    res.json({ ok: true, entries: rows });
  });

  router.get('/integrations/:provider', adminRequired, (req, res) => {
    const provider = req.params.provider;
    if (!PROVIDERS.includes(provider)) return res.status(404).json({ ok: false, error: 'Unknown provider' });
    const platform = getAdminPlatformIntegrations(db);
    const cfg = platform.providers[provider] || {};
    const synced = db.prepare('SELECT COUNT(*) AS c FROM integration_log WHERE provider = ? AND status = ?').get(provider, 'ok').c;
    res.json({ ok: true, provider, config: cfg, syncedCount: synced, source: 'env' });
  });

  router.post('/integrations/:provider/config', adminRequired, (req, res) => {
    const provider = req.params.provider;
    if (!PROVIDERS.includes(provider)) return res.status(404).json({ ok: false, error: 'Unknown provider' });
    const body = req.body?.config || req.body || {};
    const result = updateAdminProviderSettings(db, provider, {
      listId: body.listId,
      enabled: body.enabled !== false,
    });
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  router.post('/integrations/:provider/test', adminRequired, async (req, res) => {
    const provider = req.params.provider;
    const t0 = Date.now();
    let result;
    if (provider === 'mailchimp') result = await verifyMailchimp();
    else if (provider === 'vbout') result = await verifyVbout();
    else if (provider === 'acumbamail') result = await verifyAcumbamail();
    else return res.status(404).json({ ok: false, error: 'Unknown provider' });
    result.latencyMs = Date.now() - t0;
    res.json(result);
  });

  router.post('/integrations/:provider/sync-all', adminRequired, async (req, res) => {
    const provider = req.params.provider;
    if (!PROVIDERS.includes(provider)) return res.status(404).json({ ok: false, error: 'Unknown provider' });
    const emails = db.prepare('SELECT email FROM subscribers').all().map((r) => r.email);
    if (!emails.length) return res.json({ ok: false, error: 'No subscribers to sync' });
    const cfg = getIntegrationSettings(db, provider);
    let synced = 0;
    for (const email of emails) {
      let r;
      if (provider === 'mailchimp') r = await syncToMailchimp(email, cfg.listId);
      else if (provider === 'vbout') r = await syncToVbout(email, cfg.listId);
      else r = await syncToAcumbamail(email, cfg.listId);
      if (r.ok) synced++;
      db.prepare('INSERT INTO integration_log (action, provider, status, email, at) VALUES (?, ?, ?, ?, ?)').run(
        'sync-all', provider, r.ok ? 'ok' : 'error', email, new Date().toISOString()
      );
    }
    res.json({ ok: synced > 0, provider, synced, total: emails.length });
  });

  router.post('/integrations/contact', formLimiter, (req, res) => {
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    const listing = db.prepare('SELECT * FROM listings WHERE id = ? OR slug = ?').get(body.listingId, body.listingId);
    const churchEmail = body.churchEmail || body.church_email || listing?.email || '';
    db.prepare('INSERT INTO leads (id, listing_id, church_email, name, email, phone, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, listing?.id || body.listingId, churchEmail, body.name || '', body.email || '', body.phone || '', body.message || '', 'new', now
    );
    events.emit('lead.created', { id, listingId: listing?.id || body.listingId, churchEmail, ...body }).catch(() => {});
    res.json({ ok: true, lead: { id } });
  });

  router.post('/integrations/support', formLimiter, async (req, res) => {
    if (!(await requireRecaptcha(req, res))) return;
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id, body.email || '', body.name || '', body.topic || 'Support', body.message || '', 'open', now
    );
    events.emit('support.created', { id, ...body }).catch(() => {});
    res.json({ ok: true, ticket: { id } });
  });

  router.post('/integrations/site-contact', formLimiter, async (req, res) => {
    if (!(await requireRecaptcha(req, res))) return;
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    const message = [
      body.message || '',
      body.phone ? 'Phone: ' + body.phone : '',
    ].filter(Boolean).join('\n');
    db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      body.email || '',
      body.name || '',
      'Site Contact',
      message,
      'open',
      now
    );
    events.emit('support.created', { id, email: body.email, name: body.name, topic: 'Site Contact', message }).catch(() => {});
    res.json({ ok: true, ticket: { id } });
  });

  router.post('/integrations/listing-intake', formLimiter, async (req, res) => {
    if (!(await requireRecaptcha(req, res))) return;
    const body = req.body || {};
    const id = uuid();
    const now = new Date().toISOString();
    let dupNote = '';
    let possibleDuplicates = [];
    try {
      const dupCheck = await pineconeService.checkDuplicates(db, {
        name: body.name,
        area: body.area,
        description: body.description,
        denomination: body.denomination,
      });
      possibleDuplicates = dupCheck.candidates || [];
      if (possibleDuplicates.length) {
        dupNote = '\nPossible existing matches: ' + possibleDuplicates.map((d) => `${d.name} (${d.area}, score=${d.score})`).join('; ');
      }
    } catch { /* non-blocking */ }
    const summary = [
      'Listing intake submission',
      'Name: ' + (body.name || ''),
      'Area: ' + (body.area || ''),
      'Category: ' + (body.category || ''),
      'Phone: ' + (body.phone || ''),
      'Website: ' + (body.website || ''),
      'Times: ' + (body.times || ''),
      'Description: ' + (body.description || ''),
    ].join('\n') + dupNote;
    db.prepare('INSERT INTO support_tickets (id, email, name, topic, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      body.email || body.phone || 'intake@upperroomdfw.com',
      body.name || 'Listing Intake',
      'Listing Submission',
      summary,
      'open',
      now
    );
    events.emit('support.created', { id, email: body.email, name: body.name, topic: 'Listing Submission', message: summary, possibleDuplicates }).catch(() => {});
    res.json({ ok: true, ticket: { id }, possibleDuplicates, message: 'Submission received. Our team will review within 1–2 business days.' });
  });

  /* ─── OUTBOUND WEBHOOKS ─── */
  router.get('/webhooks', adminRequired, (req, res) => {
    res.json({ ok: true, webhooks: listWebhooks(db) });
  });

  router.post('/webhooks', adminRequired, (req, res) => {
    const url = (req.body?.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ ok: false, error: 'Valid webhook URL required' });
    }
    try {
      const hook = registerWebhook(db, {
        url,
        events: req.body?.events,
        label: req.body?.label,
      });
      res.json({ ok: true, webhook: hook });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/webhooks/:id', adminRequired, (req, res) => {
    const ok = deactivateWebhook(db, req.params.id);
    if (!ok) return res.status(404).json({ ok: false, error: 'Webhook not found' });
    res.json({ ok: true });
  });

  router.get('/webhooks/log', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM webhook_log ORDER BY at DESC LIMIT 50').all();
    res.json({ ok: true, entries: rows });
  });

  router.get('/events/log', adminRequired, (req, res) => {
    const rows = db.prepare('SELECT * FROM event_log ORDER BY at DESC LIMIT 50').all();
    res.json({ ok: true, entries: rows });
  });

  /* ─── SHORT LINKS (TinyURL) ─── */
  router.post('/links/shorten', formLimiter, async (req, res) => {
    const url = (req.body?.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ ok: false, error: 'Valid http(s) URL required' });
    }
    const result = await shortenUrl(url, { alias: req.body?.alias, tags: req.body?.tags });
    if (!result.ok) return res.status(502).json(result);

    const id = require('crypto').randomUUID().slice(0, 8);
    const now = new Date().toISOString();
    try {
      db.prepare('INSERT INTO short_links (id, target_url, tiny_url, alias, created_at) VALUES (?, ?, ?, ?, ?)').run(
        id, url, result.tinyUrl, result.alias || null, now
      );
    } catch { /* table optional */ }

    res.json({
      ok: true,
      id,
      url,
      tinyUrl: result.tinyUrl,
      goUrl: (process.env.APP_URL || '') + '/go.html?id=' + id,
    });
  });

  router.get('/links/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM short_links WHERE id = ? OR alias = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Link not found' });
    res.json({ ok: true, id: row.id, url: row.target_url, tinyUrl: row.tiny_url });
  });

  /* ─── TRAINING PROGRESS ─── */
  router.get('/training', authRequired, (req, res) => {
    const row = db.prepare('SELECT * FROM training_progress WHERE user_id = ?').get(req.user.sub);
    let completed = [];
    try { completed = JSON.parse(row?.completed_json || '[]'); } catch { /* ignore */ }
    res.json({ ok: true, completed, updatedAt: row?.updated_at || null });
  });

  router.patch('/training', authRequired, (req, res) => {
    const body = req.body || {};
    const now = new Date().toISOString();
    let row = db.prepare('SELECT * FROM training_progress WHERE user_id = ?').get(req.user.sub);
    let completed = [];
    if (row) {
      try { completed = JSON.parse(row.completed_json || '[]'); } catch { /* ignore */ }
    }
    if (Array.isArray(body.completed)) {
      completed = body.completed.map((n) => Number(n)).filter((n) => !Number.isNaN(n));
    } else if (body.moduleId != null) {
      const mid = Number(body.moduleId);
      if (!Number.isNaN(mid)) {
        if (body.complete === false) completed = completed.filter((x) => x !== mid);
        else if (!completed.includes(mid)) completed.push(mid);
      }
    }
    db.prepare(`
      INSERT INTO training_progress (user_id, client_id, completed_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET completed_json = excluded.completed_json, client_id = excluded.client_id, updated_at = excluded.updated_at
    `).run(req.user.sub, req.user.clientId || null, JSON.stringify(completed), now);
    res.json({ ok: true, completed, updatedAt: now });
  });

  /* ─── MEDIA (S3) ─── */
  router.get('/media', authRequired, (req, res) => {
    const listingId = (req.query.listingId || '').trim();
    const clientId = req.user.role === 'admin' ? (req.query.clientId || null) : req.user.clientId;
    let rows;
    if (listingId) {
      rows = db.prepare('SELECT * FROM media_assets WHERE listing_id = ? ORDER BY created_at DESC').all(listingId);
    } else if (clientId) {
      rows = db.prepare('SELECT * FROM media_assets WHERE client_id = ? ORDER BY created_at DESC').all(clientId);
    } else {
      rows = req.user.role === 'admin'
        ? db.prepare('SELECT * FROM media_assets ORDER BY created_at DESC LIMIT 200').all()
        : [];
    }
    if (req.user.role !== 'admin') {
      rows = rows.filter((r) => r.client_id === req.user.clientId);
    }
    res.json({ ok: true, assets: rows.map(assetToApi) });
  });

  router.post('/media', authRequired, requireFeature(db, 'verifiedProfile'), async (req, res) => {
    const body = req.body || {};
    const listingId = (body.listingId || body.listing_id || '').trim();
    const clientId = req.user.role === 'admin' ? (body.clientId || body.client_id) : req.user.clientId;
    if (!clientId) return res.status(400).json({ ok: false, error: 'Client account required' });
    if (!body.dataUrl && !body.buffer) return res.status(400).json({ ok: false, error: 'Image data required' });
    try {
      const uploaded = await uploadMedia({
        clientId,
        listingId: listingId || 'general',
        name: body.name,
        dataUrl: body.dataUrl,
        mimeType: body.mimeType,
      });
      const id = uploaded.id;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO media_assets (id, client_id, listing_id, name, mime_type, s3_key, url, kind, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, clientId, listingId || 'general', body.name || 'upload', uploaded.mime,
        uploaded.key, uploaded.url, body.kind || 'image', now
      );
      const row = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id);
      res.json({ ok: true, asset: assetToApi(row) });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/media/:id', authRequired, async (req, res) => {
    const row = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Asset not found' });
    if (req.user.role !== 'admin' && row.client_id !== req.user.clientId) {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    try {
      await deleteMediaKey(row.s3_key);
      db.prepare('DELETE FROM media_assets WHERE id = ?').run(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  /* ─── SEO (server storage) ─── */
  router.get('/seo/pages', adminRequired, (req, res) => {
    res.json({ ok: true, ...getSeoPages(db) });
  });

  router.get('/seo/page/:pageId', (req, res) => {
    const pageId = decodeURIComponent(req.params.pageId || '');
    if (!pageId) return res.status(400).json({ ok: false, error: 'Page id required' });
    res.json({ ok: true, ...getSeoPage(db, pageId) });
  });

  router.patch('/seo/pages/:pageId', adminRequired, (req, res) => {
    const pageId = decodeURIComponent(req.params.pageId || '');
    if (!pageId) return res.status(400).json({ ok: false, error: 'Page id required' });
    const patch = req.body || {};
    const updated = setSeoPage(db, pageId, {
      title: patch.title,
      description: patch.description,
      noindex: !!patch.noindex,
    });
    res.json({ ok: true, page: updated });
  });

  /* ─── DNS (Route53 + multi-site) ─── */
  function canAccessSite(req, site) {
    if (!site) return false;
    if (req.user?.role === 'admin') return true;
    return site.clientId === req.user?.clientId;
  }

  router.get('/dns/status', authRequired, async (req, res) => {
    const status = await dnsService.verifyDns();
    res.json({ ok: true, route53: status, ready: dnsService.route53Ready() });
  });

  router.get('/dns/sites', authRequired, (req, res) => {
    const sites = req.user.role === 'admin'
      ? dnsService.listSites(db)
      : dnsService.listSites(db, { clientId: req.user.clientId });
    res.json({ ok: true, sites });
  });

  router.post('/dns/sites', authRequired, requireFeature(db, 'customDns'), async (req, res) => {
    const body = req.body || {};
    const domain = dnsService.normalizeDomain(body.domain);
    if (!domain) return res.status(400).json({ ok: false, error: 'Domain required' });

    const isAdmin = req.user.role === 'admin';
    const clientId = isAdmin ? (body.clientId || null) : req.user.clientId;
    const type = isAdmin ? (body.type || (clientId ? 'client' : 'platform')) : 'client';

    if (!isAdmin && type !== 'client') {
      return res.status(403).json({ ok: false, error: 'Members can only add client sites' });
    }
    if (!isAdmin && !clientId) {
      return res.status(400).json({ ok: false, error: 'Account not linked to a client profile. Sign in via the member portal first.' });
    }

    try {
      const site = await dnsService.createSite(db, {
        domain,
        name: body.name || domain,
        clientId,
        type,
        createZone: !!body.createZone && isAdmin,
        autoDefaults: body.autoDefaults !== false,
        source: body.source || 'portal',
      });
      res.json({ ok: true, site });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.get('/dns/sites/:id', authRequired, async (req, res) => {
    const site = dnsService.getSite(db, req.params.id);
    if (!site) return res.status(404).json({ ok: false, error: 'Site not found' });
    if (!canAccessSite(req, site)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    const nameservers = site.hostedZoneId
      ? await dnsService.getNameservers(site.hostedZoneId)
      : [];
    res.json({ ok: true, site, nameservers });
  });

  router.get('/dns/sites/:id/records', authRequired, (req, res) => {
    const site = dnsService.getSite(db, req.params.id);
    if (!site) return res.status(404).json({ ok: false, error: 'Site not found' });
    if (!canAccessSite(req, site)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    res.json({ ok: true, records: dnsService.listRecords(db, site.id) });
  });

  router.post('/dns/sites/:id/records', authRequired, async (req, res) => {
    const site = dnsService.getSite(db, req.params.id);
    if (!site) return res.status(404).json({ ok: false, error: 'Site not found' });
    if (!canAccessSite(req, site)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    try {
      const record = await dnsService.addRecord(db, site.id, req.body || {});
      res.json({ ok: true, record });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.patch('/dns/records/:id', authRequired, async (req, res) => {
    const row = db.prepare('SELECT site_id FROM dns_records WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Record not found' });
    const site = dnsService.getSite(db, row.site_id);
    if (!canAccessSite(req, site)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    try {
      const record = await dnsService.updateRecord(db, req.params.id, req.body || {});
      res.json({ ok: true, record });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/dns/records/:id', authRequired, async (req, res) => {
    const row = db.prepare('SELECT site_id FROM dns_records WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Record not found' });
    const site = dnsService.getSite(db, row.site_id);
    if (!canAccessSite(req, site)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    try {
      await dnsService.removeRecord(db, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.post('/dns/sites/:id/sync', authRequired, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin only' });
    try {
      const result = await dnsService.syncSiteFromRoute53(db, req.params.id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  /* ─── MODULAR DOMAIN ROUTERS (AUTOMATION, AI STUDIO, DISCOVERY, SMART OCR) ─── */
  registerAutomationRoutes(router, {
    db,
    adminRequired,
    requestOrigin,
    buildOpenApiSpec,
    automation,
  });

  const resolveStudioAccess = createStudioAccessResolver({
    db,
    findClientForUser,
    getEntitlements,
    aiProviders,
  });

  registerAiStudioRoutes(router, {
    db,
    authRequired,
    adminRequired,
    aiProviders,
    aiStudio,
    resolveStudioAccess,
  });

  registerDiscoveryRoutes(router, {
    db,
    adminRequired,
    mapsDiscovery,
  });

  registerOcrRoutes(router, {
    db,
    authRequired,
    adminRequired,
    ocrLimiter,
    ocrEngine,
    mapsDiscovery,
    resolveStudioAccess,
  });

  return router;
}

module.exports = { createRouter };