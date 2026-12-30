/**
 * Upper Room DFW — Smart Document Scanner (Hybrid Local PaddleOCR + Cloud Vision)
 *
 * Option A Architecture:
 *  - Local workstation: invokes self-contained Python worker (`tools/ocr/urdfw_ocr.py`,
 *    PaddleOCR 3.0 PP-OCRv5 / PP-StructureV3) when available & not in cloud environment.
 *  - Cloud / Production (`tsbr-prod-ec2`, 1 GB RAM): bypasses local Python automatically and
 *    routes directly to connected Gemini Vision (native JPG/PNG/WEBP/PDF) -> OpenRouter Vision.
 *  - Strict input guardrails: JPG, PNG, WEBP, PDF only; max 8 MB decoded; zero shell interpolation.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { uuid } = require('../utils');
const aiProviders = require('./ai-providers');

const ROOT = path.join(__dirname, '..', '..');
const WORKER_SCRIPT = path.join(ROOT, 'tools', 'ocr', 'urdfw_ocr.py');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB decoded
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const ALLOWED_MODES = ['event', 'bulletin', 'directory', 'raw'];
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

const MAX_LOCAL_CONCURRENT = 2;
let activeLocalJobs = 0;
const localWaitQueue = [];

let cachedLocalStatus = null;
let cachedLocalAt = 0;
let localProbeInFlight = false;

function isCloudEnv() {
  return !!(
    process.env.DISABLE_LOCAL_OCR === '1' ||
    process.env.AWS_EXECUTION_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.AWS_APP_ID ||
    process.env.AMPLIFY_HOSTING ||
    process.env.NODE_ENV === 'production'
  );
}

function resolvePythonBinary() {
  const custom = (process.env.URDFW_OCR_PYTHON || '').trim();
  if (custom && fs.existsSync(custom)) return custom;

  const venvCandidates = process.platform === 'win32'
    ? [path.join(ROOT, '.venv-ocr', 'Scripts', 'python.exe')]
    : [path.join(ROOT, '.venv-ocr', 'bin', 'python3'), path.join(ROOT, '.venv-ocr', 'bin', 'python')];

  for (const cand of venvCandidates) {
    if (fs.existsSync(cand)) return cand;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function refreshLocalProbeAsync() {
  if (localProbeInFlight || isCloudEnv() || !fs.existsSync(WORKER_SCRIPT)) return;
  localProbeInFlight = true;
  const py = resolvePythonBinary();
  try {
    const child = spawn(py, [WORKER_SCRIPT, '--check'], {
      cwd: os.tmpdir(),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    let out = '';
    const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, 6000);
    child.stdout?.on('data', (d) => { out += d.toString(); });
    child.on('close', (code) => {
      clearTimeout(timer);
      localProbeInFlight = false;
      try {
        const parsed = JSON.parse(out.trim());
        cachedLocalStatus = {
          available: code === 0 && parsed?.installed === true,
          installed: parsed?.installed === true,
          version: parsed?.version || null,
          python: parsed?.python || null,
          pythonPath: py,
          reason: parsed?.installed ? 'Ready (local worker)' : (parsed?.reason || 'Local OCR worker not installed — using Cloud Vision'),
        };
      } catch {
        cachedLocalStatus = {
          available: false,
          installed: false,
          version: null,
          python: null,
          pythonPath: py,
          reason: 'Local OCR worker unavailable — using Cloud Vision',
        };
      }
      cachedLocalAt = Date.now();
    });
    child.on('error', () => {
      clearTimeout(timer);
      localProbeInFlight = false;
      cachedLocalStatus = { available: false, installed: false, version: null, python: null, pythonPath: py, reason: 'Python unavailable — using Cloud Vision' };
      cachedLocalAt = Date.now();
    });
  } catch {
    localProbeInFlight = false;
  }
}

function getLocalOcrStatus() {
  if (isCloudEnv()) {
    return { available: false, installed: false, version: null, reason: 'Cloud mode active — routing via Cloud Vision' };
  }
  if (!fs.existsSync(WORKER_SCRIPT)) {
    return { available: false, installed: false, version: null, reason: 'Local worker script missing — using Cloud Vision' };
  }
  if (cachedLocalStatus && (Date.now() - cachedLocalAt < 300_000)) {
    return cachedLocalStatus;
  }
  refreshLocalProbeAsync();
  return cachedLocalStatus || { available: false, installed: false, version: null, reason: 'Probing local OCR runtime — Cloud Vision ready' };
}

function getOcrStatus(db) {
  const local = getLocalOcrStatus();
  const gCfg = aiProviders.resolveProviderConfig(db, 'gemini', { preferByok: false });
  const orCfg = aiProviders.resolveProviderConfig(db, 'openrouter', { preferByok: false });
  const cloudReady = !!(gCfg.enabled || orCfg.enabled);
  return {
    ok: true,
    ready: !!(local.available || cloudReady),
    preferredEngine: local.available ? 'local-ocr' : (gCfg.enabled ? 'cloud-vision' : (orCfg.enabled ? 'cloud-vision-fallback' : 'unavailable')),
    localWorker: local,
    cloudVision: {
      gemini: !!gCfg.enabled,
      openrouter: !!orCfg.enabled,
      model: gCfg.model || 'gemini-3.5-flash-lite',
    },
    modes: ALLOWED_MODES,
    limits: {
      maxBytes: MAX_UPLOAD_BYTES,
      maxMb: 8,
      allowedMimeTypes: ALLOWED_MIME_TYPES,
    },
  };
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const DFW_CANONICAL_CITIES = [
  'Dallas', 'Fort Worth', 'Arlington', 'Plano', 'Frisco', 'Irving', 'Garland',
  'Grand Prairie', 'McKinney', 'Richardson', 'Carrollton', 'Denton', 'Lewisville',
  'Allen', 'Flower Mound', 'Mansfield', 'Euless', 'Bedford', 'Grapevine', 'Cedar Hill',
  'Mesquite', 'Duncanville', 'DeSoto', 'Keller', 'Southlake', 'Colleyville', 'Hurst',
];

function normalizeDfwCity(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Dallas';
  const low = s.toLowerCase().replace(/,\s*(tx|texas)\b.*$/i, '').replace(/\./g, '').trim();
  if (/^ft\s+worth$/.test(low)) return 'Fort Worth';
  if (/^grand\s+prarie$/.test(low)) return 'Grand Prairie';
  if (/^(dfw|dallas[\s-]*fort\s*worth)$/.test(low)) return 'Dallas-Fort Worth';
  const exact = DFW_CANONICAL_CITIES.find((c) => c.toLowerCase() === low);
  if (exact) return exact;
  const contained = DFW_CANONICAL_CITIES.find((c) => low.includes(c.toLowerCase()));
  return contained || s.slice(0, 60);
}

function detectMagicMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'image/png';
  // WEBP: RIFF....WEBP
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  // PDF: %PDF-
  if (buf.length >= 5 && buf.slice(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  return null;
}

function validateUpload({ filename = 'document.png', mimeType = '', dataBase64 = '' } = {}) {
  const rawName = String(filename || 'document.png').trim();
  if (!rawName || rawName.includes('..') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('\0')) {
    throw httpError(400, 'Invalid filename');
  }
  const safeFilename = rawName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'document.png';

  let rawData = String(dataBase64 || '').trim();
  let declaredMime = String(mimeType || '').trim().toLowerCase();

  const dataUrlMatch = rawData.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    if (!declaredMime) declaredMime = dataUrlMatch[1].trim().toLowerCase();
    rawData = dataUrlMatch[2].trim();
  }

  if (declaredMime && !ALLOWED_MIME_TYPES.includes(declaredMime)) {
    throw httpError(400, `Unsupported file type "${declaredMime}". Allowed: JPG, PNG, WEBP, PDF.`);
  }

  if (!rawData) {
    throw httpError(400, 'File payload (dataBase64) is required');
  }

  if (rawData.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 128) {
    throw httpError(400, 'File exceeds 8 MB maximum size');
  }

  const buffer = Buffer.from(rawData.replace(/\s+/g, ''), 'base64');
  if (!buffer.length) {
    throw httpError(400, 'Invalid base64 file payload');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw httpError(400, 'File exceeds 8 MB maximum size');
  }

  // Magic-byte verification blocks spoofed MIME headers (e.g. HTML/SVG/JS disguised as .png)
  const magicMime = detectMagicMime(buffer);
  if (!magicMime || !ALLOWED_MIME_TYPES.includes(magicMime)) {
    throw httpError(400, 'File binary signature does not match a valid JPG, PNG, WEBP, or PDF document.');
  }

  return { buffer, safeFilename, mimeType: magicMime };
}

function acquireLocalSlot() {
  if (activeLocalJobs < MAX_LOCAL_CONCURRENT) {
    activeLocalJobs += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => localWaitQueue.push(resolve));
}

function releaseLocalSlot() {
  activeLocalJobs = Math.max(0, activeLocalJobs - 1);
  if (localWaitQueue.length > 0) {
    activeLocalJobs += 1;
    const next = localWaitQueue.shift();
    next();
  }
}

async function runLocalWorker({ buffer, mimeType, mode, language }) {
  const ext = mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/webp' ? '.webp' : '.png';
  const tmpPath = path.join(os.tmpdir(), `urdfw-ocr-${crypto.randomBytes(8).toString('hex')}${ext}`);
  const py = resolvePythonBinary();

  await acquireLocalSlot();
  try {
    fs.writeFileSync(tmpPath, buffer);
    return await new Promise((resolve, reject) => {
      const child = spawn(py, [WORKER_SCRIPT, '--input', tmpPath, '--mode', mode, '--lang', language || 'en'], {
        cwd: os.tmpdir(),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false,
      });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { child.kill(); } catch { /* ignore */ }
        reject(new Error('Local OCR worker timed out after 60s'));
      }, 60000);

      child.stdout?.on('data', (d) => { stdout += d.toString(); });
      child.stderr?.on('data', (d) => { stderr += d.toString(); });
      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const idx = stdout.lastIndexOf('{');
          const parsed = JSON.parse(idx >= 0 ? stdout.slice(idx) : stdout);
          if (code === 0 && parsed?.ok) return resolve(parsed);
          return reject(new Error(parsed?.error || stderr.trim().slice(0, 220) || `Local OCR exited ${code}`));
        } catch {
          reject(new Error(stderr.trim().slice(0, 220) || `Local OCR returned non-JSON (exit ${code})`));
        }
      });
    });
  } finally {
    releaseLocalSlot();
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* ignore */ }
  }
}

