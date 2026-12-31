/**
 * Content Studio — blog management, RSS/sitemap status, site updates audit.
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  function esc(v) {
    return String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  P.renderContentStudioPanel = async function (el) {
    el.innerHTML = '<div class="text-sm text-slate-500 p-4">Loading Content Studio…</div>';
    const token = localStorage.getItem('urdfw_api_token');
    let blog = { posts: [] };
    let audit = { recentUpdates: [], inventory: {}, capabilities: {} };
    let pcStatus = { configured: false, mode: 'local-tfidf-fallback', localCounts: {} };

    try {
      const [blogRes, auditRes, pcRes] = await Promise.all([
        fetch('/api/platform/blog').then((r) => r.ok ? r.json() : blog),
        fetch('/api/platform/site-audit', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.ok ? r.json() : audit),
        fetch('/api/platform/pinecone/status', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.ok ? r.json() : pcStatus),
      ]);
      blog = blogRes;
      audit = auditRes;
      pcStatus = pcRes;
    } catch { /* local */ }

    const inv = audit.inventory || {};
    const caps = audit.capabilities || {};

    // Verify live CDN /feed.xml & /sitemap.xml when container-side disk check reports 0/missing
    let liveFeedOk = !!caps.blogRss;
    let liveSitemapOk = !!caps.sitemap;
    let liveSitemapCount = inv.sitemapUrls || 0;
    if (!liveFeedOk || !liveSitemapOk || !liveSitemapCount) {
      try {
        const [fRes, sRes] = await Promise.all([
          !liveFeedOk ? fetch('/feed.xml', { method: 'HEAD' }).catch(() => null) : null,
          (!liveSitemapOk || !liveSitemapCount) ? fetch('/sitemap.xml').catch(() => null) : null,
        ]);
        if (fRes?.ok) liveFeedOk = true;
        if (sRes?.ok) {
          liveSitemapOk = true;
          const xml = await sRes.text().catch(() => '');
          const locs = (xml.match(/<loc>/gi) || []).length;
          if (locs > 0) liveSitemapCount = locs;
        }
      } catch { /* ignore */ }
    }

    el.innerHTML = `
      <div class="space-y-4">
        <div class="grid md:grid-cols-3 gap-4">
          <div class="bg-white border rounded-3xl p-5 text-sm">
            <h3 class="font-semibold mb-2"><i class="fa-solid fa-rss text-orange-600 mr-1"></i> RSS Feed</h3>
            <p class="text-xs text-slate-500 mb-2">Public feed for blog subscribers and search engines.</p>
            <a href="/feed.xml" target="_blank" rel="noopener" class="text-sky-700 text-xs font-mono break-all">/feed.xml</a>
            <div class="mt-2 text-xs ${liveFeedOk ? 'text-emerald-700' : 'text-amber-700'}">${liveFeedOk ? '✓ Live on CDN' : 'Missing — run rebuild'}</div>
          </div>
          <div class="bg-white border rounded-3xl p-5 text-sm">
            <h3 class="font-semibold mb-2"><i class="fa-solid fa-sitemap text-sky-600 mr-1"></i> Sitemap</h3>
            <p class="text-xs text-slate-500 mb-2">${liveSitemapCount} URLs indexed including blog posts.</p>
            <a href="/sitemap.xml" target="_blank" rel="noopener" class="text-sky-700 text-xs font-mono">/sitemap.xml</a>
            <div class="mt-2 text-xs ${liveSitemapOk ? 'text-emerald-700' : 'text-amber-700'}">${liveSitemapOk ? '✓ Live on CDN' : 'Missing'}</div>
          </div>
          <div class="bg-white border rounded-3xl p-5 text-sm">
            <h3 class="font-semibold mb-2"><i class="fa-solid fa-newspaper text-violet-600 mr-1"></i> Blog Posts</h3>
            <div class="text-2xl font-bold">${inv.blogPostsJson || blog.posts?.length || 0}</div>
            <div class="text-xs text-slate-500">${inv.blogHtmlPages || 0} HTML pages in /blog/</div>
            <a href="blog.html" target="_blank" class="text-xs text-sky-700 mt-2 inline-block">View blog →</a>
          </div>
        </div>

        <div class="bg-white border rounded-3xl p-5 text-sm">
          <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
            <h3 class="font-semibold"><i class="fa-solid fa-pen-nib text-sky-600 mr-1"></i> Blog Posts (Admin)</h3>
            <div class="flex gap-2 flex-wrap">
              <button type="button" id="cs-drip-btn" class="px-3 py-1.5 bg-sky-700 text-white rounded-xl text-xs">Publish Due Drip</button>
              <button type="button" id="cs-rebuild-btn" class="px-3 py-1.5 bg-emerald-700 text-white rounded-xl text-xs">Save &amp; Rebuild Site</button>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs">
              <thead class="text-slate-500 border-b"><tr><th class="py-2 text-left">Title</th><th>City</th><th>Slug</th><th>Actions</th></tr></thead>
              <tbody>
                ${(blog.posts || []).map((p) => `<tr class="border-b border-slate-100">
                  <td class="py-2 pr-2 max-w-[16rem] truncate">${esc(p.title)}</td>
                  <td class="py-2">${esc(p.city)}</td>
                  <td class="py-2 font-mono text-[10px]">${esc(p.slug)}</td>
                  <td class="py-2 whitespace-nowrap">
                    <a href="blog/${esc(p.slug)}.html" target="_blank" class="text-sky-700 mr-2">View</a>
                    <button type="button" data-cs-edit="${esc(p.slug)}" class="text-slate-700">Edit JSON</button>
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <p class="text-[11px] text-slate-500 mt-3">Edit <code>data/blog-posts.json</code> below or use Page Lifecycle for HTML paths. Run <strong>Save &amp; Rebuild</strong> to regenerate blog pages, RSS, and sitemap.</p>
          <textarea id="cs-blog-json" rows="12" class="w-full mt-2 border rounded-xl p-3 font-mono text-[10px]" aria-label="cs blog json">${esc(JSON.stringify(blog, null, 2))}</textarea>
          <button type="button" id="cs-save-blog" class="mt-2 px-4 py-2 bg-[#0369a1] text-white rounded-xl text-xs">Save Blog JSON</button>
          <div id="cs-blog-status" class="text-xs text-slate-500 mt-2"></div>
        </div>

        <div class="bg-white border rounded-3xl p-5 text-sm">
          <div class="flex flex-wrap justify-between items-center gap-3 mb-3">
            <div>
              <h3 class="font-semibold"><i class="fa-solid fa-magnifying-glass-chart text-sky-600 mr-1"></i> Upper Room DFW Semantic Search &amp; Knowledge Engine</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                Mode: <span class="font-mono font-semibold ${pcStatus.mode === 'pinecone' ? 'text-emerald-700' : 'text-amber-700'}">${esc(pcStatus.mode === 'pinecone' ? 'Upper Room DFW Cloud AI' : 'Local Search Fallback')}</span>
                · Index: <code>${esc(pcStatus.indexName || 'upper-room-dfw')}</code>
                · Records ready: ${pcStatus.localCounts?.churches || 0} churches, ${pcStatus.localCounts?.blog || 0} blog, ${pcStatus.localCounts?.docs || 0} guides, ${pcStatus.localCounts?.playbooks || 0} playbooks
              </p>
            </div>
            <div class="flex gap-2 flex-wrap">
              <button type="button" id="cs-pc-sync-btn" class="px-3 py-1.5 bg-sky-700 text-white rounded-xl text-xs">Sync Upper Room DFW Index</button>
              <button type="button" id="cs-pc-audit-btn" class="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-xl text-xs">Run Overlap Audit</button>
            </div>
          </div>
          <div class="flex gap-2 mt-2 flex-wrap">
            <input type="text" id="cs-pc-docs-q" placeholder="Search project .md docs or specialist playbooks (e.g. Stripe webhooks, local SEO)…" class="flex-1 min-w-[14rem] border rounded-xl px-3 py-1.5 text-xs" aria-label="Search project .md docs or specialist playbooks (e.g. Stripe webhooks, local SEO)…">
            <button type="button" id="cs-pc-docs-btn" class="px-3 py-1.5 bg-slate-800 text-white rounded-xl text-xs">Search .md Docs</button>
            <button type="button" id="cs-pc-playbooks-btn" class="px-3 py-1.5 bg-indigo-700 text-white rounded-xl text-xs">Search Playbooks</button>
            <button type="button" id="cs-ops-copilot-btn" class="px-3 py-1.5 bg-violet-700 text-white rounded-xl text-xs">Ask Ops Copilot</button>
          </div>
          <div class="flex gap-2 mt-2 flex-wrap pt-2 border-t border-slate-100">
            <input type="text" id="cs-seo-topic" placeholder="SEO Copilot topic (e.g. Youth ministry churches)" class="flex-1 min-w-[12rem] border rounded-xl px-3 py-1.5 text-xs" aria-label="SEO Copilot topic (e.g. Youth ministry churches)">
            <input type="text" id="cs-seo-city" placeholder="City (e.g. Frisco)" value="Dallas-Fort Worth" class="w-40 border rounded-xl px-3 py-1.5 text-xs" aria-label="City (e.g. Frisco)">
            <button type="button" id="cs-seo-copilot-btn" class="px-3 py-1.5 bg-emerald-700 text-white rounded-xl text-xs">Generate SEO Brief</button>
          </div>
          <div id="cs-pc-output" class="text-xs text-slate-600 mt-3 space-y-1.5"></div>
        </div>

        <div class="bg-slate-50 border rounded-3xl p-5 text-sm">
          <h3 class="font-semibold mb-3"><i class="fa-solid fa-clock-rotate-left text-slate-600 mr-1"></i> Site Updates Audit</h3>
          <p class="text-xs text-slate-500 mb-4">Recent platform changes you control as admin. Use Page Lifecycle for every HTML URL.</p>
          <div class="space-y-3">
            ${(audit.recentUpdates || []).map((u) => `
              <div class="bg-white border rounded-2xl p-4 text-xs">
                <div class="flex justify-between gap-2">
                  <strong class="text-slate-800">${esc(u.title)}</strong>
                  <span class="text-slate-400">${esc(u.date)}</span>
                </div>
                <p class="text-slate-600 mt-1">${esc(u.summary)}</p>
                <div class="text-slate-400 mt-1">Admin: ${esc(u.adminPath)}</div>
              </div>`).join('') || '<p class="text-slate-400">No updates logged.</p>'}
          </div>
        </div>
      </div>`;

    el.querySelector('#cs-save-blog')?.addEventListener('click', async () => {
      const status = el.querySelector('#cs-blog-status');
      try {
        const data = JSON.parse(el.querySelector('#cs-blog-json').value);
        const res = await fetch('/api/platform/blog', {
          method: 'PUT',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const result = await res.json();
        status.textContent = result.ok ? 'Blog JSON saved to server' : (result.error || 'Failed');
        P.portalToast?.('Blog data saved');
      } catch (err) {
        status.textContent = err.message;
      }
    });

    el.querySelector('#cs-drip-btn')?.addEventListener('click', async () => {
      const status = el.querySelector('#cs-blog-status');
      status.textContent = 'Publishing due drip posts (status + HTML/RSS/sitemap)…';
      try {
        const res = await fetch('/api/platform/blog/publish-due', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        });
        const data = await res.json();
        if (data.ok) {
          const a = data.after || {};
          status.textContent = `Drip done: ${a.live || 0} live / ${a.scheduled || 0} scheduled` +
            (a.next ? ` · next: ${a.next.slug} @ ${a.next.publishedAt}` : '');
          P.portalToast?.('Due blog posts published');
        } else {
          status.textContent = data.error || 'Drip failed';
          P.portalToast?.('Drip failed');
        }
      } catch (err) {
        status.textContent = err.message;
      }
    });

    el.querySelector('#cs-rebuild-btn')?.addEventListener('click', async () => {
      const status = el.querySelector('#cs-blog-status');
      status.textContent = 'Rebuilding site (blog + RSS + sitemap + CDN)…';
      const res = await fetch('/api/platform/rebuild', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ invalidateCache: true }),
      });
      const data = await res.json();
      status.textContent = data.ok ? (data.message || 'Rebuild complete') : (data.error || 'Failed');
      P.portalToast?.(data.ok ? 'Site rebuilt' : 'Rebuild failed');
    });

    el.querySelectorAll('[data-cs-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.dataset.csEdit;
        const post = (blog.posts || []).find((p) => p.slug === slug);
        if (post) {
          el.querySelector('#cs-blog-json').value = JSON.stringify(post, null, 2);
          el.querySelector('#cs-blog-json').scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    const pcOut = el.querySelector('#cs-pc-output');
    el.querySelector('#cs-pc-sync-btn')?.addEventListener('click', async () => {
      if (pcOut) pcOut.textContent = 'Syncing churches, blog, guides, and playbooks to Upper Room DFW Search Engine…';
      try {
        const res = await fetch('/api/platform/pinecone/sync', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ namespace: 'all' }),
        });
        const data = await res.json();
        if (pcOut) {
          pcOut.textContent = data.ok
            ? `Synced Upper Room DFW index (${data.index?.indexName}): churches=${data.synced?.churches?.count || 0}, blog=${data.synced?.blog?.count || 0}, docs=${data.synced?.docs?.count || 0}, playbooks=${data.synced?.playbooks?.count || 0}`
            : (data.error || 'Upper Room DFW cloud search sync unavailable — check server configuration.');
        }
        P.portalToast?.(data.ok ? 'Upper Room DFW index sync complete' : 'Index sync skipped');
      } catch (err) {
        if (pcOut) pcOut.textContent = err.message;
      }
    });

    el.querySelector('#cs-pc-audit-btn')?.addEventListener('click', async () => {
      if (pcOut) pcOut.textContent = 'Running semantic duplicate & SEO overlap audit…';
      try {
        const res = await fetch('/api/platform/pinecone/audit', {
          headers: { Authorization: 'Bearer ' + token },
        });
        const data = await res.json();
        if (!pcOut) return;
        pcOut.textContent = '';
        const summary = document.createElement('div');
        summary.className = 'font-semibold text-slate-800';
        summary.textContent = `Audit complete: ${data.churchOverlaps?.length || 0} church overlap pairs · ${data.blogOverlaps?.length || 0} blog overlap pairs · ${data.coverageGaps?.length || 0} city gaps`;
        pcOut.appendChild(summary);
        (data.blogOverlaps || []).slice(0, 6).forEach((o) => {
          const row = document.createElement('div');
          row.className = 'text-[11px] font-mono text-slate-600';
          row.textContent = `[blog ${o.similarity}] ${o.a?.slug} ↔ ${o.b?.slug}`;
          pcOut.appendChild(row);
        });
      } catch (err) {
        if (pcOut) pcOut.textContent = err.message;
      }
    });

    el.querySelector('#cs-pc-docs-btn')?.addEventListener('click', async () => {
      const q = el.querySelector('#cs-pc-docs-q')?.value?.trim();
      if (!q || !pcOut) return;
      pcOut.textContent = 'Searching project .md docs…';
      try {
        const res = await fetch('/api/platform/pinecone/search-docs', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, topK: 5 }),
        });
        const data = await res.json();
        pcOut.textContent = '';
        if (!data.results?.length) {
          pcOut.textContent = 'No matching .md doc sections found.';
          return;
        }
        data.results.forEach((r) => {
          const card = document.createElement('div');
          card.className = 'bg-slate-50 border rounded-xl p-2.5';
          const hdr = document.createElement('div');
          hdr.className = 'font-semibold text-slate-800';
          hdr.textContent = `${r.path} — ${r.section} (${r.score})`;
          const snip = document.createElement('div');
          snip.className = 'text-[11px] text-slate-600 mt-1 line-clamp-2';
          snip.textContent = r.snippet || '';
          card.append(hdr, snip);
          pcOut.appendChild(card);
        });
      } catch (err) {
        pcOut.textContent = err.message;
      }
    });

    el.querySelector('#cs-pc-playbooks-btn')?.addEventListener('click', async () => {
      const q = el.querySelector('#cs-pc-docs-q')?.value?.trim();
      if (!q || !pcOut) return;
      pcOut.textContent = 'Searching Upper Room DFW specialist playbooks…';
      try {
        const res = await fetch('/api/platform/pinecone/search-playbooks', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, topK: 5 }),
        });
        const data = await res.json();
        pcOut.textContent = '';
        if (!data.results?.length) {
          pcOut.textContent = 'No matching specialist playbooks found.';
          return;
        }
        data.results.forEach((r) => {
          const card = document.createElement('div');
          card.className = 'bg-indigo-50/50 border border-indigo-100 rounded-xl p-2.5';
          const hdr = document.createElement('div');
          hdr.className = 'font-semibold text-indigo-900';
          hdr.textContent = `${r.title} — ${r.section} (${r.score})`;
          const pathLine = document.createElement('div');
          pathLine.className = 'text-[10px] font-mono text-slate-500';
          pathLine.textContent = r.path || '';
          const snip = document.createElement('div');
          snip.className = 'text-[11px] text-slate-600 mt-1 line-clamp-2';
          snip.textContent = r.snippet || '';
          card.append(hdr, pathLine, snip);
          pcOut.appendChild(card);
        });
      } catch (err) {
        pcOut.textContent = err.message;
      }
    });

    el.querySelector('#cs-ops-copilot-btn')?.addEventListener('click', async () => {
      const q = el.querySelector('#cs-pc-docs-q')?.value?.trim();
      if (!q || !pcOut) return;
      pcOut.textContent = 'Consulting Upper Room DFW knowledge base & AI…';
      try {
        const res = await fetch('/api/platform/ops-copilot', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q }),
        });
        const data = await res.json();
        if (!data.ok) {
          pcOut.textContent = data.error || 'Ops Copilot failed.';
          return;
        }
        pcOut.textContent = '';
        const box = document.createElement('div');
        box.className = 'bg-violet-50/70 border border-violet-200 rounded-2xl p-3 space-y-2';
        const badge = document.createElement('div');
        badge.className = 'text-[11px] font-semibold text-violet-900';
        const engineLabel = data.retrievalSource === 'pinecone' ? 'Upper Room DFW Cloud AI' : 'Upper Room DFW Search';
        badge.textContent = `Upper Room DFW Ops Copilot (${engineLabel})`;
        const ans = document.createElement('div');
        ans.className = 'text-xs text-slate-800 whitespace-pre-line';
        ans.textContent = data.answer || '';
        box.append(badge, ans);
        if (Array.isArray(data.sources) && data.sources.length) {
          const srcDiv = document.createElement('div');
          srcDiv.className = 'text-[10px] font-mono text-slate-500 pt-1 border-t border-violet-100';
          srcDiv.textContent = 'Sources: ' + data.sources.slice(0, 4).map((s) => `${s.path} (${s.section})`).join(' · ');
          box.appendChild(srcDiv);
        }
        pcOut.appendChild(box);
      } catch (err) {
        pcOut.textContent = err.message;
      }
    });

    el.querySelector('#cs-seo-copilot-btn')?.addEventListener('click', async () => {
      const topic = el.querySelector('#cs-seo-topic')?.value?.trim();
      const city = el.querySelector('#cs-seo-city')?.value?.trim() || 'Dallas-Fort Worth';
      if (!topic || !pcOut) return;
      pcOut.textContent = 'Generating E-E-A-T SEO brief with Upper Room DFW AI…';
      try {
        const res = await fetch('/api/platform/seo-copilot', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic, city }),
        });
        const data = await res.json();
        if (!data.ok || !data.brief) {
          pcOut.textContent = data.error || 'SEO Copilot failed.';
          return;
        }
        const b = data.brief;
        pcOut.textContent = '';
        const box = document.createElement('div');
        box.className = 'bg-emerald-50/60 border border-emerald-200 rounded-2xl p-3 space-y-1.5';
        const addLine = (label, val) => {
          const d = document.createElement('div');
          const st = document.createElement('strong');
          st.textContent = label + ': ';
          d.append(st, document.createTextNode(val || ''));
          box.appendChild(d);
        };
        addLine('Meta Title', b.metaTitle);
        addLine('Meta Description', b.metaDescription);
        addLine('Slug', b.suggestedSlug);
        addLine('Overlap Check', b.cannibalizationWarning);
        addLine('Headings', (b.headings || []).join(' · '));
        addLine('FAQs', (b.faqQuestions || []).join(' | '));
        if (b.internalLinks?.length) {
          addLine('Internal Church Links', b.internalLinks.map((c) => `${c.name} (${c.href})`).join(', '));
        }
        pcOut.appendChild(box);
      } catch (err) {
        pcOut.textContent = err.message;
      }
    });
  };
})(window);