/**
 * Upper Room DFW — Automation, Scoped API Key & HMAC-SHA256 Webhook Engine
 *
 * Powers external LLM agents, n8n, Make, Zapier, GitHub Actions, and custom automations:
 *  - Scoped API Keys (`urdfw_...`) hashed with SHA-256 in SQLite `api_keys`
 *  - Outbound HMAC-SHA256 signed webhooks (`X-URDFW-Signature: sha256=...`) with SSRF guards
 *  - Delivery history logging in SQLite `automation_runs`
 */
const crypto = require('crypto');
const { uuid } = require('../utils');
const { isProduction } = require('../middleware/security');

const AUTOMATION_EVENTS = [
  { event: 'church.registered', description: 'Fired when a new church registers for a 30-day trial' },
  { event: 'church.approved', description: 'Fired when an admin approves/publishes a church listing' },
  { event: 'lead.created', description: 'Fired when a family sends an inquiry to a church' },
  { event: 'event.created', description: 'Fired when a church or admin publishes a DFW event' },
  { event: 'subscriber.joined', description: 'Fired when a visitor subscribes to DFW church & event alerts' },
  { event: 'order.completed', description: 'Fired when a Standard or Premium subscription payment succeeds' },
  { event: 'social.publish', description: 'Fired when Admin or a Church syndicates a post/event across connected social channels' },
  { event: 'automation.test', description: 'Test event dispatched manually or via CLI' },
];

function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey || '')).digest('hex');
}

function createApiKey(db, { name = 'Automation Key', scopes = 'read,cli,automation,admin' } = {}) {
  const random = crypto.randomBytes(24).toString('hex');
  const rawKey = `urdfw_${random}`;
  const prefix = rawKey.slice(0, 14) + '…';
  const id = uuid();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO api_keys (id, name, prefix, key_hash, scopes, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  ).run(id, String(name).slice(0, 80), prefix, hashApiKey(rawKey), String(scopes), now);
  return { id, name, prefix, scopes, key: rawKey, createdAt: now };
}

function listApiKeys(db) {
  return db
    .prepare('SELECT id, name, prefix, scopes, active, last_used_at AS lastUsedAt, created_at AS createdAt FROM api_keys ORDER BY created_at DESC')
    .all();
}

function revokeApiKey(db, id) {
  const res = db.prepare('DELETE FROM api_keys WHERE id = ?').run(id);
  return res.changes > 0;
}

function verifyApiKey(db, rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const trimmed = rawKey.trim();
  // Support optional env-configured URDFW_API_KEY for headless CI/CLI setups
  const envKey = (process.env.URDFW_API_KEY || '').trim();
  if (envKey && trimmed.length === envKey.length && crypto.timingSafeEqual(Buffer.from(trimmed), Buffer.from(envKey))) {
    return { id: 'env', name: 'Environment API Key', scopes: ['read', 'cli', 'automation', 'admin'], role: 'admin' };
  }
  if (!trimmed.startsWith('urdfw_')) return null;
  const row = db.prepare('SELECT * FROM api_keys WHERE key_hash = ? AND active = 1').get(hashApiKey(trimmed));
  if (!row) return null;
  try {
    db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  } catch { /* ignore */ }
  const scopes = String(row.scopes || '').split(',').map((s) => s.trim()).filter(Boolean);
  return { id: row.id, name: row.name, scopes, role: scopes.includes('admin') ? 'admin' : 'automation' };
}

/**
 * SSRF guard for outbound webhook destinations:
 *  - Requires http:// or https://
 *  - Always blocks cloud metadata IPs (169.254.169.254, metadata.google.internal)
 *  - In production, blocks localhost & RFC1918 private networks
 */
function validateWebhookUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, error: 'Invalid webhook URL' };
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    return { ok: false, error: 'Webhook URL must use http:// or https://' };
  }
  const host = u.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'Cloud metadata / internal host blocked for security' };
  }
  if (isProduction()) {
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return { ok: false, error: 'Private/loopback webhook destinations are disabled in production' };
    }
  }
  return { ok: true, url: u.toString() };
}

function createWebhook(db, { name, url, events = ['*'] }) {
  const check = validateWebhookUrl(url);
  if (!check.ok) throw new Error(check.error);
  const cleanEvents = Array.isArray(events) && events.length
    ? events.map((e) => String(e).trim()).filter(Boolean)
    : ['*'];
  const id = uuid();
  const secret = 'whsec_urdfw_' + crypto.randomBytes(18).toString('hex');
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO automation_webhooks (id, name, url, events_json, secret, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  ).run(id, String(name || 'Automation Webhook').slice(0, 80), check.url, JSON.stringify(cleanEvents), secret, now);
  return { id, name: String(name || 'Automation Webhook').slice(0, 80), url: check.url, events: cleanEvents, secret, active: true, createdAt: now };
}

