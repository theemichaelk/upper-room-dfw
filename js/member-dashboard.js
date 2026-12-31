/**
 * Upper Room DFW — Member Dashboard v2
 */
(function (global) {
  let currentClient = null;
  let leadsFilter = 'all';
  let overviewChart = null;
  let apiLeadsCache = null;
  let trainingCache = null;

  let leadsSearchQuery = '';
  const trainingModules = [
    { id: 1, title: 'Optimizing Your Listing for Local SEO', content: 'Use DFW-area keywords, service times, and fresh photos so families searching "churches near me" find you.', tip: 'Update photos monthly for up to 40% more profile views.', quiz: { q: 'What boosts profile views by up to 40% in local DFW searches?', opts: ['Updating fresh photos monthly + service times', 'Leaving description blank', 'Removing city keywords'], ans: 0 } },
    { id: 2, title: 'Connecting with Families via the Directory', content: 'Respond within 24 hours. Highlight youth and family programs that match directory filters.', tip: 'Tag youth + your city to appear in combined searches.', quiz: { q: 'Within how long should churches respond to new family inquiries?', opts: ['Within 24 hours', 'Once a month', 'Only on holidays'], ans: 0 } },
    { id: 3, title: 'Managing Leads & Building Trust', content: 'Every contact form submission lands in Leads & CRM. Follow up personally with testimonies and invites.', tip: 'Personalized replies convert 3× better than templates.', quiz: { q: 'Which follow-up style converts 3× more visiting families?', opts: ['Personalized replies with a warm Sunday invite', 'No follow-up at all', 'Generic automated receipts only'], ans: 0 } },
    { id: 4, title: 'Subscription, Payments & Visibility', content: 'Standard ($29) or Premium ($79) keeps featured placement, analytics, and lead priority active.', tip: 'Premium unlocks homepage rotation — 4–6× more inquiries.', quiz: { q: 'Which plan unlocks homepage rotation, multi-location campuses, and priority SLA?', opts: ['Premium ($79/mo)', 'Unclaimed listing', 'Draft mode'], ans: 0 } },
    { id: 5, title: 'Events, Digests & Community Impact', content: 'Promote events through email updates and track what ministries drive the most contacts.', tip: 'Post events in your listing and link to email-updates.', quiz: { q: 'Where do published church events appear for DFW families?', opts: ['Live on events.html with Featured badges for Premium', 'Only in private drafts', 'Nowhere publicly'], ans: 0 } },
    { id: 6, title: 'AI & Keyword Search for Maximum Reach', content: 'Optimize for real Texas searches: bilingual Dallas, youth Frisco, outreach Mesquite.', tip: 'Add specific cities plus DFW to your keyword list.', quiz: { q: 'What keywords help families find you in Ask US AI search?', opts: ['Specific DFW cities + ministries (e.g., bilingual Irving, youth Frisco)', 'Single word "church" only', 'Internal staff codes'], ans: 0 } },
    { id: 7, title: 'Verified Listings & Community Trust', content: 'Complete profile, safety policies, and training for the verified badge families trust.', tip: 'Verified churches rank higher in Best Match sort.', quiz: { q: 'How do verified listings perform in Best Match directory sorting?', opts: ['They rank higher and earn stronger family trust', 'They are hidden from search', 'They appear last'], ans: 0 } },
  ];

  const TAB_MAP = ['overview', 'billing', 'training', 'listing', 'leads', 'profile', 'messages', 'media', 'saved', 'support', 'notifications', 'reviews', 'claims', 'analytics', 'dns', 'events', 'locations', 'landing', 'ai-studio'];

  const MEMBER_TAB_INDEX = {
    overview: 0, billing: 1, training: 2, listing: 3, leads: 4,
    profile: 5, messages: 6, media: 7, saved: 8, support: 9,
    notifications: 10, reviews: 11, claims: 12, analytics: 13, dns: 14,
    events: 15, locations: 16, landing: 17, 'ai-studio': 18,
  };

  const MEMBER_TAB_LABELS = {
    overview: 'Overview', billing: 'Billing & Plans', training: 'Training',
    listing: 'My Listing', leads: 'Leads & CRM', profile: 'Profile & Integrations',
    messages: 'Messages', media: 'Media & Export', saved: 'Saved & Collections',
    support: 'Support & Coaching', notifications: 'Notifications', reviews: 'Reviews',
    claims: 'Listing Claims', analytics: 'Analytics', dns: 'Custom Domain & DNS',
    events: 'Promoted Events', locations: 'Multi-Location Campuses',
    landing: 'Landing & SEO Boost', 'ai-studio': 'AI Studio',
  };

  function bindMemberSidebarNav() {
    const drawer = document.getElementById('member-sidebar');
    if (!drawer || drawer.dataset.navBound === '1') return;
    drawer.dataset.navBound = '1';
    drawer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-member-tab]');
      if (!btn) return;
      const tab = btn.dataset.memberTab;
      const idx = MEMBER_TAB_INDEX[tab];
      if (typeof idx !== 'number') return;
      switchMemberTab(idx, tab, { userInitiated: true });
    });

    // Keyboard ArrowUp / ArrowDown nav in sidebar
    const nav = document.getElementById('member-sidebar-nav');
    nav?.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = Array.from(nav.querySelectorAll('[data-member-tab]')).filter((el) => el.style.display !== 'none');
      const idx = items.indexOf(document.activeElement);
      if (idx === -1 || !items.length) return;
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
      items[next]?.focus();
    });

    // Quick-jump filter input
    const filterInput = document.getElementById('member-sidebar-filter');
    if (filterInput && filterInput.dataset.bound !== '1') {
      filterInput.dataset.bound = '1';
      filterInput.addEventListener('input', (e) => {
        const q = (e.target.value || '').trim().toLowerCase();
        nav?.querySelectorAll('.member-nav-group').forEach((grp) => {
          let visible = 0;
          grp.querySelectorAll('[data-member-tab]').forEach((btn) => {
            const hit = !q || (btn.textContent || '').toLowerCase().includes(q) || (btn.dataset.memberTab || '').toLowerCase().includes(q);
            btn.style.display = hit ? '' : 'none';
            if (hit) visible++;
          });
          grp.style.display = visible > 0 ? '' : 'none';
        });
      });
      filterInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const first = Array.from(nav?.querySelectorAll('[data-member-tab]') || []).find((el) => el.style.display !== 'none');
          if (first) {
            e.preventDefault();
            first.click();
            filterInput.value = '';
            filterInput.dispatchEvent(new Event('input'));
          }
        } else if (e.key === 'Escape') {
          filterInput.value = '';
          filterInput.dispatchEvent(new Event('input'));
          filterInput.blur();
        }
      });
    }

    // Collapsible desktop rail
    const shell = document.getElementById('dashboard-main');
    const colBtn = document.getElementById('member-collapse-btn');
    if (shell && colBtn && colBtn.dataset.bound !== '1') {
      colBtn.dataset.bound = '1';
      if (localStorage.getItem('urdfw_member_collapsed') === '1') shell.classList.add('is-collapsed');
      const syncCol = () => {
        const isCol = shell.classList.contains('is-collapsed');
        colBtn.setAttribute('aria-expanded', String(!isCol));
        colBtn.title = isCol ? 'Expand sidebar' : 'Collapse sidebar';
        colBtn.innerHTML = isCol ? '<i class="fa-solid fa-angles-right text-xs" aria-hidden="true"></i>' : '<i class="fa-solid fa-angles-left text-xs" aria-hidden="true"></i>';
      };
      syncCol();
      colBtn.addEventListener('click', () => {
        shell.classList.toggle('is-collapsed');
        localStorage.setItem('urdfw_member_collapsed', shell.classList.contains('is-collapsed') ? '1' : '0');
        syncCol();
      });
    }
  }

  function updateMemberSidebarBadges(client) {
    if (!client) return;
    const leads = getMyLeads(client);
    const newLeads = leads.filter((l) => (l.status || 'new') === 'new').length;
    const leadBadge = document.getElementById('m-badge-leads');
    if (leadBadge) {
      if (newLeads > 0) { leadBadge.textContent = String(newLeads); leadBadge.classList.remove('hidden'); }
      else leadBadge.classList.add('hidden');
    }
    const trainPct = computeTrainingProgress(client.email || client.id);
    const trainBadge = document.getElementById('m-badge-training');
    if (trainBadge) trainBadge.textContent = trainPct + '%';

    const P = global.URDFWPlatform;
    const user = P?.getMemberUser?.(client);
    const notifs = user && P?.getNotifications ? P.getNotifications(user.id) : [];
    const unreadNotifs = notifs.filter((n) => !n.read).length;
    const notifBadge = document.getElementById('m-badge-notifs');
    if (notifBadge) {
      if (unreadNotifs > 0) { notifBadge.textContent = String(unreadNotifs); notifBadge.classList.remove('hidden'); }
      else notifBadge.classList.add('hidden');
    }
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getClients() {
    return JSON.parse(localStorage.getItem('urdfw_clients') || '[]');
  }

  function saveClients(clients) {
    localStorage.setItem('urdfw_clients', JSON.stringify(clients));
  }

  function getCurrentClient() {
    const raw = localStorage.getItem('urdfw_current_client');
    return raw ? JSON.parse(raw) : null;
  }

  function setCurrentClient(client) {
    localStorage.setItem('urdfw_current_client', JSON.stringify(client));
  }

  function clearCurrentClient() {
    localStorage.removeItem('urdfw_current_client');
  }

  function getTrialInfo(client) {
    const trialEnd = client.trialStart
      ? new Date(new Date(client.trialStart).getTime() + 30 * 86400000)
      : null;
    const now = new Date();
    const pkg = String(client.package || '').toLowerCase();
    const isTrial = !!(trialEnd && now < trialEnd && !client.isPaid && (pkg === 'standard' || pkg === 'premium'));
    const daysLeft = trialEnd ? Math.max(0, Math.ceil((trialEnd - now) / 86400000)) : 0;
    return { trialEnd, isTrial, daysLeft, isActive: !!client.isPaid };
  }

  function getRelevantLeadsCount(client) {
    if (!client) return 0;
    return getMyLeads(client).length;
  }

  function getMyLeads(client) {
    if (apiLeadsCache) {
      const email = (client.email || '').toLowerCase();
      return apiLeadsCache.map((l) => ({
        id: l.id,
        name: l.name,
        email: l.email,
        message: l.message,
        status: l.status || 'new',
        date: l.created_at,
        churchEmail: l.church_email,
      })).filter((l) => (l.churchEmail || '').toLowerCase() === email);
    }
    const email = (client.email || '').toLowerCase();
    const leads = JSON.parse(localStorage.getItem('urdfw_leads') || '[]');
    return leads.filter((l) => {
      if (l.churchEmail && l.churchEmail.toLowerCase() === email) return true;
      if (l.targetEmail && l.targetEmail.toLowerCase() === email) return true;
      if ((l.email || '').toLowerCase() === email) return false;
      const msg = ((l.message || '') + (l.church || '')).toLowerCase();
      const namePart = (client.name || '').toLowerCase().slice(0, 6);
      return namePart && msg.includes(namePart);
    });
  }

  function seedDemoLeadsIfNeeded(client) {
    if (global.URDFWPlatform?.apiConfig?.mode === 'remote') return;
    const key = 'urdfw_leads_seeded_' + (client.email || client.id || '').toLowerCase();
    if (localStorage.getItem(key)) return;

    const email = (client.email || '').toLowerCase();
    const leads = JSON.parse(localStorage.getItem('urdfw_leads') || '[]');
    const church = client.name || 'Your Church';
    const demo = [
      { id: 'lead-' + Date.now() + '-1', date: new Date(Date.now() - 86400000 * 2).toISOString(), name: 'Maria G.', email: 'maria@example.com', message: 'Interested in your youth group for my 14yo daughter. What time is service?', church, churchEmail: email, status: 'new' },
      { id: 'lead-' + Date.now() + '-2', date: new Date(Date.now() - 86400000).toISOString(), name: 'James T.', email: 'jt@family.com', message: 'Looking for a church home in Arlington. Love the description!', church, churchEmail: email, status: 'contacted' },
      { id: 'lead-' + Date.now() + '-3', date: new Date(Date.now() - 3600000 * 5).toISOString(), name: 'The Patel Family', email: 'patels@dfw.com', message: 'Do you have bilingual services? We just moved from Irving.', church, churchEmail: email, status: 'new' },
    ];
    localStorage.setItem('urdfw_leads', JSON.stringify([...demo, ...leads]));
    localStorage.setItem(key, '1');
  }

  function getTrainingCompleted(key) {
    if (trainingCache) return trainingCache;
    return JSON.parse(localStorage.getItem('training_' + (key || '').toLowerCase()) || '[]');
  }

  async function loadTrainingProgress(client) {
    const key = (client?.email || client?.id || 'demo').toLowerCase();
    const P = global.URDFWPlatform;
    if (P?.apiConfig?.mode === 'remote' && localStorage.getItem('urdfw_api_token') && P.api?.training?.get) {
      try {
        const res = await P.api.training.get();
        trainingCache = res?.completed || [];
        localStorage.setItem('training_' + key, JSON.stringify(trainingCache));
        return trainingCache;
      } catch { /* fall through */ }
    }
    trainingCache = JSON.parse(localStorage.getItem('training_' + key) || '[]');
    return trainingCache;
  }

  function computeTrainingProgress(key) {
    const done = getTrainingCompleted(key);
    return Math.round((done.length / trainingModules.length) * 100);
  }

  function updateNavForSession(loggedIn) {
    document.body.classList.toggle('member-session', loggedIn);
  }

  function updateMemberAvatar(client) {
    const el = document.getElementById('member-topbar-avatar');
    if (!el) return;
    const P = global.URDFWPlatform;
    const user = P?.getMemberUser?.(client);
    const img = user?.profileImage || client?.profileImage || client?.image;
    if (img) {
      el.innerHTML = `<img src="${img}" alt="">`;
    } else {
      const initial = (client.name || client.email || 'C').charAt(0).toUpperCase();
      el.innerHTML = `<span>${initial}</span>`;
    }
  }

  async function handleClientLogin(e) {
    e.preventDefault();
    const email = document.getElementById('client-email').value.trim().toLowerCase();
    const pass = document.getElementById('client-pass')?.value || '';
    const errBox = document.getElementById('client-login-error');
    if (errBox) { errBox.classList.add('hidden'); errBox.textContent = ''; }
    const btn = e.target.querySelector('button[type="submit"]');
    const btnHtml = btn?.innerHTML;
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Signing in…'; }

    async function waitForPlatformAuth(maxMs) {
      const start = Date.now();
      while (Date.now() - start < maxMs) {
        const inst = global.URDFWPlatform;
        if (inst?.api?.auth?.loginMember) {
          const onProd = /upperroomdfw\.com|amplifyapp\.com|cloudfront\.net/i.test(location.hostname || '');
          if (onProd && inst.apiConfig?.mode !== 'remote' && typeof inst.detectRemoteApi === 'function') {
            try { await inst.detectRemoteApi(); } catch { /* ignore */ }
          }
          return inst;
        }
        await new Promise((r) => setTimeout(r, 80));
      }
      return global.URDFWPlatform;
    }

    const P = await waitForPlatformAuth(4000);
    let client;
    let res = null;

    if (P?.api?.auth?.loginMember) {
      try {
        res = await P.api.auth.loginMember(email, pass);
      } catch (err) {
        res = { ok: false, error: err?.message || 'Login failed.' };
      }
      if (!res?.ok) {
        if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
        const msg = res?.error || 'Login failed. Check your email and password.';
        if (errBox) { errBox.textContent = msg; errBox.classList.remove('hidden'); }
        P?.portalToast?.(msg);
        return;
      }
      client = res.client;
      setCurrentClient(client);
    } else {
      let clients = getClients();
      client = clients.find((c) => (c.email || '').toLowerCase() === email);
      if (!client) {
        client = {
          id: 'demo-' + Date.now(),
          name: email.split('@')[0].replace(/[^a-z]/gi, ' ').trim() || 'Demo Church',
          email,
          area: 'Dallas',
          status: 'approved',
          package: 'Standard',
          registeredAt: new Date(Date.now() - 1000 * 3600 * 24 * 3).toISOString(),
          trialStart: new Date(Date.now() - 1000 * 3600 * 24 * 3).toISOString(),
          isPaid: false,
          payments: [],
        };
        clients.push(client);
        saveClients(clients);
      }
      if (!client.trialStart) client.trialStart = client.registeredAt || new Date().toISOString();
      if (typeof client.isPaid === 'undefined') client.isPaid = false;
      if (!client.payments) client.payments = [];
      setCurrentClient(client);
      const idx = clients.findIndex((c) => c.id === client.id);
      if (idx > -1) clients[idx] = client;
      saveClients(clients);
    }

    if (res?.token) P?.storeApiToken?.(res.token);
    if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
    await P?.syncPlatformFromApi?.();
    showDashboard(client);
    P?.portalToast?.('Welcome back, ' + (client.name || 'partner') + '!');
  }

  function logoutClient() {
    global.URDFWPlatform?.api?.auth?.logoutMember?.();
    clearCurrentClient();
    currentClient = null;
    document.getElementById('dashboard-main').classList.add('hidden');
    document.getElementById('login-gate').classList.remove('hidden');
    document.getElementById('nav-client-name')?.classList.add('hidden');
    document.getElementById('nav-logout-btn').style.display = 'none';
    updateNavForSession(false);
    document.getElementById('dashboard-main')?.classList.remove('drawer-open');
    const drawer = document.getElementById('member-sidebar');
    if (drawer) delete drawer.dataset.navBound;
    if (global.URDFWPlatform) global.URDFWPlatform._memberShellClientId = null;
  }

  async function loadApiLeads() {
    const token = localStorage.getItem('urdfw_api_token');
    if (!token) { apiLeadsCache = null; return; }
    try {
      const res = await fetch('/api/leads', { headers: { Authorization: 'Bearer ' + token } });
      if (res.ok) apiLeadsCache = await res.json();
    } catch { apiLeadsCache = null; }
  }

  async function showDashboard(client) {
    currentClient = client;

    document.getElementById('login-gate').classList.add('hidden');
    document.getElementById('dashboard-main').classList.remove('hidden');
    bindMemberSidebarNav();
    updateNavForSession(true);

    const navName = document.getElementById('nav-client-name');
    if (navName) {
      navName.textContent = client.name || client.email;
      navName.classList.remove('hidden');
    }
    document.getElementById('nav-logout-btn').style.display = 'inline-block';

    const displayName = client.name || 'Church Partner';
    document.getElementById('welcome-name').textContent = displayName;
    const { isTrial, daysLeft, isActive } = getTrialInfo(client);
    const planLabel = isActive ? (client.package || 'Standard') + ' plan' : (isTrial ? 'Trial · ' + daysLeft + ' days left' : 'Trial ended');
    document.getElementById('welcome-sub').textContent = client.email + ' · ' + (client.area || 'DFW') + ' · ' + planLabel;
    const liveLink = document.getElementById('member-live-church-link');
    if (liveLink) {
      const slug = client.slug || (client.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      liveLink.href = client.slug ? ('churches/' + encodeURIComponent(client.slug) + '.html') : ('directory.html?q=' + encodeURIComponent(client.name || ''));
      liveLink.dataset.shareSlug = slug;
    }

    updateStatusPill(client);
    updateMemberAvatar(client);
    updateQuickStats(client);
    renderOverview(client);
    renderBilling(client);
    loadTrainingProgress(client).then(() => initTraining(client));
    renderMyListing(client);
    renderLeads(client);

    switchMemberTab(0);
    initMemberPlatform(client);
    if (location.hash === '#billing' || sessionStorage.getItem('urdfw_pending_plan')) {
      handlePendingPlan();
    }

    loadApiLeads().then(() => {
      if (currentClient?.id !== client.id) return;
      if (!apiLeadsCache) seedDemoLeadsIfNeeded(client);
      renderLeads(currentClient);
      renderOverview(currentClient);
      updateQuickStats(currentClient);
    });
  }

  function initMemberPlatform(client) {
    const run = () => {
      const P = global.URDFWPlatform;
      if (!P) return false;
      if (P.initMemberPortalShell) P.initMemberPortalShell(client);
      else if (P.initMemberDashboard) P.initMemberDashboard(client);
      updateMemberAvatar(client);
      return true;
    };

    if (run()) return;

    const onReady = () => run();
    if (global.URDFWPlatform?.on) {
      global.URDFWPlatform.on('core:ready', onReady);
    }

    let attempts = 0;
    const retry = () => {
      if (run() || attempts++ > 30) return;
      setTimeout(retry, 200);
    };
    setTimeout(retry, 100);
  }

  function updateStatusPill(client) {
    const el = document.getElementById('status-pill');
    if (!el) return;
    const { isTrial, daysLeft, isActive } = getTrialInfo(client);

    if (isActive) {
      el.textContent = (client.package || 'Standard') + ' active';
      el.className = 'member-pill is-active';
    } else if (isTrial) {
      el.textContent = 'Trial · ' + daysLeft + 'd left';
      el.className = 'member-pill is-trial';
    } else {
      el.textContent = 'Subscribe to restore access';
      el.className = 'member-pill is-expired';
    }
  }

  function updateQuickStats(client) {
    const clients = getClients();
    const idx = clients.findIndex((c) => c.id === client.id);
    const live = clients[idx] || client;

    document.getElementById('stat-listing').textContent = live.status === 'approved' || live.isPaid ? 'Live' : 'Pending';
    document.getElementById('stat-training').textContent = computeTrainingProgress(live.email || live.id);
    document.getElementById('stat-leads').textContent = String(getRelevantLeadsCount(live));
    document.getElementById('stat-plan').textContent = live.isPaid ? (live.package || 'Standard') : 'Trial';

    const P = global.URDFWPlatform;
    if (P?.renderMemberQuickStats) {
      P.renderMemberQuickStats(live);
    } else {
      const el = document.getElementById('member-quick-stats');
      if (el) {
        const lStat = live.status === 'approved' || live.isPaid ? 'Live' : 'Pending';
        const lLeads = getRelevantLeadsCount(live);
        const lTrain = computeTrainingProgress(live.email || live.id);
        const lPlan = live.isPaid ? (live.package || 'Standard') : 'Trial';
        el.className = 'member-metrics';
        el.innerHTML = `
          <button type="button" class="member-metric member-metric-btn" onclick="switchMemberTab(3,'listing',{userInitiated:true})"><div class="member-metric-label">Listing <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${escHtml(lStat)}</div></button>
          <button type="button" class="member-metric member-metric-btn" onclick="switchMemberTab(4,'leads',{userInitiated:true})"><div class="member-metric-label">Leads <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${lLeads}</div></button>
          <button type="button" class="member-metric member-metric-btn" onclick="switchMemberTab(2,'training',{userInitiated:true})"><div class="member-metric-label">Training <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value">${lTrain}%</div></button>
          <button type="button" class="member-metric member-metric-btn" onclick="switchMemberTab(1,'billing',{userInitiated:true})"><div class="member-metric-label">Plan <span class="member-metric-arrow" aria-hidden="true">→</span></div><div class="member-metric-value" style="font-size:1rem">${escHtml(lPlan)}</div></button>`;
      }
    }
    updateMemberSidebarBadges(live);
  }

  function getOnboardingSteps(client) {
    const training = computeTrainingProgress(client.email || client.id);
    const hasListing = !!(client.description || client.phone);
    const hasProfile = !!(client.name && client.area);
    return [
      { id: 'profile', label: 'Complete your profile', done: hasProfile, tab: 5 },
      { id: 'listing', label: 'Publish your listing', done: hasListing, tab: 3 },
      { id: 'training', label: 'Finish training modules', done: training >= 100, tab: 2, progress: training },
      { id: 'billing', label: 'Activate subscription', done: !!client.isPaid, tab: 1 },
    ];
  }

  const NEXT_ACTION_ICONS = {
    profile: 'fa-user-gear',
    listing: 'fa-church',
    training: 'fa-graduation-cap',
    billing: 'fa-credit-card',
    leads: 'fa-envelope-open-text',
    analytics: 'fa-chart-line',
    success: 'fa-wand-magic-sparkles',
  };

  function getNextAction(client) {
    const steps = getOnboardingSteps(client);
    const next = steps.find((s) => !s.done);
    if (next) {
      return { title: next.label, desc: 'Complete this step to unlock full directory visibility and lead tools.', tab: next.tab, cta: 'Continue', icon: NEXT_ACTION_ICONS[next.id] || 'fa-arrow-right' };
    }
    const leads = getMyLeads(client).filter((l) => l.status === 'new');
    if (leads.length) {
      return { title: leads.length + ' new lead' + (leads.length > 1 ? 's' : '') + ' waiting', desc: 'Families reached out through the directory. Reply within 24 hours for best results.', tab: 4, cta: 'View leads', icon: NEXT_ACTION_ICONS.leads };
    }
    if (!client.isPaid) {
      return { title: 'Upgrade for featured placement', desc: 'Premium churches appear on the homepage rotation and receive 4–6× more inquiries.', tab: 1, cta: 'View plans', icon: NEXT_ACTION_ICONS.billing };
    }
    return { title: 'Your dashboard is in great shape', desc: 'Check analytics for listing performance or update your listing with seasonal events.', tab: 13, cta: 'View analytics', icon: NEXT_ACTION_ICONS.success };
  }

  function updateTrainingRing(pct) {
    const ring = document.getElementById('training-ring-fill');
    const ringLabel = document.getElementById('training-pct-ring');
    const circumference = 188.5;
    if (ring) ring.style.strokeDashoffset = String(circumference - (pct / 100) * circumference);
    if (ringLabel) ringLabel.textContent = pct + '%';
  }

  function renderOverview(client) {
    const steps = getOnboardingSteps(client);
    const next = getNextAction(client);

    const focusEl = document.getElementById('member-focus-step');
    if (focusEl) {
      focusEl.innerHTML = `
        <h3>${next.title}</h3>
        <p>${next.desc}</p>
        <button type="button" class="member-focus-cta" onclick="switchMemberTab(${next.tab})">${next.cta} <i class="fa-solid fa-arrow-right"></i></button>`;
    }

    const onboardEl = document.getElementById('member-onboarding');
    if (onboardEl) {
      const doneCount = steps.filter((s) => s.done).length;
      const donePct = Math.round((doneCount / steps.length) * 100);
      onboardEl.innerHTML = `
        <div class="member-step-progress">
          <div class="member-step-progress-meta"><span>${doneCount} of ${steps.length} complete</span><span>${donePct}%</span></div>
          <div class="member-step-progress-track"><div class="member-step-progress-fill" style="width:${donePct}%"></div></div>
        </div>
        ` + steps.map((s) => `
        <button type="button" class="member-step member-step-btn ${s.done ? 'is-done' : ''}" onclick="switchMemberTab(${s.tab}, '${TAB_MAP[s.tab]}', { userInitiated: true })">
          <span class="member-step-mark" aria-hidden="true">${s.done ? '<i class="fa-solid fa-check"></i>' : ''}</span>
          <span class="flex-1 text-left">${escHtml(s.label)}${s.progress !== undefined && !s.done ? ' · ' + s.progress + '%' : ''}</span>
          <span class="member-step-go" aria-hidden="true">${s.done ? 'Review' : 'Open'} →</span>
        </button>`).join('');
    }

    const previewEl = document.getElementById('overview-leads-preview');
    if (previewEl) {
      const recent = getMyLeads(client).slice(0, 3);
      previewEl.innerHTML = recent.length
        ? recent.map((l) => `
            <button type="button" class="member-lead-preview member-lead-preview-btn" onclick="viewLeadDetail('${escHtml(l.id)}')">
              <strong>${escHtml(l.name || 'Visitor')}</strong>
              <span>${escHtml(l.status || 'new')} · ${l.date ? new Date(l.date).toLocaleDateString() : ''}</span>
            </button>`).join('')
        : '<p class="member-lead-preview-empty">No leads yet — keep your listing updated.</p>';
    }

    const leads = getRelevantLeadsCount(client);
    const training = computeTrainingProgress(client.email || client.id);
    setTimeout(() => {
      const ctx = document.getElementById('member-overview-chart');
      if (ctx && global.Chart) {
        if (overviewChart) overviewChart.destroy();
        overviewChart = new global.Chart(ctx, {
          type: 'bar',
          data: {
            labels: ['Leads', 'Training %', 'Payments', 'Keywords'],
            datasets: [{
              data: [leads, training, (client.payments || []).length, (client.keywords || []).length || 0],
              backgroundColor: ['#0369a1', '#0ea5e9', '#0284c7', '#7dd3fc'],
              borderRadius: 10,
              borderSkipped: false,
              maxBarThickness: 48,
            }],
          },
          options: {
            responsive: true,
            scales: {
              y: { beginAtZero: true, grid: { color: document.body.classList.contains('member-dark') ? 'rgba(148,163,184,0.16)' : '#f1f5f9' }, ticks: { color: document.body.classList.contains('member-dark') ? '#94a3b8' : '#64748b', font: { family: 'DM Sans' } } },
              x: { grid: { display: false }, ticks: { color: document.body.classList.contains('member-dark') ? '#cbd5e1' : '#334155', font: { family: 'DM Sans', weight: '600' } } },
            },
            plugins: { legend: { display: false } },
          },
        });
      }
    }, 150);
  }

  async function renderBilling(client) {
    const statusEl = document.getElementById('billing-status');
    const formEl = document.getElementById('payment-form');
    const histEl = document.getElementById('payment-history');
    const { isTrial, daysLeft, isActive } = getTrialInfo(client);
    const isPremiumPaid = isActive && String(client.package || '').toLowerCase() === 'premium';
    const needsPay = !isPremiumPaid;

    if (statusEl) {
      statusEl.textContent = isPremiumPaid
        ? 'Subscribed on Premium ($79/mo) — all features & homepage rotation active.'
        : (isActive
          ? 'Subscribed on ' + (client.package || 'Standard') + ' ($29/mo) — upgrade to Premium ($79/mo) below anytime.'
          : (isTrial ? '30-Day Free Trial active (' + daysLeft + ' days left on ' + (client.package || 'Standard') + '). Activate billing below anytime.' : 'Choose Standard ($29/mo) or Premium ($79/mo) to unlock church tools.'));
    }

    if (formEl) formEl.classList.toggle('hidden', !needsPay);

    const activeBar = document.getElementById('member-active-plan-bar');
    const activeTxt = document.getElementById('member-active-plan-text');
    if (activeBar) activeBar.classList.toggle('hidden', !isActive);
    if (activeTxt) activeTxt.textContent = (client.package || 'Standard') + ' subscription active — manage billing, cards & invoices in Stripe.';

    // Sync selected plan card & "Current Plan" badge to the church's actual tier
    const activeVal = String(client.package || '').toLowerCase() === 'premium' ? '79' : '29';
    const planSel = document.getElementById('payment-plan');
    if (planSel) planSel.value = activeVal;
    document.querySelectorAll('.member-plan').forEach((card) => {
      const isMine = isActive && card.dataset.plan === activeVal;
      card.classList.toggle('is-selected', card.dataset.plan === activeVal);
      card.classList.toggle('is-current-plan', isMine);
      let badge = card.querySelector('.member-plan-current');
      if (isMine) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'member-plan-current';
          badge.textContent = 'Current Plan';
          card.appendChild(badge);
        }
      } else if (badge) {
        badge.remove();
      }
    });

    let payments = client.payments || [];
    const P = global.URDFWPlatform;
    if (P?.apiConfig?.mode === 'remote' && localStorage.getItem('urdfw_api_token')) {
      try {
        const invoices = await P.api.billing.getInvoices(client.email);
        if (Array.isArray(invoices) && invoices.length) {
          payments = invoices.map((i) => ({
            date: i.date || i.created_at,
            amount: i.amount,
            plan: i.plan || 'Standard',
            method: i.gateway || 'stripe',
            status: i.status,
          }));
        }
      } catch { /* keep client.payments */ }
    }

    if (histEl) {
      histEl.innerHTML = payments.length
        ? payments.slice().reverse().map((p) => `
            <div class="py-2.5 flex justify-between text-xs border-b border-slate-100 last:border-0">
              <span>${new Date(p.date).toLocaleDateString()} — ${p.plan || 'Standard'} · ${p.method || 'card'}${p.status ? ' · ' + p.status : ''}</span>
              <span class="font-mono text-emerald-600 font-medium">$${p.amount}.00</span>
            </div>`).join('')
        : '<div class="text-xs text-slate-400 py-2">No payments yet. Your first charge appears here after subscribing.</div>';
    }

    bindPlanCards();
    updatePaymentAmount();
  }

  function bindPlanCards() {
    const cards = document.querySelectorAll('.member-plan');
    const planSel = document.getElementById('payment-plan');
    if (!cards.length || !planSel) return;

    cards.forEach((card) => {
      card.onclick = () => {
        cards.forEach((c) => c.classList.remove('is-selected'));
        card.classList.add('is-selected');
        planSel.value = card.dataset.plan;
        updatePaymentAmount();
      };
      if (card.dataset.plan === planSel.value) card.classList.add('is-selected');
    });
  }

  function updatePaymentAmount() {
    const planSel = document.getElementById('payment-plan');
    const btn = document.getElementById('charge-btn-text');
    if (planSel && btn) btn.textContent = 'Charge $' + planSel.value + '.00 — Activate Subscription';

    const method = document.getElementById('payment-method')?.value;
    document.getElementById('card-fields')?.classList.toggle('hidden', method === 'paypal');
    document.getElementById('paypal-fields')?.classList.toggle('hidden', method !== 'paypal');
  }

  async function processPayment() {
    if (!currentClient) return;
    const planSel = document.getElementById('payment-plan');
    const methodSel = document.getElementById('payment-method');
    const couponInput = document.getElementById('payment-coupon');
    let amt = planSel ? parseInt(planSel.value, 10) : 29;
    const method = methodSel ? methodSel.value : 'stripe';
    const couponCode = couponInput ? couponInput.value.trim() : '';
    const P = global.URDFWPlatform;

    if (P && couponCode) {
      const c = P.validateCoupon(couponCode);
      if (c) amt = c.type === 'percent' ? Math.round(amt * (1 - c.discount / 100)) : Math.max(0, amt - c.discount);
    }

    const chargeAmt = amt;
    const form = document.getElementById('payment-form');
    const formHtml = form.innerHTML;
    form.innerHTML = '<div class="py-6 text-center text-sm"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Processing ' + method + ' payment of $' + chargeAmt + '…</div>';

    let orderRef = method.toUpperCase() + '-' + Date.now();
    let clientRef = currentClient;

    if (P?.api?.billing?.charge) {
      const res = await P.api.billing.charge({
        gateway: method, amount: chargeAmt, plan: chargeAmt >= 79 ? 'premium' : 'standard',
        recurring: true, coupon: couponCode || undefined, email: currentClient.email,
        listingId: currentClient.listingId || currentClient.id,
      });
      if (res?.checkoutUrl) {
        form.innerHTML = formHtml;
        bindPlanCards();
        window.location.href = res.checkoutUrl;
        return;
      }
      if (res?.order?.ref) orderRef = res.order.ref;
      if (res?.client) clientRef = res.client;
      P.api.webhooks?.trigger?.('payment', { email: clientRef.email, amount: chargeAmt, ref: orderRef });
    } else {
      await new Promise((r) => setTimeout(r, 1200));
      if (P) {
        P.processPayment({ gateway: method, amount: chargeAmt, plan: chargeAmt >= 79 ? 'premium' : 'standard', recurring: true, coupon: couponCode || undefined, email: currentClient.email, listingId: currentClient.listingId });
      }
      let clients = getClients();
      const idx = clients.findIndex((c) => c.id === currentClient.id);
      clientRef = clients[idx] || currentClient;
      clientRef.isPaid = true;
      clientRef.package = chargeAmt >= 79 ? 'Premium' : 'Standard';
      if (!clientRef.payments) clientRef.payments = [];
      clientRef.payments.push({ date: new Date().toISOString(), amount: chargeAmt, plan: clientRef.package, status: 'success', method, ref: orderRef, coupon: couponCode || null });
      if (idx > -1) clients[idx] = clientRef;
      saveClients(clients);
    }

    setCurrentClient(clientRef);
    currentClient = clientRef;
    P?.portalToast?.('Payment successful — $' + chargeAmt + ' via ' + method);
    form.innerHTML = formHtml;
    bindPlanCards();
    showDashboard(clientRef);
  }

  function initTraining(client) {
    const key = (client.email || client.id || 'demo').toLowerCase();
    const completed = getTrainingCompleted(key);
    const container = document.getElementById('training-modules');
    if (!container) return;
    container.innerHTML = '';

    const markComplete = async (modId) => {
      const P = global.URDFWPlatform;
      if (!completed.includes(modId)) completed.push(modId);
      trainingCache = completed;
      localStorage.setItem('training_' + key, JSON.stringify(completed));
      if (P?.api?.training?.complete) {
        try { await P.api.training.complete(modId); } catch { /* local saved */ }
      }
      initTraining(currentClient);
      updateQuickStats(currentClient);
      renderOverview(currentClient);
      P?.portalToast?.('Module ' + modId + ' complete!');
    };

    trainingModules.forEach((mod, i) => {
      const isDone = completed.includes(mod.id);
      const div = document.createElement('div');
      div.className = 'member-module' + (isDone ? ' is-done' : '');
      div.innerHTML = `
        <span class="member-module-tag">Module ${i + 1}${isDone ? ' · Completed' : ''}</span>
        <h4>${escHtml(mod.title)}</h4>
        <p>${escHtml(mod.content)}</p>
        <div class="member-module-tip ${isDone ? '' : 'hidden'}"><strong>Pro Tip:</strong> ${escHtml(mod.tip)}</div>
        <div class="member-quiz-box hidden"></div>
        <div class="member-module-actions">
          <button type="button" data-mid="${mod.id}" class="member-btn-primary" ${isDone ? 'disabled' : ''}>${isDone ? '✓ Done' : 'Mark Complete'}</button>
          ${!isDone ? '<button type="button" class="member-btn-secondary quiz-btn">Quick Check</button>' : ''}
        </div>`;

      const btn = div.querySelector('button[data-mid]');
      if (!isDone && btn) btn.onclick = () => markComplete(mod.id);

      div.querySelector('.quiz-btn')?.addEventListener('click', () => {
        const box = div.querySelector('.member-quiz-box');
        if (!box || !mod.quiz) return;
        box.classList.toggle('hidden');
        if (box.dataset.built === '1') return;
        box.dataset.built = '1';
        box.innerHTML = `
          <div class="member-quiz-q">${escHtml(mod.quiz.q)}</div>
          <div class="member-quiz-opts">${mod.quiz.opts.map((opt, oi) => `<button type="button" class="member-quiz-opt" data-opt="${oi}">${escHtml(opt)}</button>`).join('')}</div>
          <div class="member-quiz-fb"></div>`;
        box.querySelectorAll('.member-quiz-opt').forEach((ob) => {
          ob.addEventListener('click', () => {
            const pick = Number(ob.dataset.opt);
            const fb = box.querySelector('.member-quiz-fb');
            if (pick === mod.quiz.ans) {
              ob.classList.add('is-right');
              if (fb) { fb.textContent = 'Correct! ' + mod.tip; fb.className = 'member-quiz-fb is-right'; }
              setTimeout(() => markComplete(mod.id), 550);
            } else {
              ob.classList.add('is-wrong');
              if (fb) { fb.textContent = 'Not quite — try another answer!'; fb.className = 'member-quiz-fb is-wrong'; }
            }
          });
        });
      });

      container.appendChild(div);
    });

    const pct = computeTrainingProgress(key);
    const pctEl = document.getElementById('training-pct');
    if (pctEl) pctEl.textContent = pct;
    updateTrainingRing(pct);
  }

  function renderMyListing(client) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    set('l-name', client.name);
    set('l-area', client.area);
    set('l-desc', client.description || client.fullDescription);
    set('l-phone', client.phone);
    set('l-website', client.website);
    set('l-times', client.times);
    set('l-category', client.category || 'Church');
    const kwEl = document.getElementById('l-keywords');
    if (kwEl) kwEl.value = Array.isArray(client.keywords) ? client.keywords.join(', ') : (client.keywords || 'youth, DFW, family');
    renderListingPreview(client);

    const form = document.getElementById('listing-form');
    if (form && form.dataset.livePreviewBound !== '1') {
      form.dataset.livePreviewBound = '1';
      form.addEventListener('input', () => {
        if (!currentClient) return;
        renderListingPreview({
          ...currentClient,
          name: document.getElementById('l-name')?.value || currentClient.name,
          area: document.getElementById('l-area')?.value || currentClient.area,
          description: document.getElementById('l-desc')?.value || '',
          phone: document.getElementById('l-phone')?.value || '',
          website: document.getElementById('l-website')?.value || '',
          times: document.getElementById('l-times')?.value || '',
          keywords: document.getElementById('l-keywords')?.value || '',
        });
      });
    }
  }

  function renderListingPreview(client) {
    const prev = document.getElementById('listing-preview');
    if (!prev) return;
    const img = client.image || 'images/10.jpg';
    const kw = Array.isArray(client.keywords) ? client.keywords : (client.keywords || '').split(',').map((k) => k.trim()).filter(Boolean);
    const checks = [
      { ok: (client.description || '').trim().length >= 40, label: 'Rich description (40+ chars)' },
      { ok: !!(client.phone || '').trim(), label: 'Phone number' },
      { ok: !!(client.website || '').trim(), label: 'Church website' },
      { ok: !!(client.times || '').trim(), label: 'Service times' },
      { ok: kw.length >= 3, label: '3+ DFW keywords' },
    ];
    const seo = Math.min(100, 25 + checks.filter((c) => c.ok).length * 15);
    prev.innerHTML = `
      <img src="${escHtml(img)}" alt="" style="width:100%;height:120px;object-fit:cover;border-radius:10px;margin-bottom:0.75rem">
      <strong>${escHtml(client.name || 'Your Church')}</strong>
      <p style="font-size:0.78rem;color:var(--m-muted);margin-top:0.2rem">${escHtml(client.area || 'DFW')} · SEO Score <strong>${seo}/100</strong></p>
      <div class="member-step-progress-track" style="margin:0.45rem 0 0.6rem"><div class="member-step-progress-fill" style="width:${seo}%"></div></div>
      <p style="font-size:0.78rem;color:var(--m-muted);line-height:1.45">${escHtml((client.description || 'Add a compelling church description so DFW families know what to expect.').substring(0, 140))}</p>
      <ul style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid var(--m-line);font-size:0.72rem;display:flex;flex-direction:column;gap:0.25rem;color:var(--m-muted)">
        ${checks.map((c) => `<li><i class="fa-solid ${c.ok ? 'fa-circle-check text-emerald-500' : 'fa-circle-dot text-slate-300'} mr-1.5" aria-hidden="true"></i>${escHtml(c.label)}</li>`).join('')}
      </ul>`;
  }

  function copyMyListingLink() {
    if (!currentClient) return;
    const base = location.origin;
    const url = currentClient.slug
      ? (base + '/churches/' + encodeURIComponent(currentClient.slug) + '.html')
      : (base + '/directory.html?q=' + encodeURIComponent(currentClient.name || ''));
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(() => global.URDFWPlatform?.portalToast?.('Church listing URL copied to clipboard!'));
    } else {
      global.URDFWPlatform?.portalToast?.(url);
    }
  }

  async function saveMyListing(e) {
    e.preventDefault();
    if (!currentClient) return;

    let clients = getClients();
    const idx = clients.findIndex((c) => c.id === currentClient.id);
    const c = clients[idx] || { ...currentClient };

    c.name = document.getElementById('l-name').value || c.name;
    c.area = document.getElementById('l-area').value || c.area;
    c.description = document.getElementById('l-desc').value;
    c.phone = document.getElementById('l-phone').value;
    c.website = document.getElementById('l-website').value;
    c.times = document.getElementById('l-times').value;
    c.category = document.getElementById('l-category').value;
    const kw = document.getElementById('l-keywords')?.value || '';
    c.keywords = kw.split(',').map((k) => k.trim()).filter(Boolean);

    if (document.getElementById('l-photo')?.files?.length) c.image = 'images/30.jpg';

    const P = global.URDFWPlatform;
    if (P?.api?.listings?.save) {
      await P.api.listings.save(c.id, {
        name: c.name, area: c.area, description: c.description, phone: c.phone,
        website: c.website, times: c.times, category: c.category, keywords: c.keywords,
        email: c.email, image: c.image || 'images/5.jpg', status: 'approved',
      });
      P.api.webhooks?.trigger?.('listing_update', { clientId: c.id, name: c.name });
      try {
        const me = await fetch('/api/auth/me', {
          headers: { Authorization: 'Bearer ' + (localStorage.getItem('urdfw_api_token') || '') },
        }).then((r) => r.json());
        if (me?.client) { c = me.client; }
      } catch { /* keep local */ }
    } else {
      let custom = JSON.parse(localStorage.getItem('urdfw_custom_listings') || '[]');
      const cidx = custom.findIndex((x) => x.name === c.name || x.email === c.email);
      const newListing = { id: Date.now(), name: c.name, area: c.area, description: c.description, email: c.email, image: c.image || 'images/5.jpg', keywords: c.keywords, category: c.category };
      if (cidx > -1) custom[cidx] = { ...custom[cidx], ...newListing };
      else custom.unshift(newListing);
      localStorage.setItem('urdfw_custom_listings', JSON.stringify(custom));
    }

    if (idx > -1) clients[idx] = c;
    else clients.push(c);
    saveClients(clients);
    setCurrentClient(c);
    currentClient = c;

    P?.portalToast?.('Listing saved — live in directory.');
    updateQuickStats(c);
    renderLeads(c);
    renderListingPreview(c);
    renderOverview(c);
  }

  function previewMyListing() {
    if (!currentClient) return;
    const q = currentClient.name ? '?q=' + encodeURIComponent(currentClient.name) : '';
    window.open('directory.html' + q, '_blank', 'noopener');
  }

  function simulatePhotoUpload(input) {
    if (!input.files?.[0]) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = document.querySelector('#listing-preview img');
      if (img) img.src = ev.target.result;
    };
    reader.readAsDataURL(input.files[0]);
  }

  function setLeadsFilter(filter) {
    leadsFilter = filter;
    if (currentClient) renderLeads(currentClient);
  }

  function renderLeads(client) {
    const el = document.getElementById('leads-list');
    if (!el) return;

    const allMyLeads = getMyLeads(client);
    let myLeads = allMyLeads;
    if (leadsFilter !== 'all') myLeads = myLeads.filter((l) => (l.status || 'new') === leadsFilter);
    const q = (leadsSearchQuery || '').trim().toLowerCase();
    if (q) myLeads = myLeads.filter((l) => ((l.name || '') + ' ' + (l.email || '') + ' ' + (l.message || '')).toLowerCase().includes(q));

    const newCount = allMyLeads.filter((l) => (l.status || 'new') === 'new').length;
    const contactedCount = allMyLeads.filter((l) => l.status === 'contacted').length;

    const filters = ['all', 'new', 'contacted', 'closed'];
    const filterLabels = { all: 'All', new: 'New', contacted: 'Contacted', closed: 'Closed' };

    el.innerHTML = `
      <div class="member-leads-bar">
        <div><strong>${allMyLeads.length}</strong> leads <span style="color:var(--m-muted);font-size:0.8rem">(${newCount} new, ${contactedCount} contacted)</span></div>
        <div class="flex flex-wrap items-center gap-2">
          <input id="member-leads-search" type="search" aria-label="Search leads" value="${escHtml(leadsSearchQuery)}" placeholder="Search leads…" class="member-input !w-44 !py-1.5 !text-xs">
          <button type="button" id="member-add-lead-toggle" class="member-btn-secondary !py-1.5 !px-3 !text-xs">+ Log Inquiry</button>
          <button type="button" id="member-export-leads-csv" class="member-btn-secondary !py-1.5 !px-3 !text-xs"><i class="fa-solid fa-download mr-1" aria-hidden="true"></i>CSV</button>
          <div class="member-filters">
            ${filters.map((f) => `<button type="button" class="member-filter ${leadsFilter === f ? 'is-on' : ''}" onclick="setLeadsFilter('${f}')">${filterLabels[f]}</button>`).join('')}
          </div>
        </div>
      </div>
      <form id="member-manual-lead-form" class="hidden member-form-grid mb-4 p-4 rounded-xl border border-slate-200/80 bg-slate-50/70">
        <div><label for="ml-name">Family / Visitor Name</label><input id="ml-name" name="name" required placeholder="e.g. Sarah & David R." class="member-input"></div>
        <div><label for="ml-email">Email</label><input id="ml-email" name="email" type="email" required placeholder="family@example.com" class="member-input"></div>
        <div class="member-form-span2"><label for="ml-msg">Notes / Prayer Request / Interest</label><textarea id="ml-msg" name="message" rows="2" required placeholder="Visited Sunday 11am, interested in youth ministry…" class="member-input"></textarea></div>
        <div class="member-form-span2 flex gap-2"><button type="submit" class="member-btn-primary">Save Inquiry</button><button type="button" id="member-add-lead-cancel" class="member-btn-secondary">Cancel</button></div>
      </form>
      ${myLeads.length ? myLeads.map((l) => {
        const safeId = escHtml(l.id);
        const safeName = escHtml(l.name || 'Visitor');
        const safeEmail = escHtml(l.email || '');
        const safeMsg = escHtml(l.message || '');
        const initial = escHtml((l.name || '?').charAt(0).toUpperCase());
        const status = l.status || 'new';
        const safeStatus = escHtml(status);
        const badgeClass = status === 'contacted' ? 'is-contacted' : 'is-new';
        const dateStr = l.date ? new Date(l.date).toLocaleDateString() : '';
        return `
        <div class="member-lead">
          <div class="member-lead-top">
            <span class="member-lead-avatar">${initial}</span>
            <div>
              <strong>${safeName}</strong>
              <span class="member-lead-badge ${badgeClass}">${safeStatus}</span>
              <div style="font-size:0.75rem;color:#94a3b8">${escHtml(dateStr)} · ${safeEmail}</div>
            </div>
          </div>
          <p class="member-lead-msg">${safeMsg}</p>
          <div class="member-lead-actions">
            ${status !== 'contacted' ? `<button type="button" class="member-btn-primary" onclick="replyToLead('${safeId}')">Mark contacted</button>` : ''}
            <button type="button" class="member-btn-secondary" onclick="viewLeadDetail('${safeId}')">Details</button>
          </div>
        </div>`;
      }).join('') : `<div class="member-empty space-y-3"><p>${q ? 'No leads match "' + escHtml(q) + '".' : 'No inquiries yet for this filter. Share your directory profile or log Sunday visitor cards here.'}</p><div class="flex flex-wrap justify-center gap-2"><button type="button" onclick="copyMyListingLink()" class="member-btn-primary !text-xs">Copy My Directory Link</button><button type="button" onclick="switchMemberTab(15,'events',{userInitiated:true})" class="member-btn-secondary !text-xs">Promote an Event →</button></div></div>`}`;

    el.querySelector('#member-leads-search')?.addEventListener('input', (ev) => {
      leadsSearchQuery = ev.target.value || '';
      renderLeads(client);
      const inp = document.getElementById('member-leads-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    const manForm = el.querySelector('#member-manual-lead-form');
    el.querySelector('#member-add-lead-toggle')?.addEventListener('click', () => manForm?.classList.toggle('hidden'));
    el.querySelector('#member-add-lead-cancel')?.addEventListener('click', () => manForm?.classList.add('hidden'));
    manForm?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(manForm);
      const newLead = {
        id: 'lead-' + Date.now(),
        date: new Date().toISOString(),
        name: String(fd.get('name') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        message: String(fd.get('message') || '').trim(),
        church: client.name || 'Your Church',
        churchEmail: (client.email || '').toLowerCase(),
        status: 'new',
      };
      const leads = JSON.parse(localStorage.getItem('urdfw_leads') || '[]');
      leads.unshift(newLead);
      localStorage.setItem('urdfw_leads', JSON.stringify(leads));
      if (apiLeadsCache) {
        apiLeadsCache.unshift({ id: newLead.id, name: newLead.name, email: newLead.email, message: newLead.message, status: 'new', created_at: newLead.date, church_email: newLead.churchEmail });
      }
      global.URDFWPlatform?.portalToast?.('Visitor inquiry saved to Leads & CRM.');
      renderLeads(client);
      renderOverview(client);
      updateQuickStats(client);
    });
    el.querySelector('#member-export-leads-csv')?.addEventListener('click', () => {
      const rows = getMyLeads(client);
      if (!rows.length) { global.URDFWPlatform?.portalToast?.('No leads to export yet.'); return; }
      const P = global.URDFWPlatform;
      if (P?.exportCSV) P.exportCSV(rows, 'church-leads.csv');
      else {
        const csv = 'Name,Email,Status,Date,Message\n' + rows.map((r) => [r.name, r.email, r.status, r.date, r.message].map((v) => '"' + String(v || '').replace(/"/g, '""') + '"').join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'church-leads.csv';
        a.click();
        URL.revokeObjectURL(a.href);
      }
      P?.portalToast?.('Leads exported as CSV.');
    });
  }

  async function replyToLead(leadId) {
    const token = localStorage.getItem('urdfw_api_token');
    if (token && global.URDFWPlatform?.apiConfig?.mode === 'remote') {
      try {
        await fetch('/api/leads/' + leadId, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ status: 'contacted' }),
        });
      } catch { /* local fallback */ }
    }
    const leads = JSON.parse(localStorage.getItem('urdfw_leads') || '[]');
    const lead = leads.find((l) => l.id === leadId);
    if (lead) {
      lead.status = 'contacted';
      lead.repliedAt = new Date().toISOString();
      localStorage.setItem('urdfw_leads', JSON.stringify(leads));
    }
    global.URDFWPlatform?.portalToast?.('Lead marked contacted.');
    if (currentClient) {
      await loadApiLeads();
      renderLeads(currentClient);
      renderOverview(currentClient);
      updateQuickStats(currentClient);
    }
  }

  function viewLeadDetail(leadId) {
    const client = currentClient;
    const leads = client ? getMyLeads(client) : [];
    const l = leads.find((x) => x.id === leadId) || { name: 'Lead', message: 'No details.', status: 'new' };
    const panel = document.createElement('div');
    panel.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-[200] p-4';
    const safeEmailHref = l.email ? encodeURIComponent(l.email) : '';
    panel.innerHTML = `
      <div class="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl text-sm">
        <h3 class="font-bold text-lg mb-2">${escHtml(l.name || 'Lead')}</h3>
        <p class="text-slate-500">${escHtml(l.email || '')} ${l.phone ? '· ' + escHtml(l.phone) : ''}</p>
        <p class="mt-4 text-slate-700">${escHtml(l.message || '')}</p>
        <p class="mt-3 text-xs"><span class="font-semibold">Status:</span> ${escHtml(l.status || 'new')}</p>
        ${l.email ? `<a href="mailto:${safeEmailHref}" class="inline-block mt-4 px-4 py-2 bg-[#0369a1] text-white rounded-xl">Reply via Email</a>` : ''}
        <button type="button" class="block mt-3 w-full py-2 border rounded-xl" onclick="this.closest('.fixed').remove()">Close</button>
      </div>`;
    document.body.appendChild(panel);
  }

  function logActivity() {
    global.URDFWPlatform?.portalToast?.('Activity logged to timeline.');
  }

  function renderMemberTabPanel(n, tabId) {
    const client = currentClient;
    const P = global.URDFWPlatform;
    if (!client || !P) return;
    const id = tabId || TAB_MAP[n];
    const user = P.getMemberUser?.(client);
    if (id === 'profile') P.renderMemberProfile?.(document.getElementById('member-platform-profile'), user, client);
    if (id === 'messages') P.renderMemberMessages?.(document.getElementById('member-platform-messages'), user);
    if (id === 'media') P.renderMemberMedia?.(document.getElementById('member-platform-media'), client);
    if (id === 'saved') P.renderMemberSaved?.(document.getElementById('member-platform-saved'), user);
    if (id === 'support') P.renderMemberSupport?.(document.getElementById('member-platform-support'), client);
    if (id === 'notifications') P.renderMemberNotifications?.(document.getElementById('member-platform-notifications'), user);
    if (id === 'reviews') P.renderMemberReviews?.(document.getElementById('member-platform-reviews'), client);
    if (id === 'claims') P.renderMemberClaims?.(document.getElementById('member-platform-claims'), client);
    if (id === 'analytics') P.renderMemberAnalytics?.(document.getElementById('member-platform-analytics'), client);
    if (id === 'dns') P.renderMemberDns?.(document.getElementById('member-platform-dns'));
    if (id === 'events') P.renderMemberEvents?.(document.getElementById('member-platform-events'), client);
    if (id === 'locations') P.renderMemberLocations?.(document.getElementById('member-platform-locations'), client);
    if (id === 'landing') P.renderMemberCustomLanding?.(document.getElementById('member-platform-landing'), client);
    if (id === 'ai-studio') P.renderMemberAiStudio?.(document.getElementById('member-platform-ai-studio'), client);
  }

  function switchMemberTab(n, tabId, opts) {
    opts = opts || {};
    const pane = document.getElementById('member-tab-' + n);
    if (!pane) return;

    document.querySelectorAll('.member-pane').forEach((el) => {
      const idx = parseInt(el.id.replace('member-tab-', ''), 10);
      el.classList.toggle('hidden', idx !== n);
    });

    const id = tabId || TAB_MAP[n];
    const sidebar = document.getElementById('member-sidebar-nav');
    if (sidebar && id) {
      let activeMain = null;
      sidebar.querySelectorAll('[data-member-tab]').forEach((b) => {
        const isCurrent = b.dataset.memberTab === id;
        b.classList.toggle('active', isCurrent);
        if (isCurrent) {
          b.setAttribute('aria-current', 'page');
          if (!b.closest('#member-recent-group')) activeMain = b;
        } else {
          b.removeAttribute('aria-current');
        }
      });
      if (activeMain && typeof activeMain.scrollIntoView === 'function') {
        activeMain.scrollIntoView({ block: 'nearest' });
      }
      // Track recent tabs in sidebar
      if (MEMBER_TAB_LABELS[id]) {
        let rec = [];
        try { rec = JSON.parse(localStorage.getItem('urdfw_member_recent_tabs') || '[]'); } catch { rec = []; }
        rec = [id, ...rec.filter((t) => t !== id && MEMBER_TAB_LABELS[t])].slice(0, 3);
        localStorage.setItem('urdfw_member_recent_tabs', JSON.stringify(rec));
        const rGrp = document.getElementById('member-recent-group');
        const rHost = document.getElementById('member-recent-tabs');
        if (rGrp && rHost) {
          if (rec.length >= 2) {
            rGrp.classList.remove('hidden');
            rHost.innerHTML = rec.map((tid) => {
              const ico = sidebar.querySelector(`.member-nav-group:not(#member-recent-group) [data-member-tab="${tid}"] i`)?.className || 'fa-solid fa-clock-rotate-left';
              return `<button type="button" class="member-drawer-link !py-1.5 !text-[0.78rem]${tid === id ? ' active' : ''}" data-member-tab="${tid}" title="${escHtml(MEMBER_TAB_LABELS[tid])}"><i class="${escHtml(ico)}" aria-hidden="true"></i><span class="member-hide-collapsed truncate">${escHtml(MEMBER_TAB_LABELS[tid])}</span></button>`;
            }).join('');
          } else {
            rGrp.classList.add('hidden');
          }
        }
      }
    }

    const crumb = document.getElementById('member-breadcrumb-current');
    if (crumb && id) crumb.textContent = MEMBER_TAB_LABELS[id] || id;

    if (id && !opts.fromHash && location.hash !== '#' + id) {
      try { history.replaceState(null, '', '#' + id); } catch { /* ignore */ }
    }

    document.getElementById('dashboard-main')?.classList.remove('drawer-open');

    const metrics = document.getElementById('member-quick-stats');
    if (metrics) metrics.style.display = n === 0 ? '' : 'none';

    renderMemberTabPanel(n, id);
    if (id === 'billing' && currentClient) renderBilling(currentClient);
    if (id === 'leads' && currentClient) {
      loadApiLeads().then(() => {
        if (currentClient) {
          renderLeads(currentClient);
          updateMemberSidebarBadges(currentClient);
        }
      });
    }
    if (opts.userInitiated && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  global.switchMemberTab = switchMemberTab;

  function refreshDashboard() {
    if (!currentClient) return;
    const clients = getClients();
    const fresh = clients.find((c) => c.id === currentClient.id) || currentClient;
    setCurrentClient(fresh);
    showDashboard(fresh);
    global.URDFWPlatform?.portalToast?.('Dashboard refreshed.');
  }

  function toggleMemberSidebar() {
    document.getElementById('dashboard-main')?.classList.toggle('drawer-open');
  }

  let memberPortalBooted = false;

  function bootMemberPortal() {
    if (memberPortalBooted) return;
    memberPortalBooted = true;

    const P = global.URDFWPlatform;
    if (P?.initMemberPortalLogin) P.initMemberPortalLogin({});
    if (P?.renderApiStatusPanel) P.renderApiStatusPanel('member-api-status');

    const existing = getCurrentClient();
    if (existing) {
      const clients = getClients();
      showDashboard(clients.find((c) => c.id === existing.id) || existing);
    }
    if (global.loadSavedChurches) global.loadSavedChurches();
  }

  async function handleBillingReturn() {
    const params = new URLSearchParams(location.search);
    if (params.get('billing') === 'success' && currentClient) {
      const P = global.URDFWPlatform;
      try {
        const me = await fetch('/api/auth/me', {
          headers: { Authorization: 'Bearer ' + (localStorage.getItem('urdfw_api_token') || '') },
        }).then((r) => r.json());
        if (me?.client) {
          setCurrentClient(me.client);
          showDashboard(me.client);
          P?.portalToast?.('Subscription active — thank you!');
        }
      } catch { /* ignore */ }
      history.replaceState({}, '', 'member-dashboard.html');
    }
  }

  function handlePendingPlan() {
    const plan = sessionStorage.getItem('urdfw_pending_plan');
    if (!plan || plan === 'Free') return;
    const planSel = document.getElementById('payment-plan');
    const cards = document.querySelectorAll('.member-plan');
    const val = plan === 'Premium' ? '79' : '29';
    if (planSel) planSel.value = val;
    cards.forEach((card) => card.classList.toggle('is-selected', card.dataset.plan === val));
    const coupon = sessionStorage.getItem('urdfw_pending_coupon');
    const couponInput = document.getElementById('payment-coupon');
    if (coupon && couponInput) couponInput.value = coupon;
    updatePaymentAmount();
    switchMemberTab(1, 'billing');
    sessionStorage.removeItem('urdfw_pending_plan');
    sessionStorage.removeItem('urdfw_pending_coupon');
  }

  function bindMemberLoginShortcuts() {
    const demoBtn = document.getElementById('member-demo-fill');
    if (demoBtn && demoBtn.dataset.bound !== '1') {
      demoBtn.dataset.bound = '1';
      demoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const em = document.getElementById('client-email');
        const pw = document.getElementById('client-pass');
        if (em) em.value = 'hello@thegrovearlington.org';
        if (pw) pw.value = 'demo1234';
        global.URDFWPlatform?.portalToast?.('Demo credentials filled — click Open dashboard to sign in.');
        document.querySelector('#client-login-form button[type="submit"]')?.focus();
      });
    }

    const forgotBtn = document.getElementById('member-forgot-pass');
    if (forgotBtn && forgotBtn.dataset.bound !== '1') {
      forgotBtn.dataset.bound = '1';
      forgotBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        const email = document.getElementById('client-email')?.value?.trim();
        if (!email) { global.URDFWPlatform?.portalToast?.('Enter your email address first.'); return; }
        try {
          const res = await global.URDFWPlatform?.api?.auth?.forgotPassword?.(email);
          global.URDFWPlatform?.portalToast?.(res?.message || 'If that account exists, a reset email was sent.');
        } catch (err) {
          global.URDFWPlatform?.portalToast?.(err?.message || 'Could not send reset email.');
        }
      });
    }
  }

  function applyHashTab() {
    if (!currentClient) return;
    const raw = (location.hash || '').replace(/^#/, '').trim();
    if (!raw) return;
    if (raw === 'billing' && sessionStorage.getItem('urdfw_pending_plan')) {
      handlePendingPlan();
      return;
    }
    const idx = MEMBER_TAB_INDEX[raw];
    if (typeof idx === 'number') {
      switchMemberTab(idx, raw, { fromHash: true });
    }
  }

  global.addEventListener('DOMContentLoaded', () => {
    bindMemberLoginShortcuts();
    bindMemberSidebarNav();
    bootMemberPortal();
    setTimeout(() => {
      handleBillingReturn();
      applyHashTab();
    }, 350);

    global.addEventListener('urdfw:ready', () => {
      global.URDFWPlatform?.renderApiStatusPanel?.('member-api-status');
      if (currentClient) updateMemberSidebarBadges(currentClient);
    });
    global.addEventListener('hashchange', applyHashTab);

    // Member Light/Dark theme toggle
    const mThemeBtn = document.getElementById('member-theme-toggle');
    if (localStorage.getItem('urdfw_member_theme') === 'dark') document.body.classList.add('member-dark');
    const syncMemberTheme = () => {
      if (!mThemeBtn) return;
      const dark = document.body.classList.contains('member-dark');
      mThemeBtn.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
      mThemeBtn.innerHTML = dark ? '<i class="fa-solid fa-sun text-amber-400" aria-hidden="true"></i>' : '<i class="fa-solid fa-moon" aria-hidden="true"></i>';
    };
    syncMemberTheme();
    mThemeBtn?.addEventListener('click', () => {
      document.body.classList.toggle('member-dark');
      localStorage.setItem('urdfw_member_theme', document.body.classList.contains('member-dark') ? 'dark' : 'light');
      syncMemberTheme();
      if (currentClient) renderOverview(currentClient);
    });

    // Global "/", Ctrl+K focuses sidebar quick-jump filter; "[" toggles rail collapse; Esc closes drawer
    document.addEventListener('keydown', (e) => {
      const dash = document.getElementById('dashboard-main');
      if (!dash || dash.classList.contains('hidden')) return;
      const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const inField = !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');
      if (isCmdK || (!inField && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        if (dash.classList.contains('is-collapsed')) {
          dash.classList.remove('is-collapsed');
          localStorage.setItem('urdfw_member_collapsed', '0');
        }
        const inp = document.getElementById('member-sidebar-filter');
        if (inp) { inp.focus(); inp.select(); }
      } else if (!inField && e.key === '[' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        document.getElementById('member-collapse-btn')?.click();
      } else if (!inField && e.key === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        document.getElementById('member-theme-toggle')?.click();
      } else if (!inField && e.key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        refreshDashboard();
      } else if (!inField && e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        document.getElementById('member-shortcuts-modal')?.classList.toggle('hidden');
      } else if (e.key === 'Escape') {
        dash.classList.remove('drawer-open');
        document.getElementById('member-shortcuts-modal')?.classList.add('hidden');
      }
    });

    const mShortModal = document.getElementById('member-shortcuts-modal');
    document.getElementById('member-shortcuts-btn')?.addEventListener('click', () => mShortModal?.classList.toggle('hidden'));
    document.getElementById('member-shortcuts-close')?.addEventListener('click', () => mShortModal?.classList.add('hidden'));
    mShortModal?.addEventListener('click', (ev) => { if (ev.target === mShortModal) mShortModal.classList.add('hidden'); });
    document.getElementById('member-sidebar-toggle')?.addEventListener('click', toggleMemberSidebar);
    document.getElementById('member-drawer-backdrop')?.addEventListener('click', () => {
      document.getElementById('dashboard-main')?.classList.remove('drawer-open');
    });
    document.getElementById('member-drawer-close')?.addEventListener('click', () => {
      document.getElementById('dashboard-main')?.classList.remove('drawer-open');
    });
  });

  global.getRelevantLeadsCount = getRelevantLeadsCount;
  global.computeTrainingProgress = computeTrainingProgress;
  global.handleClientLogin = handleClientLogin;
  global.logoutClient = logoutClient;
  global.refreshDashboard = refreshDashboard;
  global.processPayment = processPayment;
  global.updatePaymentAmount = updatePaymentAmount;
  global.saveMyListing = saveMyListing;
  global.previewMyListing = previewMyListing;
  global.copyMyListingLink = copyMyListingLink;
  async function openBillingPortal() {
    const P = global.URDFWPlatform;
    try {
      const res = await fetch('/api/billing/portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + (localStorage.getItem('urdfw_api_token') || ''),
        },
      }).then((r) => r.json());
      if (res?.url) window.location.href = res.url;
      else P?.portalToast?.(res.error || 'Billing portal unavailable — subscribe first or add Stripe keys.');
    } catch {
      P?.portalToast?.('Could not open billing portal.');
    }
  }

  async function optimizeMyListingWithAI() {
    const P = global.URDFWPlatform;
    const btn = document.getElementById('ai-optimize-btn');
    const out = document.getElementById('ai-optimize-result');
    const token = localStorage.getItem('urdfw_api_token');
    if (!token) {
      P?.portalToast?.('Sign in to use the AI Listing Optimizer.');
      return;
    }
    const payload = {
      name: document.getElementById('l-name')?.value?.trim() || currentClient?.name || '',
      area: document.getElementById('l-area')?.value?.trim() || currentClient?.area || '',
      description: document.getElementById('l-desc')?.value?.trim() || '',
      phone: document.getElementById('l-phone')?.value?.trim() || '',
      website: document.getElementById('l-website')?.value?.trim() || '',
      times: document.getElementById('l-times')?.value?.trim() || '',
      category: document.getElementById('l-category')?.value?.trim() || 'Church',
    };
    const origHtml = btn?.innerHTML;
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Optimizing…'; }
    if (out) { out.classList.remove('hidden'); out.textContent = 'Analyzing your church profile with AI…'; }

    try {
      const res = await fetch('/api/listings/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 403 && data?.code === 'PLAN_UPGRADE_REQUIRED') {
        if (out) {
          out.innerHTML = '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-2"><span><strong><i class="fa-solid fa-crown text-amber-600 mr-1"></i>Premium Feature:</strong> ' + escHtml(data.error) + '</span><button type="button" onclick="switchMemberTab(1,\'billing\')" class="px-3 py-1.5 bg-[#0369a1] text-white rounded-xl font-semibold">Upgrade to Premium ($79/mo)</button></div>';
        }
        return;
      }
      if (!res.ok || !data.ok) throw new Error(data.error || 'Optimization failed');

      if (out) {
        out.textContent = '';
        const card = document.createElement('div');
        card.className = 'bg-sky-50 border border-sky-200 rounded-2xl p-4 text-xs space-y-2';

        const hdr = document.createElement('div');
        hdr.className = 'flex items-center justify-between gap-2';
        const title = document.createElement('strong');
        title.className = 'text-sky-900';
        title.textContent = `Upper Room DFW AI Score: ${data.completenessScore}/100`;
        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'px-3 py-1 bg-sky-700 text-white rounded-xl text-xs font-semibold';
        applyBtn.textContent = 'Apply Suggestion';
        applyBtn.addEventListener('click', () => {
          const descEl = document.getElementById('l-desc');
          const kwEl = document.getElementById('l-keywords');
          if (descEl && data.optimizedDescription) descEl.value = data.optimizedDescription;
          if (kwEl && Array.isArray(data.suggestedTags) && data.suggestedTags.length) {
            kwEl.value = data.suggestedTags.join(', ');
          }
          P?.portalToast?.('Applied AI suggestion — click Save listing to publish.');
        });
        hdr.append(title, applyBtn);

        const descP = document.createElement('p');
        descP.className = 'text-slate-700';
        descP.textContent = data.optimizedDescription || '';

        const tagsDiv = document.createElement('div');
        tagsDiv.className = 'text-slate-500';
        tagsDiv.textContent = 'Suggested tags: ' + (data.suggestedTags || []).join(', ');

        card.append(hdr, descP, tagsDiv);
        if (Array.isArray(data.recommendations) && data.recommendations.length) {
          const tips = document.createElement('div');
          tips.className = 'text-slate-600';
          tips.textContent = 'Tips: ' + data.recommendations.join(' · ');
          card.appendChild(tips);
        }
        out.appendChild(card);
      }
    } catch (err) {
      if (out) out.textContent = err.message || 'Could not optimize listing.';
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
  }

  global.simulatePhotoUpload = simulatePhotoUpload;
  global.optimizeMyListingWithAI = optimizeMyListingWithAI;
  global.openBillingPortal = openBillingPortal;
  global.setLeadsFilter = setLeadsFilter;
  global.replyToLead = replyToLead;
  global.viewLeadDetail = viewLeadDetail;
  global.logActivity = logActivity;
  global.toggleMemberSidebar = toggleMemberSidebar;

  global.URDFW = global.URDFW || {};
  global.URDFW.loginAsDemo = () => {
    const em = document.getElementById('client-email');
    const pw = document.getElementById('client-pass');
    if (em) em.value = 'hello@thegrovearlington.org';
    if (pw) pw.value = 'demo1234';
    document.getElementById('client-login-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
})(window);