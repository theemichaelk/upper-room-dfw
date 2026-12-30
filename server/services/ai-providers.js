/**
 * Upper Room DFW — Multi-Provider AI Router (Gemini + OpenRouter + Fal AI)
 *
 * Manages platform-wide (Admin DB + .env) and optional Member BYOK keys for:
 *  - Google Gemini (Gemini 4 Carbon / Neon / Hydrogen, Gemini 3.5/3.8, Nano Banana Image, Gemini Multi-Speaker TTS, Lyria Audio)
 *  - OpenRouter (430+ models: Gemini 4, Claude 5.5, DeepSeek v4.1, Llama, GPT)
 *  - Fal AI (Flux Schnell / Dev image generation, Kokoro TTS audio, video/motion pipelines)
 *
 * Automatically fails over across connected providers so Admin & Church Partners always get reliable results.
 */
const { getIntegrationSettings, setIntegrationSettings } = require('./platform-settings');
const antigravityCli = require('./antigravity-cli');

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const FAL_API_BASE = 'https://fal.run';

const AI_PROVIDERS = ['antigravity-cli', 'gemini', 'openrouter', 'fal'];

const MODEL_CATALOG = {
  'antigravity-cli': {
    label: 'Antigravity CLI Headless (Primary Local Engine)',
    text: [
      { id: 'gemini-4-carbon-low', label: 'Antigravity · Gemini 4 Carbon (Fast Flagship Primary)' },
      { id: 'gemini-4-carbon-medium', label: 'Antigravity · Gemini 4 Carbon (Flagship Medium)' },
      { id: 'gemini-4-hydrogen-low', label: 'Antigravity · Gemini 4 Hydrogen (Fast Low)' },
      { id: 'gemini-4-hydrogen-medium', label: 'Antigravity · Gemini 4 Hydrogen (Medium)' },
      { id: 'gemini-4-neon-low', label: 'Antigravity · Gemini 4 Neon (Fast Creative)' },
      { id: 'gemini-4-neon-medium', label: 'Antigravity · Gemini 4 Neon (Medium)' },
      { id: 'claude-sonnet-5-5-low', label: 'Antigravity · Claude Sonnet 5.5 (Low)' },
      { id: 'claude-opus-5-5-low', label: 'Antigravity · Claude Opus 5.5 (Low)' },
    ],
  },
  gemini: {
    label: 'Google Gemini Arsenal',
    text: [
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast & Reliable)' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Next-Gen Efficient)' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (High-Speed Creative)' },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Flagship Reasoning)' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Balanced)' },
    ],
    image: [
      { id: 'gemini-nano-banana-3', label: 'Nano Banana 3 (Gemini Native Image)' },
      { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (Fast Visuals)' },
      { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image' },
    ],
    audio: [
      { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS (Notebook Multi-Speaker)' },
      { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS (Studio Audio)' },
      { id: 'lyria-3-pro-preview', label: 'Lyria 3 Pro (Ambient / Worship Music)' },
    ],
  },
  openrouter: {
    label: 'OpenRouter Multi-Model Gateway',
    text: [
      { id: 'google/gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (via OpenRouter)' },
      { id: 'google/gemini-4-neon', label: 'Gemini 4 Neon (via OpenRouter)' },
      { id: 'google/gemini-4-carbon', label: 'Gemini 4 Carbon (via OpenRouter)' },
      { id: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek v4.1 Flash (Fast Writing & SEO)' },
      { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (Editorial & Long-Form)' },
      { id: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5 (Rapid Summaries)' },
    ],
  },
  fal: {
    label: 'Fal AI Visual & Voice Media Engine',
    image: [
      { id: 'fal-ai/flux/schnell', label: 'FLUX.1 Schnell (Sub-Second Flyers & Banners)' },
      { id: 'fal-ai/flux/dev', label: 'FLUX.1 Dev (High-Detail Editorial Art)' },
      { id: 'fal-ai/ideogram/v2', label: 'Ideogram v2 (Poster Typography & Event Flyers)' },
    ],
    audio: [
      { id: 'fal-ai/kokoro/american-english', label: 'Kokoro American English (Natural Podcast Voice)' },
    ],
  },
};

const DEFAULT_POLICY = {
  allowStandardStudio: true,
  allowPremiumStudio: true,
  allowMemberByok: true,
  preferAntigravityCli: true,
  defaultTextProvider: 'auto',
  defaultImageProvider: 'auto',
  defaultAudioProvider: 'auto',
};

function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function getEnvDefaults(provider) {
  if (provider === 'antigravity-cli') {
    return {
      apiKey: '',
      model: (process.env.ANTIGRAVITY_CLI_MODEL || 'gemini-4-carbon-low').trim(),
    };
  }
  if (provider === 'gemini') {
    return {
      apiKey: (process.env.GEMINI_API_KEY || '').trim(),
      model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
      reasoningModel: (process.env.GEMINI_REASONING_MODEL || 'gemini-4-hydrogen').trim(),
      imageModel: (process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3').trim(),
      audioModel: (process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts').trim(),
    };
  }
  if (provider === 'openrouter') {
    return {
      apiKey: (process.env.OPENROUTER_API_KEY || '').trim(),
      model: (process.env.OPENROUTER_MODEL || 'google/gemini-4-hydrogen').trim(),
    };
  }
  if (provider === 'fal') {
    return {
      apiKey: (process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim(),
      imageModel: (process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/schnell').trim(),
      audioModel: (process.env.FAL_AUDIO_MODEL || 'fal-ai/kokoro/american-english').trim(),
    };
  }
  return {};
}

function getPolicy(db) {
  if (!db) return { ...DEFAULT_POLICY };
  const stored = getIntegrationSettings(db, 'ai_studio_policy') || {};
  return { ...DEFAULT_POLICY, ...stored };
}

function updatePolicy(db, patch = {}) {
  const next = {
    ...getPolicy(db),
    ...(patch.allowStandardStudio !== undefined ? { allowStandardStudio: !!patch.allowStandardStudio } : {}),
    ...(patch.allowPremiumStudio !== undefined ? { allowPremiumStudio: !!patch.allowPremiumStudio } : {}),
    ...(patch.allowMemberByok !== undefined ? { allowMemberByok: !!patch.allowMemberByok } : {}),
    ...(patch.preferAntigravityCli !== undefined ? { preferAntigravityCli: !!patch.preferAntigravityCli } : {}),
    ...(patch.preferGeminiCli !== undefined && patch.preferAntigravityCli === undefined ? { preferAntigravityCli: !!patch.preferGeminiCli } : {}),
    ...(patch.defaultTextProvider ? { defaultTextProvider: String(patch.defaultTextProvider) } : {}),
    ...(patch.defaultImageProvider ? { defaultImageProvider: String(patch.defaultImageProvider) } : {}),
    ...(patch.defaultAudioProvider ? { defaultAudioProvider: String(patch.defaultAudioProvider) } : {}),
  };
  setIntegrationSettings(db, 'ai_studio_policy', next);
  return next;
}

function getMemberByokKey(db, clientId, provider) {
  if (!db || !clientId) return '';
  try {
    const row = db.prepare('SELECT data_json FROM clients WHERE id = ?').get(clientId);
    if (!row?.data_json) return '';
    const data = JSON.parse(row.data_json);
    const cfg = data?.integrations?.[provider];
    if (cfg && cfg.enabled !== false && cfg.apiKey && String(cfg.apiKey).trim().length > 6) {
      return String(cfg.apiKey).trim();
    }
  } catch { /* ignore */ }
  return '';
}

function resolveProviderConfig(db, provider, { clientId = null, preferByok = true } = {}) {
  if (provider === 'antigravity-cli') {
    const cliStatus = antigravityCli.getAntigravityCliStatus();
    const envCfg = getEnvDefaults('antigravity-cli');
    const dbCfg = db ? (getIntegrationSettings(db, 'ai_provider_antigravity-cli') || {}) : {};
    const policy = getPolicy(db);
    const enabled = !!cliStatus.available && dbCfg.enabled !== false && policy.preferAntigravityCli !== false;
    return {
      provider: 'antigravity-cli',
      enabled,
      apiKey: '',
      apiKeySet: !!cliStatus.available,
      apiKeyMasked: cliStatus.version ? `agy v${cliStatus.version} (${cliStatus.authMode})` : '',
      source: cliStatus.available ? 'antigravity-cli' : 'unavailable',
      model: dbCfg.model || envCfg.model || 'gemini-4-carbon-low',
      cliStatus,
      updatedAt: dbCfg.updatedAt || null,
    };
  }
  const envCfg = getEnvDefaults(provider);
  const dbCfg = db ? (getIntegrationSettings(db, `ai_provider_${provider}`) || {}) : {};
  const policy = getPolicy(db);
  const byokKey = preferByok && policy.allowMemberByok ? getMemberByokKey(db, clientId, provider) : '';

  const adminKey = String(dbCfg.apiKey || '').trim();
  const effectiveKey = byokKey || adminKey || envCfg.apiKey || '';
  const source = byokKey ? 'member-byok' : (adminKey ? 'admin-db' : (envCfg.apiKey ? 'env' : 'none'));
  const enabled = dbCfg.enabled !== false && !!effectiveKey;

  return {
    provider,
    enabled,
    apiKey: effectiveKey,
    apiKeySet: !!effectiveKey,
    apiKeyMasked: maskSecret(effectiveKey),
    source,
    model: dbCfg.model || envCfg.model || '',
    reasoningModel: dbCfg.reasoningModel || envCfg.reasoningModel || '',
    imageModel: dbCfg.imageModel || envCfg.imageModel || '',
    audioModel: dbCfg.audioModel || envCfg.audioModel || '',
    updatedAt: dbCfg.updatedAt || null,
  };
}

function getPublicProviderStatus(db, { clientId = null } = {}) {
  const providers = {};
  for (const p of AI_PROVIDERS) {
    const cfg = resolveProviderConfig(db, p, { clientId });
    providers[p] = {
      provider: p,
      label: MODEL_CATALOG[p].label,
      enabled: cfg.enabled,
      apiKeySet: cfg.apiKeySet,
      apiKeyMasked: cfg.apiKeyMasked,
      source: cfg.source,
      model: cfg.model,
      reasoningModel: cfg.reasoningModel,
      imageModel: cfg.imageModel,
      audioModel: cfg.audioModel,
      cliStatus: cfg.cliStatus || null,
      updatedAt: cfg.updatedAt,
    };
  }
  return {
    providers,
    policy: getPolicy(db),
    catalog: MODEL_CATALOG,
  };
}

function updateAdminProvider(db, provider, patch = {}) {
  if (!AI_PROVIDERS.includes(provider)) throw new Error(`Unknown AI provider: ${provider}`);
  const prev = getIntegrationSettings(db, `ai_provider_${provider}`) || {};
  const next = {
    ...prev,
    enabled: patch.enabled !== undefined ? !!patch.enabled : (prev.enabled !== false),
    updatedAt: new Date().toISOString(),
  };
  if (patch.clearApiKey) {
    delete next.apiKey;
  } else if (patch.apiKey && String(patch.apiKey).trim() && !String(patch.apiKey).includes('••••')) {
    next.apiKey = String(patch.apiKey).trim();
  }
  if (patch.model !== undefined) next.model = String(patch.model || '').trim();
  if (patch.reasoningModel !== undefined) next.reasoningModel = String(patch.reasoningModel || '').trim();
  if (patch.imageModel !== undefined) next.imageModel = String(patch.imageModel || '').trim();
  if (patch.audioModel !== undefined) next.audioModel = String(patch.audioModel || '').trim();

  setIntegrationSettings(db, `ai_provider_${provider}`, next);
  const resolved = resolveProviderConfig(db, provider, { preferByok: false });
  return {
    provider,
    enabled: resolved.enabled,
    apiKeySet: resolved.apiKeySet,
    apiKeyMasked: resolved.apiKeyMasked,
    source: resolved.source,
    model: resolved.model,
    reasoningModel: resolved.reasoningModel,
    imageModel: resolved.imageModel,
    audioModel: resolved.audioModel,
    updatedAt: resolved.updatedAt,
  };
}

/* ─── LOW-LEVEL PROVIDER CALLS ─── */

async function callGeminiText(apiKey, model, prompt, { systemInstruction = '', maxOutputTokens = 1400, temperature = 0.35, responseMimeType = '', timeoutMs = 25000 } = {}) {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const generationConfig = { temperature, maxOutputTokens };
  if (responseMimeType) generationConfig.responseMimeType = responseMimeType;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: String(prompt || '').slice(0, 14000) }] }],
    generationConfig,
  };
  if (systemInstruction) {
    payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Gemini (${model}) HTTP ${res.status}: ${json?.error?.message || 'Request failed'}`);
    }
    const text = (json?.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    if (!text) throw new Error(`Gemini (${model}) returned empty text`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouterText(apiKey, model, prompt, { systemInstruction = '', maxOutputTokens = 1400, temperature = 0.35, timeoutMs = 25000 } = {}) {
  const messages = [];
  if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
  messages.push({ role: 'user', content: String(prompt || '').slice(0, 14000) });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'https://upperroomdfw.com',
        'X-Title': 'Upper Room DFW AI Studio',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxOutputTokens,
        temperature,
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`OpenRouter (${model}) HTTP ${res.status}: ${json?.error?.message || 'Request failed'}`);
    }
    const msg = json?.choices?.[0]?.message || {};
    const text = String(msg.content || msg.reasoning || '').trim();
    if (!text) throw new Error(`OpenRouter (${model}) returned empty text`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Smart text router with automatic cross-provider failover (Option A):
 *  - `provider: 'auto' | 'antigravity-cli' | 'gemini' | 'openrouter'`
 *  - In 'auto' mode (when preferAntigravityCli is enabled & local `agy` is available),
 *    invokes official Antigravity CLI (`agy`) Headless Mode FIRST, then fails over seamlessly
 *    to Gemini REST API -> OpenRouter.
 */
async function generateTextSmart(db, prompt, opts = {}) {
  const { clientId = null, provider = 'auto', model = '' } = opts;
  const cliCfg = resolveProviderConfig(db, 'antigravity-cli', { clientId });
  const gCfg = resolveProviderConfig(db, 'gemini', { clientId });
  const orCfg = resolveProviderConfig(db, 'openrouter', { clientId });
  const errors = [];

  const attempts = [];
  if (provider === 'openrouter') {
    if (orCfg.enabled) attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: model || orCfg.model || 'deepseek/deepseek-v4.1-flash' });
    if (orCfg.enabled && model && model !== 'deepseek/deepseek-v4.1-flash') {
      attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: 'deepseek/deepseek-v4.1-flash' });
    }
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: gCfg.model || 'gemini-3.5-flash-lite' });
  } else if (provider === 'gemini') {
    if (gCfg.enabled) {
      const primaryGemini = model || gCfg.model || 'gemini-3.5-flash-lite';
      attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: primaryGemini });
      if (primaryGemini !== 'gemini-3.5-flash-lite') {
        attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: 'gemini-3.5-flash-lite' });
      }
    }
    if (orCfg.enabled) {
      attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: orCfg.model || 'google/gemini-4-hydrogen' });
    }
  } else {
    // 'auto' or 'antigravity-cli' -> Option A: Official Antigravity CLI (`agy`) Headless FIRST, then Gemini REST API -> OpenRouter
    if (cliCfg.enabled) {
      const primaryAgy = (provider === 'antigravity-cli' && model) ? model : (cliCfg.model || 'gemini-4-carbon-low');
      attempts.push({ provider: 'antigravity-cli', key: '', model: primaryAgy });
      if (primaryAgy !== 'gemini-4-carbon-low') {
        attempts.push({ provider: 'antigravity-cli', key: '', model: 'gemini-4-carbon-low' });
      }
    }
    if (gCfg.enabled) {
      const primaryGemini = gCfg.model || 'gemini-3.5-flash-lite';
      attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: primaryGemini });
      if (primaryGemini !== 'gemini-3.5-flash-lite') {
        attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: 'gemini-3.5-flash-lite' });
      }
    }
    if (orCfg.enabled) {
      attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: orCfg.model || 'google/gemini-4-hydrogen' });
      attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: 'deepseek/deepseek-v4.1-flash' });
    }
  }

  for (let i = 0; i < attempts.length; i += 1) {
    const a = attempts[i];
    try {
      let text = '';
      let usedModel = a.model;
      if (a.provider === 'antigravity-cli') {
        const cliOut = await antigravityCli.runAntigravityCliText(prompt, {
          systemInstruction: opts.systemInstruction || '',
          model: a.model,
          timeoutMs: Math.max(60000, opts.timeoutMs || 60000),
        });
        text = cliOut.text;
        usedModel = cliOut.model || a.model;
      } else if (a.provider === 'gemini') {
        text = await callGeminiText(a.key, a.model, prompt, opts);
      } else {
        text = await callOpenRouterText(a.key, a.model, prompt, opts);
      }
      return {
        text,
        provider: a.provider,
        model: usedModel,
        fallbackUsed: i > 0,
        attempts: i + 1,
      };
    } catch (err) {
      errors.push(`${a.provider}/${a.model}: ${err.message}`);
    }
  }

  throw new Error(errors.length ? `All AI providers failed — ${errors.join(' | ')}` : 'No AI provider keys configured');
}

/* ─── IMAGE GENERATION (NANO BANANA + FAL AI FLUX) ─── */

async function callGeminiNanoBanana(apiKey, model, prompt, timeoutMs = 30000) {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: String(prompt || '').slice(0, 2000) }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Nano Banana (${model}) HTTP ${res.status}: ${json?.error?.message || 'failed'}`);
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const img = parts.find((p) => p.inlineData?.data);
    if (!img) throw new Error(`Nano Banana (${model}) returned no image bytes`);
    const mime = img.inlineData.mimeType || 'image/png';
    return {
      imageUrl: `data:${mime};base64,${img.inlineData.data}`,
      mimeType: mime,
      provider: 'gemini',
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callFalImage(apiKey, model, prompt, { aspectRatio = 'landscape_16_9', timeoutMs = 30000 } = {}) {
  const sizeMap = {
    '16:9': 'landscape_16_9',
    '4:3': 'landscape_4_3',
    '1:1': 'square_hd',
    '9:16': 'portrait_16_9',
    '3:4': 'portrait_4_3',
  };
  const imageSize = sizeMap[aspectRatio] || 'landscape_16_9';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${FAL_API_BASE}/${model}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${apiKey}`,
      },
      body: JSON.stringify({
        prompt: String(prompt || '').slice(0, 2000),
        image_size: imageSize,
        num_images: 1,
        ...(model.includes('schnell') ? { num_inference_steps: 4 } : {}),
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Fal AI (${model}) HTTP ${res.status}: ${json?.detail || json?.error || 'failed'}`);
    const imgUrl = json?.images?.[0]?.url;
    if (!imgUrl) throw new Error(`Fal AI (${model}) returned no image URL`);
    return {
      imageUrl: imgUrl,
      mimeType: json?.images?.[0]?.content_type || 'image/jpeg',
      width: json?.images?.[0]?.width || null,
      height: json?.images?.[0]?.height || null,
      provider: 'fal',
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouterImage(apiKey, model, prompt, { aspectRatio = '16:9', timeoutMs = 40000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'https://upperroomdfw.com',
        'X-Title': 'Upper Room DFW AI Studio',
      },
      body: JSON.stringify({
        model,
        modalities: ['image', 'text'],
        image_config: { aspect_ratio: aspectRatio },
        messages: [
          { role: 'user', content: String(prompt || '').slice(0, 2000) },
        ],
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`OpenRouter Image (${model}) HTTP ${res.status}: ${json?.error?.message || 'failed'}`);
    const msg = json?.choices?.[0]?.message || {};
    let imageUrl = msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url || '';
    if (!imageUrl && Array.isArray(msg.content)) {
      const imgPart = msg.content.find((p) => p?.type === 'image_url' && p?.image_url?.url);
      imageUrl = imgPart?.image_url?.url || '';
    }
    if (!imageUrl && typeof msg.content === 'string') {
      const dataMatch = msg.content.match(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/);
      if (dataMatch) imageUrl = dataMatch[0];
    }
    if (!imageUrl) throw new Error(`OpenRouter Image (${model}) returned no image`);
    const mimeMatch = imageUrl.match(/^data:(image\/[a-z+]+);base64,/i);
    return {
      imageUrl,
      mimeType: mimeMatch ? mimeMatch[1] : 'image/png',
      provider: 'openrouter',
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function generateImageSmart(db, prompt, { clientId = null, provider = 'auto', model = '', aspectRatio = '16:9' } = {}) {
  const gCfg = resolveProviderConfig(db, 'gemini', { clientId });
  const fCfg = resolveProviderConfig(db, 'fal', { clientId });
  const orCfg = resolveProviderConfig(db, 'openrouter', { clientId });
  const errors = [];

  const attempts = [];
  if (provider === 'openrouter') {
    if (orCfg.enabled) attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: model || orCfg.imageModel || 'google/gemini-2.5-flash-image' });
    if (fCfg.enabled) attempts.push({ provider: 'fal', key: fCfg.apiKey, model: fCfg.imageModel || 'fal-ai/flux/schnell' });
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: gCfg.imageModel || 'gemini-nano-banana-3' });
  } else if (provider === 'gemini') {
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: model || gCfg.imageModel || 'gemini-nano-banana-3' });
    if (fCfg.enabled) attempts.push({ provider: 'fal', key: fCfg.apiKey, model: fCfg.imageModel || 'fal-ai/flux/schnell' });
    if (orCfg.enabled) attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: orCfg.imageModel || 'google/gemini-2.5-flash-image' });
  } else {
    // 'fal' or 'auto': Fal FLUX -> Gemini Nano Banana -> OpenRouter Image fallback
    if (fCfg.enabled) attempts.push({ provider: 'fal', key: fCfg.apiKey, model: (provider === 'fal' && model) ? model : (fCfg.imageModel || 'fal-ai/flux/schnell') });
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: gCfg.imageModel || 'gemini-nano-banana-3' });
    if (orCfg.enabled) attempts.push({ provider: 'openrouter', key: orCfg.apiKey, model: orCfg.imageModel || 'google/gemini-2.5-flash-image' });
  }

  for (let i = 0; i < attempts.length; i += 1) {
    const a = attempts[i];
    try {
      const out = a.provider === 'gemini'
        ? await callGeminiNanoBanana(a.key, a.model, prompt)
        : a.provider === 'openrouter'
          ? await callOpenRouterImage(a.key, a.model, prompt, { aspectRatio })
          : await callFalImage(a.key, a.model, prompt, { aspectRatio });
      return { ...out, fallbackUsed: i > 0 };
    } catch (err) {
      errors.push(`${a.provider}/${a.model}: ${err.message}`);
    }
  }
  throw new Error(errors.length ? `All visual providers failed — ${errors.join(' | ')}` : 'No visual AI keys configured');
}

