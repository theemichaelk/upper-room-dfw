/**
 * Upper Room DFW — 16-Platform Social Connect & Syndication Engine
 *
 * Supports all 16 requested social channels with:
 *  - Forgiving URL & @handle normalization into canonical https:// URLs
 *  - Strict scheme/XSS validation (blocks javascript:, data:, vbscript:, etc.)
 *  - Platform-wide Admin storage (`platform_settings.social_links`) + Member Church storage (`clients.data_json.social`)
 *  - SSRF-safe profile reachability verification
 *  - Outbound signed webhook syndication (`social.publish`) for n8n, Make, Zapier, Buffer, or custom posters
 */
const { getSetting, setSetting } = require('./platform-settings');
const automation = require('./automation');

const SOCIAL_PLATFORMS = [
  {
    key: 'facebookBusinessPage',
    legacyKey: 'facebook',
    label: 'Facebook Business Page',
    icon: 'fa-brands fa-facebook',
    placeholder: 'https://facebook.com/TheUpperRoomDFW or @handle',
    handleBase: 'https://facebook.com/',
    defaultUrl: 'https://facebook.com/TheUpperRoomDFW',
  },
  {
    key: 'facebookPages',
    label: 'Facebook Pages',
    icon: 'fa-brands fa-facebook-f',
    placeholder: 'https://facebook.com/pages/UpperRoomDFW',
    handleBase: 'https://facebook.com/',
    defaultUrl: '',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    icon: 'fa-brands fa-instagram',
    placeholder: 'https://instagram.com/TheUpperRoomDFW or @handle',
    handleBase: 'https://instagram.com/',
    defaultUrl: 'https://instagram.com/TheUpperRoomDFW',
  },
  {
    key: 'twitter',
    label: 'Twitter / X',
    icon: 'fa-brands fa-x-twitter',
    placeholder: 'https://x.com/TheUpperRoomDFW or @handle',
    handleBase: 'https://x.com/',
    defaultUrl: 'https://x.com/TheUpperRoomDFW',
  },
  {
    key: 'youtubeChannel',
    legacyKey: 'youtube',
    label: 'YouTube Channel',
    icon: 'fa-brands fa-youtube',
    placeholder: 'https://youtube.com/@UpperRoomDFW',
    handleBase: 'https://youtube.com/@',
    defaultUrl: 'https://youtube.com/@UpperRoomDFW',
  },
  {
    key: 'pinterest',
    label: 'Pinterest',
    icon: 'fa-brands fa-pinterest',
    placeholder: 'https://pinterest.com/upperroomdfw',
    handleBase: 'https://pinterest.com/',
    defaultUrl: '',
  },
  {
    key: 'snapchat',
    label: 'Snapchat',
    icon: 'fa-brands fa-snapchat',
    placeholder: 'https://snapchat.com/add/upperroomdfw',
    handleBase: 'https://snapchat.com/add/',
    defaultUrl: '',
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    icon: 'fa-brands fa-tiktok',
    placeholder: 'https://tiktok.com/@upperroomdfw',
    handleBase: 'https://tiktok.com/@',
    defaultUrl: '',
  },
  {
    key: 'tumblr',
    label: 'Tumblr',
    icon: 'fa-brands fa-tumblr',
    placeholder: 'https://upperroomdfw.tumblr.com',
    handleBase: 'https://www.tumblr.com/',
    defaultUrl: '',
  },
  {
    key: 'twitch',
    label: 'Twitch',
    icon: 'fa-brands fa-twitch',
    placeholder: 'https://twitch.tv/upperroomdfw',
    handleBase: 'https://twitch.tv/',
    defaultUrl: '',
  },
  {
    key: 'flickr',
    label: 'Flickr',
    icon: 'fa-brands fa-flickr',
    placeholder: 'https://flickr.com/photos/upperroomdfw',
    handleBase: 'https://flickr.com/photos/',
    defaultUrl: '',
  },
  {
    key: 'medium',
    label: 'Medium',
    icon: 'fa-brands fa-medium',
    placeholder: 'https://medium.com/@upperroomdfw',
    handleBase: 'https://medium.com/@',
    defaultUrl: '',
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    icon: 'fa-brands fa-linkedin-in',
    placeholder: 'https://linkedin.com/in/upperroomdfw',
    handleBase: 'https://linkedin.com/in/',
    defaultUrl: '',
  },
  {
    key: 'linkedinCompanyPage',
    label: 'LinkedIn Company Page',
    icon: 'fa-brands fa-linkedin',
    placeholder: 'https://linkedin.com/company/124723962/',
    handleBase: 'https://linkedin.com/company/',
    defaultUrl: 'https://www.linkedin.com/company/124723962/',
  },
  {
    key: 'reddit',
    label: 'Reddit',
    icon: 'fa-brands fa-reddit-alien',
    placeholder: 'https://reddit.com/r/upperroomdfw',
    handleBase: 'https://reddit.com/u/',
    defaultUrl: '',
  },
  {
    key: 'quora',
    label: 'Quora',
    icon: 'fa-brands fa-quora',
    placeholder: 'https://quora.com/profile/Upper-Room-DFW',
    handleBase: 'https://quora.com/profile/',
    defaultUrl: '',
  },
];

