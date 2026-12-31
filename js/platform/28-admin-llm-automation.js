/**
 * Upper Room DFW — Admin LLM, CLI & Automation Hub UI
 *
 * Enhances the Admin → API & Webhooks panel (`P.renderAdminApi`) with:
 *  - Live CLI (`urdfw`) Manifest, OpenAPI 3.1, llms.txt & AI Plugin discovery copy panel
 *  - Scoped Automation API Key (`urdfw_...`) generator & revoker
 *  - HMAC-SHA256 Outbound Webhook manager (n8n, Make, Zapier, custom) with Test Fire
 *  - Live Webhook Delivery Log viewer (`/api/automation/runs`)
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  const origRenderAdminApi = P.renderAdminApi;
  let lastCreatedKey = null;
  let lastCreatedWebhook = null;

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

  function copyText(text, btn) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-check text-emerald-600"></i> Copied';
        setTimeout(() => { btn.innerHTML = orig; }, 1600);
      }
      P.portalToast?.('Copied to clipboard');
    }).catch(() => {});
  }

  async function renderAutomationHub(container) {
    const origin = location.origin;
    const token = localStorage.getItem('urdfw_api_token');
    if (!token) {
      container.innerHTML = '<div class="portal-panel mt-6 text-xs text-slate-500">Sign in as Admin to manage CLI API keys and outbound automation webhooks.</div>';
      return;
    }

    let catalog = null;
    let keys = [];
    let webhooks = [];
    let runs = [];
    try {
      const [catRes, keyRes, hookRes, runRes] = await Promise.all([
        apiFetch('/api/automation/catalog').catch(() => null),
        apiFetch('/api/automation/keys').catch(() => ({ keys: [] })),
        apiFetch('/api/automation/webhooks').catch(() => ({ webhooks: [] })),
        apiFetch('/api/automation/runs?limit=15').catch(() => ({ runs: [] })),
      ]);
      catalog = catRes;
      keys = keyRes.keys || [];
      webhooks = hookRes.webhooks || [];
      runs = runRes.runs || [];
    } catch (err) {
      container.innerHTML = `<div class="portal-panel mt-6 text-xs text-red-600">Failed to load Automation Hub: ${esc(err.message)}</div>`;
      return;
    }

    const endpoints = [
      { label: 'Antigravity CLI (agy)', value: 'agy -p "<prompt>" --model gemini-4-carbon-low --output-format json --disable-slash-commands', tag: 'Primary AI CLI' },
      { label: 'CLI Manifest API', value: `${origin}/api/cli`, tag: '18 CLI commands · --json' },
      { label: 'CLI Search Quickstart', value: `URDFW_URL=${origin} node cli/urdfw.js search "youth" --area Dallas --json`, tag: 'Zero-dep urdfw CLI' },
      { label: 'CLI Admin & Studio', value: `URDFW_URL=${origin} URDFW_API_KEY=urdfw_... node cli/urdfw.js admin stats --json`, tag: 'Headless automation' },
      { label: 'OpenAPI 3.1 Spec', value: `${origin}/api/openapi.json`, tag: 'REST / n8n / Zapier' },
      { label: 'LLM Guide (llms.txt)', value: `${origin}/llms.txt`, tag: 'AI crawler index' },
    ];

    const availableEvents = (catalog?.events || [
      { event: 'church.registered' },
      { event: 'church.approved' },
      { event: 'lead.created' },
      { event: 'event.created' },
      { event: 'subscriber.joined' },
      { event: 'order.completed' },
    ]).map((e) => e.event);

    container.innerHTML = `
      <div class="mt-6 space-y-6">
        <div class="portal-panel">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 class="font-semibold text-base flex items-center gap-2">
                <i class="fa-solid fa-terminal text-sky-600"></i>
                Upper Room DFW — Antigravity CLI (<code>agy</code>) &amp; Automation Hub
              </h3>
              <p class="text-xs text-slate-500 mt-0.5">
                Connect Antigravity CLI (<code>agy</code>), <code>urdfw</code> CLI, CI/CD pipelines, n8n, Make, or Zapier directly to Upper Room DFW.
              </p>
            </div>
            <a href="/api/cli" target="_blank" rel="noopener" class="text-xs px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 text-sky-800 font-medium hover:bg-sky-100">
              Inspect /api/cli ↗
            </a>
          </div>
          <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
            ${endpoints.map((ep) => `
              <div class="border rounded-xl p-3 bg-slate-50/60 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-semibold text-slate-800">${esc(ep.label)}</span>
                  <span class="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-medium">${esc(ep.tag)}</span>
                </div>
                <code class="text-[11px] font-mono text-slate-600 break-all bg-white border rounded-lg px-2 py-1.5">${esc(ep.value)}</code>
                <button type="button" data-copy="${esc(ep.value)}" class="self-start text-[11px] px-2.5 py-1 rounded-lg border bg-white hover:bg-slate-100 text-slate-700 font-medium">
                  <i class="fa-regular fa-copy mr-1"></i> Copy
                </button>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="grid lg:grid-cols-2 gap-6">
          <div class="portal-panel">
            <h3 class="font-semibold mb-1 flex items-center gap-2">
              <i class="fa-solid fa-key text-amber-600"></i> Scoped Automation API Keys
            </h3>
            <p class="text-xs text-slate-500 mb-3">
              Send as <code class="font-mono bg-slate-100 px-1 rounded">X-API-Key: urdfw_...</code> (or <code class="font-mono bg-slate-100 px-1 rounded">URDFW_API_KEY</code>) for headless CLI, n8n, Make, and Zapier flows.
            </p>
            ${lastCreatedKey ? `
              <div class="mb-3 p-3 rounded-xl border border-emerald-300 bg-emerald-50 text-xs">
                <div class="font-semibold text-emerald-900 mb-1">New API Key Created (copy now — shown once):</div>
                <div class="flex items-center gap-2">
                  <code class="flex-1 font-mono bg-white border rounded px-2 py-1 break-all text-emerald-950">${esc(lastCreatedKey.key)}</code>
                  <button type="button" data-copy="${esc(lastCreatedKey.key)}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-medium shrink-0">Copy</button>
                </div>
              </div>
            ` : ''}
            <form id="urdfw-create-apikey-form" class="flex flex-wrap gap-2 mb-4 text-xs">
              <input name="name" placeholder="Key name (e.g. n8n Production)" required class="flex-1 min-w-[160px] border rounded-xl px-3 py-2" aria-label="Key name (e.g. n8n Production)">
              <select name="scopes" class="border rounded-xl px-2.5 py-2 bg-white" aria-label="scopes">
                <option value="read,cli,automation,admin">Full Admin + CLI + Automation</option>
                <option value="read,cli,automation">CLI + Automation</option>
                <option value="read,cli">Read + Public CLI</option>
              </select>
              <button type="submit" class="px-3.5 py-2 bg-[#0369a1] text-white rounded-xl font-semibold">Generate Key</button>
            </form>
            <div class="space-y-2 text-xs max-h-56 overflow-auto">
              ${keys.length ? keys.map((k) => `
                <div class="flex items-center justify-between gap-2 border rounded-xl px-3 py-2 bg-slate-50/70">
                  <div class="min-w-0">
                    <div class="font-semibold text-slate-800 truncate">${esc(k.name)}</div>
                    <div class="font-mono text-[11px] text-slate-500">${esc(k.prefix)} · ${esc(k.scopes)}</div>
                    <div class="text-[10px] text-slate-400">Created ${esc(String(k.createdAt || '').slice(0, 10))}${k.lastUsedAt ? ' · Last used ' + esc(String(k.lastUsedAt).slice(0, 16).replace('T', ' ')) : ' · Never used'}</div>
                  </div>
                  <button type="button" data-revoke-key="${esc(k.id)}" class="shrink-0 text-red-600 hover:underline font-medium">Revoke</button>
                </div>
              `).join('') : '<p class="text-slate-500">No scoped API keys created yet.</p>'}
            </div>
          </div>

          <div class="portal-panel">
            <h3 class="font-semibold mb-1 flex items-center gap-2">
              <i class="fa-solid fa-bolt text-sky-600"></i> Signed Outbound Automation Webhooks
            </h3>
            <p class="text-xs text-slate-500 mb-3">
              Every delivery is signed with HMAC-SHA256 (<code class="font-mono bg-slate-100 px-1 rounded">X-URDFW-Signature</code>).
            </p>
            ${lastCreatedWebhook ? `
              <div class="mb-3 p-3 rounded-xl border border-sky-300 bg-sky-50 text-xs">
                <div class="font-semibold text-sky-900 mb-1">Webhook Signing Secret (copy now — shown once):</div>
                <div class="flex items-center gap-2">
                  <code class="flex-1 font-mono bg-white border rounded px-2 py-1 break-all text-sky-950">${esc(lastCreatedWebhook.secret)}</code>
                  <button type="button" data-copy="${esc(lastCreatedWebhook.secret)}" class="px-2.5 py-1 rounded-lg bg-sky-700 text-white font-medium shrink-0">Copy</button>
                </div>
              </div>
            ` : ''}
            <form id="urdfw-create-auto-hook" class="space-y-2 mb-4 text-xs">
              <div class="grid sm:grid-cols-2 gap-2">
                <input name="name" placeholder="Label (e.g. Zapier New Church)" required class="border rounded-xl px-3 py-2" aria-label="Label (e.g. Zapier New Church)">
                <input name="url" type="url" placeholder="https://hooks.zapier.com/..." required class="border rounded-xl px-3 py-2" aria-label="https://hooks.zapier.com/...">
              </div>
              <div class="flex flex-wrap gap-2 items-center justify-between">
                <select name="event" class="border rounded-xl px-2.5 py-1.5 bg-white" aria-label="event">
                  <option value="*">All Events (*)</option>
                  ${availableEvents.map((ev) => `<option value="${esc(ev)}">${esc(ev)}</option>`).join('')}
                </select>
                <button type="submit" class="px-3.5 py-1.5 bg-slate-900 text-white rounded-xl font-semibold">Add Signed Webhook</button>
              </div>
            </form>
            <div class="space-y-2 text-xs max-h-48 overflow-auto">
              ${webhooks.length ? webhooks.map((w) => `
                <div class="border rounded-xl px-3 py-2 bg-slate-50/70">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-slate-800 truncate">${esc(w.name)}</span>
                    <div class="flex items-center gap-2 shrink-0">
                      <button type="button" data-test-hook="${esc(w.id)}" class="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 hover:bg-sky-200 font-medium">Test Fire</button>
                      <button type="button" data-del-auto-hook="${esc(w.id)}" class="text-red-600 hover:underline">Delete</button>
                    </div>
                  </div>
                  <div class="font-mono text-[11px] text-slate-500 truncate mt-0.5">${esc(w.url)}</div>
                  <div class="text-[10px] text-slate-400 mt-0.5">Events: ${esc((w.events || ['*']).join(', '))} · Last status: ${w.lastStatus || 'never'}</div>
                </div>
              `).join('') : '<p class="text-slate-500">No signed automation webhooks registered yet.</p>'}
            </div>
          </div>
        </div>

        <div class="portal-panel">
          <div class="flex items-center justify-between mb-2">
            <h4 class="font-semibold text-xs uppercase tracking-wider text-slate-500">Recent Signed Webhook Deliveries</h4>
            <button type="button" id="urdfw-refresh-auto-hub" class="text-xs text-sky-700 hover:underline">Refresh</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs">
              <thead>
                <tr class="text-left text-slate-400 border-b">
                  <th class="py-1.5 pr-3">Event</th>
                  <th class="py-1.5 pr-3">Status</th>
                  <th class="py-1.5 pr-3">Duration</th>
                  <th class="py-1.5 pr-3">Time</th>
                  <th class="py-1.5">Details</th>
                </tr>
              </thead>
              <tbody>
                ${runs.length ? runs.map((r) => `
                  <tr class="border-b last:border-0">
                    <td class="py-1.5 pr-3 font-mono">${esc(r.event)}</td>
                    <td class="py-1.5 pr-3">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${r.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}">
                        ${r.ok ? 'OK' : 'FAIL'} ${r.statusCode || 0}
                      </span>
                    </td>
                    <td class="py-1.5 pr-3 font-mono text-slate-500">${r.durationMs || 0}ms</td>
                    <td class="py-1.5 pr-3 text-slate-500">${esc(String(r.createdAt || '').slice(0, 19).replace('T', ' '))}</td>
                    <td class="py-1.5 text-slate-500 truncate max-w-[240px]">${esc(r.error || 'Delivered')}</td>
                  </tr>
                `).join('') : '<tr><td colspan="5" class="py-3 text-slate-400">No outbound automation deliveries yet. Add a webhook and click Test Fire.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.dataset.copy, btn));
    });

    container.querySelector('#urdfw-refresh-auto-hub')?.addEventListener('click', () => {
      renderAutomationHub(container);
    });

    container.querySelector('#urdfw-create-apikey-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiFetch('/api/automation/keys', {
          method: 'POST',
          body: JSON.stringify({ name: fd.get('name'), scopes: fd.get('scopes') }),
        });
        lastCreatedKey = res.apiKey;
        P.portalToast?.('API key generated — copy it now.');
        renderAutomationHub(container);
      } catch (err) {
        P.portalToast?.(err.message || 'Key creation failed');
      }
    });

    container.querySelectorAll('[data-revoke-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/automation/keys/${encodeURIComponent(btn.dataset.revokeKey)}`, { method: 'DELETE' });
          lastCreatedKey = null;
          P.portalToast?.('API key revoked');
          renderAutomationHub(container);
        } catch (err) {
          P.portalToast?.(err.message || 'Revoke failed');
        }
      });
    });

    container.querySelector('#urdfw-create-auto-hook')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiFetch('/api/automation/webhooks', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            url: fd.get('url'),
            events: [fd.get('event') || '*'],
          }),
        });
        lastCreatedWebhook = res.webhook;
        P.portalToast?.('Signed automation webhook added.');
        renderAutomationHub(container);
      } catch (err) {
        P.portalToast?.(err.message || 'Webhook creation failed');
      }
    });

    container.querySelectorAll('[data-test-hook]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Sending…';
        try {
          const res = await apiFetch(`/api/automation/webhooks/${encodeURIComponent(btn.dataset.testHook)}/test`, {
            method: 'POST',
            body: '{}',
          });
          const d = res.delivery || {};
          P.portalToast?.(d.ok ? `Webhook test OK (HTTP ${d.statusCode}, ${d.durationMs}ms)` : `Webhook test failed (${d.error || d.statusCode})`);
          renderAutomationHub(container);
        } catch (err) {
          P.portalToast?.(err.message || 'Test fire failed');
          renderAutomationHub(container);
        }
      });
    });

    container.querySelectorAll('[data-del-auto-hook]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/automation/webhooks/${encodeURIComponent(btn.dataset.delAutoHook)}`, { method: 'DELETE' });
          lastCreatedWebhook = null;
          P.portalToast?.('Automation webhook deleted');
          renderAutomationHub(container);
        } catch (err) {
          P.portalToast?.(err.message || 'Delete failed');
        }
      });
    });
  }

  if (typeof origRenderAdminApi === 'function') {
    P.renderAdminApi = async function (el) {
      await origRenderAdminApi.call(P, el);
      if (!el) return;
      let mount = el.querySelector('#urdfw-llm-automation-hub');
      if (!mount) {
        mount = document.createElement('div');
        mount.id = 'urdfw-llm-automation-hub';
        el.appendChild(mount);
      }
      await renderAutomationHub(mount);
    };
  }
})(window);