/* ─── NOTEBOOK AUDIO SYNTHESIS (GEMINI MULTI-SPEAKER TTS + FAL AI KOKORO TTS) ─── */

function pcm16ToWavBase64(pcmBase64, sampleRate = 24000, channels = 1) {
  const pcm = Buffer.from(pcmBase64, 'base64');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return 'data:audio/wav;base64,' + Buffer.concat([header, pcm]).toString('base64');
}

async function callGeminiTts(apiKey, model, dialogue, timeoutMs = 30000) {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const scriptText = Array.isArray(dialogue)
    ? dialogue.map((d) => `${d.speaker}: ${d.text}`).join('\n')
    : String(dialogue || '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: scriptText.slice(0, 2600) }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini TTS (${model}) HTTP ${res.status}: ${json?.error?.message || 'failed'}`);
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const audio = parts.find((p) => p.inlineData?.data);
    if (!audio) throw new Error('Gemini TTS returned no audio bytes');
    const mime = audio.inlineData.mimeType || 'audio/L16;rate=24000';
    const audioUrl = /audio\/L16|pcm/i.test(mime)
      ? pcm16ToWavBase64(audio.inlineData.data, 24000, 1)
      : `data:${mime};base64,${audio.inlineData.data}`;
    return { audioUrl, mimeType: 'audio/wav', provider: 'gemini', model };
  } finally {
    clearTimeout(timer);
  }
}