function parseJsonLoose(raw) {
  const s = String(raw || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return JSON.parse(candidate);
}

function buildModePrompt(mode, language = 'en') {
  const langHint = String(language || 'en').toLowerCase().startsWith('es')
    ? 'The document may be in Spanish or bilingual English/Spanish. Preserve Spanish names/titles accurately.'
    : 'The document may be in English or bilingual English/Spanish.';

  if (mode === 'event') {
    return [
      'You are Upper Room DFW Smart Document Scanner for Dallas-Fort Worth churches.',
      langHint,
      'Transcribe all visible text accurately and extract structured church event details.',
      'Return STRICT valid JSON only (no markdown fences):',
      '{"rawText":"full transcription","markdown":"clean markdown summary","confidence":0.95,"structured":{"title":"Event title","churchName":"Host church name","area":"DFW city e.g. Dallas, Arlington, Plano","eventDate":"YYYY-MM-DD or empty string if unspecified","times":"e.g. Sunday 10:00 AM or 7:00 PM","address":"street address if shown","description":"concise 1-2 sentence event description"}}',
    ].join('\n');
  }
  if (mode === 'bulletin') {
    return [
      'You are Upper Room DFW Smart Document Scanner for Dallas-Fort Worth churches.',
      langHint,
      'Convert this church bulletin, sermon handout, or ministry document into clean structured Markdown ready for AI Studio (Infographics, Audio Overviews, or Blog Guides).',
      'Return STRICT valid JSON only (no markdown fences):',
      '{"rawText":"full transcription","markdown":"structured markdown with headings and bullet points","confidence":0.95,"structured":{"title":"Bulletin or sermon title","churchName":"Church name if shown","speaker":"Pastor or speaker if shown","keyPoints":["point 1","point 2","point 3"],"announcements":["announcement 1"],"suggestedTopic":"suggested AI Studio topic"}}',
    ].join('\n');
  }
  if (mode === 'directory') {
    return [
      'You are Upper Room DFW Smart Document Scanner extracting church listings from a printed directory, church sign, or 501(c)(3) verification document.',
      langHint,
      'Extract every church entry shown (1 or more). Do NOT invent facts not visible in the document.',
      'Return STRICT valid JSON only (no markdown fences):',
      '{"rawText":"full transcription","markdown":"markdown table or summary of churches found","confidence":0.94,"structured":{"documentType":"verification-letter|directory-sheet|church-sign|other","churches":[{"name":"Church Name","area":"DFW City","category":"Church","denomination":"","address":"","phone":"","website":"","times":""}]}}',
    ].join('\n');
  }
  return [
    'You are Upper Room DFW Smart Document Scanner.',
    langHint,
    'Transcribe all text and structure cleanly into Markdown.',
    'Return STRICT valid JSON only (no markdown fences):',
    '{"rawText":"full transcription","markdown":"clean markdown","confidence":0.95,"structured":{"summary":"1-2 sentence summary"}}',
  ].join('\n');
}

function normalizeStructured(mode, parsed = {}, fallbackText = '') {
  const rawText = String(parsed.rawText || fallbackText || '').trim();
  const markdown = String(parsed.markdown || rawText || '').trim();
  const s = (parsed && typeof parsed.structured === 'object' && parsed.structured) ? parsed.structured : {};
  const conf = Number.isFinite(Number(parsed.confidence)) ? Math.max(0, Math.min(1, Number(parsed.confidence))) : 0.9;

  if (mode === 'event') {
    const firstLine = rawText.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || 'DFW Community Worship Gathering';
    return {
      rawText,
      markdown,
      confidence: conf,
      structured: {
        title: String(s.title || firstLine).slice(0, 140),
        churchName: String(s.churchName || 'Upper Room DFW Partner Church').slice(0, 120),
        area: normalizeDfwCity(s.area || 'Dallas'),
        eventDate: /^\d{4}-\d{2}-\d{2}$/.test(String(s.eventDate || '').trim())
          ? String(s.eventDate).trim()
          : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        times: String(s.times || '10:00 AM').slice(0, 80),
        address: String(s.address || '').slice(0, 180),
        description: String(s.description || rawText.slice(0, 260) || 'Scanned church event from Upper Room DFW Smart Document Scanner.').slice(0, 420),
      },
    };
  }
  if (mode === 'bulletin') {
    return {
      rawText,
      markdown,
      confidence: conf,
      structured: {
        title: String(s.title || 'Church Bulletin & Sermon Notes').slice(0, 140),
        churchName: String(s.churchName || '').slice(0, 120),
        speaker: String(s.speaker || '').slice(0, 100),
        keyPoints: Array.isArray(s.keyPoints) ? s.keyPoints.slice(0, 8).map(String) : [],
        announcements: Array.isArray(s.announcements) ? s.announcements.slice(0, 8).map(String) : [],
        suggestedTopic: String(s.suggestedTopic || s.title || 'Sunday Worship & Ministry Highlights').slice(0, 140),
      },
    };
  }
  if (mode === 'directory') {
    const churches = Array.isArray(s.churches) ? s.churches : [];
    return {
      rawText,
      markdown,
      confidence: conf,
      structured: {
        documentType: String(s.documentType || 'directory-sheet').slice(0, 60),
        churches: churches
          .filter((c) => c && String(c.name || '').trim())
          .slice(0, 50)
          .map((c) => ({
            name: String(c.name || '').trim().slice(0, 120),
            area: normalizeDfwCity(c.area || 'Dallas'),
            category: String(c.category || 'Church').trim().slice(0, 60),
            denomination: String(c.denomination || '').trim().slice(0, 60),
            address: String(c.address || '').trim().slice(0, 180),
            phone: String(c.phone || '').trim().slice(0, 40),
            website: String(c.website || '').trim().slice(0, 180),
            times: String(c.times || '').trim().slice(0, 120),
          })),
      },
    };
  }
  return {
    rawText,
    markdown,
    confidence: conf,
    structured: {
      summary: String(s.summary || rawText.slice(0, 260)),
    },
  };
}

async function callGeminiVision(apiKey, model, { buffer, mimeType, mode, language }) {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = buildModePrompt(mode, language);
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: buffer.toString('base64') } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
    },
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Cloud Vision (${model}) HTTP ${res.status}: ${json?.error?.message || 'Request failed'}`);
    }
    const text = (json?.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    if (!text) throw new Error(`Cloud Vision (${model}) returned empty output`);
    let parsed = {};
    try { parsed = parseJsonLoose(text); } catch { parsed = { rawText: text, markdown: text }; }
    return { parsed, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouterVision(apiKey, model, { buffer, mimeType, mode, language }) {
  if (mimeType === 'application/pdf') {
    throw new Error('OpenRouter vision fallback supports images (JPG/PNG/WEBP); use Gemini Vision or Local OCR for PDFs.');
  }
  const prompt = buildModePrompt(mode, language);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'https://upperroomdfw.com',
        'X-Title': 'Upper Room DFW Smart Document Scanner',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.15,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${buffer.toString('base64')}` } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`OpenRouter Vision (${model}) HTTP ${res.status}: ${json?.error?.message || 'Request failed'}`);
    }
    const text = String(json?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('OpenRouter Vision returned empty output');
    let parsed = {};
    try { parsed = parseJsonLoose(text); } catch { parsed = { rawText: text, markdown: text }; }
    return { parsed, model };
  } finally {
    clearTimeout(timer);
  }
}

