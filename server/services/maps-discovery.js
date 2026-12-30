/**
 * Upper Room DFW — Church Discovery & Enrichment Engine
 *
 * Wraps the locally built native maps discovery binary (`tools/bin/urdfw-maps-scraper.exe`),
 * optional Docker fallback, and direct CSV/JSONL import into a safe, staged SQLite workflow:
 *  - Zero shell interpolation (always spawns with argument arrays)
 *  - Automatic deduplication against all live SQLite `listings` (slug, phone, website host, name+city)
 *  - Human-verified one-click Approve & Publish -> live SQLite `listings` + semantic search + `church.approved` webhook
 *  - Formula-injection-safe outreach CSV export
 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { uuid, uniqueSlug } = require('../utils');
const pineconeService = require('./pinecone');
const automation = require('./automation');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'server', 'data', 'discovery');
const NATIVE_BIN_WIN = path.join(ROOT, 'tools', 'bin', 'urdfw-maps-scraper.exe');
const NATIVE_BIN_UNIX = path.join(ROOT, 'tools', 'bin', 'urdfw-maps-scraper');

const DFW_CITIES = [
  'Dallas', 'Fort Worth', 'Arlington', 'Plano', 'Frisco', 'Irving', 'Garland',
  'Grand Prairie', 'McKinney', 'Richardson', 'Carrollton', 'Denton', 'Lewisville',
  'Allen', 'Flower Mound', 'Mansfield', 'Euless', 'Bedford', 'Grapevine', 'Cedar Hill',
  'Mesquite', 'Duncanville', 'DeSoto', 'Keller', 'Southlake', 'Colleyville', 'Hurst',
];

function resolveNativeBinary() {
  const envBin = (process.env.URDFW_MAPS_BINARY || '').trim();
  if (envBin && fs.existsSync(envBin)) return envBin;
  if (fs.existsSync(NATIVE_BIN_WIN)) return NATIVE_BIN_WIN;
  if (fs.existsSync(NATIVE_BIN_UNIX)) return NATIVE_BIN_UNIX;
  return null;
}

let cachedDockerReady = null;
function isDockerAvailable() {
  if (cachedDockerReady !== null) return cachedDockerReady;
  try {
    const r = spawnSync('docker', ['--version'], { encoding: 'utf8', timeout: 2500 });
    cachedDockerReady = r.status === 0;
  } catch {
    cachedDockerReady = false;
  }
  return cachedDockerReady;
}

function getRuntimeStatus(db) {
  const nativeBin = resolveNativeBinary();
  const dockerReady = isDockerAvailable();
  const totalJobs = db.prepare('SELECT COUNT(*) AS n FROM discovery_jobs').get()?.n || 0;
  const stagedCandidates = db.prepare("SELECT COUNT(*) AS n FROM discovery_candidates WHERE status = 'staged'").get()?.n || 0;
  const approvedCandidates = db.prepare("SELECT COUNT(*) AS n FROM discovery_candidates WHERE status = 'approved'").get()?.n || 0;
  return {
    ok: true,
    nativeBinary: !!nativeBin,
    nativeBinaryPath: nativeBin ? path.relative(ROOT, nativeBin).replace(/\\/g, '/') : null,
    dockerAvailable: dockerReady,
    importSupported: true,
    preferredMode: nativeBin ? 'native' : (dockerReady ? 'docker' : 'import'),
    totalJobs,
    stagedCandidates,
    approvedCandidates,
    dfwCities: DFW_CITIES,
  };
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72) || 'dfw-church';
}

function normPhone(p) {
  const digits = String(p || '').replace(/\D+/g, '');
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

function normHost(urlStr) {
  const s = String(urlStr || '').trim();
  if (!s) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function detectDfwCity(address, fallbackCity = 'Dallas') {
  const addr = String(address || '');
  for (const c of DFW_CITIES) {
    if (new RegExp(`\\b${c.replace(/\s+/g, '\\s+')}\\b`, 'i').test(addr)) return c;
  }
  return fallbackCity || 'Dallas';
}

function formatOpenHours(raw) {
  if (!raw) return 'Sundays — Check website for service times';
  if (typeof raw === 'string') return raw.slice(0, 180);
  if (typeof raw === 'object') {
    const sun = raw.Sunday || raw.sunday;
    if (Array.isArray(sun) && sun.length) return `Sunday: ${sun.join(', ')}`.slice(0, 180);
    const firstKey = Object.keys(raw)[0];
    if (firstKey) {
      const v = Array.isArray(raw[firstKey]) ? raw[firstKey].join(', ') : String(raw[firstKey]);
      return `${firstKey}: ${v}`.slice(0, 180);
    }
  }
  return 'Sundays — Check website for service times';
}

function extractFirstEmail(rec) {
  if (Array.isArray(rec.emails) && rec.emails.length) {
    return String(rec.emails[0] || '').trim().toLowerCase();
  }
  if (typeof rec.emails === 'string' && rec.emails.trim()) {
    return rec.emails.split(/[,;\s]+/).find((e) => e.includes('@'))?.trim().toLowerCase() || '';
  }
  if (typeof rec.email === 'string' && rec.email.includes('@')) {
    return rec.email.trim().toLowerCase();
  }
  return '';
}

function buildDedupeIndex(db) {
  const rows = db.prepare('SELECT id, slug, name, area, phone, website FROM listings').all();
  const bySlug = new Map();
  const byPhone = new Map();
  const byHost = new Map();
  const byNameArea = new Map();
  for (const r of rows) {
    if (r.slug) bySlug.set(r.slug.toLowerCase(), r.slug);
    const ph = normPhone(r.phone);
    if (ph.length >= 10) byPhone.set(ph, r.slug);
    const host = normHost(r.website);
    if (host && !/facebook\.com|instagram\.com|linktr\.ee/i.test(host)) byHost.set(host, r.slug);
    const na = `${String(r.name || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${String(r.area || '').toLowerCase()}`;
    if (na.length > 3) byNameArea.set(na, r.slug);
  }
  return { bySlug, byPhone, byHost, byNameArea };
}

function findDuplicateSlug(dedupe, cand) {
  if (cand.slug && dedupe.bySlug.has(cand.slug.toLowerCase())) return dedupe.bySlug.get(cand.slug.toLowerCase());
  const ph = normPhone(cand.phone);
  if (ph.length >= 10 && dedupe.byPhone.has(ph)) return dedupe.byPhone.get(ph);
  const host = normHost(cand.website);
  if (host && dedupe.byHost.has(host)) return dedupe.byHost.get(host);
  const na = `${String(cand.name || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${String(cand.area || '').toLowerCase()}`;
  if (dedupe.byNameArea.has(na)) return dedupe.byNameArea.get(na);
  return null;
}

function normalizeRecord(rec, defaultCity = 'Dallas') {
  const name = String(rec.title || rec.name || rec.church_name || '').trim();
  if (!name) return null;
  const address = String(rec.address || rec.complete_address?.street || '').trim();
  const area = String(rec.area || rec.city || rec.complete_address?.city || detectDfwCity(address, defaultCity)).trim();
  const websiteRaw = String(rec.web_site || rec.website || '').trim();
  const website = websiteRaw && /^https?:\/\//i.test(websiteRaw) ? websiteRaw : (websiteRaw ? `https://${websiteRaw}` : '');
  const phone = String(rec.phone || '').trim().slice(0, 40);
  const email = extractFirstEmail(rec);
  const category = String(rec.category || (Array.isArray(rec.categories) ? rec.categories[0] : '') || 'Church').trim().slice(0, 80);
  const times = formatOpenHours(rec.open_hours || rec.times);
  const rating = Number(rec.review_rating ?? rec.rating ?? 0) || 0;
  const reviewCount = parseInt(rec.review_count ?? rec.reviews ?? 0, 10) || 0;
  const lat = Number(rec.latitude ?? rec.lat ?? 0) || null;
  const lng = Number(rec.longitude ?? rec.long ?? rec.lng ?? 0) || null;
  const image = String(rec.thumbnail || (Array.isArray(rec.images) ? rec.images[0]?.image : '') || 'images/10.jpg').slice(0, 300);

  return {
    name: name.slice(0, 140),
    slug: slugify(name),
    area: area.slice(0, 80),
    category,
    denomination: category,
    address: address.slice(0, 240),
    phone,
    email,
    website: website.slice(0, 260),
    times,
    rating,
    reviewCount,
    lat,
    lng,
    image,
    raw: rec,
  };
}

function parseCsvSimple(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const parseLine = (line) => {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') inQ = !inQ;
      else if (ch === ',' && !inQ) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.trim().toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const vals = parseLine(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (vals[idx] || '').trim(); });
    rows.push(obj);
  }
  return rows;
}

function parsePayloadRecords(input) {
  if (Array.isArray(input)) return input;
  const text = String(input || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    const arr = JSON.parse(text);
    return Array.isArray(arr) ? arr : [];
  }
  // JSONL (one JSON object per line)
  if (text.startsWith('{')) {
    const rows = [];
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try { rows.push(JSON.parse(t)); } catch { /* ignore malformed line */ }
    }
    if (rows.length) return rows;
  }
  return parseCsvSimple(text);
}

