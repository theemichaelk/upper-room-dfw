/**
 * Pinecone Serverless Semantic Search & Knowledge Service
 *
 * Uses Pinecone integrated inference (e.g. llama-text-embed-v2 + bge-reranker-v2-m3)
 * over three canonical namespaces inside a single index (`upper-room-dfw`):
 *   - churches : verified church & ministry listings
 *   - blog     : published editorial articles
 *   - docs     : project .md runbooks & specs
 *
 * Gracefully falls back to a built-in TF-IDF cosine-similarity engine whenever
 * PINECONE_API_KEY is unset or Pinecone is unreachable, so every endpoint works
 * locally and in offline dev without errors.
 */
const fs = require('fs');
const path = require('path');
const { listingToApi } = require('../utils');
const { synthesizeDirectoryAnswer } = require('./gemini');

const ROOT = path.join(__dirname, '..', '..');
const PINECONE_API_VERSION = '2025-04';
const CONTROL_PLANE = 'https://api.pinecone.io';
const UPSERT_BATCH_SIZE = 96; // Pinecone integrated text record batch limit

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'at', 'for', 'to', 'on', 'with',
  'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'that',
  'this', 'as', 'we', 'our', 'you', 'your', 'they', 'their', 'can', 'will',
  'has', 'have', 'had', 'not', 'but', 'if', 'into', 'about', 'over', 'more',
  'near', 'me', 'tx', 'texas', 'html', 'http', 'https', 'www', 'com',
]);

let cachedHost = null;
let cachedHostIndex = null;
let cachedHostAt = 0;
const HOST_TTL_MS = 10 * 60 * 1000;

function getConfig() {
  return {
    apiKey: (process.env.PINECONE_API_KEY || '').trim(),
    indexName: (process.env.PINECONE_INDEX || 'upper-room-dfw').trim(),
    embedModel: (process.env.PINECONE_EMBED_MODEL || 'llama-text-embed-v2').trim(),
    rerankModel: (process.env.PINECONE_RERANK_MODEL || 'bge-reranker-v2-m3').trim(),
    cloud: (process.env.PINECONE_CLOUD || 'aws').trim(),
    region: (process.env.PINECONE_REGION || 'us-east-1').trim(),
    namespaces: {
      churches: (process.env.PINECONE_NAMESPACE_CHURCHES || 'churches').trim(),
      blog: (process.env.PINECONE_NAMESPACE_BLOG || 'blog').trim(),
      docs: (process.env.PINECONE_NAMESPACE_DOCS || 'docs').trim(),
      playbooks: (process.env.PINECONE_NAMESPACE_PLAYBOOKS || 'playbooks').trim(),
    },
  };
}

function isPineconeEnabled() {
  return !!getConfig().apiKey;
}

function pcHeaders(extra = {}) {
  return {
    'Api-Key': getConfig().apiKey,
    'X-Pinecone-API-Version': PINECONE_API_VERSION,
    ...extra,
  };
}

