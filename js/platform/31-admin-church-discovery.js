/**
 * Upper Room DFW — Admin Church Discovery & Enrichment Panel (`P.renderAdminDiscovery`)
 *
 * Lets Admins:
 *  - Launch DFW city church discovery crawls (native Go binary / Docker) with optional website email extraction
 *  - Paste/import CSV, JSONL, or JSON church lists with instant deduplication against live SQLite listings
 *  - Review staged candidates (NEW vs DUPLICATE badge), click Approve & Publish, Dismiss, or Export Outreach CSV
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  let selectedJobId = null;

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

  P.renderAdminDiscovery = async function (el) {
    if (!el) return;
    el.innerHTML = '<div class="py-10 text-center text-sm text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true"></i>Loading DFW Church Discovery Engine…</div>';

    try {
      const [status, jobsRes] = await Promise.all([
        api('/api/discovery/status'),
        api('/api/discovery/jobs?limit=20'),
      ]);
      const jobs = jobsRes.jobs || [];
      if (!selectedJobId && jobs.length) selectedJobId = jobs[0].id;
      let detail = null;
      if (selectedJobId) {
        detail = await api(`/api/discovery/jobs/${encodeURIComponent(selectedJobId)}`).then((d) => d.job).catch(() => null);
      }

      const cityChips = ['Dallas', 'Fort Worth', 'Arlington', 'Plano', 'Frisco', 'Irving', 'Garland', 'McKinney'];

      el.innerHTML = `
        <div class="space-y-5">
          <div class="portal-panel">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 class="font-bold text-lg text-slate-900 flex items-center gap-2">
                  <i class="fa-solid fa-map-location-dot text-sky-600" aria-hidden="true"></i>
                  Upper Room DFW — Church Discovery &amp; Verification Engine
                </h2>
                <p class="text-xs text-slate-500">
                  Discover North Texas churches with zero Maps API fees, automatically deduplicate against your live directory, and approve verified profiles with one click.
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span class="px-2.5 py-1 rounded-full font-semibold ${status.nativeBinary ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}">
                  Native Binary: ${status.nativeBinary ? 'READY' : 'Not built'}
                </span>
                <span class="px-2.5 py-1 rounded-full font-semibold ${status.dockerAvailable ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'}">
                  Docker: ${status.dockerAvailable ? 'READY' : 'Off'}
                </span>
                <span class="px-2.5 py-1 rounded-full font-semibold bg-amber-100 text-amber-800">
                  Staged: ${status.stagedCandidates || 0}
                </span>
              </div>
            </div>

            <div class="grid lg:grid-cols-2 gap-5 mt-4">
              <form id="urdfw-disc-start-form" class="border rounded-2xl p-4 bg-slate-50/70 space-y-3 text-xs">
                <div class="font-semibold text-sm text-slate-800">1. Launch Live DFW Discovery Crawl</div>
                <div class="flex flex-wrap gap-1">
                  ${cityChips.map((c) => `<button type="button" data-disc-city="${esc(c)}" class="px-2 py-0.5 rounded-full border bg-white hover:bg-sky-50 text-[11px] text-slate-700">${esc(c)}</button>`).join('')}
                </div>
                <div class="grid sm:grid-cols-3 gap-2">
                  <div class="sm:col-span-2">
                    <label class="block text-[11px] font-medium text-slate-600 mb-1">Search Query</label>
                    <input name="query" required value="non-denominational churches in Plano, TX" class="w-full border rounded-xl px-3 py-1.5 bg-white" aria-label="query">
                  </div>
                  <div>
                    <label class="block text-[11px] font-medium text-slate-600 mb-1">Primary City</label>
                    <input name="city" value="Plano" class="w-full border rounded-xl px-3 py-1.5 bg-white" aria-label="city">
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-4">
                  <label class="inline-flex items-center gap-1.5">Depth
                    <select name="depth" class="border rounded-lg px-2 py-1 bg-white" aria-label="depth">
                      <option value="1" selected>1 (Fast Sample)</option>
                      <option value="2">2 (Normal City)</option>
                      <option value="3">3 (Deep Grid)</option>
                    </select>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" name="extractEmails" aria-label="extractEmails"> Extract church office emails
                  </label>
                  <button type="submit" class="ml-auto px-4 py-1.5 rounded-xl bg-[#0369a1] text-white font-semibold hover:bg-sky-800">
                    <i class="fa-solid fa-satellite-dish mr-1" aria-hidden="true"></i>Start Discovery
                  </button>
                </div>
              </form>

              <form id="urdfw-disc-import-form" class="border rounded-2xl p-4 bg-slate-50/70 space-y-3 text-xs">
                <div class="font-semibold text-sm text-slate-800">2. Import &amp; Deduplicate CSV / JSONL / JSON</div>
                <div class="grid sm:grid-cols-2 gap-2">
                  <input name="query" placeholder="Batch label (e.g. Frisco Church List)" value="DFW Church Batch Import" class="border rounded-xl px-3 py-1.5 bg-white" aria-label="Batch label (e.g. Frisco Church List)">
                  <input name="city" placeholder="Default DFW City" value="Dallas" class="border rounded-xl px-3 py-1.5 bg-white" aria-label="Default DFW City">
                </div>
                <textarea name="rawText" rows="3" required placeholder='Paste CSV (title,address,phone,website,emails) or JSONL rows ({"title":"Grace Church","address":"123 Main St, Plano, TX","phone":"(972) 555-0100"})…' class="w-full border rounded-xl px-3 py-2 bg-white font-mono text-[11px]" aria-label="Paste CSV (title,address,phone,website,emails) or JSONL rows ({"></textarea>
                <button type="submit" class="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-semibold">
                  <i class="fa-solid fa-file-import mr-1" aria-hidden="true"></i>Stage &amp; Deduplicate
                </button>
              </form>
            </div>
          </div>

          <div class="grid lg:grid-cols-12 gap-5">
            <div class="lg:col-span-4 portal-panel text-xs space-y-2">
              <div class="flex items-center justify-between mb-2">
                <h3 class="font-semibold text-sm text-slate-900">Discovery Jobs (${jobs.length})</h3>
                <button type="button" id="urdfw-disc-refresh" class="text-sky-700 hover:underline font-medium">Refresh</button>
              </div>
              <div class="space-y-2 max-h-96 overflow-auto">
                ${jobs.length ? jobs.map((j) => `
                  <div class="border rounded-xl p-2.5 cursor-pointer transition-colors ${j.id === selectedJobId ? 'border-sky-500 bg-sky-50/70' : 'bg-white hover:bg-slate-50'}" data-select-job="${esc(j.id)}">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-semibold text-slate-800 truncate">${esc(j.query)}</span>
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${j.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : j.status === 'running' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'}">${esc(j.status)}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-1">
                      Found: <strong>${j.foundCount || 0}</strong> · New: <strong class="text-emerald-700">${j.newCount || 0}</strong> · Dup: ${j.duplicateCount || 0}
                    </div>
                    <div class="flex items-center justify-between mt-1.5 text-[10px] text-slate-400">
                      <span>${esc(j.mode)} · ${esc(String(j.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
                      <button type="button" data-del-job="${esc(j.id)}" class="text-red-600 hover:underline">Delete</button>
                    </div>
                  </div>
                `).join('') : '<p class="text-slate-400">No discovery jobs yet. Start a crawl or import CSV/JSONL above.</p>'}
              </div>
            </div>

            <div class="lg:col-span-8 portal-panel text-xs">
              ${detail ? `
                <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 class="font-semibold text-sm text-slate-900">${esc(detail.query)}</h3>
                    <p class="text-[11px] text-slate-500">${detail.candidates.length} candidate(s) staged · ${detail.newCount} new · ${detail.duplicateCount} matched existing listings</p>
                  </div>
                  <button type="button" data-export-csv="${esc(detail.id)}" class="px-3 py-1.5 rounded-xl border bg-white hover:bg-slate-50 font-medium text-slate-700">
                    <i class="fa-solid fa-file-csv text-emerald-600 mr-1" aria-hidden="true"></i>Export Outreach CSV
                  </button>
                </div>
                ${detail.error ? `<div class="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">${esc(detail.error)}</div>` : ''}
                <div class="overflow-x-auto max-h-[420px]">
                  <table class="w-full text-xs">
                    <thead>
                      <tr class="text-left text-slate-400 border-b">
                        <th class="py-1.5 pr-3">Church</th>
                        <th class="py-1.5 pr-3">Contact</th>
                        <th class="py-1.5 pr-3">Status</th>
                        <th class="py-1.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${detail.candidates.length ? detail.candidates.map((c) => `
                        <tr class="border-b last:border-0">
                          <td class="py-2 pr-3">
                            <div class="font-semibold text-slate-900">${esc(c.name)}</div>
                            <div class="text-[11px] text-slate-500">${esc(c.area || 'DFW')} · ${esc(c.category || 'Church')}${c.rating ? ` · ★ ${c.rating} (${c.reviewCount || 0})` : ''}</div>
                            ${c.address ? `<div class="text-[10px] text-slate-400">${esc(c.address)}</div>` : ''}
                          </td>
                          <td class="py-2 pr-3 text-[11px] text-slate-600">
                            ${c.phone ? `<div>${esc(c.phone)}</div>` : ''}
                            ${c.email ? `<div class="text-sky-700 font-medium">${esc(c.email)}</div>` : ''}
                            ${c.website ? `<a href="${esc(c.website)}" target="_blank" rel="noopener noreferrer" class="text-sky-700 hover:underline">Website ↗</a>` : ''}
                          </td>
                          <td class="py-2 pr-3">
                            ${c.status === 'approved'
                              ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">Published</span>'
                              : c.duplicateOf
                                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800" title="Matches ${esc(c.duplicateOf)}">Duplicate</span>`
                                : '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800">New</span>'}
                          </td>
                          <td class="py-2 text-right whitespace-nowrap space-x-2">
                            ${c.status !== 'approved' ? `<button type="button" data-approve-cand="${esc(c.id)}" class="px-2.5 py-1 rounded-lg bg-[#0369a1] text-white font-semibold hover:bg-sky-800">Approve &amp; Publish</button>` : ''}
                            <button type="button" data-dismiss-cand="${esc(c.id)}" class="text-red-600 hover:underline">Dismiss</button>
                          </td>
                        </tr>
                      `).join('') : '<tr><td colspan="4" class="py-6 text-center text-slate-400">Waiting for results or zero candidates in this job.</td></tr>'}
                    </tbody>
                  </table>
                </div>
              ` : '<div class="py-10 text-center text-slate-400">Select a discovery job on the left to review and approve churches.</div>'}
            </div>
          </div>
        </div>
      `;

      // City quick presets
      el.querySelectorAll('[data-disc-city]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const city = btn.dataset.discCity;
          const f = el.querySelector('#urdfw-disc-start-form');
          if (!f) return;
          f.querySelector('[name="city"]').value = city;
          f.querySelector('[name="query"]').value = `churches in ${city}, TX`;
        });
      });

      // Start live crawl
      el.querySelector('#urdfw-disc-start-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api('/api/discovery/jobs', {
            method: 'POST',
            body: JSON.stringify({
              query: fd.get('query'),
              city: fd.get('city'),
              depth: Number(fd.get('depth')) || 1,
              extractEmails: !!fd.get('extractEmails'),
            }),
          });
          selectedJobId = res.job?.id || selectedJobId;
          P.portalToast?.('DFW church discovery job started in background.');
          P.renderAdminDiscovery(el);
        } catch (err) {
          P.portalToast?.(err.message || 'Could not start job');
        }
      });

      // Import CSV / JSONL
      el.querySelector('#urdfw-disc-import-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api('/api/discovery/import', {
            method: 'POST',
            body: JSON.stringify({
              query: fd.get('query') || 'DFW Church Import',
              city: fd.get('city') || 'Dallas',
              rawText: fd.get('rawText'),
            }),
          });
          selectedJobId = res.job?.id || selectedJobId;
          P.portalToast?.(`Staged ${res.foundCount} church(es): ${res.newCount} new, ${res.duplicateCount} duplicate(s).`);
          P.renderAdminDiscovery(el);
        } catch (err) {
          P.portalToast?.(err.message || 'Import failed');
        }
      });

      el.querySelector('#urdfw-disc-refresh')?.addEventListener('click', () => P.renderAdminDiscovery(el));

      el.querySelectorAll('[data-select-job]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('[data-del-job]')) return;
          selectedJobId = card.dataset.selectJob;
          P.renderAdminDiscovery(el);
        });
      });

      el.querySelectorAll('[data-del-job]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/discovery/jobs/${encodeURIComponent(btn.dataset.delJob)}`, { method: 'DELETE' });
          if (selectedJobId === btn.dataset.delJob) selectedJobId = null;
          P.portalToast?.('Discovery job deleted');
          P.renderAdminDiscovery(el);
        });
      });

      el.querySelectorAll('[data-approve-cand]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await api(`/api/discovery/candidates/${encodeURIComponent(btn.dataset.approveCand)}/approve`, { method: 'POST', body: '{}' });
            P.portalToast?.(`Published "${res.listing?.name}" to the live DFW directory!`);
            P.renderAdminDiscovery(el);
          } catch (err) {
            P.portalToast?.(err.message || 'Approve failed');
            btn.disabled = false;
          }
        });
      });

      el.querySelectorAll('[data-dismiss-cand]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/discovery/candidates/${encodeURIComponent(btn.dataset.dismissCand)}`, { method: 'DELETE' });
          P.portalToast?.('Candidate dismissed');
          P.renderAdminDiscovery(el);
        });
      });

      el.querySelector('[data-export-csv]')?.addEventListener('click', async (e) => {
        const jobId = e.currentTarget.dataset.exportCsv;
        const token = localStorage.getItem('urdfw_api_token');
        const r = await fetch(`/api/discovery/jobs/${encodeURIComponent(jobId)}/export.csv`, {
          headers: token ? { Authorization: 'Bearer ' + token } : {},
        });
        const csv = await r.text();
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `urdfw-discovery-${jobId.slice(0, 8)}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      });
    } catch (err) {
      el.innerHTML = `<div class="portal-panel text-sm text-red-600">Could not load Church Discovery: ${esc(err.message)}</div>`;
    }
  };
})(window);
