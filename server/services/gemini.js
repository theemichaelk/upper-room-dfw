/**
 * Gemini API Service — grounded natural-language synthesis for Upper Room DFW.
 *
 * Uses GEMINI_API_KEY + GEMINI_MODEL (default: gemini-3.5-flash-lite) via
 * Node's native fetch against generativelanguage.googleapis.com.
 * Falls back cleanly to null whenever unconfigured or unreachable.
 */
const aiProviders = require('./ai-providers');
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

let activeDb = null;
function setDb(db) {
  activeDb = db;
}

function getGeminiKey() {
  if (activeDb) {
    const cfg = aiProviders.resolveProviderConfig(activeDb, 'gemini', { preferByok: false });
    if (cfg.apiKey) return cfg.apiKey;
  }
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getGeminiModel() {
  if (activeDb) {
    const cfg = aiProviders.resolveProviderConfig(activeDb, 'gemini', { preferByok: false });
    if (cfg.model) return cfg.model;
  }
  return (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

function isGeminiEnabled() {
  if (activeDb) {
    const cliCfg = aiProviders.resolveProviderConfig(activeDb, 'antigravity-cli', { preferByok: false });
    if (cliCfg.enabled) return true;
  }
  if (getGeminiKey()) return true;
  if (activeDb) {
    const orCfg = aiProviders.resolveProviderConfig(activeDb, 'openrouter', { preferByok: false });
    if (orCfg.enabled) return true;
  }
  return !!(process.env.OPENROUTER_API_KEY || '').trim();
}

async function generateText(prompt, { systemInstruction = '', maxOutputTokens = 260, temperature = 0.25, timeoutMs = 15000 } = {}) {
  try {
    const res = await aiProviders.generateTextSmart(activeDb, prompt, {
      provider: 'auto',
      systemInstruction,
      maxOutputTokens: Math.max(256, maxOutputTokens),
      temperature,
      timeoutMs,
    });
    return res?.text || null;
  } catch (err) {
    const key = getGeminiKey();
    if (!key) return null;
    const model = getGeminiModel();
    const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const payload = {
      contents: [{ role: 'user', parts: [{ text: String(prompt || '').slice(0, 6000) }] }],
      generationConfig: { temperature, maxOutputTokens },
    };
    if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      return text || null;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function synthesizeDirectoryAnswer({ question, churches = [], blog = [] }) {
  if (!isGeminiEnabled()) return null;

  const churchContext = churches.slice(0, 5).map((c, i) => (
    `${i + 1}. ${c.name} (${c.area || 'DFW'}, ${c.denomination || c.category || 'Church'})` +
    (c.times ? ` — Times: ${c.times}` : '') +
    (c.description ? ` — ${String(c.description).slice(0, 180)}` : '')
  )).join('\n');

  const blogContext = blog.slice(0, 3).map((b, i) => (
    `${i + 1}. ${b.title} (${b.city || 'DFW'})`
  )).join('\n');

  const prompt = [
    `Visitor question: ${question}`,
    '',
    'Verified DFW church matches:',
    churchContext || '(none)',
    '',
    'Related DFW guides:',
    blogContext || '(none)',
    '',
    'Write a warm, helpful 2–3 sentence answer recommending ONLY the verified matches above. Do not invent any church names, addresses, or service times not listed above.',
  ].join('\n');

  try {
    const text = await generateText(prompt, {
      systemInstruction: 'You are the Upper Room DFW Church Directory assistant for Dallas–Fort Worth, Texas. Be concise, accurate, and strictly grounded in the provided verified listings.',
      maxOutputTokens: 220,
      temperature: 0.2,
    });
    return text ? { text, model: getGeminiModel() } : null;
  } catch (err) {
    console.warn('[gemini] synthesis fallback:', err.message);
    return null;
  }
}

async function generateSeoCopilotBrief({ topic, city = 'Dallas-Fort Worth', overlaps = [], churches = [], playbooks = [] }) {
  const cleanTopic = String(topic || '').trim();
  const cleanCity = String(city || 'Dallas-Fort Worth').trim();
  const fallback = {
    metaTitle: `${cleanTopic} in ${cleanCity} | Upper Room DFW`.slice(0, 62),
    metaDescription: `Explore ${cleanTopic.toLowerCase()} across ${cleanCity}, TX with verified service times, family programs, and local church profiles on Upper Room DFW.`.slice(0, 158),
    suggestedSlug: cleanTopic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) + '-dfw',
    headings: [
      `What to Look For in ${cleanCity}`,
      `Verified Local Churches & Programs`,
      `First-Time Visitor Checklist`,
      `Frequently Asked Questions`,
    ],
    faqQuestions: [
      `How do I find ${cleanTopic.toLowerCase()} in ${cleanCity}?`,
      `What service times and family ministries are available?`,
    ],
    cannibalizationWarning: overlaps.length
      ? `High similarity with existing post(s): ${overlaps.slice(0, 2).map((o) => o.slug).join(', ')}. Differentiate angle or update existing post instead.`
      : 'No strong keyword overlap detected with existing blog posts.',
    internalLinks: churches.slice(0, 4).map((c) => ({ name: c.name, area: c.area, href: `churches/${c.slug}.html` })),
    llm: null,
  };

  if (!isGeminiEnabled()) return fallback;

  const playbookHints = playbooks.slice(0, 2).map((p) => `${p.title}: ${String(p.snippet || '').slice(0, 200)}`).join('\n');
  const overlapText = overlaps.slice(0, 3).map((o) => `- ${o.slug} (${o.title}, score=${o._score || o.score || 0})`).join('\n');
  const churchText = churches.slice(0, 4).map((c) => `- ${c.name} (${c.area}) -> churches/${c.slug}.html`).join('\n');

  const prompt = [
    `Create an E-E-A-T local SEO content brief for Upper Room DFW (a Dallas-Fort Worth church directory).`,
    `Topic: ${cleanTopic}`,
    `Target City: ${cleanCity}`,
    '',
    'Existing similar blog posts (avoid keyword cannibalization):',
    overlapText || '(none)',
    '',
    'Verified DFW churches to internally link:',
    churchText || '(none)',
    '',
    'SEO playbook guidelines:',
    playbookHints || 'Use clear, human, helpful local copy; concise meta title <=60 chars; meta description <=155 chars; genuine local FAQs.',
    '',
    'Respond ONLY with valid JSON matching:',
    '{"metaTitle":"...","metaDescription":"...","suggestedSlug":"...","headings":["..."],"faqQuestions":["..."],"cannibalizationAdvice":"..."}',
  ].join('\n');

  try {
    const raw = await generateText(prompt, {
      systemInstruction: 'You are a technical & content SEO specialist for a local Dallas-Fort Worth church directory. Return strict valid JSON only, no markdown fences.',
      maxOutputTokens: 450,
      temperature: 0.25,
    });
    const cleaned = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = JSON.parse(cleaned);
    return {
      metaTitle: String(parsed.metaTitle || fallback.metaTitle).slice(0, 70),
      metaDescription: String(parsed.metaDescription || fallback.metaDescription).slice(0, 165),
      suggestedSlug: String(parsed.suggestedSlug || fallback.suggestedSlug).replace(/[^a-z0-9-]/gi, '-').toLowerCase(),
      headings: Array.isArray(parsed.headings) && parsed.headings.length ? parsed.headings.slice(0, 6).map(String) : fallback.headings,
      faqQuestions: Array.isArray(parsed.faqQuestions) && parsed.faqQuestions.length ? parsed.faqQuestions.slice(0, 4).map(String) : fallback.faqQuestions,
      cannibalizationWarning: String(parsed.cannibalizationAdvice || fallback.cannibalizationWarning),
      internalLinks: fallback.internalLinks,
      llm: 'gemini',
      llmModel: getGeminiModel(),
    };
  } catch (err) {
    console.warn('[gemini] seo-copilot fallback:', err.message);
    return fallback;
  }
}

async function optimizeChurchListing({ listing = {}, playbooks = [] }) {
  const name = String(listing.name || 'Your Church').trim();
  const area = String(listing.area || 'Dallas-Fort Worth').trim();
  const denom = String(listing.denomination || listing.category || 'Church').trim();
  const times = String(listing.times || '').trim();
  const desc = String(listing.description || '').trim();

  // Compute deterministic completeness score
  const missing = [];
  if (!desc || desc.length < 60) missing.push('Add a 2–3 sentence welcoming description highlighting ministries and community.');
  if (!times) missing.push('Add clear Sunday / midweek service times.');
  if (!listing.phone) missing.push('Add a church phone number for first-time visitors.');
  if (!listing.website) missing.push('Add your church website URL.');
  const completenessScore = Math.max(25, 100 - missing.length * 18);

  const fallback = {
    completenessScore,
    optimizedDescription: desc && desc.length >= 60
      ? desc
      : `${name} is a welcoming ${denom.toLowerCase()} congregation serving families and neighbors in ${area}, TX.${times ? ` Join us for worship (${times}).` : ''} Visit our Upper Room DFW profile to connect with our community and ministries.`,
    suggestedTags: [...new Set([area, denom, 'Family', 'Community', 'Worship'].filter(Boolean))].slice(0, 6),
    recommendations: missing.length ? missing : ['Profile looks solid! Keep service times and seasonal events updated.'],
    llm: null,
  };

  if (!isGeminiEnabled()) return fallback;

  const playbookHints = playbooks.slice(0, 2).map((p) => String(p.snippet || '').slice(0, 180)).join('\n');
  const prompt = [
    'Optimize this Dallas-Fort Worth church directory listing for clarity, warmth, and local SEO.',
    `Church Name: ${name}`,
    `City/Area: ${area}, TX`,
    `Denomination/Category: ${denom}`,
    `Service Times: ${times || '(not listed)'}`,
    `Current Description: ${desc || '(empty)'}`,
    playbookHints ? `Guidelines:\n${playbookHints}` : '',
    '',
    'Rules: Do NOT invent addresses, pastor names, or service times not provided above.',
    'Respond ONLY with valid JSON: {"optimizedDescription":"2-3 welcoming sentences (<=320 chars)","suggestedTags":["tag1","tag2","tag3","tag4"],"recommendations":["tip1","tip2"]}',
  ].join('\n');

  try {
    const raw = await generateText(prompt, {
      systemInstruction: 'You are a local SEO copywriter helping DFW churches welcome visitors accurately. Return strict valid JSON only, no markdown fences.',
      maxOutputTokens: 360,
      temperature: 0.25,
    });
    const cleaned = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = JSON.parse(cleaned);
    return {
      completenessScore,
      optimizedDescription: String(parsed.optimizedDescription || fallback.optimizedDescription).slice(0, 420),
      suggestedTags: Array.isArray(parsed.suggestedTags) && parsed.suggestedTags.length ? parsed.suggestedTags.slice(0, 6).map(String) : fallback.suggestedTags,
      recommendations: Array.isArray(parsed.recommendations) && parsed.recommendations.length ? parsed.recommendations.slice(0, 4).map(String) : fallback.recommendations,
      llm: 'gemini',
      llmModel: getGeminiModel(),
    };
  } catch (err) {
    console.warn('[gemini] optimize-listing fallback:', err.message);
    return fallback;
  }
}

async function synthesizeOpsAnswer({ question, docs = [], playbooks = [] }) {
  const sources = [
    ...docs.slice(0, 4).map((d) => ({ kind: 'doc', path: d.path, section: d.section, title: d.title, score: d.score, snippet: d.snippet })),
    ...playbooks.slice(0, 4).map((p) => ({ kind: 'playbook', path: p.path, section: p.section, title: p.title, score: p.score, snippet: p.snippet })),
  ];

  const fallback = {
    answer: sources.length
      ? `Relevant guidance found in ${sources.slice(0, 3).map((s) => `${s.path} (${s.section})`).join(', ')}. Review the cited excerpts below for exact steps.`
      : 'No direct runbook match found. Try asking about S3 deploys, Stripe webhooks, Upper Room DFW index sync, RBAC security, church catalog parity, or blog drip publishing.',
    sources,
    llm: null,
  };

  if (!isGeminiEnabled() || !sources.length) return fallback;

  const ctx = sources.slice(0, 6).map((s, i) => (
    `[${i + 1}] (${s.kind}) ${s.path} — ${s.section}\n${String(s.snippet || '').slice(0, 320)}`
  )).join('\n\n');

  const prompt = [
    `Admin / Operations Question: ${question}`,
    '',
    'Grounded runbooks & specialist playbooks:',
    ctx,
    '',
    'Provide a concise, actionable answer (3–5 bullet points or sentences) grounded ONLY in the sources above. Reference exact file paths or npm commands when mentioned in the sources.',
  ].join('\n');

  try {
    const text = await generateText(prompt, {
      systemInstruction: 'You are the Upper Room DFW Operations & Engineering Copilot. Answer admins and maintainers accurately using ONLY the provided workspace docs and specialist playbooks.',
      maxOutputTokens: 380,
      temperature: 0.2,
    });
    return text
      ? { answer: text, sources, llm: 'gemini', llmModel: getGeminiModel() }
      : fallback;
  } catch (err) {
    console.warn('[gemini] ops-copilot fallback:', err.message);
    return fallback;
  }
}

module.exports = {
  setDb,
  isGeminiEnabled,
  getGeminiModel,
  generateText,
  synthesizeDirectoryAnswer,
  generateSeoCopilotBrief,
  optimizeChurchListing,
  synthesizeOpsAnswer,
};