async function pcFetch(url, opts = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: pcHeaders(opts.headers || {}),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!res.ok) {
      const msg = json?.error?.message || json?.message || text || `Pinecone HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function getIndexHost(forceRefresh = false) {
  const cfg = getConfig();
  if (!cfg.apiKey) return null;
  if (
    !forceRefresh &&
    cachedHost &&
    cachedHostIndex === cfg.indexName &&
    Date.now() - cachedHostAt < HOST_TTL_MS
  ) {
    return cachedHost;
  }
  const info = await pcFetch(`${CONTROL_PLANE}/indexes/${encodeURIComponent(cfg.indexName)}`);
  if (!info?.host) throw new Error(`Pinecone index "${cfg.indexName}" has no host`);
  cachedHost = info.host.replace(/^https?:\/\//, '');
  cachedHostIndex = cfg.indexName;
  cachedHostAt = Date.now();
  return cachedHost;
}

async function ensureIndex() {
  const cfg = getConfig();
  if (!cfg.apiKey) return { ok: false, reason: 'not-configured' };
  try {
    const host = await getIndexHost(true);
    return { ok: true, created: false, indexName: cfg.indexName, host };
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  const created = await pcFetch(`${CONTROL_PLANE}/indexes/create-for-model`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: cfg.indexName,
      cloud: cfg.cloud,
      region: cfg.region,
      embed: {
        model: cfg.embedModel,
        field_map: { text: 'chunk_text' },
      },
      deletion_protection: 'disabled',
    }),
  }, 30000);

  // Poll briefly until index is ready
  let host = created?.host ? created.host.replace(/^https?:\/\//, '') : null;
  for (let i = 0; i < 15; i++) {
    try {
      const info = await pcFetch(`${CONTROL_PLANE}/indexes/${encodeURIComponent(cfg.indexName)}`);
      if (info?.host) host = info.host.replace(/^https?:\/\//, '');
      if (info?.status?.ready) break;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 2000));
  }

  if (host) {
    cachedHost = host;
    cachedHostIndex = cfg.indexName;
    cachedHostAt = Date.now();
  }
  return { ok: true, created: true, indexName: cfg.indexName, host };
}

/* ─── RECORD BUILDERS ─── */

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildChurchRecord(listing) {
  const tags = Array.isArray(listing.tags) ? listing.tags : [];
  const textParts = [
    listing.name,
    listing.area ? `${listing.area}, TX (Dallas-Fort Worth)` : '',
    listing.denomination ? `Denomination: ${listing.denomination}` : '',
    listing.category ? `Category: ${listing.category}` : '',
    tags.length ? `Ministries and tags: ${tags.join(', ')}` : '',
    listing.times ? `Service times: ${listing.times}` : '',
    listing.address ? `Address: ${listing.address}` : '',
    listing.description || '',
    listing.fullDescription && listing.fullDescription !== listing.description ? listing.fullDescription : '',
  ].filter(Boolean);

  return {
    _id: String(listing.slug || listing.id),
    chunk_text: textParts.join('. ').slice(0, 3500),
    listing_id: String(listing.id || ''),
    slug: String(listing.slug || ''),
    name: String(listing.name || ''),
    area: String(listing.area || ''),
    category: String(listing.category || 'Church'),
    denomination: String(listing.denomination || ''),
    status: String(listing.status || 'live'),
    featured: !!listing.featured,
    level: String(listing.level || 'standard'),
    times: String(listing.times || ''),
    tags: tags.slice(0, 12).map(String),
  };
}

function buildBlogRecord(post) {
  const plain = stripHtml(post.content || post.body || '');
  const keywords = Array.isArray(post.keywords) ? post.keywords : (Array.isArray(post.tags) ? post.tags : []);
  const textParts = [
    post.title,
    post.city ? `City: ${post.city}, DFW Texas` : '',
    post.excerpt || '',
    keywords.length ? `Keywords: ${keywords.join(', ')}` : '',
    plain.slice(0, 2400),
  ].filter(Boolean);

  return {
    _id: String(post.slug),
    chunk_text: textParts.join('. ').slice(0, 3500),
    slug: String(post.slug || ''),
    title: String(post.title || ''),
    city: String(post.city || 'Dallas-Fort Worth'),
    status: String(post.status || 'published'),
    published_at: String(post.publishedAt || ''),
    excerpt: String(post.excerpt || '').slice(0, 400),
  };
}

function loadMarkdownDocChunks(rootDir = ROOT) {
  const candidates = [
    'README.md',
    'AGENTS.md',
    'PRODUCTION_CHECKLIST.md',
    'deploy/README-DEPLOY.md',
  ];
  const walkMd = (dir, relBase) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = relBase + '/' + entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkMd(full, rel);
      else if (entry.name.endsWith('.md')) candidates.push(rel);
    }
  };
  walkMd(path.join(rootDir, 'docs'), 'docs');
  walkMd(path.join(rootDir, '.agents', 'skills'), '.agents/skills');

  const records = [];
  for (const rel of candidates) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    // Split on level-2 headings so each chunk is focused
    const sections = raw.split(/\r?\n(?=##\s+)/);
    const titleMatch = raw.match(/^#\s+(.+)$/m);
    const docTitle = titleMatch ? titleMatch[1].trim() : rel;

    sections.forEach((sec, idx) => {
      const cleaned = sec.trim();
      if (!cleaned) return;
      const headingMatch = cleaned.match(/^#{1,3}\s+(.+)$/m);
      const sectionTitle = headingMatch ? headingMatch[1].trim() : 'Overview';
      const id = `${rel.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}--${idx}`;
      records.push({
        _id: id,
        chunk_text: `${docTitle} — ${sectionTitle}\n${cleaned}`.slice(0, 2200),
        path: rel,
        title: docTitle,
        section: sectionTitle,
      });
    });
  }
  return records;
}

function loadPlaybookChunks(rootDir = ROOT) {
  const base = path.join(rootDir, '.agents', 'plugins', 'urdfw-playbooks');
  if (!fs.existsSync(base)) return [];
  const files = [];
  const cat = path.join(base, 'CATALOG.md');
  if (fs.existsSync(cat)) files.push('.agents/plugins/urdfw-playbooks/CATALOG.md');

  const agentsDir = path.join(base, 'agents');
  if (fs.existsSync(agentsDir)) {
    for (const f of fs.readdirSync(agentsDir)) {
      if (f.endsWith('.md')) files.push('.agents/plugins/urdfw-playbooks/agents/' + f);
    }
  }
  const skillsDir = path.join(base, 'skills');
  if (fs.existsSync(skillsDir)) {
    for (const d of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const sk = path.join(skillsDir, d.name, 'SKILL.md');
      if (fs.existsSync(sk)) files.push(`.agents/plugins/urdfw-playbooks/skills/${d.name}/SKILL.md`);
    }
  }

  const records = [];
  for (const rel of files) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    // Strip YAML frontmatter for clean embedding while extracting name
    const nameMatch = raw.match(/^name:\s*(.+)$/m);
    const titleMatch = raw.match(/^#\s+(.+)$/m);
    const title = (titleMatch ? titleMatch[1] : (nameMatch ? nameMatch[1] : path.basename(rel))).trim();
    const body = raw.replace(/^---[\s\S]*?---\r?\n?/, '').trim();
    const sections = body.split(/\r?\n(?=##\s+)/).slice(0, 6); // keep top focused sections per playbook
    sections.forEach((sec, idx) => {
      const cleaned = sec.trim();
      if (cleaned.length < 40) return;
      const h = cleaned.match(/^#{1,3}\s+(.+)$/m);
      const sectionTitle = h ? h[1].trim() : 'Overview';
      const id = `pb-${rel.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(-72)}--${idx}`;
      records.push({
        _id: id,
        chunk_text: `${title} — ${sectionTitle}\n${cleaned}`.slice(0, 2200),
        path: rel,
        title,
        section: sectionTitle,
      });
    });
  }
  return records;
}

function loadBlogPostsFromDisk(rootDir = ROOT) {
  const p = path.join(rootDir, 'data', 'blog-posts.json');
  if (!fs.existsSync(p)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(raw) ? raw : (raw.posts || []);
  } catch {
    return [];
  }
}

function loadListingsFromDbOrDisk(db, rootDir = ROOT) {
  if (db) {
    try {
      const rows = db.prepare("SELECT * FROM listings WHERE status IN ('live', 'approved') ORDER BY featured DESC, name").all();
      if (rows.length) return rows.map(listingToApi);
    } catch { /* fallback to JSON */ }
  }
  const p = path.join(rootDir, 'data', 'churches.json');
  if (!fs.existsSync(p)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(raw) ? raw : (raw.churches || []);
  } catch {
    return [];
  }
}

/* ─── PINECONE DATA PLANE OPERATIONS ─── */

async function upsertRecords(namespace, records) {
  if (!isPineconeEnabled() || !records.length) {
    return { ok: false, skipped: true, count: 0 };
  }
  const host = await getIndexHost();
  let upserted = 0;
  for (let i = 0; i < records.length; i += UPSERT_BATCH_SIZE) {
    const batch = records.slice(i, i + UPSERT_BATCH_SIZE);
    const ndjson = batch.map((r) => JSON.stringify(r)).join('\n');
    await pcFetch(`https://${host}/records/namespaces/${encodeURIComponent(namespace)}/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-ndjson' },
      body: ndjson,
    }, 30000);
    upserted += batch.length;
  }
  return { ok: true, namespace, count: upserted };
}