function saveScan(db, { ownerEmail, clientId = null, filename, mimeType, mode, engine, model, rawText, markdown, structured, confidence, contentHash = '' }) {
  const id = uuid();
  const now = new Date().toISOString();
  try {
    db.prepare(
      'INSERT INTO ocr_scans (id, owner_email, client_id, filename, mime_type, mode, engine, model, raw_text, markdown, structured_json, confidence, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      String(ownerEmail || 'admin'),
      clientId || null,
      String(filename || 'document'),
      String(mimeType || 'image/png'),
      String(mode || 'event'),
      String(engine || 'cloud-vision'),
      String(model || ''),
      String(rawText || '').slice(0, 60000),
      String(markdown || '').slice(0, 60000),
      JSON.stringify(structured || {}),
      Number(confidence) || 0.9,
      String(contentHash || ''),
      now
    );
  } catch (err) {
    console.warn('[ocr] saveScan skipped:', err.message);
  }
  return { id, createdAt: now };
}

function findCachedScan(db, ownerEmail, contentHash) {
  if (!db || !contentHash) return null;
  try {
    const r = db.prepare(
      'SELECT id, owner_email AS ownerEmail, client_id AS clientId, filename, mime_type AS mimeType, mode, engine, model, raw_text AS rawText, markdown, structured_json AS structuredJson, confidence, created_at AS createdAt FROM ocr_scans WHERE owner_email = ? AND content_hash = ? ORDER BY created_at DESC LIMIT 1'
    ).get(String(ownerEmail || 'admin'), String(contentHash));
    if (!r) return null;
    let structured = {};
    try { structured = JSON.parse(r.structuredJson || '{}'); } catch { /* ignore */ }
    return {
      ok: true,
      id: r.id,
      createdAt: r.createdAt,
      filename: r.filename,
      mimeType: r.mimeType,
      mode: r.mode,
      engine: r.engine,
      model: r.model,
      fallbackUsed: false,
      cached: true,
      confidence: r.confidence,
      rawText: r.rawText,
      markdown: r.markdown,
      structured,
    };
  } catch {
    return null;
  }
}