const PLATFORM_MAP = Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p.key, p]));
const LEGACY_KEY_MAP = {
  facebook: 'facebookBusinessPage',
  FacebookBusinessPage: 'facebookBusinessPage',
  Facebookpages: 'facebookPages',
  Instagram: 'instagram',
  Twitter: 'twitter',
  youtube: 'youtubeChannel',
  YouTubechannel: 'youtubeChannel',
  Pinterest: 'pinterest',
  Snapchat: 'snapchat',
  TikTok: 'tiktok',
  Tumblr: 'tumblr',
  Twitch: 'twitch',
  Flickr: 'flickr',
  Medium: 'medium',
  LinkedIn: 'linkedin',
  Linkedincompanypage: 'linkedinCompanyPage',
  Reddit: 'reddit',
  Quora: 'quora',
};

function defaultSocialMap() {
  const out = {};
  for (const p of SOCIAL_PLATFORMS) {
    out[p.key] = p.defaultUrl || '';
  }
  return out;
}

function normalizeSocialValue(platformKey, rawVal) {
  const meta = PLATFORM_MAP[platformKey];
  if (!meta) return { ok: false, error: `Unknown social platform: ${platformKey}` };
  const s = String(rawVal == null ? '' : rawVal).trim();
  if (!s) return { ok: true, url: '' };

  // Block dangerous schemes immediately
  if (/^(javascript|data|vbscript|file):/i.test(s)) {
    return { ok: false, error: `Unsafe URL scheme rejected for ${meta.label}` };
  }

  let candidate = s;
  if (/^https?:\/\//i.test(candidate)) {
    // Already has scheme
  } else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(candidate)) {
    candidate = 'https://' + candidate;
  } else if (/^@?[a-zA-Z0-9._-]{1,80}$/.test(candidate)) {
    const cleanHandle = candidate.replace(/^@+/, '');
    candidate = meta.handleBase + cleanHandle;
  } else {
    return { ok: false, error: `Invalid URL or handle for ${meta.label}` };
  }

  try {
    const u = new URL(candidate);
    if (!['http:', 'https:'].includes(u.protocol)) {
      return { ok: false, error: `Only http/https URLs allowed for ${meta.label}` };
    }
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.endsWith('.internal')
    ) {
      return { ok: false, error: `Internal/loopback host not allowed for ${meta.label}` };
    }
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, error: `Malformed URL for ${meta.label}` };
  }
}