async function searchRecords(namespace, { query, topK = 10, filter = null, rerank = true }) {
  const cfg = getConfig();
  const host = await getIndexHost();
  const body = {
    query: {
      inputs: { text: String(query || '').slice(0, 1000) },
      top_k: rerank ? Math.min(40, Math.max(topK * 2, 16)) : topK,
    },
  };
  if (filter && Object.keys(filter).length > 0) {
    body.query.filter = filter;
  }
  if (rerank && cfg.rerankModel) {
    body.rerank = {
      model: cfg.rerankModel,
      top_n: topK,
      rank_fields: ['chunk_text'],
      parameters: { truncate: 'END' },
    };
  }
  const res = await pcFetch(`https://${host}/records/namespaces/${encodeURIComponent(namespace)}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, 12000);

  const hits = res?.result?.hits || res?.hits || [];
  return hits.map((h) => ({
    id: h._id || h.id,
    score: typeof h._score === 'number' ? h._score : (h.score || 0),
    fields: h.fields || {},
  }));
}

async function deleteRecordIds(namespace, ids) {
  if (!isPineconeEnabled() || !ids?.length) return { ok: false, skipped: true };
  const host = await getIndexHost();
  await pcFetch(`https://${host}/vectors/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: ids.map(String), namespace }),
  });
  return { ok: true, deleted: ids.length };
}

