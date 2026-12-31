/**
 * Upper Room DFW — 16-Platform Social Connect UI (Admin + Member Portal)
 *
 * Supports all 16 channels:
 *  Facebook Business Page, Facebook Pages, Instagram, Twitter / X, YouTube Channel,
 *  Pinterest, Snapchat, TikTok, Tumblr, Twitch, Flickr, Medium, LinkedIn,
 *  LinkedIn Company Page, Reddit, Quora.
 *
 * Includes forgiving @handle / URL normalization, live Verify Links, and signed
 * Automation Webhook Syndication (`POST /api/platform/social/publish`).
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  function esc(v) {
    return P.esc ? P.esc(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[m]));
  }

  async function apiFetch(url, opts = {}) {
    const token = localStorage.getItem('urdfw_api_token');
    const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  async function mountSocialConnectPanel(container, { isAdmin = true } = {}) {
    if (!container) return;
    container.innerHTML = '<div class="text-xs text-slate-500 py-3"><i class="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true"></i>Loading 16-platform Social Connect…</div>';

    const endpoint = isAdmin ? '/api/platform/social' : '/api/member/social';
    let state;
    try {
      state = await apiFetch(endpoint);
    } catch (err) {
      container.innerHTML = `<div class="text-xs text-red-600 py-2">Could not load social connections: ${esc(err.message)}</div>`;
      return;
    }

    const catalog = state.catalog || [];
    const links = state.links || {};
    const connectedCount = state.connectedCount || 0;

    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-semibold text-base flex items-center gap-2 text-slate-900">
              <i class="fa-solid fa-share-nodes text-sky-600" aria-hidden="true"></i>
              ${isAdmin ? 'Upper Room DFW — Social Connect (16 Platforms)' : 'Church Social Channels (16 Platforms)'}
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              Enter a full <code class="bg-slate-100 px-1 rounded">https://</code> profile URL or a <code class="bg-slate-100 px-1 rounded">@handle</code> — automatically validated and normalized.
            </p>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <span class="px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 font-semibold">${connectedCount} / ${catalog.length} Connected</span>
            ${isAdmin ? '<button type="button" data-social-verify class="px-3 py-1.5 rounded-xl border bg-white hover:bg-slate-50 font-medium text-slate-700"><i class="fa-solid fa-plug-circle-check mr-1" aria-hidden="true"></i>Verify Links</button>' : ''}
          </div>
        </div>

        <form data-social-connect-form class="space-y-3">
          <div class="grid md:grid-cols-2 gap-3 text-xs">
            ${catalog.map((p) => {
              const val = links[p.key] || '';
              const isSet = /^https?:\/\//i.test(val);
              return `
                <div class="border rounded-xl p-2.5 bg-slate-50/70 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <label for="soc-${isAdmin ? 'adm' : 'mem'}-${esc(p.key)}" class="font-semibold text-slate-800 flex items-center gap-1.5">
                      <i class="${esc(p.icon)} text-sky-700 w-4 text-center" aria-hidden="true"></i>
                      <span>${esc(p.label)}</span>
                    </label>
                    <span class="text-[10px] px-2 py-0.5 rounded-full font-medium ${isSet ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">
                      ${isSet ? 'Connected' : 'Not set'}
                    </span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      id="soc-${isAdmin ? 'adm' : 'mem'}-${esc(p.key)}"
                      name="${esc(p.key)}"
                      value="${esc(val)}"
                      placeholder="${esc(p.placeholder)}"
                      class="flex-1 min-w-0 border rounded-lg px-2.5 py-1.5 bg-white text-xs"
                    >
                    ${isSet ? `<a href="${esc(val)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(p.label)}" class="shrink-0 px-2 py-1.5 rounded-lg border bg-white hover:bg-sky-50 text-sky-700 font-medium">↗</a>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div data-social-error class="hidden p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700" role="alert"></div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="submit" class="px-4 py-2 rounded-xl bg-[#0369a1] text-white text-xs font-semibold hover:bg-sky-800">
              <i class="fa-solid fa-floppy-disk mr-1" aria-hidden="true"></i> Save All 16 Social Channels
            </button>
            <span data-social-verify-out class="text-xs text-slate-600" aria-live="polite"></span>
          </div>
        </form>

        <details class="border rounded-2xl p-3.5 bg-slate-50/50 text-xs">
          <summary class="cursor-pointer font-semibold text-slate-800 flex items-center gap-2">
            <i class="fa-solid fa-paper-plane text-sky-600" aria-hidden="true"></i>
            Syndicate / Auto-Publish Post to Connected Social Channels (via Automation Webhooks)
          </summary>
          <p class="text-[11px] text-slate-500 mt-1.5 mb-3">
            Dispatches a signed <code class="bg-white border px-1 rounded">social.publish</code> event (<code class="bg-white border px-1 rounded">X-URDFW-Signature</code>) to your n8n, Make, Zapier, or Buffer automation webhooks targeting the selected connected profiles.
          </p>
          <form data-social-publish-form class="space-y-2.5">
            <div class="flex flex-wrap gap-1.5">
              ${(state.connected || []).length
                ? state.connected.map((c) => `
                  <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-white text-[11px] cursor-pointer">
                    <input type="checkbox" name="platforms" value="${esc(c.key)}" checked aria-label="platforms">
                    <i class="${esc(c.icon)} text-sky-700" aria-hidden="true"></i> ${esc(c.label)}
                  </label>
                `).join('')
                : '<span class="text-slate-500">Connect at least one social platform above to syndicate posts.</span>'}
            </div>
            <textarea name="message" rows="2" required placeholder="Announcement, Sunday event invite, or new DFW Faith Guide summary…" class="w-full border rounded-xl px-3 py-2 bg-white text-xs" aria-label="Announcement, Sunday event invite, or new DFW Faith Guide summary…"></textarea>
            <input name="url" type="url" placeholder="Optional link (e.g. https://upperroomdfw.com/events.html)" class="w-full border rounded-xl px-3 py-1.5 bg-white text-xs" aria-label="Optional link (e.g. https://upperroomdfw.com/events.html)">
            <button type="submit" class="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold">Dispatch Social Publish Event</button>
            <div data-social-pub-out class="text-[11px] text-slate-600" aria-live="polite"></div>
          </form>
        </details>
      </div>
    `;

    const form = container.querySelector('[data-social-connect-form]');
    const errEl = container.querySelector('[data-social-error]');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl?.classList.add('hidden');
      const body = Object.fromEntries(new FormData(form).entries());
      try {
        const res = await apiFetch(endpoint, { method: 'PATCH', body: JSON.stringify(body) });
        try { sessionStorage.removeItem('urdfw_public_social_v1'); } catch { /* ignore */ }
        P.portalToast?.(`Saved ${res.connectedCount} connected social channel(s).`);
        mountSocialConnectPanel(container, { isAdmin });
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Save failed';
          errEl.classList.remove('hidden');
        }
        P.portalToast?.(err.message || 'Save failed');
      }
    });

    container.querySelector('[data-social-verify]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const out = container.querySelector('[data-social-verify-out]');
      btn.disabled = true;
      if (out) out.textContent = 'Checking connected profiles…';
      try {
        const res = await apiFetch('/api/platform/social/verify', { method: 'POST', body: '{}' });
        if (out) out.textContent = `Verified ${res.passed}/${res.checked} connected social profile(s).`;
        P.portalToast?.(`Social verify complete: ${res.passed}/${res.checked} reachable.`);
      } catch (err) {
        if (out) out.textContent = err.message || 'Verify failed';
      } finally {
        btn.disabled = false;
      }
    });

    container.querySelector('[data-social-publish-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pubForm = e.currentTarget;
      const out = container.querySelector('[data-social-pub-out]');
      const fd = new FormData(pubForm);
      const platforms = fd.getAll('platforms');
      if (out) out.textContent = 'Dispatching signed social.publish event…';
      try {
        const res = await apiFetch('/api/platform/social/publish', {
          method: 'POST',
          body: JSON.stringify({
            platforms,
            message: fd.get('message'),
            url: fd.get('url') || undefined,
          }),
        });
        if (out) {
          out.textContent = `Dispatched to ${res.targetCount} social target(s) across ${res.webhooksMatched} automation webhook(s).`;
        }
        P.portalToast?.(`Social publish dispatched (${res.targetCount} channels).`);
        pubForm.reset();
      } catch (err) {
        if (out) out.textContent = err.message || 'Publish failed';
      }
    });
  }

  // Upgrade Admin Integrations panel social block
  const origAdminIntegrations = P.renderAdminIntegrations;
  if (typeof origAdminIntegrations === 'function') {
    P.renderAdminIntegrations = async function (el) {
      await origAdminIntegrations.call(P, el);
      if (!el) return;
      const legacyForm = el.querySelector('#admin-social-form');
      const host = legacyForm?.closest('.portal-panel') || el.appendChild(document.createElement('div'));
      host.className = 'portal-panel mt-4 text-sm';
      await mountSocialConnectPanel(host, { isAdmin: true });
    };
  }

  // Add Member Church 16-Platform Social Connect card to Profile tab
  const origMemberProfile = P.renderMemberProfile;
  if (typeof origMemberProfile === 'function') {
    P.renderMemberProfile = function (el, user, client) {
      origMemberProfile.call(P, el, user, client);
      if (!el || !localStorage.getItem('urdfw_api_token')) return;
      let mount = el.querySelector('#member-social-connect-panel');
      if (!mount) {
        mount = document.createElement('div');
        mount.id = 'member-social-connect-panel';
        mount.className = 'mt-8 border-t pt-6';
        el.appendChild(mount);
      }
      mountSocialConnectPanel(mount, { isAdmin: false });
    };
  }
})(window);