function canonicalizeStoredMap(rawObj = {}, includeDefaults = true) {
  const base = includeDefaults ? defaultSocialMap() : Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p.key, '']));
  const src = rawObj && typeof rawObj === 'object' ? rawObj : {};

  // Migrate legacy keys first if present
  if (src.facebook && !src.facebookBusinessPage) base.facebookBusinessPage = String(src.facebook);
  if (src.youtube && !src.youtubeChannel) base.youtubeChannel = String(src.youtube);
  // Old linkedin default was company URL — preserve cleanly on linkedinCompanyPage if linkedinCompanyPage unset
  if (src.linkedin && /\/company\//i.test(src.linkedin) && !src.linkedinCompanyPage) {
    base.linkedinCompanyPage = String(src.linkedin);
  }

  for (const [k, v] of Object.entries(src)) {
    const targetKey = PLATFORM_MAP[k] ? k : LEGACY_KEY_MAP[k];
    if (!targetKey) continue;
    if (k === 'linkedin' && /\/company\//i.test(String(v || '')) && !src.linkedinCompanyPage) continue;
    base[targetKey] = String(v == null ? '' : v).trim();
  }

  // Keep legacy aliases mirrored for backward compatibility with older scripts
  return {
    ...base,
    facebook: base.facebookBusinessPage,
    youtube: base.youtubeChannel,
  };
}