function stageRecordsForJob(db, jobId, rawRecords, defaultCity = 'Dallas') {
  const dedupe = buildDedupeIndex(db);
  const seenInBatch = new Set();
  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO discovery_candidates
      (id, job_id, name, slug, area, category, denomination, address, phone, email, website, times, rating, review_count, lat, lng, image, duplicate_of, status, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let foundCount = 0;
  let newCount = 0;
  let dupCount = 0;

  for (const raw of rawRecords) {
    const norm = normalizeRecord(raw, defaultCity);
    if (!norm) continue;
    const batchKey = `${norm.slug}|${norm.area.toLowerCase()}`;
    if (seenInBatch.has(batchKey)) continue;
    seenInBatch.add(batchKey);

    const dupOf = findDuplicateSlug(dedupe, norm);
    const id = uuid();
    insert.run(
      id, jobId, norm.name, norm.slug, norm.area, norm.category, norm.denomination,
      norm.address, norm.phone, norm.email, norm.website, norm.times,
      norm.rating, norm.reviewCount, norm.lat, norm.lng, norm.image,
      dupOf || null, dupOf ? 'duplicate' : 'staged', JSON.stringify(norm.raw || {}), now
    );
    foundCount += 1;
    if (dupOf) dupCount += 1;
    else newCount += 1;
  }

  db.prepare(`
    UPDATE discovery_jobs
    SET status = 'completed', found_count = ?, new_count = ?, duplicate_count = ?, completed_at = ?
    WHERE id = ?
  `).run(foundCount, newCount, dupCount, now, jobId);

  return { foundCount, newCount, duplicateCount: dupCount };
}

function importDiscoveryData(db, { query = 'Manual DFW Church Import', city = 'Dallas', records, rawText, createdBy = 'admin' } = {}) {
  const parsed = records ? parsePayloadRecords(records) : parsePayloadRecords(rawText);
  if (!parsed.length) {
    const err = new Error('No valid church records found in CSV, JSONL, or JSON payload');
    err.status = 400;
    throw err;
  }
  const jobId = uuid();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO discovery_jobs (id, query, city, mode, status, extract_emails, depth, max_results, created_by, created_at)
    VALUES (?, ?, ?, 'import', 'running', 0, 1, ?, ?, ?)
  `).run(jobId, String(query).slice(0, 160), String(city).slice(0, 80), parsed.length, createdBy, now);

  const counts = stageRecordsForJob(db, jobId, parsed, city);
  return {
    ok: true,
    job: getJobDetail(db, jobId),
    ...counts,
  };
}

function startDiscoveryJob(db, {
  query = '',
  city = 'Dallas',
  depth = 1,
  maxResults = 20,
  extractEmails = false,
  fastMode = true,
  createdBy = 'admin',
} = {}) {
  const cleanQuery = String(query || `churches in ${city}, TX`).trim().slice(0, 180);
  if (!cleanQuery) {
    const err = new Error('Discovery query is required');
    err.status = 400;
    throw err;
  }
  const cleanDepth = Math.min(3, Math.max(1, parseInt(depth, 10) || 1));
  const cleanMax = Math.min(100, Math.max(5, parseInt(maxResults, 10) || 20));
  const nativeBin = resolveNativeBinary();
  const mode = nativeBin ? 'native' : (isDockerAvailable() ? 'docker' : null);
  if (!mode) {
    const err = new Error('Neither native discovery binary nor Docker is available. Use POST /api/discovery/import to import CSV/JSONL exports.');
    err.status = 503;
    throw err;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const jobId = uuid();
  const jobDir = path.join(DATA_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });
  const queriesPath = path.join(jobDir, 'queries.txt');
  const resultsPath = path.join(jobDir, 'results.jsonl');
  fs.writeFileSync(queriesPath, cleanQuery + '\n', 'utf8');

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO discovery_jobs (id, query, city, mode, status, extract_emails, depth, max_results, output_path, created_by, created_at)
    VALUES (?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?)
  `).run(jobId, cleanQuery, String(city).slice(0, 80), mode, extractEmails ? 1 : 0, cleanDepth, cleanMax, resultsPath, createdBy, now);

  // Spawn asynchronously with strict argument arrays (zero shell interpolation)
  let child;
  if (mode === 'native') {
    const args = [
      '-input', queriesPath,
      '-results', resultsPath,
      '-json',
      '-depth', String(cleanDepth),
      '-lang', 'en',
      '-c', '2',
      '-exit-on-inactivity', '45s',
    ];
    if (fastMode) args.push('-fast-mode');
    if (extractEmails) args.push('-email');
    child = spawn(nativeBin, args, { cwd: jobDir, windowsHide: true });
  } else {
    const args = [
      'run', '--rm',
      '-v', `${jobDir}:/data`,
      'gosom/google-maps-scraper',
      '-input', '/data/queries.txt',
      '-results', '/data/results.jsonl',
      '-json',
      '-depth', String(cleanDepth),
      '-lang', 'en',
      '-exit-on-inactivity', '45s',
    ];
    if (fastMode) args.push('-fast-mode');
    if (extractEmails) args.push('-email');
    child = spawn('docker', args, { cwd: jobDir, windowsHide: true });
  }

  let stderrBuf = '';
  child.stderr?.on('data', (d) => { stderrBuf = (stderrBuf + d.toString()).slice(-800); });

  // Safety timeout (3 minutes max for local Admin job)
  const hardTimeout = setTimeout(() => {
    try { child.kill(); } catch { /* ignore */ }
  }, 180000);

  child.on('close', (code) => {
    clearTimeout(hardTimeout);
    try {
      if (fs.existsSync(resultsPath)) {
        const raw = fs.readFileSync(resultsPath, 'utf8');
        const records = parsePayloadRecords(raw).slice(0, cleanMax);
        if (records.length > 0) {
          stageRecordsForJob(db, jobId, records, city);
          return;
        }
      }
      db.prepare("UPDATE discovery_jobs SET status = ?, error = ?, completed_at = ? WHERE id = ?")
        .run(code === 0 ? 'completed' : 'failed', code === 0 ? 'No matching results returned' : (stderrBuf.trim() || `Exited with code ${code}`), new Date().toISOString(), jobId);
    } catch (err) {
      db.prepare("UPDATE discovery_jobs SET status = 'failed', error = ?, completed_at = ? WHERE id = ?")
        .run(err.message, new Date().toISOString(), jobId);
    }
  });

  child.on('error', (err) => {
    clearTimeout(hardTimeout);
    db.prepare("UPDATE discovery_jobs SET status = 'failed', error = ?, completed_at = ? WHERE id = ?")
      .run(err.message, new Date().toISOString(), jobId);
  });

  return {
    ok: true,
    job: db.prepare('SELECT * FROM discovery_jobs WHERE id = ?').get(jobId),
  };
}