/* ─── LOCAL TF-IDF COSINE-SIMILARITY FALLBACK ENGINE ─── */

function tokenizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function buildTfMap(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

function localRankRecords(records, queryText, topK = 10) {
  const qTokens = tokenizeText(queryText);
  if (!qTokens.length || !records.length) return [];

  // Document frequency across corpus
  const df = new Map();
  const docTfs = records.map((r) => {
    const tokens = tokenizeText(r.chunk_text);
    const tf = buildTfMap(tokens);
    for (const term of tf.keys()) df.set(term, (df.get(term) || 0) + 1);
    return { record: r, tf, len: tokens.length || 1 };
  });

  const N = records.length;
  const qTf = buildTfMap(qTokens);
  const qVec = new Map();
  let qNorm = 0;

  for (const [term, count] of qTf) {
    const idf = Math.log((N + 1) / ((df.get(term) || 0) + 1)) + 1;
    const w = count * idf;
    qVec.set(term, w);
    qNorm += w * w;
  }
  qNorm = Math.sqrt(qNorm) || 1;

  const scored = [];
  for (const doc of docTfs) {
    let dot = 0;
    let dNorm = 0;
    let exactPhraseBoost = 0;

    for (const [term, count] of doc.tf) {
      const idf = Math.log((N + 1) / ((df.get(term) || 0) + 1)) + 1;
      const w = (count / Math.sqrt(doc.len)) * idf;
      dNorm += w * w;
      if (qVec.has(term)) dot += w * qVec.get(term);
    }

    // Prefix/partial token match bonus (helps partial city/denomination words)
    if (dot === 0) {
      const lower = doc.record.chunk_text.toLowerCase();
      for (const qt of qTokens) {
        if (qt.length >= 3 && lower.includes(qt)) exactPhraseBoost += 0.12;
      }
    }

    const cosine = dNorm > 0 ? dot / (Math.sqrt(dNorm) * qNorm) : 0;
    const score = Number((cosine + exactPhraseBoost).toFixed(4));
    if (score > 0) {
      scored.push({ id: doc.record._id, score, fields: doc.record });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

/* ─── HIGH-LEVEL DOMAIN METHODS ─── */

async function pineconeStatus(db, rootDir = ROOT) {
  const cfg = getConfig();
  const localCounts = {
    churches: loadListingsFromDbOrDisk(db, rootDir).length,
    blog: loadBlogPostsFromDisk(rootDir).length,
    docs: loadMarkdownDocChunks(rootDir).length,
    playbooks: loadPlaybookChunks(rootDir).length,
  };
  if (!cfg.apiKey) {
    return {
      ok: true,
      configured: false,
      mode: 'local-tfidf-fallback',
      indexName: cfg.indexName,
      embedModel: cfg.embedModel,
      rerankModel: cfg.rerankModel,
      namespaces: cfg.namespaces,
      localCounts,
      message: 'Set PINECONE_API_KEY in .env to enable live Pinecone serverless search & reranking.',
    };
  }
  try {
    const host = await getIndexHost();
    const stats = await pcFetch(`https://${host}/describe_index_stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return {
      ok: true,
      configured: true,
      mode: 'pinecone',
      indexName: cfg.indexName,
      host,
      embedModel: cfg.embedModel,
      rerankModel: cfg.rerankModel,
      namespaces: cfg.namespaces,
      stats: {
        totalRecordCount: stats?.totalVectorCount || 0,
        namespaces: stats?.namespaces || {},
      },
      localCounts,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      mode: 'local-tfidf-fallback',
      indexName: cfg.indexName,
      error: err.message,
      localCounts,
    };
  }
}

async function syncAll(db, opts = {}) {
  const rootDir = opts.rootDir || ROOT;
  const cfg = getConfig();
  const target = (opts.namespace || 'all').toLowerCase();

  if (!cfg.apiKey) {
    return {
      ok: false,
      configured: false,
      error: 'PINECONE_API_KEY is not set. Add your rotated key to .env before syncing.',
    };
  }

  const indexInfo = await ensureIndex();
  const report = { ok: true, index: indexInfo, synced: {} };

  if (target === 'all' || target === 'churches') {
    const listings = loadListingsFromDbOrDisk(db, rootDir);
    const records = listings.map(buildChurchRecord);
    report.synced.churches = await upsertRecords(cfg.namespaces.churches, records);
  }
  if (target === 'all' || target === 'blog') {
    const posts = loadBlogPostsFromDisk(rootDir).filter((p) => p.status !== 'draft');
    const records = posts.map(buildBlogRecord);
    report.synced.blog = await upsertRecords(cfg.namespaces.blog, records);
  }
  if (target === 'all' || target === 'docs') {
    const records = loadMarkdownDocChunks(rootDir);
    report.synced.docs = await upsertRecords(cfg.namespaces.docs, records);
  }
  if (target === 'all' || target === 'playbooks') {
    const records = loadPlaybookChunks(rootDir);
    report.synced.playbooks = await upsertRecords(cfg.namespaces.playbooks, records);
  }

  return report;
}

async function upsertChurch(listing) {
  if (!isPineconeEnabled() || !listing) return { ok: false, skipped: true };
  try {
    const cfg = getConfig();
    return await upsertRecords(cfg.namespaces.churches, [buildChurchRecord(listing)]);
  } catch (err) {
    console.warn('[pinecone] incremental church upsert failed:', err.message);
    return { ok: false, error: err.message };
  }
}

async function deleteChurch(idOrSlug) {
  if (!isPineconeEnabled() || !idOrSlug) return { ok: false, skipped: true };
  try {
    return await deleteRecordIds(getConfig().namespaces.churches, [String(idOrSlug)]);
  } catch (err) {
    console.warn('[pinecone] church delete failed:', err.message);
    return { ok: false, error: err.message };
  }
}

async function upsertBlogPosts(posts) {
  if (!isPineconeEnabled() || !Array.isArray(posts) || !posts.length) return { ok: false, skipped: true };
  try {
    const cfg = getConfig();
    const published = posts.filter((p) => p.status !== 'draft');
    return await upsertRecords(cfg.namespaces.blog, published.map(buildBlogRecord));
  } catch (err) {
    console.warn('[pinecone] blog upsert failed:', err.message);
    return { ok: false, error: err.message };
  }
}

async function searchChurches(db, { query, area, denomination, category, topK = 12, rerank = true } = {}) {
  const q = String(query || '').trim();
  const limit = Math.min(30, Math.max(1, parseInt(topK, 10) || 12));
  const listings = loadListingsFromDbOrDisk(db);
  const bySlug = new Map(listings.map((l) => [String(l.slug || l.id), l]));

  if (!q) {
    let filtered = listings;
    if (area) filtered = filtered.filter((l) => (l.area || '').toLowerCase() === area.toLowerCase());
    if (denomination) filtered = filtered.filter((l) => (l.denomination || '').toLowerCase() === denomination.toLowerCase());
    if (category) filtered = filtered.filter((l) => (l.category || '').toLowerCase() === category.toLowerCase());
    return { ok: true, source: 'catalog', query: q, results: filtered.slice(0, limit) };
  }

  if (isPineconeEnabled()) {
    try {
      const cfg = getConfig();
      const filter = { status: { $in: ['live', 'approved'] } };
      if (area) filter.area = { $eq: area };
      if (denomination) filter.denomination = { $eq: denomination };
      if (category) filter.category = { $eq: category };

      const hits = await searchRecords(cfg.namespaces.churches, { query: q, topK: limit, filter, rerank });
      const minScore = rerank ? 0.12 : 0;
      const filteredHits = hits.filter((h, i) => h.score >= minScore || (i === 0 && h.score >= 0.05));
      const results = filteredHits
        .map((h) => {
          const full = bySlug.get(String(h.id)) || bySlug.get(String(h.fields?.slug || ''));
          return full ? { ...full, _score: Number(h.score.toFixed(4)) } : null;
        })
        .filter(Boolean);
      if (results.length > 0) {
        return { ok: true, source: 'pinecone', query: q, results };
      }
    } catch (err) {
      console.warn('[pinecone] searchChurches fallback:', err.message);
    }
  }

  // Local TF-IDF cosine-similarity fallback
  let candidates = listings;
  if (area) candidates = candidates.filter((l) => (l.area || '').toLowerCase() === area.toLowerCase());
  if (denomination) candidates = candidates.filter((l) => (l.denomination || '').toLowerCase() === denomination.toLowerCase());
  if (category) candidates = candidates.filter((l) => (l.category || '').toLowerCase() === category.toLowerCase());

  const records = candidates.map(buildChurchRecord);
  const hits = localRankRecords(records, q, limit);
  const results = hits
    .map((h) => {
      const full = bySlug.get(String(h.id));
      return full ? { ...full, _score: h.score } : null;
    })
    .filter(Boolean);

  return { ok: true, source: 'local-tfidf', query: q, results };
}

async function findSimilarChurches(db, idOrSlug, { topK = 4 } = {}) {
  const listings = loadListingsFromDbOrDisk(db);
  const target = listings.find((l) => String(l.slug) === String(idOrSlug) || String(l.id) === String(idOrSlug));
  if (!target) return { ok: false, error: 'Listing not found', results: [] };

  const queryText = [
    target.name,
    target.area,
    target.denomination,
    target.category,
    (target.tags || []).join(' '),
    target.description,
  ].filter(Boolean).join(' ');

  const searchRes = await searchChurches(db, { query: queryText, topK: topK + 3, rerank: true });
  const results = (searchRes.results || [])
    .filter((l) => String(l.slug) !== String(target.slug) && String(l.id) !== String(target.id))
    .slice(0, topK);

  return { ok: true, source: searchRes.source, target: { slug: target.slug, name: target.name }, results };
}

async function searchBlog({ query, topK = 6, rootDir = ROOT } = {}) {
  const q = String(query || '').trim();
  const limit = Math.min(20, Math.max(1, parseInt(topK, 10) || 6));
  const posts = loadBlogPostsFromDisk(rootDir).filter((p) => p.status !== 'draft');
  const bySlug = new Map(posts.map((p) => [String(p.slug), p]));
  if (!q) return { ok: true, source: 'catalog', query: q, results: posts.slice(0, limit) };

  if (isPineconeEnabled()) {
    try {
      const cfg = getConfig();
      const hits = await searchRecords(cfg.namespaces.blog, { query: q, topK: limit, rerank: true });
      const filteredHits = hits.filter((h, i) => h.score >= 0.12 || (i === 0 && h.score >= 0.05));
      const results = filteredHits
        .map((h) => {
          const p = bySlug.get(String(h.id));
          return p ? { slug: p.slug, title: p.title, excerpt: p.excerpt, city: p.city, image: p.image, publishedAt: p.publishedAt, _score: Number(h.score.toFixed(4)) } : null;
        })
        .filter(Boolean);
      if (results.length > 0) return { ok: true, source: 'pinecone', query: q, results };
    } catch (err) {
      console.warn('[pinecone] searchBlog fallback:', err.message);
    }
  }

  const hits = localRankRecords(posts.map(buildBlogRecord), q, limit);
  const results = hits
    .map((h) => {
      const p = bySlug.get(String(h.id));
      return p ? { slug: p.slug, title: p.title, excerpt: p.excerpt, city: p.city, image: p.image, publishedAt: p.publishedAt, _score: h.score } : null;
    })
    .filter(Boolean);

  return { ok: true, source: 'local-tfidf', query: q, results };
}

async function searchDocs({ query, topK = 6, rootDir = ROOT } = {}) {
  const q = String(query || '').trim();
  const limit = Math.min(20, Math.max(1, parseInt(topK, 10) || 6));
  const chunks = loadMarkdownDocChunks(rootDir);
  if (!q) return { ok: true, source: 'catalog', query: q, results: chunks.slice(0, limit) };

  if (isPineconeEnabled()) {
    try {
      const cfg = getConfig();
      const hits = await searchRecords(cfg.namespaces.docs, { query: q, topK: limit, rerank: true });
      if (hits.length > 0) {
        return {
          ok: true,
          source: 'pinecone',
          query: q,
          results: hits.map((h) => ({
            id: h.id,
            score: Number(h.score.toFixed(4)),
            path: h.fields?.path || '',
            title: h.fields?.title || '',
            section: h.fields?.section || '',
            snippet: String(h.fields?.chunk_text || '').slice(0, 320),
          })),
        };
      }
    } catch (err) {
      console.warn('[pinecone] searchDocs fallback:', err.message);
    }
  }

  const hits = localRankRecords(chunks, q, limit);
  return {
    ok: true,
    source: 'local-tfidf',
    query: q,
    results: hits.map((h) => ({
      id: h.id,
      score: h.score,
      path: h.fields?.path || '',
      title: h.fields?.title || '',
      section: h.fields?.section || '',
      snippet: String(h.fields?.chunk_text || '').slice(0, 320),
    })),
  };
}

async function searchPlaybooks({ query, topK = 6, rootDir = ROOT } = {}) {
  const q = String(query || '').trim();
  const limit = Math.min(20, Math.max(1, parseInt(topK, 10) || 6));
  const chunks = loadPlaybookChunks(rootDir);
  if (!q) return { ok: true, source: 'catalog', query: q, results: chunks.slice(0, limit) };

  if (isPineconeEnabled()) {
    try {
      const cfg = getConfig();
      const hits = await searchRecords(cfg.namespaces.playbooks, { query: q, topK: limit, rerank: true });
      if (hits.length > 0) {
        return {
          ok: true,
          source: 'pinecone',
          query: q,
          results: hits.map((h) => ({
            id: h.id,
            score: Number(h.score.toFixed(4)),
            path: h.fields?.path || '',
            title: h.fields?.title || '',
            section: h.fields?.section || '',
            snippet: String(h.fields?.chunk_text || '').slice(0, 320),
          })),
        };
      }
    } catch (err) {
      console.warn('[pinecone] searchPlaybooks fallback:', err.message);
    }
  }

  const hits = localRankRecords(chunks, q, limit);
  return {
    ok: true,
    source: 'local-tfidf',
    query: q,
    results: hits.map((h) => ({
      id: h.id,
      score: h.score,
      path: h.fields?.path || '',
      title: h.fields?.title || '',
      section: h.fields?.section || '',
      snippet: String(h.fields?.chunk_text || '').slice(0, 320),
    })),
  };
}

async function suggestFor404(db, missedPath, { rootDir = ROOT } = {}) {
  const cleanQuery = String(missedPath || '')
    .replace(/\.html?$/i, '')
    .replace(/[/\-_.?&#=+%]+/g, ' ')
    .trim();

  if (!cleanQuery) {
    return { ok: true, source: 'none', query: '', churches: [], blog: [] };
  }

  const [churchRes, blogRes] = await Promise.all([
    searchChurches(db, { query: cleanQuery, topK: 4, rerank: true }),
    searchBlog({ query: cleanQuery, topK: 3, rootDir }),
  ]);

  return {
    ok: true,
    source: churchRes.source === 'pinecone' || blogRes.source === 'pinecone' ? 'pinecone' : 'local-tfidf',
    query: cleanQuery,
    churches: (churchRes.results || []).map((c) => ({
      slug: c.slug,
      name: c.name,
      area: c.area,
      denomination: c.denomination,
      category: c.category,
      times: c.times,
      href: `churches/${c.slug}.html`,
      score: c._score,
    })),
    blog: (blogRes.results || []).map((p) => ({
      slug: p.slug,
      title: p.title,
      city: p.city,
      excerpt: p.excerpt,
      href: `blog/${p.slug}.html`,
      score: p._score,
    })),
  };
}

async function askDirectory(db, question, { area, denomination, rootDir = ROOT } = {}) {
  const q = String(question || '').trim().slice(0, 400);
  if (!q) return { ok: false, error: 'Question required' };

  const [churchRes, blogRes] = await Promise.all([
    searchChurches(db, { query: q, area, denomination, topK: 5, rerank: true }),
    searchBlog({ query: q, topK: 3, rootDir }),
  ]);

  const churches = churchRes.results || [];
  const blog = blogRes.results || [];
  const source = churchRes.source === 'pinecone' || blogRes.source === 'pinecone' ? 'pinecone' : 'local-tfidf';

  let summary;
  let llm = null;
  let llmModel = null;

  if (churches.length || blog.length) {
    const synth = await synthesizeDirectoryAnswer({ question: q, churches, blog });
    if (synth?.text) {
      summary = synth.text;
      llm = 'gemini';
      llmModel = synth.model;
    }
  }

  if (!summary) {
    if (churches.length) {
      const names = churches.slice(0, 3).map((c) => `${c.name} (${c.area || 'DFW'})`).join(', ');
      summary = `Found ${churches.length} matching DFW church${churches.length === 1 ? '' : 'es'} for "${q}": ${names}.`;
      if (blog.length) {
        summary += ` Also found ${blog.length} local guide${blog.length === 1 ? '' : 's'} to help you compare options.`;
      }
    } else if (blog.length) {
      summary = `No exact church listing matched "${q}", but we found ${blog.length} relevant DFW guide${blog.length === 1 ? '' : 's'}.`;
    } else {
      summary = `No direct matches found for "${q}". Try searching by DFW city (Dallas, Arlington, Fort Worth, Plano, Frisco) or ministry focus (youth, bilingual, family, outreach).`;
    }
  }

  return {
    ok: true,
    source,
    llm,
    llmModel,
    question: q,
    summary,
    churches: churches.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      area: c.area,
      denomination: c.denomination,
      category: c.category,
      times: c.times,
      description: c.description,
      image: c.image,
      href: `churches/${c.slug}.html`,
      score: c._score,
    })),
    blog: blog.map((p) => ({
      slug: p.slug,
      title: p.title,
      city: p.city,
      excerpt: p.excerpt,
      href: `blog/${p.slug}.html`,
      score: p._score,
    })),
  };
}

async function checkDuplicates(db, { name, area, description, denomination, excludeId } = {}) {
  const q = [name, area, denomination, description].filter(Boolean).join(' ').trim();
  if (!q) return { ok: true, candidates: [] };
  const res = await searchChurches(db, { query: q, topK: 5, rerank: true });
  const nameLower = String(name || '').trim().toLowerCase();
  const areaLower = String(area || '').trim().toLowerCase();

  const candidates = (res.results || [])
    .filter((c) => String(c.id) !== String(excludeId || '') && String(c.slug) !== String(excludeId || ''))
    .map((c) => {
      const sameName = nameLower && String(c.name || '').toLowerCase() === nameLower;
      const sameArea = areaLower && String(c.area || '').toLowerCase() === areaLower;
      const score = c._score || 0;
      const likelyDuplicate = (sameName && sameArea) || score >= 0.72;
      return { id: c.id, slug: c.slug, name: c.name, area: c.area, score, likelyDuplicate };
    })
    .filter((c) => c.likelyDuplicate || c.score >= 0.45)
    .slice(0, 3);

  return { ok: true, source: res.source, candidates };
}

async function auditSemanticHealth(db, { rootDir = ROOT } = {}) {
  const listings = loadListingsFromDbOrDisk(db, rootDir);
  const posts = loadBlogPostsFromDisk(rootDir);

  // 1. Church near-duplicate pairs (local pairwise TF-IDF cosine)
  const churchRecs = listings.map(buildChurchRecord);
  const churchOverlaps = [];
  for (let i = 0; i < churchRecs.length; i++) {
    const matches = localRankRecords(churchRecs.slice(i + 1), churchRecs[i].chunk_text, 2);
    for (const m of matches) {
      if (m.score >= 0.78) {
        churchOverlaps.push({
          a: { slug: churchRecs[i].slug, name: churchRecs[i].name, area: churchRecs[i].area },
          b: { slug: m.fields.slug, name: m.fields.name, area: m.fields.area },
          similarity: m.score,
        });
      }
    }
  }

  // 2. Blog semantic overlap / SEO cannibalization pairs
  const blogRecs = posts.map(buildBlogRecord);
  const blogOverlaps = [];
  for (let i = 0; i < blogRecs.length; i++) {
    const matches = localRankRecords(blogRecs.slice(i + 1), `${blogRecs[i].title} ${blogRecs[i].excerpt}`, 2);
    for (const m of matches) {
      if (m.score >= 0.72) {
        blogOverlaps.push({
          a: { slug: blogRecs[i].slug, title: blogRecs[i].title },
          b: { slug: m.fields.slug, title: m.fields.title },
          similarity: m.score,
        });
      }
    }
  }

  // 3. City coverage gaps (cities mentioned in blog posts with < 3 churches)
  const cityCounts = new Map();
  for (const l of listings) {
    const k = String(l.area || '').trim().toLowerCase();
    if (k) cityCounts.set(k, (cityCounts.get(k) || 0) + 1);
  }
  const blogCities = new Set(posts.map((p) => String(p.city || '').trim()).filter(Boolean));
  const coverageGaps = [];
  for (const city of blogCities) {
    if (/^(dallas-fort worth|dfw|north texas|texas)$/i.test(city)) continue;
    const count = cityCounts.get(city.toLowerCase()) || 0;
    if (count < 3) coverageGaps.push({ city, churchCount: count });
  }

  return {
    ok: true,
    pineconeConfigured: isPineconeEnabled(),
    totals: {
      churches: listings.length,
      blogPosts: posts.length,
      docChunks: loadMarkdownDocChunks(rootDir).length,
    },
    churchOverlaps: churchOverlaps.sort((a, b) => b.similarity - a.similarity).slice(0, 15),
    blogOverlaps: blogOverlaps.sort((a, b) => b.similarity - a.similarity).slice(0, 20),
    coverageGaps,
  };
}

module.exports = {
  getConfig,
  isPineconeEnabled,
  pineconeStatus,
  ensureIndex,
  syncAll,
  upsertChurch,
  deleteChurch,
  upsertBlogPosts,
  searchChurches,
  findSimilarChurches,
  searchBlog,
  searchDocs,
  searchPlaybooks,
  suggestFor404,
  askDirectory,
  checkDuplicates,
  auditSemanticHealth,
  buildChurchRecord,
  buildBlogRecord,
  loadMarkdownDocChunks,
  loadPlaybookChunks,
};
