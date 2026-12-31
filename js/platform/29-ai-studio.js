/**
 * Upper Room DFW — AI Content Studio & Multi-Provider Key Manager
 *
 * Powers both:
 *  - Admin Portal (`P.renderAdminAiStudio`): Manage Gemini, OpenRouter & Fal AI keys,
 *    set client tier policies, live-test providers, and create Infographics, Notebook Audio
 *    Overviews, Nano Banana/Fal Visuals, Google Flow Scripts & Tasks Plans.
 *  - Member Portal (`P.renderMemberAiStudio`): Plan-tailored AI Studio pre-grounded to the
 *    church's verified listing + optional BYOK Gemini/OpenRouter/Fal keys.
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  function esc(v) {
    return P.esc ? P.esc(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[m]));
  }

  async function api(url, opts = {}) {
    const token = localStorage.getItem('urdfw_api_token');
    const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function downloadSvgAsPng(svgText, filename) {
    const img = new Image();
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 1200, 1000);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (pngBlob) downloadBlob(pngBlob, filename);
      }, 'image/png');
    };
    img.src = url;
  }

  function renderProviderCardsHtml(providers, catalog, isAdmin) {
    const meta = {
      'antigravity-cli': {
        title: 'Antigravity CLI Headless (Primary)',
        icon: 'fa-solid fa-terminal text-emerald-600',
        desc: 'Official local Antigravity CLI (`agy -p --output-format json`) — primary local text engine with automatic API failover',
        placeholder: 'Uses local Antigravity CLI (`agy`) login',
        noKeyInput: true,
      },
      gemini: {
        title: 'Google Gemini Arsenal',
        icon: 'fa-solid fa-wand-magic-sparkles text-sky-600',
        desc: 'Gemini 4 Carbon / Neon / Hydrogen · Gemini 3.5 · Nano Banana 3 · Multi-Speaker TTS · NotebookLM Infographics',
        placeholder: 'AQ.Ab8... or AIza...',
      },
      openrouter: {
        title: 'OpenRouter Multi-Model',
        icon: 'fa-solid fa-network-wired text-indigo-600',
        desc: '430+ live models (Gemini 4, Claude 5.5, DeepSeek v4.1) + automatic failover for Ask US & Studio',
        placeholder: 'sk-or-v1-...',
      },
      fal: {
        title: 'Fal AI Visual & Voice',
        icon: 'fa-solid fa-photo-film text-amber-600',
        desc: 'Sub-second FLUX.1 Schnell flyers & banners + Kokoro American English podcast audio',
        placeholder: 'key_id:key_secret',
      },
    };

    const list = isAdmin ? ['antigravity-cli', 'gemini', 'openrouter', 'fal'] : ['gemini', 'openrouter', 'fal'];
    return list.map((key) => {
      const p = providers?.[key] || {};
      const m = meta[key];
      const textModels = catalog?.[key]?.text || [];
      const imgModels = catalog?.[key]?.image || [];
      const audModels = catalog?.[key]?.audio || [];
      return `
        <form data-ai-provider-form="${key}" class="border rounded-2xl p-4 bg-white space-y-2.5 text-xs">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                <i class="${m.icon}" aria-hidden="true"></i> ${m.title}
              </div>
              <p class="text-[11px] text-slate-500 mt-0.5">${m.desc}</p>
            </div>
            <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${p.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}">
              ${p.enabled ? `LIVE · ${esc(p.source || 'env')}` : 'Not set'}
            </span>
          </div>
          ${m.noKeyInput ? `
            <div class="rounded-xl bg-slate-50 border px-3 py-2 text-[11px] text-slate-600 space-y-0.5">
              <div><strong>Runtime:</strong> ${p.cliStatus?.version ? `agy v${esc(p.cliStatus.version)} (${esc(p.cliStatus.authMode || 'antigravity-login')})` : esc(p.cliStatus?.reason || 'Not detected')}</div>
              <div><strong>Antigravity CLI:</strong> <code>agy -p "&lt;prompt&gt;" --model gemini-4-carbon-low --output-format json</code></div>
            </div>
          ` : `
          <div>
            <label class="block text-[11px] font-medium text-slate-600 mb-1">${isAdmin ? 'Platform API Key' : 'Your Optional BYOK API Key'}</label>
            <input name="apiKey" type="password" autocomplete="off" placeholder="${p.apiKeySet ? `Saved (${esc(p.apiKeyMasked)}) — enter new to replace` : m.placeholder}" class="w-full border rounded-xl px-3 py-1.5 text-xs font-mono" aria-label="apiKey">
          </div>`}
          ${isAdmin && textModels.length ? `
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Default Text / Reasoning Model</label>
              <select name="model" class="w-full border rounded-xl px-2.5 py-1.5 text-xs bg-white" aria-label="model">
                ${textModels.map((mod) => `<option value="${esc(mod.id)}" ${p.model === mod.id ? 'selected' : ''}>${esc(mod.label)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          ${isAdmin && imgModels.length ? `
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Default Image Model</label>
              <select name="imageModel" class="w-full border rounded-xl px-2.5 py-1.5 text-xs bg-white" aria-label="imageModel">
                ${imgModels.map((mod) => `<option value="${esc(mod.id)}" ${p.imageModel === mod.id ? 'selected' : ''}>${esc(mod.label)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          ${isAdmin && audModels.length ? `
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Default Audio / TTS Model</label>
              <select name="audioModel" class="w-full border rounded-xl px-2.5 py-1.5 text-xs bg-white" aria-label="audioModel">
                ${audModels.map((mod) => `<option value="${esc(mod.id)}" ${p.audioModel === mod.id ? 'selected' : ''}>${esc(mod.label)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button type="submit" class="px-3 py-1.5 rounded-xl bg-[#0369a1] text-white font-semibold hover:bg-sky-800">Save</button>
            <button type="button" data-test-provider="${key}" class="px-3 py-1.5 rounded-xl border bg-slate-50 hover:bg-slate-100 font-medium text-slate-700">Test Live</button>
            ${p.source === 'admin-db' || (!isAdmin && p.source === 'member-byok') ? `<button type="button" data-clear-provider="${key}" class="text-red-600 hover:underline ml-auto">Clear</button>` : ''}
          </div>
          <div data-provider-status="${key}" class="text-[11px] text-slate-500 min-h-[1rem]"></div>
        </form>
      `;
    }).join('');
  }

  function renderStudioWorkspaceHtml({ access, catalog, defaultSlug = '', history = [] }) {
    const lockedBanner = !access.allowed ? `
      <div class="mb-5 p-4 rounded-2xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
        <div>
          <strong>Upgrade to Standard ($29/mo) or Premium ($79/mo)</strong> to unlock the Upper Room DFW AI Studio (Infographic Maker, Notebook Audio Overview, Visual Studio, and Outreach Packs).
        </div>
        <button type="button" onclick="window.switchMemberTab?.(1,'billing')" class="px-3.5 py-1.5 rounded-xl bg-[#0369a1] text-white font-semibold">Upgrade Plan</button>
      </div>
    ` : '';

    const textModelOptions = [
      ...(catalog?.['antigravity-cli']?.text || []).map((m) => ({ provider: 'antigravity-cli', id: m.id, label: m.label })),
      ...(catalog?.gemini?.text || []).map((m) => ({ provider: 'gemini', id: m.id, label: `Gemini API · ${m.label}` })),
      ...(catalog?.openrouter?.text || []).map((m) => ({ provider: 'openrouter', id: m.id, label: `OpenRouter · ${m.label}` })),
    ];

    return `
      ${lockedBanner}
      <div class="portal-panel">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 class="font-semibold text-base flex items-center gap-2">
              <i class="fa-solid fa-wand-magic-sparkles text-sky-600"></i>
              Upper Room DFW AI Content Studio
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              Powered by Antigravity CLI (<code>agy</code>) primary local routing + connected Gemini Arsenal, OpenRouter &amp; Fal AI keys with automatic failover.
            </p>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs" role="tablist" id="urdfw-studio-subtabs">
            <button type="button" data-studio-pane="infographic" class="px-3 py-1.5 rounded-xl font-semibold bg-[#0369a1] text-white"><i class="fa-solid fa-chart-pie mr-1"></i>Infographic Maker</button>
            <button type="button" data-studio-pane="audio" class="px-3 py-1.5 rounded-xl font-medium border bg-white text-slate-700"><i class="fa-solid fa-headphones mr-1"></i>Notebook Audio</button>
            <button type="button" data-studio-pane="visual" class="px-3 py-1.5 rounded-xl font-medium border bg-white text-slate-700"><i class="fa-solid fa-image mr-1"></i>Nano Banana / Fal Visuals</button>
            <button type="button" data-studio-pane="content" class="px-3 py-1.5 rounded-xl font-medium border bg-white text-slate-700"><i class="fa-solid fa-file-lines mr-1"></i>Notebook, Flow &amp; Tasks</button>
            <button type="button" data-studio-pane="scanner" class="px-3 py-1.5 rounded-xl font-medium border bg-white text-slate-700"><i class="fa-solid fa-file-import mr-1"></i>Smart Scanner</button>
          </div>
        </div>

        <!-- PANE 1: INFOGRAPHIC MAKER -->
        <div data-studio-panel="infographic" class="space-y-4">
          <form id="urdfw-infographic-form" class="grid md:grid-cols-2 gap-3 text-xs">
            <div>
              <label class="block font-medium text-slate-600 mb-1">Infographic Topic / Headline</label>
              <input name="topic" required value="Finding a Family-Friendly Church in Dallas–Fort Worth" class="w-full border rounded-xl px-3 py-2" aria-label="topic">
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Optional Church Slug (grounds in live profile)</label>
              <input name="churchSlug" value="${esc(defaultSlug)}" placeholder="e.g. the-grove-community-church" class="w-full border rounded-xl px-3 py-2" aria-label="e.g. the grove community church">
            </div>
            <div class="md:col-span-2">
              <label class="block font-medium text-slate-600 mb-1">Notebook Source Notes / Sermon Outline / Ministry Facts (optional)</label>
              <textarea name="sourceText" rows="3" placeholder="Paste church facts, sermon notes, event highlights, or DFW community stats to turn into a crisp Notebook-style infographic…" class="w-full border rounded-xl px-3 py-2" aria-label="Paste church facts, sermon notes, event highlights, or DFW community stats to turn into a crisp Notebook style infographic…"></textarea>
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Visual Theme</label>
              <select name="theme" class="w-full border rounded-xl px-3 py-2 bg-white" aria-label="theme">
                <option value="royal-sky">Royal Sky &amp; Gold (Dark Modern)</option>
                <option value="warm-gold">Warm Cathedral Gold</option>
                <option value="clean-editorial">Clean Editorial (Print-Ready Light)</option>
              </select>
            </div>
            <div class="flex flex-col justify-end gap-2">
              <label class="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" name="includeVisualArtwork" class="rounded" aria-label="includeVisualArtwork">
                Also generate AI hero poster artwork (Nano Banana / Fal FLUX)
              </label>
              <button type="submit" ${access.canInfographic ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-[#0369a1] text-white font-semibold disabled:opacity-50">
                <i class="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i> Generate Notebook Infographic
              </button>
            </div>
          </form>
          <div id="urdfw-infographic-out" class="hidden space-y-3"></div>
        </div>

        <!-- PANE 2: NOTEBOOK AUDIO OVERVIEW -->
        <div data-studio-panel="audio" class="hidden space-y-4">
          <form id="urdfw-audio-form" class="grid md:grid-cols-2 gap-3 text-xs">
            <div>
              <label class="block font-medium text-slate-600 mb-1">Audio Overview Episode Topic</label>
              <input name="topic" required value="Exploring Verified North Texas Churches on Upper Room DFW" class="w-full border rounded-xl px-3 py-2" aria-label="topic">
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Optional Church Slug</label>
              <input name="churchSlug" value="${esc(defaultSlug)}" placeholder="e.g. the-grove-community-church" class="w-full border rounded-xl px-3 py-2" aria-label="e.g. the grove community church">
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Host Voices</label>
              <div class="grid grid-cols-2 gap-2">
                <input name="hostA" value="Sarah" class="border rounded-xl px-3 py-2" aria-label="hostA">
                <input name="hostB" value="David" class="border rounded-xl px-3 py-2" aria-label="hostB">
              </div>
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Voice Synthesis Engine</label>
              <select name="audioProvider" class="w-full border rounded-xl px-3 py-2 bg-white" aria-label="audioProvider">
                <option value="auto">Auto (Fal Kokoro WAV → Gemini TTS fallback)</option>
                <option value="fal">Fal AI Kokoro American English</option>
                <option value="gemini">Gemini 3.8 Flash Lite TTS</option>
              </select>
            </div>
            <div class="md:col-span-2">
              <label class="block font-medium text-slate-600 mb-1">Notebook Source Notes (sermon summary, announcement, or blog guide)</label>
              <textarea name="sourceText" rows="3" placeholder="Paste sermon takeaways, visitor welcome details, or ministry news…" class="w-full border rounded-xl px-3 py-2" aria-label="Paste sermon takeaways, visitor welcome details, or ministry news…"></textarea>
            </div>
            <div class="md:col-span-2">
              <button type="submit" ${access.canNotebookAudio ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-indigo-700 text-white font-semibold disabled:opacity-50">
                <i class="fa-solid fa-microphone-lines mr-1"></i> ${access.canNotebookAudio ? 'Generate 2-Host Notebook Audio Overview' : 'Premium Feature — Upgrade to Unlock Audio Overviews'}
              </button>
            </div>
          </form>
          <div id="urdfw-audio-out" class="hidden space-y-3"></div>
        </div>

        <!-- PANE 3: NANO BANANA / FAL VISUAL STUDIO -->
        <div data-studio-panel="visual" class="hidden space-y-4">
          <form id="urdfw-visual-form" class="grid md:grid-cols-2 gap-3 text-xs">
            <div class="md:col-span-2">
              <label class="block font-medium text-slate-600 mb-1">Visual Description</label>
              <input name="prompt" required value="Sunday morning community worship welcome banner overlooking Dallas Fort Worth golden sunrise" class="w-full border rounded-xl px-3 py-2" aria-label="prompt">
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Design Preset</label>
              <select name="preset" class="w-full border rounded-xl px-3 py-2 bg-white" aria-label="preset">
                <option value="event-flyer">Church Event Flyer Backdrop</option>
                <option value="sermon-slide">16:9 Sermon Title Slide</option>
                <option value="social-card">Instagram / Facebook Welcome Card</option>
                <option value="church-banner">Hero Profile Banner</option>
                <option value="flow-storyboard">Google Flow / Video Storyboard Frame</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block font-medium text-slate-600 mb-1">Visual Engine</label>
                <select name="provider" class="w-full border rounded-xl px-2.5 py-2 bg-white" aria-label="provider">
                  <option value="auto">Auto (Fal FLUX → Nano Banana)</option>
                  <option value="fal">Fal AI FLUX.1 Schnell</option>
                  <option value="gemini">Gemini Nano Banana 3</option>
                </select>
              </div>
              <div>
                <label class="block font-medium text-slate-600 mb-1">Aspect Ratio</label>
                <select name="aspectRatio" class="w-full border rounded-xl px-2.5 py-2 bg-white" aria-label="aspectRatio">
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:3">4:3 Flyer</option>
                  <option value="9:16">9:16 Reel / Story</option>
                </select>
              </div>
            </div>
            <div class="md:col-span-2">
              <button type="submit" ${access.canVisual ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold disabled:opacity-50">
                <i class="fa-solid fa-wand-magic-sparkles mr-1"></i> Generate High-Res Visual
              </button>
            </div>
          </form>
          <div id="urdfw-visual-out" class="hidden space-y-3"></div>
        </div>

        <!-- PANE 4: MULTI-MODEL CONTENT, GOOGLE FLOW SCRIPT & TASKS STUDIO -->
        <div data-studio-panel="content" class="hidden space-y-4">
          <form id="urdfw-content-form" class="grid md:grid-cols-2 gap-3 text-xs">
            <div>
              <label class="block font-medium text-slate-600 mb-1">Studio Mode</label>
              <select name="mode" class="w-full border rounded-xl px-3 py-2 bg-white" aria-label="mode">
                <option value="notebook-briefing">Notebook Study Guide, FAQs &amp; Visitor Briefing</option>
                <option value="sermon-to-blog">Sermon Notes → Local DFW SEO Blog Draft</option>
                <option value="outreach-campaign">Welcome Email + SMS + Social Outreach Kit</option>
                <option value="flow-video-script">Google Flow / Veo 30-Second Video Reel Script</option>
                <option value="tasks-plan">Gemini Tasks 30-Day Church Growth Action Plan</option>
              </select>
            </div>
            <div>
              <label class="block font-medium text-slate-600 mb-1">Model (Antigravity CLI / Gemini / OpenRouter)</label>
              <select name="modelChoice" class="w-full border rounded-xl px-3 py-2 bg-white" aria-label="modelChoice">
                <option value="auto|">Auto Smart Router (Antigravity CLI → Gemini API → OpenRouter)</option>
                ${textModelOptions.map((o) => `<option value="${esc(o.provider)}|${esc(o.id)}">${esc(o.label)}</option>`).join('')}
              </select>
            </div>
            <div class="md:col-span-2">
              <label class="block font-medium text-slate-600 mb-1">Topic / Goal</label>
              <input name="topic" required value="Spring Youth & Family Outreach in Arlington and Dallas" class="w-full border rounded-xl px-3 py-2" aria-label="topic">
            </div>
            <div class="md:col-span-2">
              <label class="block font-medium text-slate-600 mb-1">Source Notes (optional)</label>
              <textarea name="sourceText" rows="3" placeholder="Paste sermon outline, church mission, or event details…" class="w-full border rounded-xl px-3 py-2" aria-label="Paste sermon outline, church mission, or event details…"></textarea>
            </div>
            <div class="md:col-span-2">
              <button type="submit" ${access.canContentPack ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold disabled:opacity-50">
                <i class="fa-solid fa-bolt mr-1"></i> Generate Content Pack
              </button>
            </div>
          </form>
          <div id="urdfw-content-out" class="hidden space-y-2"></div>
        </div>

        <!-- PANE 5: SMART DOCUMENT SCANNER (FLYER -> EVENT, BULLETIN -> STUDIO, DIRECTORY -> DISCOVERY) -->
        <div data-studio-panel="scanner" class="hidden space-y-4">
          <div id="urdfw-smart-scanner-mount" class="text-xs text-slate-500">Select Smart Scanner to load the document upload tool…</div>
        </div>
      </div>

      <div class="portal-panel mt-5">
        <h4 class="font-semibold text-xs uppercase tracking-wider text-slate-500 mb-3">Recent AI Studio Creations (${history.length})</h4>
        <div id="urdfw-studio-history" class="space-y-2 text-xs max-h-64 overflow-auto">
          ${history.length ? history.map((h) => `
            <div class="flex items-center justify-between gap-2 border rounded-xl px-3 py-2 bg-slate-50/70">
              <div class="min-w-0">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 mr-1.5">${esc(h.kind)}</span>
                <span class="font-semibold text-slate-800">${esc(h.title)}</span>
                <div class="text-[10px] text-slate-400 mt-0.5">${esc(h.provider)} · ${esc(h.model)} · ${esc(String(h.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${h.mediaUrl ? `<a href="${esc(h.mediaUrl)}" target="_blank" rel="noopener" class="text-sky-700 hover:underline font-medium">Open Media ↗</a>` : ''}
                <button type="button" data-del-creation="${esc(h.id)}" class="text-red-600 hover:underline">Delete</button>
              </div>
            </div>
          `).join('') : '<p class="text-slate-400">No AI Studio creations saved yet. Generate your first Infographic, Audio Overview, or Visual above.</p>'}
        </div>
      </div>
    `;
  }

  function bindStudioHandlers(el, { isAdmin, client, reload }) {
    // Subtab switcher
    el.querySelectorAll('[data-studio-pane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.studioPane;
        el.querySelectorAll('[data-studio-pane]').forEach((b) => {
          const active = b.dataset.studioPane === target;
          b.className = active
            ? 'px-3 py-1.5 rounded-xl font-semibold bg-[#0369a1] text-white'
            : 'px-3 py-1.5 rounded-xl font-medium border bg-white text-slate-700';
        });
        el.querySelectorAll('[data-studio-panel]').forEach((p) => {
          p.classList.toggle('hidden', p.dataset.studioPanel !== target);
        });
        if (target === 'scanner') {
          const mount = el.querySelector('#urdfw-smart-scanner-mount');
          if (mount && !mount.dataset.loaded && typeof P.renderSmartScannerPanel === 'function') {
            mount.dataset.loaded = '1';
            P.renderSmartScannerPanel(mount, { isAdmin, client, studioRoot: el });
          }
        }
      });
    });

    // Save Provider Keys (Admin platform keys OR Member BYOK keys)
    el.querySelectorAll('[data-ai-provider-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const provider = form.dataset.aiProviderForm;
        const fd = new FormData(form);
        const statusEl = form.querySelector(`[data-provider-status="${provider}"]`);
        if (statusEl) statusEl.textContent = 'Saving…';
        try {
          if (isAdmin) {
            await api(`/api/ai-studio/providers/${encodeURIComponent(provider)}`, {
              method: 'PUT',
              body: JSON.stringify({
                apiKey: fd.get('apiKey') || undefined,
                model: fd.get('model') || undefined,
                imageModel: fd.get('imageModel') || undefined,
                audioModel: fd.get('audioModel') || undefined,
                enabled: true,
              }),
            });
          } else {
            await api(`/api/member/integrations/${encodeURIComponent(provider)}`, {
              method: 'PUT',
              body: JSON.stringify({
                apiKey: fd.get('apiKey') || undefined,
                enabled: true,
              }),
            });
          }
          P.portalToast?.(`${provider.toUpperCase()} configuration saved.`);
          reload();
        } catch (err) {
          if (statusEl) statusEl.innerHTML = `<span class="text-red-600">${esc(err.message)}</span>`;
        }
      });
    });

    // Clear Provider Key override
    el.querySelectorAll('[data-clear-provider]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const provider = btn.dataset.clearProvider;
        try {
          if (isAdmin) {
            await api(`/api/ai-studio/providers/${encodeURIComponent(provider)}`, {
              method: 'PUT',
              body: JSON.stringify({ clearApiKey: true }),
            });
          } else {
            await api(`/api/member/integrations/${encodeURIComponent(provider)}`, {
              method: 'PUT',
              body: JSON.stringify({ clearApiKey: true, enabled: false }),
            });
          }
          P.portalToast?.(`${provider.toUpperCase()} key override cleared.`);
          reload();
        } catch (err) {
          P.portalToast?.(err.message || 'Clear failed');
        }
      });
    });

    // Live Provider Test
    el.querySelectorAll('[data-test-provider]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const provider = btn.dataset.testProvider;
        const statusEl = el.querySelector(`[data-provider-status="${provider}"]`);
        btn.disabled = true;
        if (statusEl) statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Testing live connection…';
        try {
          const res = await api(`/api/ai-studio/providers/${encodeURIComponent(provider)}/test`, { method: 'POST', body: '{}' });
          if (statusEl) {
            statusEl.innerHTML = res.ok
              ? `<span class="text-emerald-700 font-medium"><i class="fa-solid fa-circle-check mr-1"></i>Connected (${esc(res.model)}, ${res.latencyMs}ms) — ${esc(res.detail)}</span>`
              : `<span class="text-red-600"><i class="fa-solid fa-circle-xmark mr-1"></i>${esc(res.detail || 'Test failed')}</span>`;
          }
        } catch (err) {
          if (statusEl) statusEl.innerHTML = `<span class="text-red-600">${esc(err.message)}</span>`;
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Admin Client Access Policy
    el.querySelector('#urdfw-ai-policy-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/ai-studio/policy', {
          method: 'PUT',
          body: JSON.stringify({
            allowStandardStudio: !!fd.get('allowStandardStudio'),
            allowPremiumStudio: !!fd.get('allowPremiumStudio'),
            allowMemberByok: !!fd.get('allowMemberByok'),
            preferAntigravityCli: !!fd.get('preferAntigravityCli'),
          }),
        });
        P.portalToast?.('Client AI Studio access policy saved.');
      } catch (err) {
        P.portalToast?.(err.message || 'Policy save failed');
      }
    });

    // 1. Infographic Maker submit
    el.querySelector('#urdfw-infographic-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const out = el.querySelector('#urdfw-infographic-out');
      out.classList.remove('hidden');
      out.innerHTML = '<div class="p-4 border rounded-2xl text-xs text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Designing Notebook Infographic with Gemini API…</div>';
      try {
        const res = await api('/api/ai-studio/infographic', {
          method: 'POST',
          body: JSON.stringify({
            topic: fd.get('topic'),
            churchSlug: fd.get('churchSlug') || undefined,
            sourceText: fd.get('sourceText') || undefined,
            theme: fd.get('theme') || 'royal-sky',
            includeVisualArtwork: !!fd.get('includeVisualArtwork'),
          }),
        });
        out.innerHTML = `
          <div class="border rounded-2xl p-4 bg-slate-50 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-semibold text-slate-800">${esc(res.spec?.title || 'Infographic')} <span class="font-normal text-slate-500">(${esc(res.provider)} · ${esc(res.model)})</span></span>
              <div class="flex gap-2">
                <button type="button" id="dl-infographic-svg" class="px-3 py-1 rounded-lg border bg-white font-medium hover:bg-slate-100">Download SVG</button>
                <button type="button" id="dl-infographic-png" class="px-3 py-1 rounded-lg bg-[#0369a1] text-white font-medium">Download PNG</button>
              </div>
            </div>
            <div class="rounded-xl overflow-hidden border bg-white shadow-sm">${res.svgMarkup}</div>
            ${res.artwork?.imageUrl ? `
              <div class="pt-2">
                <div class="text-xs font-semibold text-slate-700 mb-1.5">AI Hero Poster Artwork (${esc(res.artwork.provider)} · ${esc(res.artwork.model)})</div>
                <img src="${esc(res.artwork.imageUrl)}" alt="Generated poster artwork" class="w-full max-h-72 object-cover rounded-xl border">
              </div>
            ` : ''}
          </div>
        `;
        out.querySelector('#dl-infographic-svg')?.addEventListener('click', () => {
          downloadBlob(new Blob([res.svgMarkup], { type: 'image/svg+xml' }), 'upper-room-dfw-infographic.svg');
        });
        out.querySelector('#dl-infographic-png')?.addEventListener('click', () => {
          downloadSvgAsPng(res.svgMarkup, 'upper-room-dfw-infographic.png');
        });
      } catch (err) {
        out.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">${esc(err.message)}</div>`;
      }
    });

    // 2. Notebook Audio Overview submit
    el.querySelector('#urdfw-audio-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const out = el.querySelector('#urdfw-audio-out');
      out.classList.remove('hidden');
      out.innerHTML = '<div class="p-4 border rounded-2xl text-xs text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Scripting 2-host Notebook Audio Overview &amp; synthesizing voice audio…</div>';
      try {
        const res = await api('/api/ai-studio/notebook-audio', {
          method: 'POST',
          body: JSON.stringify({
            topic: fd.get('topic'),
            churchSlug: fd.get('churchSlug') || undefined,
            sourceText: fd.get('sourceText') || undefined,
            hostA: fd.get('hostA') || 'Sarah',
            hostB: fd.get('hostB') || 'David',
            audioProvider: fd.get('audioProvider') || 'auto',
            synthesizeAudio: true,
          }),
        });
        const ep = res.episode || {};
        out.innerHTML = `
          <div class="border rounded-2xl p-4 bg-slate-50 space-y-3 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="font-semibold text-sm text-slate-900">${esc(ep.title || 'Notebook Audio Overview')}</div>
                <div class="text-slate-500">${esc(ep.summary || '')}</div>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 font-medium text-[10px]">
                Script: ${esc(res.model)} · Audio: ${esc(res.audio?.provider || 'tts')}
              </span>
            </div>
            ${res.audio?.audioUrl ? `
              <div class="bg-white border rounded-xl p-3 flex flex-wrap items-center gap-3">
                <audio controls src="${esc(res.audio.audioUrl)}" class="flex-1 min-w-[220px]"></audio>
                <a href="${esc(res.audio.audioUrl)}" download="upper-room-dfw-audio-overview.wav" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg border bg-slate-50 font-medium text-slate-700 hover:bg-slate-100">Download Audio</a>
              </div>
            ` : '<p class="text-amber-700">Audio transcript generated (play via browser speech or check Fal/Gemini audio key).</p>'}
            <div class="space-y-2 max-h-60 overflow-auto bg-white border rounded-xl p-3">
              ${(ep.dialogue || []).map((d) => `
                <div><strong class="text-sky-800">${esc(d.speaker)}:</strong> <span class="text-slate-700">${esc(d.text)}</span></div>
              `).join('')}
            </div>
          </div>
        `;
      } catch (err) {
        out.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">${esc(err.message)}</div>`;
      }
    });

    // 3. Visual Studio submit
    el.querySelector('#urdfw-visual-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const out = el.querySelector('#urdfw-visual-out');
      out.classList.remove('hidden');
      out.innerHTML = '<div class="p-4 border rounded-2xl text-xs text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Rendering high-res visual via Nano Banana / Fal AI…</div>';
      try {
        const res = await api('/api/ai-studio/visual', {
          method: 'POST',
          body: JSON.stringify({
            prompt: fd.get('prompt'),
            preset: fd.get('preset'),
            provider: fd.get('provider'),
            aspectRatio: fd.get('aspectRatio'),
            churchSlug: client?.slug || undefined,
          }),
        });
        out.innerHTML = `
          <div class="border rounded-2xl p-4 bg-slate-50 space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-slate-800">${esc(res.provider)} · ${esc(res.model)}${res.fallbackUsed ? ' (auto-failover)' : ''}</span>
              <a href="${esc(res.imageUrl)}" target="_blank" rel="noopener" download="upper-room-dfw-visual.jpg" class="px-3 py-1 rounded-lg bg-[#0369a1] text-white font-medium">Open / Download</a>
            </div>
            <img src="${esc(res.imageUrl)}" alt="AI generated church visual" class="w-full max-h-[420px] object-contain rounded-xl border bg-white">
          </div>
        `;
      } catch (err) {
        out.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">${esc(err.message)}</div>`;
      }
    });

    // 4. Multi-Model Content / Flow / Tasks Studio submit
    el.querySelector('#urdfw-content-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const [prov, mod] = String(fd.get('modelChoice') || 'auto|').split('|');
      const out = el.querySelector('#urdfw-content-out');
      out.classList.remove('hidden');
      out.innerHTML = '<div class="p-4 border rounded-2xl text-xs text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Generating studio pack…</div>';
      try {
        const res = await api('/api/ai-studio/generate', {
          method: 'POST',
          body: JSON.stringify({
            mode: fd.get('mode'),
            topic: fd.get('topic'),
            sourceText: fd.get('sourceText') || undefined,
            provider: prov || 'auto',
            model: mod || undefined,
            churchSlug: client?.slug || undefined,
          }),
        });
        out.innerHTML = `
          <div class="border rounded-2xl p-4 bg-slate-50 space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-slate-800">${esc(res.mode)} · ${esc(res.provider)} / ${esc(res.model)}</span>
              <button type="button" id="copy-studio-md" class="px-3 py-1 rounded-lg border bg-white font-medium hover:bg-slate-100">Copy Markdown</button>
            </div>
            <pre class="whitespace-pre-wrap font-sans text-xs bg-white border rounded-xl p-3.5 max-h-[420px] overflow-auto text-slate-800">${esc(res.content)}</pre>
          </div>
        `;
        out.querySelector('#copy-studio-md')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(res.content || '');
          P.portalToast?.('Copied studio output to clipboard');
        });
      } catch (err) {
        out.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">${esc(err.message)}</div>`;
      }
    });

    // Delete saved creation
    el.querySelectorAll('[data-del-creation]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/ai-studio/history/${encodeURIComponent(btn.dataset.delCreation)}`, { method: 'DELETE' });
          P.portalToast?.('Creation deleted');
          reload();
        } catch (err) {
          P.portalToast?.(err.message || 'Delete failed');
        }
      });
    });
  }

  /* ─── ADMIN RENDERER ─── */
  P.renderAdminAiStudio = async function (el) {
    if (!el) return;
    el.innerHTML = '<div class="py-10 text-center text-sm text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Loading Upper Room DFW AI Studio &amp; Provider Keys…</div>';
    try {
      const [status, hist] = await Promise.all([
        api('/api/ai-studio/status'),
        api('/api/ai-studio/history?limit=15').catch(() => ({ creations: [] })),
      ]);
      const policy = status.policy || {};
      el.innerHTML = `
        <div class="space-y-5">
          <div class="portal-panel">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 class="font-bold text-lg text-slate-900">AI Engines &amp; Provider Keys (Antigravity CLI · Gemini · OpenRouter · Fal AI)</h2>
                <p class="text-xs text-slate-500">Platform keys stored securely in server <code class="bg-slate-100 px-1 rounded">.env</code> or Admin DB overrides — masked on display, shared across Admin &amp; authorized Church Partners.</p>
              </div>
            </div>
            <div class="grid md:grid-cols-2 gap-4">
              ${renderProviderCardsHtml(status.providers, status.catalog, true)}
            </div>
            <form id="urdfw-ai-policy-form" class="mt-4 pt-4 border-t flex flex-wrap items-center gap-4 text-xs">
              <span class="font-semibold text-slate-700">Engine &amp; Client Access Policy:</span>
              <label class="inline-flex items-center gap-1.5 cursor-pointer font-medium text-emerald-800"><input type="checkbox" name="preferAntigravityCli" ${policy.preferAntigravityCli !== false ? 'checked' : ''} aria-label="preferAntigravityCli"> Prefer Antigravity CLI Headless (Primary Local Engine)</label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="allowStandardStudio" ${policy.allowStandardStudio !== false ? 'checked' : ''} aria-label="allowStandardStudio"> Standard Churches ($29/mo)</label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="allowPremiumStudio" ${policy.allowPremiumStudio !== false ? 'checked' : ''} aria-label="allowPremiumStudio"> Premium Churches ($79/mo + Audio)</label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="allowMemberByok" ${policy.allowMemberByok !== false ? 'checked' : ''} aria-label="allowMemberByok"> Allow Church BYOK Keys</label>
              <button type="submit" class="ml-auto px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold">Save Policy</button>
            </form>
          </div>
          ${renderStudioWorkspaceHtml({ access: status.access, catalog: status.catalog, history: hist.creations || [] })}
        </div>
      `;
      bindStudioHandlers(el, { isAdmin: true, client: null, reload: () => P.renderAdminAiStudio(el) });
    } catch (err) {
      el.innerHTML = `<div class="portal-panel text-sm text-red-600">Could not load AI Studio: ${esc(err.message)}</div>`;
    }
  };

  /* ─── MEMBER RENDERER ─── */
  P.renderMemberAiStudio = async function (el, client) {
    if (!el) return;
    if (!localStorage.getItem('urdfw_api_token')) {
      el.innerHTML = `
        <div class="border-2 border-dashed border-sky-200 bg-sky-50/60 rounded-2xl p-6 text-sm space-y-3">
          <div class="flex items-center gap-2 font-semibold text-sky-950">
            <i class="fa-solid fa-wand-magic-sparkles text-sky-600" aria-hidden="true"></i> Church AI Studio — Infographics, Flyers, Audio &amp; Outreach Plans
          </div>
          <p class="text-xs text-slate-600 leading-relaxed">Sign in with your live church partner account (or start a 30-day free trial) to generate sermon visuals, NotebookLM-style infographics, Sunday welcome scripts, and bilingual announcements tailored to your church listing.</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="window.switchMemberTab && window.switchMemberTab(1,'billing')" class="px-4 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Activate Trial in Billing →</button>
            <a href="pricing.html" class="px-4 py-2 bg-white border rounded-xl text-xs font-semibold text-slate-700">Compare Plans</a>
          </div>
        </div>`;
      return;
    }
    el.innerHTML = '<div class="py-10 text-center text-sm text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Loading your Church AI Studio…</div>';
    try {
      const [status, hist] = await Promise.all([
        api('/api/ai-studio/status'),
        api('/api/ai-studio/history?limit=15').catch(() => ({ creations: [] })),
      ]);
      el.innerHTML = `
        <div class="space-y-5">
          ${renderStudioWorkspaceHtml({
            access: status.access,
            catalog: status.catalog,
            defaultSlug: client?.slug || '',
            history: hist.creations || [],
          })}
          ${status.access?.canByok ? `
            <details class="portal-panel">
              <summary class="cursor-pointer font-semibold text-sm text-slate-800 flex items-center gap-2">
                <i class="fa-solid fa-key text-amber-600"></i> Optional: Connect Your Own Gemini, OpenRouter, or Fal AI Keys (BYOK)
              </summary>
              <p class="text-xs text-slate-500 mt-2 mb-3">Upper Room DFW already connects platform AI credits for your church. Add your own keys below only if you prefer dedicated billing/limits.</p>
              <div class="grid lg:grid-cols-3 gap-4">
                ${renderProviderCardsHtml(status.providers, status.catalog, false)}
              </div>
            </details>
          ` : ''}
        </div>
      `;
      bindStudioHandlers(el, { isAdmin: false, client, reload: () => P.renderMemberAiStudio(el, client) });
    } catch (err) {
      el.innerHTML = `<div class="p-4 text-sm text-red-600">Sign in to access AI Studio: ${esc(err.message)}</div>`;
    }
  };
})(window);