async function callFalKokoroTts(apiKey, model, text, { voice = 'af_heart', timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${FAL_API_BASE}/${model}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${apiKey}`,
      },
      body: JSON.stringify({
        prompt: String(text || '').slice(0, 1800),
        voice,
      }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Fal Audio (${model}) HTTP ${res.status}: ${json?.detail || json?.error || 'failed'}`);
    const audioUrl = json?.audio?.url;
    if (!audioUrl) throw new Error('Fal Audio returned no audio URL');
    return { audioUrl, mimeType: json?.audio?.content_type || 'audio/wav', provider: 'fal', model };
  } finally {
    clearTimeout(timer);
  }
}

async function generateSpeechSmart(db, dialogue, { clientId = null, provider = 'auto' } = {}) {
  const gCfg = resolveProviderConfig(db, 'gemini', { clientId });
  const fCfg = resolveProviderConfig(db, 'fal', { clientId });
  const plainScript = Array.isArray(dialogue)
    ? dialogue.map((d) => `${d.speaker} says: ${d.text}`).join(' ')
    : String(dialogue || '');
  const errors = [];

  const attempts = [];
  if (provider === 'gemini') {
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: gCfg.audioModel || 'gemini-3.8-flash-lite-tts' });
    if (fCfg.enabled) attempts.push({ provider: 'fal', key: fCfg.apiKey, model: fCfg.audioModel || 'fal-ai/kokoro/american-english' });
  } else {
    // 'fal' or 'auto': Fal Kokoro delivers fast hosted WAV URLs, Gemini TTS fallback
    if (fCfg.enabled) attempts.push({ provider: 'fal', key: fCfg.apiKey, model: fCfg.audioModel || 'fal-ai/kokoro/american-english' });
    if (gCfg.enabled) attempts.push({ provider: 'gemini', key: gCfg.apiKey, model: gCfg.audioModel || 'gemini-3.8-flash-lite-tts' });
  }

  for (let i = 0; i < attempts.length; i += 1) {
    const a = attempts[i];
    try {
      const out = a.provider === 'gemini'
        ? await callGeminiTts(a.key, a.model, dialogue)
        : await callFalKokoroTts(a.key, a.model, plainScript);
      return { ...out, fallbackUsed: i > 0 };
    } catch (err) {
      errors.push(`${a.provider}/${a.model}: ${err.message}`);
    }
  }
  return { audioUrl: null, provider: 'browser-tts', model: 'speechSynthesis', error: errors.join(' | ') };
}