function buildSocialResponse(linksMap) {
  const connected = SOCIAL_PLATFORMS
    .filter((p) => linksMap[p.key] && /^https?:\/\//i.test(linksMap[p.key]))
    .map((p) => ({
      key: p.key,
      label: p.label,
      icon: p.icon,
      url: linksMap[p.key],
    }));
  return {
    ok: true,
    totalPlatforms: SOCIAL_PLATFORMS.length,
    connectedCount: connected.length,
    catalog: SOCIAL_PLATFORMS.map(({ key, label, icon, placeholder }) => ({ key, label, icon, placeholder })),
    links: linksMap,
    connected,
  };
}

function getPlatformSocial(db) {
  const stored = getSetting(db, 'social_links', {});
  const merged = canonicalizeStoredMap(stored, true);
  return buildSocialResponse(merged);
}

function updatePlatformSocial(db, patch = {}) {
  const current = canonicalizeStoredMap(getSetting(db, 'social_links', {}), true);
  const errors = [];
  const next = {};
  for (const p of SOCIAL_PLATFORMS) next[p.key] = current[p.key] || '';

  for (const [rawKey, rawVal] of Object.entries(patch || {})) {
    const key = PLATFORM_MAP[rawKey] ? rawKey : LEGACY_KEY_MAP[rawKey];
    if (!key) continue;
    const norm = normalizeSocialValue(key, rawVal);
    if (!norm.ok) {
      errors.push({ key, error: norm.error });
    } else {
      next[key] = norm.url;
    }
  }

  if (errors.length) {
    const err = new Error(errors.map((e) => e.error).join('; '));
    err.status = 400;
    err.details = errors;
    throw err;
  }

  setSetting(db, 'social_links', next);
  return buildSocialResponse(canonicalizeStoredMap(next, false));
}

function getMemberSocial(db, clientId) {
  const row = db.prepare('SELECT data_json FROM clients WHERE id = ?').get(clientId);
  if (!row) return null;
  let data = {};
  try { data = row.data_json ? JSON.parse(row.data_json) : {}; } catch { data = {}; }
  const map = canonicalizeStoredMap(data.social || {}, false);
  return buildSocialResponse(map);
}

function updateMemberSocial(db, clientId, patch = {}) {
  const row = db.prepare('SELECT data_json FROM clients WHERE id = ?').get(clientId);
  if (!row) return null;
  let data = {};
  try { data = row.data_json ? JSON.parse(row.data_json) : {}; } catch { data = {}; }
  const current = canonicalizeStoredMap(data.social || {}, false);
  const errors = [];
  const next = {};
  for (const p of SOCIAL_PLATFORMS) next[p.key] = current[p.key] || '';

  for (const [rawKey, rawVal] of Object.entries(patch || {})) {
    const key = PLATFORM_MAP[rawKey] ? rawKey : LEGACY_KEY_MAP[rawKey];
    if (!key) continue;
    const norm = normalizeSocialValue(key, rawVal);
    if (!norm.ok) errors.push({ key, error: norm.error });
    else next[key] = norm.url;
  }

  if (errors.length) {
    const err = new Error(errors.map((e) => e.error).join('; '));
    err.status = 400;
    err.details = errors;
    throw err;
  }

  data.social = next;
  db.prepare('UPDATE clients SET data_json = ? WHERE id = ?').run(JSON.stringify(data), clientId);
  return buildSocialResponse(canonicalizeStoredMap(next, false));
}

async function verifySingleUrl(key, url) {
  const norm = normalizeSocialValue(key, url);
  if (!norm.ok) return { key, ok: false, status: 0, error: norm.error };
  if (!norm.url) return { key, ok: false, status: 0, error: 'Not configured' };

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(norm.url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': 'UpperRoomDFW-SocialConnect/2.0' },
      signal: controller.signal,
    });
    // Major social networks (Facebook, X, LinkedIn, Instagram, TikTok) often return 400/403/405/999 to automated HEAD requests even on live profiles
    const reachable = res.status > 0 && res.status < 500 && res.status !== 404;
    return {
      key,
      url: norm.url,
      ok: reachable,
      status: res.status,
      latencyMs: Date.now() - start,
      note: res.status === 403 || res.status === 405 ? 'Reachable (platform bot-shield on HEAD)' : (reachable ? 'Reachable' : `HTTP ${res.status}`),
    };
  } catch (err) {
    return {
      key,
      url: norm.url,
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      error: err?.name === 'AbortError' ? 'Timeout (5s)' : (err?.message || 'Unreachable'),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function verifySocialLinks(db, { keys = null, clientId = null } = {}) {
  const state = clientId ? getMemberSocial(db, clientId) : getPlatformSocial(db);
  if (!state) return { ok: false, error: 'Account not found' };
  const targetList = Array.isArray(keys) && keys.length
    ? state.connected.filter((c) => keys.includes(c.key))
    : state.connected;
  const results = await Promise.all(targetList.map((c) => verifySingleUrl(c.key, c.url)));
  return {
    ok: true,
    checked: results.length,
    passed: results.filter((r) => r.ok).length,
    results,
  };
}

async function publishToSocials(db, { platforms = [], message = '', url = '', imageUrl = '', ownerEmail = '', clientId = null } = {}) {
  const cleanMsg = String(message || '').trim().slice(0, 2000);
  if (!cleanMsg) {
    const err = new Error('Post message is required');
    err.status = 400;
    throw err;
  }
  const state = clientId ? getMemberSocial(db, clientId) : getPlatformSocial(db);
  const requested = Array.isArray(platforms) && platforms.length
    ? platforms.map((k) => (PLATFORM_MAP[k] ? k : LEGACY_KEY_MAP[k])).filter(Boolean)
    : (state?.connected || []).map((c) => c.key);

  const targets = requested.map((k) => ({
    key: k,
    label: PLATFORM_MAP[k]?.label || k,
    profileUrl: state?.links?.[k] || '',
  }));

  const payload = {
    message: cleanMsg,
    url: String(url || '').trim(),
    imageUrl: String(imageUrl || '').trim(),
    ownerEmail,
    clientId,
    targets,
  };

  const dispatch = await automation.emitAutomationEvent(db, 'social.publish', payload);
  return {
    ok: true,
    event: 'social.publish',
    targetCount: targets.length,
    targets,
    webhooksMatched: dispatch.matched,
    deliveries: dispatch.deliveries,
  };
}

module.exports = {
  SOCIAL_PLATFORMS,
  normalizeSocialValue,
  getPlatformSocial,
  updatePlatformSocial,
  getMemberSocial,
  updateMemberSocial,
  verifySocialLinks,
  publishToSocials,
};