function getScanById(db, id, { ownerEmail = null, isAdmin = false } = {}) {
  const r = isAdmin
    ? db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, filename, mime_type AS mimeType, mode, engine, model, raw_text AS rawText, markdown, structured_json AS structuredJson, confidence, created_at AS createdAt FROM ocr_scans WHERE id = ?').get(id)
    : db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, filename, mime_type AS mimeType, mode, engine, model, raw_text AS rawText, markdown, structured_json AS structuredJson, confidence, created_at AS createdAt FROM ocr_scans WHERE id = ? AND owner_email = ?').get(id, ownerEmail);
  if (!r) return null;
  let structured = {};
  try { structured = JSON.parse(r.structuredJson || '{}'); } catch { /* ignore */ }
  return {
    id: r.id,
    ownerEmail: r.ownerEmail,
    clientId: r.clientId,
    filename: r.filename,
    mimeType: r.mimeType,
    mode: r.mode,
    engine: r.engine,
    model: r.model,
    rawText: r.rawText,
    markdown: r.markdown,
    structured,
    confidence: r.confidence,
    createdAt: r.createdAt,
  };
}

function listScans(db, { ownerEmail = null, isAdmin = false, limit = 20 } = {}) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const rows = isAdmin
    ? db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, filename, mime_type AS mimeType, mode, engine, model, raw_text AS rawText, markdown, structured_json AS structuredJson, confidence, created_at AS createdAt FROM ocr_scans ORDER BY created_at DESC LIMIT ?').all(lim)
    : db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, filename, mime_type AS mimeType, mode, engine, model, raw_text AS rawText, markdown, structured_json AS structuredJson, confidence, created_at AS createdAt FROM ocr_scans WHERE owner_email = ? ORDER BY created_at DESC LIMIT ?').all(ownerEmail, lim);

  return rows.map((r) => {
    let structured = {};
    try { structured = JSON.parse(r.structuredJson || '{}'); } catch { /* ignore */ }
    return {
      id: r.id,
      ownerEmail: r.ownerEmail,
      clientId: r.clientId,
      filename: r.filename,
      mimeType: r.mimeType,
      mode: r.mode,
      engine: r.engine,
      model: r.model,
      rawText: r.rawText,
      markdown: r.markdown,
      structured,
      confidence: r.confidence,
      createdAt: r.createdAt,
    };
  });
}