function listJobs(db, limit = 20) {
  return db.prepare(`
    SELECT id, query, city, mode, status, extract_emails AS extractEmails, depth, max_results AS maxResults,
           found_count AS foundCount, new_count AS newCount, duplicate_count AS duplicateCount,
           error, created_by AS createdBy, created_at AS createdAt, completed_at AS completedAt
    FROM discovery_jobs
    ORDER BY created_at DESC
    LIMIT ?
  `).all(Math.min(50, Math.max(1, Number(limit) || 20)));
}

function getJobDetail(db, jobId) {
  const job = db.prepare(`
    SELECT id, query, city, mode, status, extract_emails AS extractEmails, depth, max_results AS maxResults,
           found_count AS foundCount, new_count AS newCount, duplicate_count AS duplicateCount,
           error, created_by AS createdBy, created_at AS createdAt, completed_at AS completedAt
    FROM discovery_jobs WHERE id = ?
  `).get(jobId);
  if (!job) return null;
  const candidates = db.prepare(`
    SELECT id, job_id AS jobId, name, slug, area, category, denomination, address, phone, email,
           website, times, rating, review_count AS reviewCount, lat, lng, image,
           duplicate_of AS duplicateOf, status, created_at AS createdAt
    FROM discovery_candidates WHERE job_id = ? ORDER BY status ASC, rating DESC, name ASC
  `).all(jobId);
  return { ...job, candidates };
}