function listWebhooks(db) {
  return db.prepare('SELECT * FROM automation_webhooks ORDER BY created_at DESC').all().map((w) => {
    let events = ['*'];
    try { events = JSON.parse(w.events_json || '["*"]'); } catch { /* default */ }
    return {
      id: w.id,
      name: w.name,
      url: w.url,
      events,
      secretPreview: String(w.secret || '').slice(0, 16) + '…',
      active: !!w.active,
      lastStatus: w.last_status,
      lastFiredAt: w.last_fired_at,
      createdAt: w.created_at,
    };
  });
}

function deleteWebhook(db, id) {
  const res = db.prepare('DELETE FROM automation_webhooks WHERE id = ?').run(id);
  return res.changes > 0;
}

function listRuns(db, limit = 30) {
  return db
    .prepare('SELECT id, webhook_id AS webhookId, event, status_code AS statusCode, ok, duration_ms AS durationMs, payload_preview AS payloadPreview, error, created_at AS createdAt FROM automation_runs ORDER BY created_at DESC LIMIT ?')
    .all(Math.min(100, Math.max(1, Number(limit) || 30)));
}

async function deliverToWebhook(db, webhookRow, eventName, payloadObj) {
  const deliveryId = uuid();
  const timestamp = new Date().toISOString();
  const bodyObj = {
    id: deliveryId,
    source: 'upper-room-dfw',
    event: eventName,
    timestamp,
    data: payloadObj || {},
  };
  const bodyStr = JSON.stringify(bodyObj);
  const signature = crypto
    .createHmac('sha256', String(webhookRow.secret || ''))
    .update(bodyStr)
    .digest('hex');

  const start = Date.now();
  let statusCode = 0;
  let ok = false;
  let error = '';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(webhookRow.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'UpperRoomDFW-Automation/2.0',
        'X-URDFW-Event': eventName,
        'X-URDFW-Delivery': deliveryId,
        'X-URDFW-Signature': `sha256=${signature}`,
      },
      body: bodyStr,
      signal: controller.signal,
    });
    statusCode = res.status;
    ok = res.ok;
    if (!ok) error = `HTTP ${res.status}`;
  } catch (err) {
    error = err?.name === 'AbortError' ? 'Timeout (8s)' : (err?.message || 'Network error');
  } finally {
    clearTimeout(timer);
  }

  const durationMs = Date.now() - start;
  try {
    db.prepare('UPDATE automation_webhooks SET last_status = ?, last_fired_at = ? WHERE id = ?')
      .run(statusCode || 0, timestamp, webhookRow.id);
    db.prepare(
      'INSERT INTO automation_runs (id, webhook_id, event, status_code, ok, duration_ms, payload_preview, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(deliveryId, webhookRow.id, eventName, statusCode || 0, ok ? 1 : 0, durationMs, bodyStr.slice(0, 320), error || null, timestamp);
  } catch { /* non-fatal */ }

  return { deliveryId, webhookId: webhookRow.id, url: webhookRow.url, event: eventName, statusCode, ok, durationMs, error: error || null };
}

async function emitAutomationEvent(db, eventName, payloadObj = {}) {
  const rows = db.prepare('SELECT * FROM automation_webhooks WHERE active = 1').all();
  const matching = rows.filter((w) => {
    let events = ['*'];
    try { events = JSON.parse(w.events_json || '["*"]'); } catch { /* default */ }
    return events.includes('*') || events.includes(eventName);
  });
  if (!matching.length) return { event: eventName, matched: 0, deliveries: [] };
  const deliveries = await Promise.all(matching.map((w) => deliverToWebhook(db, w, eventName, payloadObj)));
  return { event: eventName, matched: matching.length, deliveries };
}

async function testWebhookById(db, id) {
  const row = db.prepare('SELECT * FROM automation_webhooks WHERE id = ?').get(id);
  if (!row) return null;
  return deliverToWebhook(db, row, 'automation.test', {
    message: 'Test event from Upper Room DFW Automation Engine',
    webhookName: row.name,
  });
}

module.exports = {
  AUTOMATION_EVENTS,
  createApiKey,
  listApiKeys,
  revokeApiKey,
  verifyApiKey,
  validateWebhookUrl,
  createWebhook,
  listWebhooks,
  deleteWebhook,
  listRuns,
  emitAutomationEvent,
  testWebhookById,
};