/* ─── LIVE CONNECTION PROBE ─── */

async function testProviderConnection(db, provider, { clientId = null } = {}) {
  if (!AI_PROVIDERS.includes(provider)) throw new Error(`Unknown provider: ${provider}`);
  const cfg = resolveProviderConfig(db, provider, { clientId });
  const start = Date.now();
  try {
    if (provider === 'antigravity-cli') {
      const cliStatus = antigravityCli.getAntigravityCliStatus(true);
      if (!cliStatus.available) {
        return { ok: false, provider, source: 'unavailable', latencyMs: Date.now() - start, detail: cliStatus.reason };
      }
      const primaryModel = cfg.model || 'gemini-4-carbon-low';
      let out;
      try {
        out = await antigravityCli.runAntigravityCliText('Reply with one word: CONNECTED', {
          model: primaryModel,
          timeoutMs: 60000,
        });
      } catch (firstErr) {
        if (primaryModel !== 'gemini-4-carbon-low') {
          out = await antigravityCli.runAntigravityCliText('Reply with one word: CONNECTED', {
            model: 'gemini-4-carbon-low',
            timeoutMs: 60000,
          });
        } else {
          throw firstErr;
        }
      }
      return {
        ok: true,
        provider,
        model: out.model,
        source: 'antigravity-cli',
        version: out.version,
        latencyMs: Date.now() - start,
        detail: `Antigravity CLI v${out.version} live reply: ${out.text.slice(0, 60)}`,
      };
    }
    if (!cfg.apiKey) {
      return { ok: false, provider, detail: 'No API key configured for this provider.' };
    }
    if (provider === 'gemini') {
      const model = cfg.model || 'gemini-3.5-flash-lite';
      const reply = await callGeminiText(cfg.apiKey, model, 'Reply with one word: CONNECTED', { maxOutputTokens: 128, timeoutMs: 15000 });
      return { ok: true, provider, model, source: cfg.source, latencyMs: Date.now() - start, detail: `Live reply: ${reply.slice(0, 60)}` };
    }
    if (provider === 'openrouter') {
      const model = cfg.model || 'google/gemini-4-hydrogen';
      const reply = await callOpenRouterText(cfg.apiKey, model, 'Reply with one word: CONNECTED', { maxOutputTokens: 256, timeoutMs: 20000 });
      return { ok: true, provider, model, source: cfg.source, latencyMs: Date.now() - start, detail: `Live reply: ${reply.slice(0, 60)}` };
    }
    if (provider === 'fal') {
      const model = cfg.imageModel || 'fal-ai/flux/schnell';
      const out = await callFalImage(cfg.apiKey, model, 'Minimalist blue and gold sunrise emblem, flat vector', { aspectRatio: '1:1', timeoutMs: 25000 });
      return { ok: true, provider, model, source: cfg.source, latencyMs: Date.now() - start, detail: `Live visual ready (${out.mimeType})` };
    }
  } catch (err) {
    return { ok: false, provider, source: cfg.source, latencyMs: Date.now() - start, detail: err.message };
  }
}

module.exports = {
  AI_PROVIDERS,
  MODEL_CATALOG,
  getPolicy,
  updatePolicy,
  resolveProviderConfig,
  getPublicProviderStatus,
  updateAdminProvider,
  generateTextSmart,
  generateImageSmart,
  generateSpeechSmart,
  testProviderConnection,
};