function approveCandidate(db, candidateId) {
  const c = db.prepare('SELECT * FROM discovery_candidates WHERE id = ?').get(candidateId);
  if (!c) {
    const err = new Error('Discovery candidate not found');
    err.status = 404;
    throw err;
  }
  const slug = uniqueSlug(db, c.name);
  const listingId = uuid();
  const now = new Date().toISOString();
  const description = `${c.name} is a verified ${c.category || 'church'} community serving ${c.area || 'Dallas–Fort Worth'}, TX.` +
    (c.address ? ` Located at ${c.address}.` : '') +
    (c.times ? ` Service hours: ${c.times}.` : '');

  db.prepare(`
    INSERT INTO listings (id, slug, name, area, category, denomination, description, phone, email, website, address, times, lat, lng, image, status, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', 'discovery', ?)
  `).run(
    listingId, slug, c.name, c.area || 'Dallas', c.category || 'Church', c.denomination || c.category || 'Church',
    description, c.phone || '', c.email || '', c.website || '', c.address || '', c.times || '',
    c.lat || null, c.lng || null, c.image || 'images/10.jpg', now
  );

  db.prepare("UPDATE discovery_candidates SET status = 'approved' WHERE id = ?").run(candidateId);

  const createdListing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId);
  pineconeService.upsertChurch?.(createdListing).catch(() => {});
  automation.emitAutomationEvent(db, 'church.approved', {
    id: listingId,
    slug,
    name: c.name,
    area: c.area,
    source: 'discovery-engine',
  }).catch(() => {});

  return {
    ok: true,
    candidateId,
    listing: {
      id: listingId,
      slug,
      name: c.name,
      area: c.area,
      status: 'live',
    },
  };
}

