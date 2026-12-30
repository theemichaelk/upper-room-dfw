const path = require('path');
const fs = require('fs');
const ROOT_ENV = path.join(__dirname, '..');
// Base secrets / production-oriented .env
require('dotenv').config({ path: path.join(ROOT_ENV, '.env') });
// Local Floci overrides — only when NOT on Amplify/Lambda (zero-touch local S3)
const onAmplify = !!(
  process.env.AWS_EXECUTION_ENV ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.AWS_APP_ID ||
  process.env.AMPLIFY_HOSTING
);
const flociEnvPath = path.join(ROOT_ENV, '.env.floci');
if (!onAmplify && fs.existsSync(flociEnvPath) && process.env.USE_FLOCI !== '0') {
  require('dotenv').config({ path: flociEnvPath, override: true });
  if (process.env.AWS_ENDPOINT_URL) {
    console.log('[floci] Local S3 →', process.env.AWS_ENDPOINT_URL, 'bucket', process.env.DB_BACKUP_BUCKET || process.env.MEDIA_BUCKET || '(unset)');
  }
}
const express = require('express');
const cors = require('cors');
const { initDb, DB_PATH } = require('./db');
const { seedIfNeeded, syncListingsFromJson } = require('./seed');
const { ensureAdmins } = require('./ensure-admins');
const { ensureIntegrations } = require('./ensure-integrations');
const { ensureDnsSites } = require('./ensure-dns');
const { createRouter } = require('./routes');
const { createRedirectMiddleware } = require('./middleware/redirects');
const { getRedirects } = require('./services/duplicate-pages');
const { handleStripeWebhook } = require('./webhooks');
const { restoreDbIfNeeded, scheduleBackup, wrapDbForAutoBackup } = require('./db-persist');
const { securityHeaders, assertProductionSecrets } = require('./middleware/security');
const { compressionMiddleware } = require('./middleware/compress');
const { authLimiter, formLimiter, apiLimiter, ocrLimiter } = require('./middleware/rate-limit');
const { initEvents } = require('./services/events');

const PORT = parseInt(process.env.PORT || '8000', 10);
const ROOT = ROOT_ENV;

async function bootstrap() {
  assertProductionSecrets();
  await restoreDbIfNeeded(DB_PATH);

  let db = initDb();
  db = wrapDbForAutoBackup(db, DB_PATH);

  seedIfNeeded(db);
  syncListingsFromJson(db);
  ensureAdmins(db);
  ensureIntegrations(db);
  try {
    const { ensureSiteSettingsSeeded } = require('./services/site-settings');
    ensureSiteSettingsSeeded(db, ROOT);
  } catch (err) {
    console.warn('[site-settings] seed skipped:', err.message);
  }
  ensureDnsSites(db).catch((err) => console.warn('DNS seed:', err.message));
  scheduleBackup(DB_PATH);
  initEvents(db);
  try {
    const { startBlogDripScheduler } = require('./services/blog-drip');
    startBlogDripScheduler({ rootDir: ROOT });
  } catch (err) {
    console.warn('[blog-drip] scheduler init skipped:', err.message);
  }
  try {
    const { pruneOldScans } = require('./services/ocr-engine');
    const pruned = pruneOldScans(db, 90);
    if (pruned > 0) console.log(`[ocr] Pruned ${pruned} expired scan record(s) (>90d)`);
    const ocrRetentionTimer = setInterval(() => pruneOldScans(db, 90), 24 * 60 * 60 * 1000);
    if (typeof ocrRetentionTimer.unref === 'function') ocrRetentionTimer.unref();
  } catch (err) {
    console.warn('[ocr] retention init skipped:', err.message);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(compressionMiddleware);

  const ALLOWED_ORIGINS = [
    process.env.APP_URL,
    'https://upperroomdfw.com',
    'https://www.upperroomdfw.com',
    'https://quantumpages.ai',
    'https://www.quantumpages.ai',
    'https://d2rr9mzmpcgrha.cloudfront.net',
    'https://d4lzb9pq4mfuf.cloudfront.net',
    'https://main.dbtc2f3y8pyam.amplifyapp.com',
    'https://dbtc2f3y8pyam.amplifyapp.com',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ].filter(Boolean);

  const isProd = process.env.NODE_ENV === 'production'
    || (process.env.APP_URL || '').includes('upperroomdfw.com');

  app.use(cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (ALLOWED_ORIGINS.some((o) => origin === o)) return cb(null, true);
      if (!isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
      return cb(new Error('CORS blocked: ' + origin), false);
    },
    credentials: true,
  }));

  app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), (req, res) => {
    handleStripeWebhook(db, req, res);
  });

  app.use('/api/ocr/scan', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', (req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  app.use('/api', apiLimiter);

  const api = createRouter(db, { authLimiter, formLimiter, ocrLimiter });
  app.use('/api', api);

  app.use(createRedirectMiddleware(() => getRedirects(db, ROOT)));

  app.use('/.well-known', express.static(path.join(ROOT, '.well-known'), {
    etag: true,
    lastModified: true,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Access-Control-Allow-Origin', '*');
    },
  }));

  app.use(express.static(ROOT, {
    index: 'index.html',
    extensions: ['html'],
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      if (/\.(png|jpe?g|webp|gif|svg|ico|woff2?|mp4|webm)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      } else if (/\.(css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      } else if (/\.html$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        if (/(admin|member-dashboard|billing-hub|csv-import|messages)\.html$/i.test(filePath)) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
      }
    },
  }));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    const file = path.join(ROOT, req.path);
    if (req.path.endsWith('.html') || !path.extname(req.path)) {
      const tryPath = req.path.endsWith('.html') ? file : file + '.html';
      if (require('fs').existsSync(tryPath)) return res.sendFile(tryPath);
    }
    next();
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ ok: false, error: 'Not found' });
    }
    const notFoundPage = path.join(ROOT, '404.html');
    if (require('fs').existsSync(notFoundPage)) {
      return res.status(404).sendFile(notFoundPage);
    }
    res.status(404).send('Not found');
  });

  // Global error handler — ensures CORS & async errors return clean responses instead of HTML stack traces
  app.use((err, req, res, _next) => {
    const isCors = /CORS blocked/i.test(err?.message || '');
    const status = err?.status || err?.statusCode || (isCors ? 403 : 500);
    if (!isCors) console.error('[server error]', req.method, req.path, err?.message || err);
    if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
      return res.status(status).json({ ok: false, error: err?.message || 'Internal server error' });
    }
    res.status(status).send(isCors ? 'Origin not allowed' : 'Internal server error');
  });

  const server = app.listen(PORT, () => {
    console.log('');
    console.log('  Upper Room DFW — Production Server');
    console.log('  ─────────────────────────────────');
    console.log(`  Site + API:  http://localhost:${PORT}`);
    console.log(`  Health:      http://localhost:${PORT}/api/health`);
    console.log(`  Stripe:      ${process.env.STRIPE_SECRET_KEY ? 'enabled' : 'dev billing mode (set STRIPE_SECRET_KEY)'}`);
    console.log(`  DB backup:   ${process.env.DB_BACKUP_BUCKET ? 's3://' + process.env.DB_BACKUP_BUCKET + '/' + (process.env.DB_BACKUP_KEY || 'data/urdfw.db') : 'local only'}`);
    console.log(`  Restart:     npm run restart`);
    console.log('');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  Port ${PORT} is already in use.`);
      console.error('  Fix: npm run restart\n');
      process.exit(1);
    }
    throw err;
  });

  return { app, db, server };
}

const ready = bootstrap().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});

module.exports = { bootstrap, ready };