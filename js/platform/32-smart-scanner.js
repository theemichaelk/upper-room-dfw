/**
 * Upper Room DFW — Smart Document Scanner UI (UI/UX Pro Max WCAG 2.2 AA Edition)
 *
 * Powers the "Smart Scanner" sub-tab inside Upper Room DFW AI Studio (Admin & Member Portals):
 *  - Drag-and-drop, keyboard-accessible file picker, AND Ctrl+V clipboard screenshot paste
 *  - Live image thumbnail / PDF badge preview + 8 MB size & magic-type guardrails
 *  - Inline-editable extracted fields before Publish to Events or Stage to Discovery
 *  - One-click Reload from History, Copy Markdown, Download .md, and AI Studio handoff
 *  - Zero external vendor branding — 100% Upper Room DFW branded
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

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read selected file'));
      reader.readAsDataURL(file);
    });
  }

  function downloadTextFile(text, filename, mime = 'text/markdown;charset=utf-8') {
    const blob = new Blob([text || ''], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  P.renderSmartScannerPanel = async function (container, { isAdmin = false, client = null, studioRoot = null } = {}) {
    if (!container) return;
    container.innerHTML = `
      <div class="p-4 border rounded-2xl bg-slate-50 space-y-2 animate-pulse motion-reduce:animate-none" role="status" aria-live="polite">
        <div class="h-4 w-56 bg-slate-200 rounded"></div>
        <div class="h-24 w-full bg-slate-200/80 rounded-xl"></div>
      </div>
    `;

    let status = { ready: false, preferredEngine: 'unavailable', access: { allowed: isAdmin } };
    let history = [];
    try {
      const [st, hist] = await Promise.all([
        api('/api/ocr/status'),
        api('/api/ocr/history?limit=12').catch(() => ({ scans: [] })),
      ]);
      status = st || status;
      history = hist.scans || [];
    } catch (err) {
      container.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700" role="alert">${esc(err.message)}</div>`;
      return;
    }

    const allowed = isAdmin || !!status.access?.allowed;
    const engineLabel = status.preferredEngine === 'local-ocr'
      ? 'Local Document Engine (Offline Ready)'
      : (status.ready ? 'Cloud Vision Engine (24/7 Live)' : 'Engine Unavailable');

    let selectedFile = null;
    let selectedDataUrl = '';

    container.innerHTML = `
      <div class="space-y-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl border bg-slate-50">
          <div class="min-w-0">
            <h4 class="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <i class="fa-solid fa-file-import text-sky-700" aria-hidden="true"></i>
              Upper Room DFW Smart Document Scanner
            </h4>
            <p class="text-xs text-slate-600 mt-0.5">
              Drop, browse, or paste (<code>Ctrl+V</code>) church flyers, bilingual posters, Sunday bulletins, sermon PDFs, or verification letters (JPG, PNG, WEBP, PDF up to 8 MB).
            </p>
          </div>
          <span class="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${status.ready ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}">
            <i class="fa-solid ${status.ready ? 'fa-circle-check' : 'fa-triangle-exclamation'}" aria-hidden="true"></i>
            ${esc(engineLabel)}
          </span>
        </div>

        <form id="urdfw-ocr-form" class="space-y-3">
          <div class="grid md:grid-cols-2 gap-3">
            <div>
              <label for="urdfw-ocr-mode" class="block font-medium text-slate-700 mb-1">Workflow Mode</label>
              <select id="urdfw-ocr-mode" name="mode" class="w-full min-h-[44px] border rounded-xl px-3 py-2 bg-white text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600" aria-label="mode">
                <option value="event">Church Flyer → Editable Live Event</option>
                <option value="bulletin">Bulletin / Sermon PDF → AI Studio Pack</option>
                ${isAdmin ? '<option value="directory">Verification / Directory PDF → Staged Discovery</option>' : ''}
                <option value="raw">Clean Text / Markdown Transcription</option>
              </select>
            </div>
            <div>
              <label for="urdfw-ocr-lang" class="block font-medium text-slate-700 mb-1">Document Language</label>
              <select id="urdfw-ocr-lang" name="language" class="w-full min-h-[44px] border rounded-xl px-3 py-2 bg-white text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600" aria-label="language">
                <option value="auto">Auto-Detect (English / Español / Bilingual)</option>
                <option value="en">English Primary</option>
                <option value="es">Spanish Primary (Español)</option>
              </select>
            </div>
          </div>

          <!-- Accessible Drag-and-Drop + Keyboard + Clipboard Paste Zone -->
          <div id="urdfw-ocr-dropzone" tabindex="0" role="button" aria-label="Upload or drop a JPG, PNG, WEBP, or PDF document up to 8 MB, or press Control V to paste a screenshot"
               class="relative border-2 border-dashed border-slate-300 hover:border-sky-500 focus-visible:border-sky-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-2xl p-4 bg-white transition-colors cursor-pointer">
            <input id="urdfw-ocr-file" name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" class="sr-only" aria-label="file">
            <div id="urdfw-ocr-drop-empty" class="flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left py-2">
              <div class="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <i class="fa-solid fa-cloud-arrow-up text-lg" aria-hidden="true"></i>
              </div>
              <div>
                <div class="font-semibold text-slate-800">Drop a church flyer or PDF here, click to browse, or press <kbd class="px-1.5 py-0.5 border rounded bg-slate-100 font-mono text-[10px]">Ctrl+V</kbd></div>
                <div class="text-[11px] text-slate-500 mt-0.5">Verified magic-byte security · JPG, PNG, WEBP, PDF · Max <span class="tabular-nums">8.0 MB</span></div>
              </div>
            </div>
            <div id="urdfw-ocr-preview" class="hidden flex flex-wrap items-center gap-3">
              <div id="urdfw-ocr-thumb" class="w-16 h-16 rounded-xl border bg-slate-50 overflow-hidden flex items-center justify-center shrink-0"></div>
              <div class="min-w-0 flex-1">
                <div id="urdfw-ocr-fname" class="font-semibold text-slate-900 truncate"></div>
                <div id="urdfw-ocr-fmeta" class="text-[11px] text-slate-500 tabular-nums mt-0.5"></div>
              </div>
              <button type="button" id="urdfw-ocr-clear" aria-label="Clear selected file" class="min-h-[36px] px-3 py-1.5 rounded-xl border bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600">
                Clear
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <label class="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer min-h-[36px]">
              <input type="checkbox" name="forceRescan" class="rounded" aria-label="forceRescan">
              Bypass instant duplicate cache (force fresh scan)
            </label>
            <button type="submit" id="urdfw-ocr-submit" ${allowed ? '' : 'disabled'} class="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0369a1] text-white font-semibold hover:bg-sky-800 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-600">
              <i class="fa-solid fa-wand-magic-sparkles mr-1.5" aria-hidden="true"></i>
              ${allowed ? 'Scan & Extract Structured Data' : 'Upgrade to Standard or Premium to Scan'}
            </button>
          </div>
        </form>

        <div id="urdfw-ocr-live-status" class="sr-only" role="status" aria-live="polite"></div>
        <div id="urdfw-ocr-output" class="hidden space-y-3"></div>

        <div class="border-t pt-3">
          <div class="font-semibold text-[11px] uppercase tracking-wider text-slate-500 mb-2">Recent Document Scans (<span class="tabular-nums">${history.length}</span>)</div>
          <div class="space-y-1.5 max-h-56 overflow-auto">
            ${history.length ? history.map((s) => `
              <div class="flex items-center justify-between gap-2 border rounded-xl px-3 py-2 bg-slate-50/70">
                <div class="min-w-0">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-900 mr-1.5">${esc(s.mode)}</span>
                  <span class="font-semibold text-slate-800 break-words">${esc(s.filename)}</span>
                  <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">${esc(s.engine)} · ${esc(s.model || '')} · ${Math.round((s.confidence || 0.9) * 100)}% · ${esc(String(s.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <button type="button" data-load-ocr="${esc(s.id)}" class="min-h-[34px] px-2.5 py-1 rounded-lg border bg-white hover:bg-slate-100 text-sky-800 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600">Load</button>
                  <button type="button" data-del-ocr="${esc(s.id)}" aria-label="Delete scan ${esc(s.filename)}" class="min-h-[34px] px-2 py-1 text-red-700 hover:underline font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600">Delete</button>
                </div>
              </div>
            `).join('') : '<p class="text-slate-500">No document scans yet. Drop a church flyer, bulletin PDF, or verification document above.</p>'}
          </div>
        </div>
      </div>
    `;

    const dropzone = container.querySelector('#urdfw-ocr-dropzone');
    const fileInput = container.querySelector('#urdfw-ocr-file');
    const emptyEl = container.querySelector('#urdfw-ocr-drop-empty');
    const previewEl = container.querySelector('#urdfw-ocr-preview');
    const thumbEl = container.querySelector('#urdfw-ocr-thumb');
    const fnameEl = container.querySelector('#urdfw-ocr-fname');
    const fmetaEl = container.querySelector('#urdfw-ocr-fmeta');
    const clearBtn = container.querySelector('#urdfw-ocr-clear');
    const liveStatus = container.querySelector('#urdfw-ocr-live-status');
    const out = container.querySelector('#urdfw-ocr-output');

    function announce(msg) {
      if (liveStatus) liveStatus.textContent = msg;
    }

    async function setFile(file) {
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        P.portalToast?.('File exceeds 8 MB maximum size.');
        announce('Error: file exceeds 8 megabytes maximum size.');
        return;
      }
      selectedFile = file;
      selectedDataUrl = await readFileAsDataUrl(file);
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      if (fnameEl) fnameEl.textContent = file.name || 'pasted-document.png';
      if (fmetaEl) fmetaEl.textContent = `${file.type || 'image/png'} · ${mb} MB · Ready to scan`;
      if (thumbEl) {
        if ((file.type || '').startsWith('image/')) {
          thumbEl.innerHTML = `<img src="${esc(selectedDataUrl)}" alt="Preview of ${esc(file.name || 'selected document')}" class="w-full h-full object-cover">`;
        } else {
          thumbEl.innerHTML = '<i class="fa-solid fa-file-pdf text-2xl text-red-600" aria-hidden="true"></i>';
        }
      }
      emptyEl?.classList.add('hidden');
      previewEl?.classList.remove('hidden');
      announce(`Selected ${file.name || 'document'}, ${mb} megabytes.`);
    }

    function clearFile() {
      selectedFile = null;
      selectedDataUrl = '';
      if (fileInput) fileInput.value = '';
      emptyEl?.classList.remove('hidden');
      previewEl?.classList.add('hidden');
    }

    dropzone?.addEventListener('click', (e) => {
      if (e.target.closest('#urdfw-ocr-clear')) return;
      fileInput?.click();
    });
    dropzone?.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#urdfw-ocr-clear')) {
        e.preventDefault();
        fileInput?.click();
      }
    });
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('border-sky-500', 'bg-sky-50/40');
    });
    dropzone?.addEventListener('dragleave', () => {
      dropzone.classList.remove('border-sky-500', 'bg-sky-50/40');
    });
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('border-sky-500', 'bg-sky-50/40');
      const f = e.dataTransfer?.files?.[0];
      if (f) setFile(f);
    });
    fileInput?.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (f) setFile(f);
    });
    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      clearFile();
    });

    // Clipboard screenshot paste support inside the scanner container
    container.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            setFile(f);
            P.portalToast?.('Pasted image from clipboard into Smart Scanner.');
            break;
          }
        }
      }
    });

    function handoffToStudio(targetPane, topic, markdownText) {
      const root = studioRoot || container.closest('.portal-panel');
      if (!root) return;
      const tabBtn = root.querySelector(`[data-studio-pane="${targetPane}"]`);
      tabBtn?.click();
      const panel = root.querySelector(`[data-studio-panel="${targetPane}"]`);
      if (!panel) return;
      const topicEl = panel.querySelector('input[name="topic"]');
      const sourceEl = panel.querySelector('textarea[name="sourceText"]');
      if (topicEl && topic) topicEl.value = topic;
      if (sourceEl && markdownText) sourceEl.value = markdownText;
      P.portalToast?.('Scanned notes loaded into AI Studio — ready to generate!');
    }

    function renderScanResult(res) {
      const s = res.structured || {};
      const mdText = res.markdown || res.rawText || '';
      out.classList.remove('hidden');

      let bodyHtml = '';
      if (res.mode === 'event') {
        bodyHtml = `
          <form id="urdfw-ocr-event-edit" class="grid sm:grid-cols-2 gap-2.5 bg-white border rounded-xl p-3.5">
            <div>
              <label for="ocr-ev-title" class="block text-[11px] font-medium text-slate-600 mb-1">Event Title</label>
              <input id="ocr-ev-title" name="title" value="${esc(s.title)}" required class="w-full min-h-[40px] border rounded-lg px-2.5 py-1.5 text-base sm:text-xs" aria-label="title">
            </div>
            <div>
              <label for="ocr-ev-church" class="block text-[11px] font-medium text-slate-600 mb-1">Host Church</label>
              <input id="ocr-ev-church" name="churchName" value="${esc(s.churchName || client?.name || '')}" required class="w-full min-h-[40px] border rounded-lg px-2.5 py-1.5 text-base sm:text-xs" aria-label="churchName">
            </div>
            <div>
              <label for="ocr-ev-area" class="block text-[11px] font-medium text-slate-600 mb-1">DFW City</label>
              <input id="ocr-ev-area" name="area" value="${esc(s.area || client?.area || 'Dallas')}" required class="w-full min-h-[40px] border rounded-lg px-2.5 py-1.5 text-base sm:text-xs" aria-label="area">
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label for="ocr-ev-date" class="block text-[11px] font-medium text-slate-600 mb-1">Date</label>
                <input id="ocr-ev-date" name="eventDate" type="date" value="${esc(s.eventDate)}" class="w-full min-h-[40px] border rounded-lg px-2 py-1.5 text-base sm:text-xs tabular-nums" aria-label="eventDate">
              </div>
              <div>
                <label for="ocr-ev-times" class="block text-[11px] font-medium text-slate-600 mb-1">Time</label>
                <input id="ocr-ev-times" name="times" value="${esc(s.times)}" class="w-full min-h-[40px] border rounded-lg px-2 py-1.5 text-base sm:text-xs" aria-label="times">
              </div>
            </div>
            <div class="sm:col-span-2">
              <label for="ocr-ev-desc" class="block text-[11px] font-medium text-slate-600 mb-1">Event Description</label>
              <textarea id="ocr-ev-desc" name="description" rows="2" class="w-full border rounded-lg px-2.5 py-1.5 text-base sm:text-xs" aria-label="description">${esc(s.description)}</textarea>
            </div>
            <div class="sm:col-span-2 flex flex-wrap gap-2 pt-1">
              <button type="submit" id="urdfw-ocr-publish-event" class="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                <i class="fa-solid fa-calendar-plus mr-1.5" aria-hidden="true"></i> Publish Edited Event Live
              </button>
              <button type="button" id="urdfw-ocr-send-info" class="min-h-[44px] px-3.5 py-2 rounded-xl border bg-white font-medium hover:bg-slate-100 cursor-pointer">Send to Infographic Maker</button>
            </div>
          </form>
        `;
      } else if (res.mode === 'bulletin') {
        bodyHtml = `
          <div class="bg-white border rounded-xl p-3.5 space-y-2">
            <div class="font-semibold text-sm text-slate-900">${esc(s.title)}</div>
            ${s.speaker ? `<div class="text-slate-600">Speaker: <strong>${esc(s.speaker)}</strong></div>` : ''}
            ${(s.keyPoints || []).length ? `<ul class="list-disc pl-4 text-slate-700 space-y-1">${s.keyPoints.map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul>` : ''}
            ${(s.announcements || []).length ? `<div class="pt-1 border-t text-slate-600"><strong>Announcements:</strong> ${s.announcements.map(esc).join(' · ')}</div>` : ''}
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="urdfw-ocr-send-info" class="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0369a1] text-white font-semibold cursor-pointer">Send to Infographic Maker</button>
            <button type="button" id="urdfw-ocr-send-audio" class="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-700 text-white font-semibold cursor-pointer">Send to Notebook Audio</button>
            <button type="button" id="urdfw-ocr-send-content" class="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer">Send to Blog / Outreach Studio</button>
          </div>
        `;
      } else if (res.mode === 'directory' && isAdmin) {
        const churches = s.churches || [];
        bodyHtml = `
          <div class="bg-white border rounded-xl p-3.5 space-y-2">
            <div class="font-semibold text-slate-900">Detected Churches (<span class="tabular-nums">${churches.length}</span>) · Type: ${esc(s.documentType || 'document')}</div>
            ${churches.length ? `<div id="urdfw-ocr-dir-rows" class="space-y-2 max-h-56 overflow-auto">
              ${churches.map((c, idx) => `
                <div class="grid sm:grid-cols-12 gap-1.5 items-center border-b last:border-0 pb-2" data-dir-idx="${idx}">
                  <label class="sm:col-span-1 flex items-center justify-center"><input type="checkbox" checked data-dir-check="${idx}" aria-label="Include ${esc(c.name)}"></label>
                  <input data-dir-name="${idx}" value="${esc(c.name)}" aria-label="Church name" class="sm:col-span-4 border rounded-lg px-2 py-1 text-xs font-medium">
                  <input data-dir-area="${idx}" value="${esc(c.area || 'Dallas')}" aria-label="DFW city" class="sm:col-span-2 border rounded-lg px-2 py-1 text-xs">
                  <input data-dir-addr="${idx}" value="${esc(c.address || '')}" placeholder="Address" aria-label="Address" class="sm:col-span-3 border rounded-lg px-2 py-1 text-xs">
                  <input data-dir-phone="${idx}" value="${esc(c.phone || '')}" placeholder="Phone" aria-label="Phone" class="sm:col-span-2 border rounded-lg px-2 py-1 text-xs">
                </div>
              `).join('')}
            </div>` : '<p class="text-slate-500">No structured church rows detected in this document.</p>'}
          </div>
          ${churches.length ? `<button type="button" id="urdfw-ocr-stage-disc" class="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"><i class="fa-solid fa-layer-group mr-1.5" aria-hidden="true"></i> Stage Selected Churches into Discovery Queue</button>` : ''}
        `;
      }

      out.innerHTML = `
        <div class="border rounded-2xl p-4 bg-slate-50 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold text-sm text-slate-900">${esc(res.filename)}</span>
              ${res.cached ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-semibold">Instant Cache Hit</span>' : ''}
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 tabular-nums">
              <span>${esc(res.engine)} · ${esc(res.model || '')} · ${Math.round((res.confidence || 0.9) * 100)}%</span>
              <button type="button" id="urdfw-ocr-copy-md" class="px-2.5 py-1 rounded-lg border bg-white hover:bg-slate-100 font-medium cursor-pointer">Copy Markdown</button>
              <button type="button" id="urdfw-ocr-dl-md" class="px-2.5 py-1 rounded-lg border bg-white hover:bg-slate-100 font-medium cursor-pointer">Download .md</button>
            </div>
          </div>
          ${bodyHtml}
          <details class="bg-white border rounded-xl p-3">
            <summary class="cursor-pointer font-medium text-slate-700">Extracted Markdown / Raw Transcription</summary>
            <pre class="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-700 max-h-60 overflow-auto">${esc(mdText)}</pre>
          </details>
        </div>
      `;

      out.querySelector('#urdfw-ocr-copy-md')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(mdText);
        P.portalToast?.('Copied extracted Markdown to clipboard.');
      });
      out.querySelector('#urdfw-ocr-dl-md')?.addEventListener('click', () => {
        const base = String(res.filename || 'scan').replace(/\.[^.]+$/, '');
        downloadTextFile(mdText, `${base}.md`);
      });

      out.querySelector('#urdfw-ocr-event-edit')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const btn = out.querySelector('#urdfw-ocr-publish-event');
        const efd = new FormData(ev.currentTarget);
        if (btn) btn.disabled = true;
        try {
          const title = String(efd.get('title') || '').trim();
          await api('/api/events', {
            method: 'POST',
            body: JSON.stringify({
              title,
              churchName: String(efd.get('churchName') || client?.name || 'Upper Room DFW Partner Church').trim(),
              area: String(efd.get('area') || client?.area || 'Dallas').trim(),
              eventDate: String(efd.get('eventDate') || s.eventDate || '').trim(),
              times: String(efd.get('times') || '10:00 AM').trim(),
              description: String(efd.get('description') || '').trim(),
            }),
          });
          P.portalToast?.(`Event "${title}" published live to DFW Events Calendar!`);
          if (btn) btn.textContent = 'Published Live ✓';
        } catch (pubErr) {
          if (btn) btn.disabled = false;
          P.portalToast?.(pubErr.message || 'Could not publish event');
        }
      });

      out.querySelector('#urdfw-ocr-send-info')?.addEventListener('click', () => {
        handoffToStudio('infographic', s.suggestedTopic || s.title || res.filename, mdText);
      });
      out.querySelector('#urdfw-ocr-send-audio')?.addEventListener('click', () => {
        handoffToStudio('audio', s.suggestedTopic || s.title || res.filename, mdText);
      });
      out.querySelector('#urdfw-ocr-send-content')?.addEventListener('click', () => {
        handoffToStudio('content', s.suggestedTopic || s.title || res.filename, mdText);
      });

      out.querySelector('#urdfw-ocr-stage-disc')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const rows = [];
        (s.churches || []).forEach((orig, idx) => {
          const chk = out.querySelector(`[data-dir-check="${idx}"]`);
          if (!chk || !chk.checked) return;
          rows.push({
            ...orig,
            name: out.querySelector(`[data-dir-name="${idx}"]`)?.value?.trim() || orig.name,
            area: out.querySelector(`[data-dir-area="${idx}"]`)?.value?.trim() || orig.area || 'Dallas',
            address: out.querySelector(`[data-dir-addr="${idx}"]`)?.value?.trim() || '',
            phone: out.querySelector(`[data-dir-phone="${idx}"]`)?.value?.trim() || '',
          });
        });
        if (!rows.length) {
          P.portalToast?.('Select at least one church row to stage.');
          return;
        }
        btn.disabled = true;
        try {
          const staged = await api('/api/ocr/stage-discovery', {
            method: 'POST',
            body: JSON.stringify({
              churches: rows,
              query: `Document Scan: ${res.filename}`,
              city: rows[0]?.area || 'Dallas',
            }),
          });
          P.portalToast?.(`Staged ${staged.newCount ?? staged.foundCount ?? 0} church candidate(s) in Discovery Queue!`);
          btn.textContent = 'Staged in Discovery ✓';
        } catch (stErr) {
          btn.disabled = false;
          P.portalToast?.(stErr.message || 'Staging failed');
        }
      });
    }

    container.querySelector('#urdfw-ocr-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!selectedFile || !selectedDataUrl) {
        P.portalToast?.('Drop, browse, or paste a JPG, PNG, WEBP, or PDF file first.');
        return;
      }
      const fd = new FormData(e.target);
      const submitBtn = container.querySelector('#urdfw-ocr-submit');
      if (submitBtn) submitBtn.disabled = true;
      announce('Scanning document and extracting structured church data.');
      out.classList.remove('hidden');
      out.innerHTML = `
        <div class="p-4 border rounded-2xl bg-slate-50 space-y-2 animate-pulse motion-reduce:animate-none" role="status">
          <div class="h-4 w-48 bg-slate-200 rounded"></div>
          <div class="grid sm:grid-cols-2 gap-2">
            <div class="h-10 bg-slate-200/80 rounded-lg"></div>
            <div class="h-10 bg-slate-200/80 rounded-lg"></div>
          </div>
          <div class="text-[11px] text-slate-500 pt-1">Extracting text, schedules, and structured DFW fields…</div>
        </div>
      `;

      try {
        const res = await api('/api/ocr/scan', {
          method: 'POST',
          body: JSON.stringify({
            filename: selectedFile.name || 'pasted-document.png',
            mimeType: selectedFile.type || '',
            dataBase64: selectedDataUrl,
            mode: String(fd.get('mode') || 'event'),
            language: String(fd.get('language') || 'auto'),
            forceRescan: !!fd.get('forceRescan'),
          }),
        });
        renderScanResult(res);
        announce(`Scan complete for ${res.filename} with ${Math.round((res.confidence || 0.9) * 100)} percent confidence.`);
      } catch (err) {
        out.innerHTML = `<div class="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700" role="alert">${esc(err.message)}</div>`;
        announce(`Scan failed: ${err.message}`);
      } finally {
        if (submitBtn && allowed) submitBtn.disabled = false;
      }
    });

    container.querySelectorAll('[data-load-ocr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/ocr/history/${encodeURIComponent(btn.dataset.loadOcr)}`);
          if (res.scan) {
            renderScanResult({ ...res.scan, cached: true });
            P.portalToast?.(`Loaded saved scan: ${res.scan.filename}`);
          }
        } catch (err) {
          P.portalToast?.(err.message || 'Could not load scan');
        }
      });
    });

    container.querySelectorAll('[data-del-ocr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/ocr/history/${encodeURIComponent(btn.dataset.delOcr)}`, { method: 'DELETE' });
          P.portalToast?.('Scan deleted');
          P.renderSmartScannerPanel(container, { isAdmin, client, studioRoot });
        } catch (err) {
          P.portalToast?.(err.message || 'Delete failed');
        }
      });
    });
  };
})(window);