function dismissCandidate(db, candidateId) {
  const res = db.prepare('DELETE FROM discovery_candidates WHERE id = ?').run(candidateId);
  return res.changes > 0;
}

function deleteJob(db, jobId) {
  db.prepare('DELETE FROM discovery_candidates WHERE job_id = ?').run(jobId);
  const res = db.prepare('DELETE FROM discovery_jobs WHERE id = ?').run(jobId);
  const jobDir = path.join(DATA_DIR, String(jobId).replace(/[^a-zA-Z0-9_-]/g, ''));
  try {
    if (fs.existsSync(jobDir)) fs.rmSync(jobDir, { recursive: true, force: true });
  } catch { /* ignore */ }
  return res.changes > 0;
}

function csvCell(val) {
  let s = String(val == null ? '' : val);
  // Prevent CSV spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

function exportJobCsv(db, jobId) {
  const detail = getJobDetail(db, jobId);
  if (!detail) return null;
  const header = ['Name', 'Area', 'Category', 'Address', 'Phone', 'Email', 'Website', 'Hours', 'Rating', 'Reviews', 'Status', 'DuplicateOf'];
  const lines = [header.map(csvCell).join(',')];
  for (const c of detail.candidates) {
    lines.push([
      c.name, c.area, c.category, c.address, c.phone, c.email, c.website,
      c.times, c.rating, c.reviewCount, c.status, c.duplicateOf || '',
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}

module.exports = {
  DFW_CITIES,
  getRuntimeStatus,
  startDiscoveryJob,
  importDiscoveryData,
  listJobs,
  getJobDetail,
  approveCandidate,
  dismissCandidate,
  deleteJob,
  exportJobCsv,
};
