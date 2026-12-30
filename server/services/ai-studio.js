/**
 * Upper Room DFW — AI Content Studio Service
 *
 * Powers Notebook-style Infographic Maker, 2-Host Notebook Audio Overview,
 * Nano Banana / Fal AI Visual Studio, and Multi-Model Content & Flow Packs.
 * Every generation is grounded in live SQLite church listings and persisted in `ai_studio_creations`.
 */
const { uuid } = require('../utils');
const {
  generateTextSmart,
  generateImageSmart,
  generateSpeechSmart,
} = require('./ai-providers');

function escXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLines(text, maxChars = 36, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = candidate;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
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

function getChurchContext(db, churchSlug) {
  if (!db || !churchSlug) return null;
  const slug = String(churchSlug).trim().replace(/^\/?churches\//, '').replace(/\.html$/, '');
  return db.prepare('SELECT id, slug, name, area, category, denomination, times, address, phone, website, description FROM listings WHERE slug = ? OR id = ?').get(slug, slug) || null;
}

function saveCreation(db, { ownerEmail, clientId = null, kind, title, provider, model, prompt, resultObj, mediaUrl = '' }) {
  const id = uuid();
  const now = new Date().toISOString();
  try {
    db.prepare(
      'INSERT INTO ai_studio_creations (id, owner_email, client_id, kind, title, provider, model, prompt, result_json, media_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      String(ownerEmail || 'admin'),
      clientId || null,
      String(kind),
      String(title || 'Untitled').slice(0, 140),
      String(provider || ''),
      String(model || ''),
      String(prompt || '').slice(0, 1200),
      JSON.stringify(resultObj || {}),
      String(mediaUrl || '').slice(0, 400000),
      now
    );
  } catch (err) {
    console.warn('[ai-studio] saveCreation skipped:', err.message);
  }
  return { id, createdAt: now };
}

function listCreations(db, { ownerEmail = null, isAdmin = false, limit = 25 } = {}) {
  const lim = Math.min(60, Math.max(1, Number(limit) || 25));
  const rows = isAdmin
    ? db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, kind, title, provider, model, media_url AS mediaUrl, created_at AS createdAt, result_json AS resultJson FROM ai_studio_creations ORDER BY created_at DESC LIMIT ?').all(lim)
    : db.prepare('SELECT id, owner_email AS ownerEmail, client_id AS clientId, kind, title, provider, model, media_url AS mediaUrl, created_at AS createdAt, result_json AS resultJson FROM ai_studio_creations WHERE owner_email = ? ORDER BY created_at DESC LIMIT ?').all(ownerEmail, lim);
  return rows.map((r) => {
    let result = {};
    try { result = JSON.parse(r.resultJson || '{}'); } catch { /* ignore */ }
    return {
      id: r.id,
      ownerEmail: r.ownerEmail,
      clientId: r.clientId,
      kind: r.kind,
      title: r.title,
      provider: r.provider,
      model: r.model,
      mediaUrl: r.mediaUrl,
      createdAt: r.createdAt,
      result,
    };
  });
}

function deleteCreation(db, id, { ownerEmail = null, isAdmin = false } = {}) {
  const res = isAdmin
    ? db.prepare('DELETE FROM ai_studio_creations WHERE id = ?').run(id)
    : db.prepare('DELETE FROM ai_studio_creations WHERE id = ? AND owner_email = ?').run(id, ownerEmail);
  return res.changes > 0;
}

/* ─── SVG INFOGRAPHIC RENDERER (NOTEBOOK-GRADE PUBLICATION OUTPUT) ─── */

function renderInfographicSvg(spec, themeKey = 'royal-sky') {
  const palettes = {
    'royal-sky': { bg: '#0b1628', panel: '#12223d', accent: '#38bdf8', gold: '#fbbf24', ink: '#f8fafc', muted: '#cbd5e1', border: '#1e3a5f' },
    'warm-gold': { bg: '#1c1917', panel: '#292524', accent: '#f59e0b', gold: '#fde68a', ink: '#fafaf9', muted: '#d6d3d1', border: '#44403c' },
    'clean-editorial': { bg: '#f8fafc', panel: '#ffffff', accent: '#0369a1', gold: '#d97706', ink: '#0f172a', muted: '#475569', border: '#e2e8f0' },
  };
  const c = palettes[themeKey] || palettes['royal-sky'];
  const stats = (spec.stats || []).slice(0, 4);
  const sections = (spec.sections || []).slice(0, 4);
  const takeaways = (spec.takeaways || []).slice(0, 3);
  const titleLines = wrapLines(spec.title || 'Upper Room DFW Community Guide', 38, 2);
  const subLines = wrapLines(spec.subtitle || 'Verified Dallas–Fort Worth Church & Ministry Insights', 76, 2);

  const statBlocks = stats.map((st, i) => {
    const x = 48 + i * 282;
    return `
      <g transform="translate(${x}, 230)">
        <rect width="262" height="106" rx="18" fill="${c.panel}" stroke="${c.border}" stroke-width="1.5"/>
        <text x="22" y="48" fill="${c.gold}" font-size="30" font-weight="800" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(String(st.value || '—').slice(0, 14))}</text>
        <text x="22" y="78" fill="${c.muted}" font-size="13" font-weight="600" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(String(st.label || '').slice(0, 30))}</text>
      </g>`;
  }).join('');

  const sectionBlocks = sections.map((sec, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 48 + col * 564;
    const y = 368 + row * 194;
    const bodyLines = wrapLines(sec.detail || sec.summary || '', 54, 3);
    return `
      <g transform="translate(${x}, ${y})">
        <rect width="540" height="172" rx="20" fill="${c.panel}" stroke="${c.border}" stroke-width="1.5"/>
        <rect x="22" y="22" width="38" height="38" rx="12" fill="${c.accent}" fill-opacity="0.18"/>
        <text x="41" y="47" text-anchor="middle" fill="${c.accent}" font-size="16" font-weight="800" font-family="monospace">0${i + 1}</text>
        <text x="74" y="46" fill="${c.ink}" font-size="19" font-weight="700" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(String(sec.heading || 'Key Highlight').slice(0, 38))}</text>
        ${bodyLines.map((ln, li) => `<text x="24" y="${92 + li * 24}" fill="${c.muted}" font-size="14.5" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(ln)}</text>`).join('')}
      </g>`;
  }).join('');

  const takeawayBlocks = takeaways.map((tk, i) => `
    <g transform="translate(72, ${818 + i * 34})">
      <circle cx="8" cy="-5" r="5" fill="${c.gold}"/>
      <text x="24" y="0" fill="${c.ink}" font-size="15" font-weight="500" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(String(tk).slice(0, 95))}</text>
    </g>
  `).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1000" width="1200" height="1000" role="img" aria-label="${escXml(spec.title || 'Upper Room DFW Infographic')}">
  <defs>
    <linearGradient id="urdfwBgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c.bg}"/>
      <stop offset="100%" stop-color="${c.panel}"/>
    </linearGradient>
    <linearGradient id="urdfwAccentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${c.accent}"/>
      <stop offset="100%" stop-color="${c.gold}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="1000" rx="28" fill="url(#urdfwBgGrad)"/>
  <rect x="48" y="42" width="1104" height="5" rx="3" fill="url(#urdfwAccentBar)"/>
  <text x="48" y="84" fill="${c.accent}" font-size="13" font-weight="700" letter-spacing="2.4" font-family="monospace">UPPER ROOM DFW · NOTEBOOK INFOGRAPHIC STUDIO</text>
  <text x="1152" y="84" text-anchor="end" fill="${c.muted}" font-size="12" font-family="monospace">${escXml(spec.badge || 'DALLAS–FORT WORTH')}</text>
  ${titleLines.map((ln, i) => `<text x="48" y="${134 + i * 44}" fill="${c.ink}" font-size="38" font-weight="800" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(ln)}</text>`).join('')}
  ${subLines.map((ln, i) => `<text x="48" y="${198 + i * 22}" fill="${c.muted}" font-size="16" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(ln)}</text>`).join('')}
  ${statBlocks}
  ${sectionBlocks}
  <rect x="48" y="768" width="1104" height="158" rx="20" fill="${c.panel}" stroke="${c.accent}" stroke-opacity="0.45" stroke-width="1.5"/>
  <text x="72" y="796" fill="${c.accent}" font-size="12" font-weight="700" letter-spacing="2" font-family="monospace">KEY TAKEAWAYS &amp; NEXT STEPS</text>
  ${takeawayBlocks}
  <text x="48" y="966" fill="${c.muted}" font-size="13" font-weight="600" font-family="system-ui,-apple-system,Segoe UI,sans-serif">${escXml(spec.cta || 'Explore 89+ verified North Texas churches at upperroomdfw.com')}</text>
  <text x="1152" y="966" text-anchor="end" fill="${c.gold}" font-size="13" font-weight="700" font-family="monospace">upperroomdfw.com</text>
</svg>`;
}

/* ─── 1. NOTEBOOKLM-STYLE INFOGRAPHIC MAKER (GEMINI API + OPTIONAL NANO BANANA / FAL ARTWORK) ─── */

async function createInfographic(db, {
  topic = 'Finding a Spiritual Home in Dallas–Fort Worth',
  sourceText = '',
  churchSlug = '',
  theme = 'royal-sky',
  includeVisualArtwork = false,
  provider = 'auto',
  model = '',
  ownerEmail = 'admin',
  clientId = null,
} = {}) {
  const church = getChurchContext(db, churchSlug);
  const liveCount = db.prepare("SELECT COUNT(*) AS n FROM listings WHERE status = 'live'").get()?.n || 89;

  const contextBlock = [
    church ? `Church Profile: ${church.name} (${church.area}, ${church.denomination || church.category}). Times: ${church.times || 'Sundays'}. Address: ${church.address || church.area}. Bio: ${String(church.description || '').slice(0, 500)}` : `Platform Context: Upper Room DFW has ${liveCount} verified churches across 20+ Dallas–Fort Worth cities.`,
    sourceText ? `Source Notes / Notebook Input:\n${String(sourceText).slice(0, 3500)}` : '',
  ].filter(Boolean).join('\n\n');

  const prompt = `You are the Upper Room DFW Notebook Infographic Designer.
Create a crisp, data-rich visual infographic specification about: "${topic}".

${contextBlock}

Return ONLY valid JSON matching this exact schema (no markdown commentary outside JSON):
{
  "title": "Bold concise infographic headline (max 56 chars)",
  "subtitle": "Warm 1-sentence subtitle for North Texas families & churches (max 110 chars)",
  "badge": "DFW CITY OR THEME TAG",
  "stats": [
    { "value": "89+", "label": "Short Metric Label" },
    { "value": "20+", "label": "Short Metric Label" },
    { "value": "100%", "label": "Short Metric Label" },
    { "value": "$0", "label": "Short Metric Label" }
  ],
  "sections": [
    { "heading": "Panel 1 Title", "detail": "2 concise, actionable sentences grounded in the context." },
    { "heading": "Panel 2 Title", "detail": "2 concise, actionable sentences grounded in the context." },
    { "heading": "Panel 3 Title", "detail": "2 concise, actionable sentences grounded in the context." },
    { "heading": "Panel 4 Title", "detail": "2 concise, actionable sentences grounded in the context." }
  ],
  "takeaways": [
    "Actionable takeaway #1",
    "Actionable takeaway #2",
    "Actionable takeaway #3"
  ],
  "cta": "Clear invitation to visit or explore on upperroomdfw.com",
  "visualPrompt": "Clean modern editorial illustration prompt for an accompanying church/community graphic (no garbled text)"
}`;

  const ai = await generateTextSmart(db, prompt, {
    clientId,
    provider,
    model,
    systemInstruction: 'You design clear, grounded, faith-community infographics for Upper Room DFW. Output strictly valid JSON.',
    maxOutputTokens: 1500,
    temperature: 0.35,
    responseMimeType: provider === 'gemini' ? 'application/json' : '',
  });

  let spec;
  try {
    spec = parseJsonLoose(ai.text);
  } catch {
    spec = {
      title: String(topic).slice(0, 56),
      subtitle: 'Structured community infographic generated by Upper Room DFW AI Studio.',
      badge: church?.area || 'DALLAS–FORT WORTH',
      stats: [
        { value: `${liveCount}+`, label: 'Verified DFW Churches' },
        { value: '20+', label: 'North Texas Cities' },
        { value: '93+', label: 'Local Faith Guides' },
        { value: '$0', label: 'Free for Families' },
      ],
      sections: [
        { heading: 'Community Overview', detail: ai.text.slice(0, 170) },
        { heading: 'Worship & Gathering', detail: church?.times ? `Gather with ${church.name}: ${church.times}.` : 'Compare Sunday and midweek service times across DFW.' },
        { heading: 'Family & Youth Ministries', detail: 'Verified programs for children, students, young adults, and bilingual households.' },
        { heading: 'Plan Your First Visit', detail: 'Message welcome teams directly and explore upcoming community outreach events.' },
      ],
      takeaways: [
        'Explore verified local churches across Dallas, Fort Worth, Arlington, Plano, and Frisco.',
        'Save favorites and receive upcoming DFW worship night and event alerts.',
        'Connect directly with pastors and welcome teams at upperroomdfw.com.',
      ],
      cta: 'Discover your DFW spiritual home at upperroomdfw.com',
      visualPrompt: `Warm inspiring modern editorial artwork depicting ${topic} in Dallas Fort Worth at golden hour, clean architectural lighting, no text`,
    };
  }

  const svgMarkup = renderInfographicSvg(spec, theme);
  let artwork = null;
  if (includeVisualArtwork) {
    try {
      artwork = await generateImageSmart(db, spec.visualPrompt || `Warm modern editorial church community illustration for ${topic} in Dallas Fort Worth, golden hour, no text`, {
        clientId,
        provider: 'auto',
        aspectRatio: '16:9',
      });
    } catch (err) {
      artwork = { error: err.message };
    }
  }

  const saved = saveCreation(db, {
    ownerEmail,
    clientId,
    kind: 'infographic',
    title: spec.title || topic,
    provider: ai.provider,
    model: ai.model,
    prompt: topic,
    resultObj: { spec, theme, artwork: artwork?.imageUrl ? { provider: artwork.provider, model: artwork.model } : null },
    mediaUrl: artwork?.imageUrl || '',
  });

  return {
    ok: true,
    id: saved.id,
    createdAt: saved.createdAt,
    provider: ai.provider,
    model: ai.model,
    fallbackUsed: ai.fallbackUsed,
    spec,
    theme,
    svgMarkup,
    artwork,
  };
}

/* ─── 2. NOTEBOOK AUDIO OVERVIEW (2-HOST CONVERSATIONAL BRIEFING + REAL PLAYABLE AUDIO) ─── */

async function createNotebookAudioOverview(db, {
  topic = 'Welcome to Upper Room DFW',
  sourceText = '',
  churchSlug = '',
  hostA = 'Sarah',
  hostB = 'David',
  synthesizeAudio = true,
  provider = 'auto',
  model = '',
  audioProvider = 'auto',
  ownerEmail = 'admin',
  clientId = null,
} = {}) {
  const church = getChurchContext(db, churchSlug);
  const context = [
    church ? `Verified Church: ${church.name} in ${church.area} (${church.denomination || church.category}). Service Times: ${church.times || 'Sunday mornings'}. Bio: ${String(church.description || '').slice(0, 600)}` : '',
    sourceText ? `Notebook Source Material:\n${String(sourceText).slice(0, 4000)}` : '',
  ].filter(Boolean).join('\n\n');

  const prompt = `Create a warm, engaging NotebookLM-style 2-host Audio Overview podcast script about: "${topic}".
Hosts: ${hostA} (warm community guide) and ${hostB} (insightful local DFW ministry researcher).

${context || 'Context: Upper Room DFW connects families with 89+ verified churches across Dallas, Fort Worth, Arlington, Plano, Frisco, and Irving.'}

Return ONLY valid JSON:
{
  "title": "Episode title",
  "summary": "2-sentence episode overview",
  "durationEstimate": "2 min",
  "chapters": [
    { "time": "0:00", "label": "Welcome & DFW Context" },
    { "time": "0:45", "label": "Key Ministry Highlights" },
    { "time": "1:30", "label": "How Families Can Connect" }
  ],
  "dialogue": [
    { "speaker": "${hostA}", "text": "Natural spoken line (1-2 sentences)" },
    { "speaker": "${hostB}", "text": "Natural spoken reply (1-2 sentences)" }
  ],
  "takeaways": ["Key takeaway 1", "Key takeaway 2", "Key takeaway 3"]
}
Keep dialogue to 6 crisp, natural spoken turns total (~140-190 words total) so audio synthesis is fast and crisp.`;

  const ai = await generateTextSmart(db, prompt, {
    clientId,
    provider,
    model,
    systemInstruction: 'You produce crisp, authentic NotebookLM-style audio overviews for Upper Room DFW. Output strictly valid JSON.',
    maxOutputTokens: 1400,
    temperature: 0.45,
  });

  let episode;
  try {
    episode = parseJsonLoose(ai.text);
  } catch {
    episode = {
      title: `Audio Overview: ${topic}`,
      summary: `A concise two-host audio briefing prepared by Upper Room DFW AI Studio for ${topic}.`,
      durationEstimate: '1 min 30 sec',
      chapters: [
        { time: '0:00', label: 'Introduction' },
        { time: '0:45', label: 'Key Insights' },
      ],
      dialogue: [
        { speaker: hostA, text: `Welcome to Upper Room DFW Audio Overview! Today we are exploring ${topic}.` },
        { speaker: hostB, text: church ? `${church.name} in ${church.area} is one of our verified North Texas communities welcoming families every week.` : 'Families across Dallas, Fort Worth, Arlington, Plano, and Frisco use Upper Room DFW to discover verified churches and upcoming worship events.' },
        { speaker: hostA, text: 'Visit upperroomdfw.com to explore service times, save favorites, and message pastors directly.' },
      ],
      takeaways: ['Grounded in verified Upper Room DFW directory records.', 'Ready to share with church visitors and small groups.'],
    };
  }

  let audio = { audioUrl: null, provider: 'none', model: '' };
  if (synthesizeAudio) {
    audio = await generateSpeechSmart(db, episode.dialogue || [], { clientId, provider: audioProvider });
  }

  const saved = saveCreation(db, {
    ownerEmail,
    clientId,
    kind: 'notebook-audio',
    title: episode.title || topic,
    provider: ai.provider,
    model: ai.model,
    prompt: topic,
    resultObj: { episode, audioProvider: audio.provider, audioModel: audio.model },
    mediaUrl: audio.audioUrl && !audio.audioUrl.startsWith('data:') ? audio.audioUrl : '',
  });

  return {
    ok: true,
    id: saved.id,
    createdAt: saved.createdAt,
    provider: ai.provider,
    model: ai.model,
    fallbackUsed: ai.fallbackUsed,
    episode,
    audio,
  };
}

/* ─── 3. VISUAL STUDIO (NANO BANANA + FAL AI FLUX FLYERS / BANNERS / SOCIAL GRAPHICS) ─── */

const VISUAL_PRESETS = {
  'event-flyer': 'Vibrant modern church community event background poster, warm sunlight, welcoming Dallas–Fort Worth aesthetic, clean negative space for typography, ultra-crisp editorial photography',
  'sermon-slide': 'Minimalist widescreen 16:9 church sermon title background, cinematic golden hour sky over modern sanctuary architecture, calm reverent atmosphere, no garbled text',
  'social-card': 'Clean square Instagram church welcome graphic backdrop, warm hospitality lighting, modern editorial design, subtle sky blue and gold palette',
  'church-banner': 'Wide architectural hero banner of a welcoming North Texas community church with warm glowing windows at dusk and Dallas skyline glow',
  'flow-storyboard': 'Cinematic film still frame for Google Flow church welcome reel, warm lens flare, joyful multi-generational families greeting each other in bright atrium',
};

async function createVisualAsset(db, {
  prompt = '',
  churchSlug = '',
  preset = 'event-flyer',
  provider = 'auto',
  model = '',
  aspectRatio = '16:9',
  ownerEmail = 'admin',
  clientId = null,
} = {}) {
  const church = getChurchContext(db, churchSlug);
  const styleHint = VISUAL_PRESETS[preset] || VISUAL_PRESETS['event-flyer'];
  const fullPrompt = [
    String(prompt || (church ? `${church.name} in ${church.area} Sunday worship welcome graphic` : 'Dallas Fort Worth community church worship gathering')).trim(),
    church ? `Context: ${church.name}, ${church.area}, Texas.` : 'Context: Dallas–Fort Worth, Texas.',
    styleHint,
  ].join(' — ');

  const img = await generateImageSmart(db, fullPrompt, { clientId, provider, model, aspectRatio });
  const saved = saveCreation(db, {
    ownerEmail,
    clientId,
    kind: 'visual',
    title: String(prompt || preset).slice(0, 120),
    provider: img.provider,
    model: img.model,
    prompt: fullPrompt,
    resultObj: { preset, aspectRatio, fallbackUsed: !!img.fallbackUsed },
    mediaUrl: img.imageUrl && !img.imageUrl.startsWith('data:') ? img.imageUrl : '',
  });

  return {
    ok: true,
    id: saved.id,
    createdAt: saved.createdAt,
    preset,
    prompt: fullPrompt,
    ...img,
  };
}

/* ─── 4. MULTI-MODEL CONTENT, STUDY GUIDE, GOOGLE FLOW SCRIPT & TASKS STUDIO ─── */

const CONTENT_MODE_PROMPTS = {
  'notebook-briefing': 'Create a structured Notebook Study Guide & Visitor Briefing with: (1) Executive Summary, (2) 5 Key Highlights, (3) 5 Visitor FAQs with clear answers, and (4) Small-Group Discussion Questions.',
  'sermon-to-blog': 'Transform this topic/notes into a publish-ready Dallas–Fort Worth local SEO blog article with an H1 title, meta description (<155 chars), 4 scannable H2 sections, local DFW context, and a warm CTA.',
  'outreach-campaign': 'Create a complete church outreach kit: (1) Welcome Email (subject + body), (2) 2 short SMS reminders (<160 chars each), and (3) 3 social media captions (Instagram/Facebook/X) tailored to DFW families.',
  'flow-video-script': 'Write a 30-second Google Flow / Veo church welcome reel production brief with 4 timed scenes (0-7s, 7-15s, 15-23s, 23-30s), exact camera/visual prompts for AI video generation, voiceover script, and uplifting music cue.',
  'tasks-plan': 'Create a Gemini Tasks-style 30-Day Church Growth Action Plan organized into 4 weekly sprints with concrete, measurable tasks for local SEO, visitor follow-up, community events, and digital outreach.',
};

async function createContentPack(db, {
  mode = 'notebook-briefing',
  topic = 'Welcoming New Families in Dallas–Fort Worth',
  sourceText = '',
  churchSlug = '',
  provider = 'auto',
  model = '',
  ownerEmail = 'admin',
  clientId = null,
} = {}) {
  const church = getChurchContext(db, churchSlug);
  const instruction = CONTENT_MODE_PROMPTS[mode] || CONTENT_MODE_PROMPTS['notebook-briefing'];
  const fullPrompt = [
    `Task: ${instruction}`,
    `Topic: ${topic}`,
    church ? `Church Context: ${church.name} (${church.area}, ${church.denomination || church.category}). Times: ${church.times || 'Sundays'}. Bio: ${String(church.description || '').slice(0, 600)}` : '',
    sourceText ? `Source Material / Sermon Notes:\n${String(sourceText).slice(0, 4500)}` : '',
  ].filter(Boolean).join('\n\n');

  const ai = await generateTextSmart(db, fullPrompt, {
    clientId,
    provider,
    model,
    systemInstruction: 'You are the Upper Room DFW Editorial & Ministry Strategy Assistant. Write clear, warm, practical, publication-ready markdown grounded in North Texas faith communities.',
    maxOutputTokens: 1800,
    temperature: 0.4,
  });

  const saved = saveCreation(db, {
    ownerEmail,
    clientId,
    kind: mode,
    title: String(topic).slice(0, 120),
    provider: ai.provider,
    model: ai.model,
    prompt: topic,
    resultObj: { mode, content: ai.text, fallbackUsed: ai.fallbackUsed },
  });

  return {
    ok: true,
    id: saved.id,
    createdAt: saved.createdAt,
    mode,
    provider: ai.provider,
    model: ai.model,
    fallbackUsed: ai.fallbackUsed,
    content: ai.text,
  };
}

module.exports = {
  createInfographic,
  createNotebookAudioOverview,
  createVisualAsset,
  createContentPack,
  listCreations,
  deleteCreation,
  renderInfographicSvg,
};
