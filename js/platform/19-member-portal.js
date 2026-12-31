/**
 * Member portal shell — sidebar navigation, quick stats, extended tabs
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  P.memberTabs = [
    { id: 'overview', label: 'Overview', icon: 'gauge' },
    { id: 'listing', label: 'My Listing', icon: 'church' },
    { id: 'leads', label: 'Leads & CRM', icon: 'envelope-open-text' },
    { id: 'billing', label: 'Billing', icon: 'credit-card' },
    { id: 'training', label: 'Training', icon: 'graduation-cap' },
    { id: 'profile', label: 'Profile', icon: 'user-gear' },
    { id: 'messages', label: 'Messages', icon: 'comments' },
    { id: 'media', label: 'Media & Export', icon: 'photo-film' },
    { id: 'saved', label: 'Saved', icon: 'bookmark' },
    { id: 'reviews', label: 'Reviews', icon: 'star' },
    { id: 'claims', label: 'Claims', icon: 'hand-holding' },
    { id: 'analytics', label: 'Analytics', icon: 'chart-line' },
    { id: 'events', label: 'Events', icon: 'calendar-days' },
    { id: 'locations', label: 'Locations', icon: 'location-dot' },
    { id: 'landing', label: 'Landing & SEO', icon: 'wand-magic-sparkles' },
    { id: 'ai-studio', label: 'AI Studio', icon: 'wand-magic-sparkles' },
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'support', label: 'Support', icon: 'life-ring' },
    { id: 'dns', label: 'DNS', icon: 'globe' },
  ];

  P._memberTabIndex = {
    overview: 0, billing: 1, training: 2, listing: 3, leads: 4,
    profile: 5, messages: 6, media: 7, saved: 8, support: 9,
    notifications: 10, reviews: 11, claims: 12, analytics: 13, dns: 14,
    events: 15, locations: 16, landing: 17, 'ai-studio': 18,
  };

  P._memberShellClientId = null;

  P.initMemberPortalShell = function (client) {
    if (!client) return;
    const sameClient = P._memberShellClientId === client.id;
    P._memberShellClientId = client.id;

    P.renderMemberQuickStats(client);
    P.renderApiStatusPanel?.('member-dash-api-status');

    if (sameClient) {
      const user = P.getMemberUser?.(client);
      P.renderMemberNotifications?.(document.getElementById('member-platform-notifications'), user);
      return;
    }

    const user = P.getMemberUser?.(client);
    P.renderMemberReviews?.(document.getElementById('member-platform-reviews'), client);
    P.renderMemberClaims?.(document.getElementById('member-platform-claims'), client);
    P.renderMemberAnalytics?.(document.getElementById('member-platform-analytics'), client);
    P.renderMemberNotifications?.(document.getElementById('member-platform-notifications'), user);
    P.initMemberDashboard?.(client);
  };

  P.renderMemberQuickStats = function (client) {
    const el = document.getElementById('member-quick-stats');
    if (!el || !client) return;
    const leads = (global.getRelevantLeadsCount?.(client)) ?? 0;
    const training = global.computeTrainingProgress?.(client.email || client.id) ?? 0;
    const plan = client.isPaid ? (client.package || 'Standard') : 'Trial';
    const listing = client.status === 'approved' || client.isPaid ? 'Live' : 'Pending';

    el.className = 'member-metrics';
    el.innerHTML = `
      <button type="button" class="member-metric member-metric-btn" onclick="window.switchMemberTab && window.switchMemberTab(3,'listing',{userInitiated:true})"><div class="member-metric-label">Listing <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${listing}</div></button>
      <button type="button" class="member-metric member-metric-btn" onclick="window.switchMemberTab && window.switchMemberTab(4,'leads',{userInitiated:true})"><div class="member-metric-label">Leads <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${leads}</div></button>
      <button type="button" class="member-metric member-metric-btn" onclick="window.switchMemberTab && window.switchMemberTab(2,'training',{userInitiated:true})"><div class="member-metric-label">Training <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${training}%</div></button>
      <button type="button" class="member-metric member-metric-btn" onclick="window.switchMemberTab && window.switchMemberTab(1,'billing',{userInitiated:true})"><div class="member-metric-label">Plan <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value" style="font-size:1rem">${plan}</div></button>`;
  };

  P.renderMemberReviews = async function (el, client) {
    if (!el) return;
    const listingId = client?.listingId || client?.listing_id || client?.id;
    el.innerHTML = '<p class="text-sm text-slate-500 py-4">Loading reviews…</p>';
    let reviews = P.get('reviews', {})[listingId] || [];
    if (P.apiConfig?.mode === 'remote' && listingId && localStorage.getItem('urdfw_api_token')) {
      try {
        const list = await P.api.reviews.list(listingId);
        if (Array.isArray(list)) reviews = list;
      } catch { /* keep local */ }
    }
    el.innerHTML = `
      <h3 class="font-semibold mb-3 flex items-center gap-2"><i class="fa-solid fa-star text-amber-500"></i> Reviews on Your Listing</h3>
      <p class="text-xs text-slate-500 mb-4">Multi-criteria reviews, star ratings, and upvotes from directory visitors.</p>
      <div class="space-y-3 mb-6 max-h-64 overflow-auto">${reviews.length ? reviews.map((r) => `
        <div class="border rounded-2xl p-3 text-sm">
          <div class="flex justify-between"><span class="font-medium">${r.author || 'Visitor'}</span>${P.renderStars?.(r.stars) || r.stars + '★'}</div>
          <p class="text-slate-600 mt-1 text-xs">${r.text || ''}</p>
          <div class="text-[10px] text-slate-400 mt-1">${r.criteria ? Object.entries(r.criteria).map(([k,v]) => k + ': ' + v).join(' • ') : ''}</div>
        </div>`).join('') : '<p class="text-sm text-slate-500">No reviews yet. Encourage visitors to leave feedback from your church page.</p>'}
      </div>
      <form id="member-demo-review" class="border rounded-2xl p-4 text-sm space-y-2 max-w-lg">
        <div class="font-medium text-xs">Log a testimonial for your listing</div>
        <input name="author" aria-label="Member name" placeholder="Member name" class="w-full border rounded-xl px-3 py-2 text-xs">
        <textarea name="text" aria-label="Testimonial text" rows="2" placeholder="Thank you message or testimonial..." class="w-full border rounded-xl px-3 py-2 text-xs"></textarea>
        <select name="stars" aria-label="Star rating" class="border rounded-xl px-3 py-2 text-xs"><option value="5">5 stars</option><option value="4">4 stars</option></select>
        <button type="submit" class="px-4 py-2 bg-[#0369a1] text-white rounded-xl text-xs">Save Response</button>
      </form>`;

    el.querySelector('#member-demo-review')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const data = {
        listingId,
        author: fd.get('author') || client?.name || 'Church Member',
        text: fd.get('text'),
        stars: +fd.get('stars'),
        criteria: { welcome: 5, worship: 5, community: 5 },
      };
      if (P.apiConfig?.mode === 'remote') await P.api.reviews.add(data);
      else if (P.addReview) P.addReview(listingId, data);
      P.portalToast?.('Review saved on your listing.');
      P.renderMemberReviews(el, client);
    });
  };

  P.renderMemberClaims = async function (el, client) {
    if (!el) return;
    el.innerHTML = '<p class="text-sm text-slate-500 py-4">Loading claims…</p>';
    let claims = P.get('claims', []).filter((c) => c.email === client?.email);
    if (P.apiConfig?.mode === 'remote' && localStorage.getItem('urdfw_api_token')) {
      try {
        const list = await P.api.claims.list();
        if (Array.isArray(list)) claims = list.filter((c) => c.email === client?.email);
      } catch { /* keep */ }
    }
    el.innerHTML = `
      <h3 class="font-semibold mb-3"><i class="fa-solid fa-hand-holding text-sky-600 mr-2"></i>Listing Claims</h3>
      <p class="text-xs text-slate-500 mb-4">Claim an existing directory listing or submit ownership verification.</p>
      <form id="member-claim-form" class="grid md:grid-cols-2 gap-3 text-sm max-w-2xl mb-6">
        <input name="listingId" aria-label="Listing ID or church name" placeholder="Listing ID or church name" class="border rounded-xl px-3 py-2 text-sm" required>
        <select name="paid" aria-label="Claim tier" class="border rounded-xl px-3 py-2 text-sm">
          <option value="free">Free claim</option>
          <option value="paid">Paid expedited claim ($19)</option>
        </select>
        <textarea name="proof" aria-label="Proof of ownership" rows="2" placeholder="Proof of ownership (email domain, role...)" class="md:col-span-2 border rounded-xl px-3 py-2 text-sm"></textarea>
        <button type="submit" class="md:col-span-2 px-4 py-2 bg-[#0369a1] text-white rounded-xl text-sm w-fit">Submit Claim</button>
      </form>
      <h4 class="font-semibold text-sm mb-2">Your Claims (${claims.length})</h4>
      <div class="space-y-2 text-sm">${claims.length ? claims.map((c) => `
        <div class="border rounded-2xl p-3 flex justify-between">
          <span>Listing #${c.listingId} — <span class="text-xs px-2 py-0.5 rounded ${c.status === 'pending' ? 'bg-amber-100' : 'bg-emerald-100'}">${c.status}</span></span>
          <span class="text-xs text-slate-400">${new Date(c.at || Date.now()).toLocaleDateString()}</span>
        </div>`).join('') : '<p class="text-xs text-slate-500">No claims submitted. <a href="claim-listing.html" class="text-sky-700">Open claim wizard →</a></p>'}</div>
      <a href="claim-listing.html" class="inline-block mt-4 text-xs text-sky-700 font-medium">Full claim listing flow →</a>`;

    el.querySelector('#member-claim-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const paid = fd.get('paid') === 'paid';
      const payload = {
        listingId: fd.get('listingId'),
        email: client.email,
        name: client.name,
        proof: fd.get('proof'),
        paid,
      };
      if (P.apiConfig?.mode === 'remote') await P.api.claims.submit(payload);
      else if (P.claimListing) P.claimListing(fd.get('listingId'), payload, paid);
      if (paid && P.chargeForClaim) P.chargeForClaim(19, fd.get('listingId'), 'stripe');
      P.portalToast?.('Claim submitted — admin will review shortly.');
      e.target.reset();
      P.renderMemberClaims(el, client);
    });
  };

  function escM(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function authHeaders() {
    const token = localStorage.getItem('urdfw_api_token') || '';
    return token ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } : { 'Content-Type': 'application/json' };
  }

  function renderUpgradeGate(el, title, planLabel, price, desc) {
    el.innerHTML = `
      <div class="border-2 border-dashed border-amber-300 bg-amber-50/60 rounded-2xl p-6 text-sm">
        <div class="flex items-center gap-2 font-semibold text-amber-900 mb-2">
          <i class="fa-solid fa-crown text-amber-600"></i> ${escM(title)} — ${escM(planLabel)} (${escM(price)})
        </div>
        <p class="text-slate-600 text-xs mb-4">${escM(desc)}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="window.switchMemberTab && window.switchMemberTab(1,'billing')" class="px-4 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Upgrade in Billing →</button>
          <a href="pricing.html" class="px-4 py-2 border rounded-xl text-xs font-semibold text-slate-700 bg-white">Compare Plans</a>
        </div>
      </div>`;
  }

  P.fetchMemberEntitlements = async function () {
    const token = localStorage.getItem('urdfw_api_token');
    if (!token) return null;
    try {
      const res = await fetch('/api/billing/entitlements', { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.ok) {
        global.URDFWCurrentEntitlements = data;
        localStorage.setItem('urdfw_entitlements', JSON.stringify(data));
      }
      return data;
    } catch { return null; }
  };

  /* ─── EVENT PROMOTION (Standard $29/mo & Premium $79/mo) ─── */
  P.renderMemberEvents = async function (el, client) {
    if (!el) return;
    if (!localStorage.getItem('urdfw_api_token')) {
      renderUpgradeGate(
        el,
        'Event Promotion',
        'Live Partner Account Required',
        'Standard $29/mo · Premium $79/mo',
        'Sign in with your live church partner credentials (or activate a 30-day free trial) to publish worship nights, youth events, and outreach gatherings to the live DFW Event Calendar.'
      );
      return;
    }
    el.innerHTML = '<p class="text-sm text-slate-500 py-4">Loading promoted events…</p>';
    try {
      const res = await fetch('/api/events/mine', { headers: authHeaders() });
      const data = await res.json();
      if (!data.canPromote) {
        renderUpgradeGate(
          el,
          'Event Promotion',
          'Standard or Premium Plan',
          'from $29/mo · 30-Day Free Trial',
          'Publish worship nights, youth conferences, and outreach events directly to the live Upper Room DFW Event Calendar.'
        );
        return;
      }
      const events = data.events || [];
      el.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="font-semibold text-base"><i class="fa-solid fa-calendar-days text-sky-600 mr-2"></i>Event Promotion</h3>
            <p class="text-xs text-slate-500">Published events appear live on <a href="events.html" class="text-sky-700 underline">events.html</a>.${data.tier === 'premium' ? ' Premium events automatically receive a gold Featured badge.' : ''}</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">${escM(data.tier.toUpperCase())} ACTIVE</span>
        </div>
        <form id="member-event-form" class="grid md:grid-cols-2 gap-3 text-sm mb-6 border rounded-2xl p-4 bg-slate-50/70">
          <input name="title" required placeholder="Event title (e.g. DFW Night of Worship)" class="border rounded-xl px-3 py-2 bg-white" aria-label="Event title (e.g. DFW Night of Worship)">
          <input name="eventDate" type="date" class="border rounded-xl px-3 py-2 bg-white" aria-label="eventDate">
          <input name="times" placeholder="Time (e.g. Friday 7:00 PM)" class="border rounded-xl px-3 py-2 bg-white" aria-label="Time (e.g. Friday 7:00 PM)">
          <input name="area" value="${escM(client?.area || 'Dallas')}" placeholder="DFW Area" class="border rounded-xl px-3 py-2 bg-white" aria-label="DFW Area">
          <select name="category" class="border rounded-xl px-3 py-2 bg-white" aria-label="category">
            <option>Worship Night</option><option>Youth Event</option><option>Community Outreach</option><option>Conference</option><option>Family Gathering</option>
          </select>
          <input name="registrationUrl" placeholder="RSVP / Details URL (optional https://...)" class="border rounded-xl px-3 py-2 bg-white" aria-label="RSVP / Details URL (optional https://...)">
          <textarea name="description" rows="2" placeholder="Describe your event for DFW families..." class="md:col-span-2 border rounded-xl px-3 py-2 bg-white" aria-label="Describe your event for DFW families..."></textarea>
          <div class="md:col-span-2 flex items-center gap-3">
            <button type="submit" class="px-5 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Publish Promoted Event</button>
            <a href="events.html" class="text-xs text-sky-700 font-medium">View Public Calendar →</a>
          </div>
        </form>
        <h4 class="font-semibold text-sm mb-2">Your Promoted Events (${events.length})</h4>
        <div class="space-y-2 text-xs">
          ${events.length ? events.map((ev) => `
            <div class="border rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div>
                <div class="font-semibold text-sm">${escM(ev.title)} ${ev.featured ? '<span class="ml-1 px-2 py-0.5 text-[10px] rounded-full bg-amber-100 text-amber-800">Featured</span>' : ''}</div>
                <div class="text-slate-500">${escM(ev.area || '')} ${ev.eventDate ? '· ' + escM(ev.eventDate) : ''} ${ev.times ? '· ' + escM(ev.times) : ''} · ${escM(ev.category || '')}</div>
              </div>
              <button type="button" data-del-event="${escM(ev.id)}" class="px-3 py-1 border border-red-200 text-red-600 rounded-xl hover:bg-red-50">Remove</button>
            </div>`).join('') : '<p class="text-slate-500">No promoted events yet. Publish your first event above!</p>'}
        </div>`;

      el.querySelector('#member-event-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const r = await fetch('/api/events', { method: 'POST', headers: authHeaders(), body: JSON.stringify(Object.fromEntries(fd.entries())) });
        const d = await r.json();
        if (!r.ok || !d.ok) { P.portalToast?.(d.error || 'Could not publish event'); return; }
        P.portalToast?.('Event published to the live DFW calendar!');
        P.renderMemberEvents(el, client);
      });

      el.querySelectorAll('[data-del-event]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const r = await fetch('/api/events/' + encodeURIComponent(btn.dataset.delEvent), { method: 'DELETE', headers: authHeaders() });
          if (r.ok) { P.portalToast?.('Event removed.'); P.renderMemberEvents(el, client); }
        });
      });
    } catch {
      el.innerHTML = '<p class="text-xs text-slate-500">Sign in against the live server to manage promoted events.</p>';
    }
  };

  /* ─── MULTI-LOCATION CAMPUSES (Premium $79/mo) ─── */
  P.renderMemberLocations = async function (el, client) {
    if (!el) return;
    if (!localStorage.getItem('urdfw_api_token')) {
      renderUpgradeGate(
        el,
        'Multi-Location Support',
        'Premium for Churches',
        '$79/mo · 30-Day Free Trial',
        'Sign in with your live church partner account to manage multiple DFW campus locations with individual addresses, service times, and phone numbers.'
      );
      return;
    }
    el.innerHTML = '<p class="text-sm text-slate-500 py-4">Loading church locations…</p>';
    try {
      const res = await fetch('/api/locations', { headers: authHeaders() });
      const data = await res.json();
      if (!data.allowed) {
        renderUpgradeGate(
          el,
          'Multi-Location Support',
          'Premium for Churches',
          '$79/mo · 30-Day Free Trial',
          'Add multiple DFW campus locations with individual addresses, service times, and phone numbers under one church dashboard.'
        );
        return;
      }
      const locs = data.locations || [];
      el.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="font-semibold text-base"><i class="fa-solid fa-location-dot text-amber-500 mr-2"></i>Multi-Location Campuses</h3>
            <p class="text-xs text-slate-500">Manage all DFW campuses for your congregation under one Premium account.</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">PREMIUM UNLOCKED</span>
        </div>
        <form id="member-location-form" class="grid md:grid-cols-2 gap-3 text-sm mb-6 border rounded-2xl p-4 bg-slate-50/70">
          <input name="name" required placeholder="Campus Name (e.g. North Frisco Campus)" class="border rounded-xl px-3 py-2 bg-white" aria-label="Campus Name (e.g. North Frisco Campus)">
          <input name="area" required placeholder="DFW City / Area (e.g. Frisco)" class="border rounded-xl px-3 py-2 bg-white" aria-label="DFW City / Area (e.g. Frisco)">
          <input name="address" placeholder="Street Address" class="border rounded-xl px-3 py-2 bg-white" aria-label="Street Address">
          <input name="times" placeholder="Service Times (e.g. Sun 9am & 11am)" class="border rounded-xl px-3 py-2 bg-white" aria-label="Service Times (e.g. Sun 9am & 11am)">
          <input name="phone" placeholder="Campus Phone" class="border rounded-xl px-3 py-2 bg-white" aria-label="Campus Phone">
          <div class="flex items-center">
            <button type="submit" class="px-5 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Add Campus Location</button>
          </div>
        </form>
        <h4 class="font-semibold text-sm mb-2">Active Campus Locations (${locs.length})</h4>
        <div class="space-y-2 text-xs">
          ${locs.length ? locs.map((l) => `
            <div class="border rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div>
                <div class="font-semibold text-sm">${escM(l.name)} <span class="text-sky-700 font-normal">· ${escM(l.area)}</span></div>
                <div class="text-slate-500">${escM(l.address || '')} ${l.times ? '· ' + escM(l.times) : ''} ${l.phone ? '· ' + escM(l.phone) : ''}</div>
              </div>
              <button type="button" data-del-loc="${escM(l.id)}" class="px-3 py-1 border border-red-200 text-red-600 rounded-xl hover:bg-red-50">Remove</button>
            </div>`).join('') : '<p class="text-slate-500">No additional campuses added yet.</p>'}
        </div>`;

      el.querySelector('#member-location-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const r = await fetch('/api/locations', { method: 'POST', headers: authHeaders(), body: JSON.stringify(Object.fromEntries(fd.entries())) });
        const d = await r.json();
        if (!r.ok || !d.ok) { P.portalToast?.(d.error || 'Could not add location'); return; }
        P.portalToast?.('Campus location added!');
        P.renderMemberLocations(el, client);
      });

      el.querySelectorAll('[data-del-loc]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const r = await fetch('/api/locations/' + encodeURIComponent(btn.dataset.delLoc), { method: 'DELETE', headers: authHeaders() });
          if (r.ok) { P.portalToast?.('Location removed.'); P.renderMemberLocations(el, client); }
        });
      });
    } catch {
      el.innerHTML = '<p class="text-xs text-slate-500">Sign in against the live server to manage church locations.</p>';
    }
  };

  /* ─── CUSTOM LANDING PAGE + SEO BOOST (Premium $79/mo) ─── */
  P.renderMemberCustomLanding = async function (el, client) {
    if (!el) return;
    if (!localStorage.getItem('urdfw_api_token')) {
      renderUpgradeGate(
        el,
        'Custom Landing Page & AI SEO Boost',
        'Premium for Churches',
        '$79/mo · 30-Day Free Trial',
        'Sign in with your live church partner account to customize your hero headline, welcome banner, visit CTA, and AI SEO metadata.'
      );
      return;
    }
    el.innerHTML = '<p class="text-sm text-slate-500 py-4">Loading custom landing &amp; SEO boost…</p>';
    try {
      const res = await fetch('/api/listings/custom-landing', { headers: authHeaders() });
      const data = await res.json();
      if (!data.allowed) {
        renderUpgradeGate(
          el,
          'Custom Landing Page & AI SEO Boost',
          'Premium for Churches',
          '$79/mo · 30-Day Free Trial',
          'Customize your church landing page hero headline, welcome banner, call-to-action button, custom SEO metadata, and Gemini AI Listing Optimizer.'
        );
        return;
      }
      const c = data.customLanding || {};
      el.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="font-semibold text-base"><i class="fa-solid fa-wand-magic-sparkles text-amber-500 mr-2"></i>Custom Landing Page &amp; SEO Boost</h3>
            <p class="text-xs text-slate-500">Tailor your dedicated landing page headline, visit CTA, and search engine boost metadata.</p>
          </div>
          ${data.landingUrl ? `<a href="${escM(data.landingUrl)}" class="px-3 py-1.5 bg-sky-50 border border-sky-200 text-sky-800 rounded-xl text-xs font-semibold">Open Landing Page →</a>` : ''}
        </div>
        <form id="member-custom-landing-form" class="grid md:grid-cols-2 gap-3 text-sm max-w-3xl">
          <div class="md:col-span-2">
            <label class="block text-xs font-medium mb-1">Custom Hero Headline</label>
            <input name="headline" value="${escM(c.headline || client?.name || '')}" class="w-full border rounded-xl px-3 py-2" aria-label="headline">
          </div>
          <div class="md:col-span-2">
            <label class="block text-xs font-medium mb-1">Welcome Banner / First-Time Visitor Message</label>
            <textarea name="welcomeBanner" rows="2" class="w-full border rounded-xl px-3 py-2" placeholder="Join us this Sunday! Free coffee & kids check-in opens 15 minutes early." aria-label="Join us this Sunday! Free coffee & kids check in opens 15 minutes early.">${escM(c.welcomeBanner || '')}</textarea>
          </div>
          <div>
            <label class="block text-xs font-medium mb-1">Primary CTA Button Label</label>
            <input name="ctaLabel" value="${escM(c.ctaLabel || 'Plan Your Visit')}" class="w-full border rounded-xl px-3 py-2" aria-label="ctaLabel">
          </div>
          <div>
            <label class="block text-xs font-medium mb-1">Primary CTA URL</label>
            <input name="ctaUrl" value="${escM(c.ctaUrl || client?.website || '')}" placeholder="https://yourchurch.org/visit" class="w-full border rounded-xl px-3 py-2" aria-label="https://yourchurch.org/visit">
          </div>
          <div class="md:col-span-2">
            <label class="block text-xs font-medium mb-1">SEO Boost Title Override</label>
            <input name="seoTitle" value="${escM(c.seoTitle || '')}" placeholder="Best Family Church in Arlington, TX | Your Church Name" class="w-full border rounded-xl px-3 py-2" aria-label="Best Family Church in Arlington, TX | Your Church Name">
          </div>
          <div class="md:col-span-2">
            <label class="block text-xs font-medium mb-1">SEO Boost Meta Description</label>
            <textarea name="seoDescription" rows="2" class="w-full border rounded-xl px-3 py-2" placeholder="Discover welcoming worship, youth programs, and community groups..." aria-label="Discover welcoming worship, youth programs, and community groups...">${escM(c.seoDescription || '')}</textarea>
          </div>
          <div class="md:col-span-2 flex flex-wrap gap-2 pt-1">
            <button type="submit" class="px-5 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Save Custom Landing &amp; SEO Boost</button>
            <button type="button" onclick="window.switchMemberTab && window.switchMemberTab(3,'listing')" class="px-4 py-2 border rounded-xl text-xs font-semibold">Open AI Listing Optimizer</button>
          </div>
        </form>`;

      el.querySelector('#member-custom-landing-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const r = await fetch('/api/listings/custom-landing', { method: 'PATCH', headers: authHeaders(), body: JSON.stringify(Object.fromEntries(fd.entries())) });
        const d = await r.json();
        if (!r.ok || !d.ok) { P.portalToast?.(d.error || 'Could not save landing settings'); return; }
        P.portalToast?.('Custom landing page & SEO boost saved!');
      });
    } catch {
      el.innerHTML = '<p class="text-xs text-slate-500">Sign in against the live server to manage your custom landing page.</p>';
    }
  };

  /* ─── PRIORITY SUPPORT & TRAINING CALLS ENHANCEMENT ─── */
  const _origRenderSupport = P.renderMemberSupport;
  P.renderMemberSupport = async function (el, client) {
    if (typeof _origRenderSupport === 'function') _origRenderSupport(el, client);
    if (!el) return;
    const ent = await P.fetchMemberEntitlements();
    const isPriority = !!ent?.features?.trainingCalls;
    const host = document.createElement('div');
    host.className = 'mt-6 pt-6 border-t';
    if (isPriority) {
      host.innerHTML = `
        <div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 text-xs flex items-center justify-between gap-2">
          <span><strong><i class="fa-solid fa-bolt text-amber-600 mr-1"></i>Priority Support Active:</strong> All tickets from your account receive &lt; 2 business hour SLA + 1-on-1 training calls.</span>
          <span class="px-2.5 py-0.5 rounded-full bg-amber-500 text-white font-semibold shrink-0">PREMIUM SLA</span>
        </div>
        <h4 class="font-semibold text-sm mb-2"><i class="fa-solid fa-phone-volume text-sky-600 mr-1.5"></i>Schedule a 1-on-1 Priority Training Call</h4>
        <form id="member-training-call-form" class="grid sm:grid-cols-2 gap-3 text-sm max-w-2xl">
          <input name="preferredDate" type="date" required class="border rounded-xl px-3 py-2" aria-label="preferredDate">
          <select name="preferredTime" required class="border rounded-xl px-3 py-2" aria-label="preferredTime">
            <option value="9:00 AM CT">9:00 AM CT</option>
            <option value="11:00 AM CT">11:00 AM CT</option>
            <option value="2:00 PM CT">2:00 PM CT</option>
            <option value="4:00 PM CT">4:00 PM CT</option>
          </select>
          <input name="topic" placeholder="Call topic (SEO boost, multi-location, lead follow-up...)" class="sm:col-span-2 border rounded-xl px-3 py-2" required aria-label="Call topic (SEO boost, multi location, lead follow up...)">
          <input name="phone" value="${escM(client?.phone || '')}" placeholder="Best callback phone number" class="border rounded-xl px-3 py-2" aria-label="Best callback phone number">
          <button type="submit" class="px-4 py-2 bg-[#0369a1] text-white rounded-xl text-xs font-semibold">Book Priority Training Call</button>
        </form>`;
      el.appendChild(host);
      host.querySelector('#member-training-call-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const r = await fetch('/api/support/training-call', { method: 'POST', headers: authHeaders(), body: JSON.stringify(Object.fromEntries(fd.entries())) });
        const d = await r.json();
        if (!r.ok || !d.ok) { P.portalToast?.(d.error || 'Could not book call'); return; }
        P.portalToast?.('Priority training call scheduled! Confirmation sent.');
        e.target.reset();
      });
    } else {
      renderUpgradeGate(
        host,
        'Priority Support & 1-on-1 Training Calls',
        'Premium for Churches',
        '$79/mo',
        'Standard plans include email support (1–2 business days). Upgrade to Premium for < 2 hour priority SLA and live 1-on-1 strategy & training calls.'
      );
      el.appendChild(host);
    }
  };

  P.renderMemberAnalytics = async function (el, client) {
    if (!el) return;
    el.innerHTML = '<div class="text-sm text-slate-500 py-6">Loading your analytics…</div>';
    const A = global.URDFWAnalytics;
    if (P.apiConfig?.mode === 'remote' && localStorage.getItem('urdfw_api_token') && A?.fetchMember) {
      try {
        const data = await A.fetchMember();
        el.innerHTML = '<div id="member-analytics-root"></div>';
        A.renderMemberCharts(el.querySelector('#member-analytics-root'), data);
        const links = document.createElement('div');
        links.className = 'mt-4 flex flex-wrap gap-2 text-xs';
        const slug = data.listing?.slug;
        links.innerHTML = `
          <a href="directory.html" class="px-3 py-1.5 border rounded-lg">Directory</a>
          ${slug ? `<a href="churches/${slug}.html" class="px-3 py-1.5 bg-[#0369a1] text-white rounded-lg">View Live Listing</a>` : ''}`;
        el.appendChild(links);
        return;
      } catch { /* fallback */ }
    }
    const stats = P.getClickStats?.() || { total: 0, byType: {}, recent: [] };
    const leads = global.getRelevantLeadsCount?.(client) || 0;
    el.innerHTML = `
      <h3 class="font-semibold mb-4">Listing Analytics (local)</h3>
      <div class="grid md:grid-cols-4 gap-3 mb-6">
        <div class="portal-stat"><div class="portal-stat-label">Your Leads</div><div class="portal-stat-value">${leads}</div></div>
        <div class="portal-stat"><div class="portal-stat-label">Clicks</div><div class="portal-stat-value">${stats.total}</div></div>
      </div>`;
  };
})(window);