function deleteScan(db, id, { ownerEmail = null, isAdmin = false } = {}) {
  const res = isAdmin
    ? db.prepare('DELETE FROM ocr_scans WHERE id = ?').run(id)
    : db.prepare('DELETE FROM ocr_scans WHERE id = ? AND owner_email = ?').run(id, ownerEmail);
  return res.changes > 0;
}

async function scanDocument(db, {
  filename = 'document.png',
  mimeType = '',
  dataBase64 = '',
  mode = 'event',
  language = 'auto',
  preferEngine = 'auto',
  forceRescan = false,
  clientId = null,
  ownerEmail = 'admin',
} = {}) {
  const cleanMode = ALLOWED_MODES.includes(String(mode || '').toLowerCase())
    ? String(mode).toLowerCase()
    : 'event';
  const cleanLang = String(language || 'auto').slice(0, 12);
  const { buffer, safeFilename, mimeType: cleanMime } = validateUpload({ filename, mimeType, dataBase64 });

  const contentHash = crypto.createHash('sha256')
    .update(`${cleanMode}|${cleanLang}|`)
    .update(buffer)
    .digest('hex');

  if (!forceRescan) {
    const hit = findCachedScan(db, ownerEmail, contentHash);
    if (hit) return hit;
  }

  const localStatus = getLocalOcrStatus();
  const errors = [];
  let result = null;
  let engineUsed = '';
  let modelUsed = '';
  let fallbackUsed = false;

  // 1. Try local PaddleOCR worker first when available & requested/auto (never on cloud EC2)
  if (preferEngine !== 'cloud' && localStatus.available && !isCloudEnv()) {
    try {
      const localOut = await runLocalWorker({ buffer, mimeType: cleanMime, mode: cleanMode, language: cleanLang });
      engineUsed = 'local-ocr';
      modelUsed = localOut.pipeline || 'PP-OCRv5';
      let parsed = { rawText: localOut.text || '', markdown: localOut.markdown || localOut.text || '', confidence: localOut.confidence || 0.94 };

      // Enrich raw local OCR text into structured JSON for event/bulletin/directory modes
      if (cleanMode !== 'raw' && (localOut.text || '').trim().length > 5) {
        try {
          const structPrompt = `${buildModePrompt(cleanMode, cleanLang)}\n\nDocument OCR Text:\n${String(localOut.markdown || localOut.text).slice(0, 9000)}`;
          const llmOut = await aiProviders.generateTextSmart(db, structPrompt, {
            clientId,
            provider: 'gemini',
            maxOutputTokens: 1400,
            temperature: 0.15,
            timeoutMs: 20000,
          });
          const llmParsed = parseJsonLoose(llmOut.text);
          parsed = {
            ...llmParsed,
            rawText: localOut.text || llmParsed.rawText || '',
            markdown: localOut.markdown || llmParsed.markdown || localOut.text || '',
            confidence: localOut.confidence || llmParsed.confidence || 0.94,
          };
        } catch { /* fall back cleanly to deterministic normalization */ }
      }
      result = normalizeStructured(cleanMode, parsed, localOut.text || '');
    } catch (err) {
      errors.push(`local-ocr: ${err.message}`);
      fallbackUsed = true;
    }
  }

  // 2. Cloud Vision (Gemini Vision -> OpenRouter Vision failover)
  if (!result) {
    const gCfg = aiProviders.resolveProviderConfig(db, 'gemini', { clientId });
    const orCfg = aiProviders.resolveProviderConfig(db, 'openrouter', { clientId });

    if (gCfg.enabled) {
      const models = [gCfg.model || 'gemini-3.5-flash-lite'];
      if (!models.includes('gemini-3.5-flash-lite')) models.push('gemini-3.5-flash-lite');
      for (const m of models) {
        try {
          const out = await callGeminiVision(gCfg.apiKey, m, { buffer, mimeType: cleanMime, mode: cleanMode, language: cleanLang });
          engineUsed = 'cloud-vision';
          modelUsed = out.model;
          result = normalizeStructured(cleanMode, out.parsed, '');
          break;
        } catch (err) {
          errors.push(`gemini-vision/${m}: ${err.message}`);
        }
      }
    }

    if (!result && orCfg.enabled && cleanMime !== 'application/pdf') {
      try {
        const out = await callOpenRouterVision(orCfg.apiKey, orCfg.model || 'google/gemini-4-hydrogen', {
          buffer,
          mimeType: cleanMime,
          mode: cleanMode,
          language: cleanLang,
        });
        engineUsed = 'cloud-vision-fallback';
        modelUsed = out.model;
        fallbackUsed = true;
        result = normalizeStructured(cleanMode, out.parsed, '');
      } catch (err) {
        errors.push(`openrouter-vision: ${err.message}`);
      }
    }
  }

  if (!result) {
    throw httpError(502, `Smart Document Scanner could not process file (${errors.join(' | ') || 'no OCR/Vision engine configured'})`);
  }

  const saved = saveScan(db, {
    ownerEmail,
    clientId,
    filename: safeFilename,
    mimeType: cleanMime,
    mode: cleanMode,
    engine: engineUsed,
    model: modelUsed,
    rawText: result.rawText,
    markdown: result.markdown,
    structured: result.structured,
    confidence: result.confidence,
    contentHash,
  });

  return {
    ok: true,
    id: saved.id,
    createdAt: saved.createdAt,
    filename: safeFilename,
    mimeType: cleanMime,
    mode: cleanMode,
    engine: engineUsed,
    model: modelUsed,
    fallbackUsed,
    cached: false,
    confidence: result.confidence,
    rawText: result.rawText,
    markdown: result.markdown,
    structured: result.structured,
  };
}

function pruneOldScans(db, retentionDays = 90) {
  if (!db) return 0;
  const days = Math.max(7, Math.min(365, Number(retentionDays) || 90));
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  try {
    const res = db.prepare('DELETE FROM ocr_scans WHERE created_at < ?').run(cutoff);
    return res.changes || 0;
  } catch {
    return 0;
  }
}

module.exports = {
  MAX_UPLOAD_BYTES,
  ALLOWED_MIME_TYPES,
  ALLOWED_MODES,
  DFW_CANONICAL_CITIES,
  normalizeDfwCity,
  detectMagicMime,
  getOcrStatus,
  validateUpload,
  scanDocument,
  listScans,
  getScanById,
  deleteScan,
  pruneOldScans,
};
