/**
 * Portal UI — admin & member login shells, sidebar navigation, API status
 */
(function (global) {
  const P = global.URDFWPlatform;
  if (!P) return;

  P.portalToast = function (msg) {
    const el = document.createElement('div');
    el.className = 'portal-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  };

  P.initAdminPortal = function (opts) {
    opts = opts || {};
    const loginEl = document.getElementById('login-screen');
    const appEl = document.getElementById('admin-app');
    const rootId = opts.rootId || 'admin-platform-root';
    if (!loginEl) return;
    if (loginEl.dataset.portalBound === '1') return;
    loginEl.dataset.portalBound = '1';

    const form = loginEl.querySelector('#admin-login-form');
    const emailInput = loginEl.querySelector('#admin-email');
    const passInput = loginEl.querySelector('#admin-pass');
    const toggleBtn = loginEl.querySelector('#admin-toggle-pass');
    const forgotBtn = loginEl.querySelector('#admin-forgot-pass');
    const rememberEl = loginEl.querySelector('#admin-remember');
    const errEl = loginEl.querySelector('#admin-login-error');

    const showLoginError = (msg) => {
      if (!errEl) return;
      errEl.classList.remove('hidden');
      errEl.textContent = '';
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-circle-exclamation mr-1';
      errEl.appendChild(icon);
      errEl.appendChild(document.createTextNode(' ' + (msg || 'Invalid email or password.')));
    };
    const clearLoginError = () => errEl?.classList.add('hidden');

    if (toggleBtn && passInput) {
      toggleBtn.onclick = () => {
        passInput.type = passInput.type === 'password' ? 'text' : 'password';
        toggleBtn.querySelector('i')?.classList.toggle('fa-eye');
        toggleBtn.querySelector('i')?.classList.toggle('fa-eye-slash');
      };
    }

    if (forgotBtn) {
      forgotBtn.onclick = async (e) => {
        e.preventDefault();
        const email = prompt('Enter admin email for reset link:', emailInput?.value || '');
        if (!email) return;
        try {
          const res = await P.api.auth.forgotPassword(email);
          P.portalToast(res.message || 'If that account exists, a reset email was sent.');
        } catch (err) {
          P.portalToast(err.message || 'Reset request failed.');
        }
      };
    }

    const enterDashboard = () => {
      loginEl.classList.add('hidden');
      if (appEl) appEl.classList.remove('hidden');
      P.renderAdminShell(rootId);
      if (opts.onLogin) opts.onLogin();
      P.syncPlatformFromApi?.({ background: true });
    };

    const doLogin = async () => {
      clearLoginError();
      const pass = passInput?.value || '';
      const email = (emailInput?.value || '').trim();
      if (!email || !pass) {
        showLoginError('Email and password are required.');
        return;
      }
      const btn = form?.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Signing in…'; }

      let res;
      try {
        res = await P.api.auth.loginAdmin(pass, email);
      } catch (err) {
        res = { ok: false, error: err.message || 'Login failed' };
      }
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Enter Admin Dashboard'; }

      if (!res?.ok) {
        showLoginError(res?.error || 'Invalid email or password.');
        return;
      }

      if (res.token) {
        P.storeApiToken?.(res.token);
        const remember = rememberEl ? !!rememberEl.checked : true;
        if (remember) localStorage.setItem('urdfw_admin_persist', '1');
        else localStorage.removeItem('urdfw_admin_persist');
        sessionStorage.setItem('urdfw_admin_active', '1');
      }

      enterDashboard();
    };

    if (form) {
      form.onsubmit = (e) => { e.preventDefault(); doLogin(); };
    }

    /* Session restore: "remember me" persists across browser restarts; otherwise only same tab-session */
    const token = localStorage.getItem('urdfw_api_token');
    if (token) {
      const persist = localStorage.getItem('urdfw_admin_persist') === '1';
      const active = sessionStorage.getItem('urdfw_admin_active') === '1';
      if (!persist && !active) {
        localStorage.removeItem('urdfw_api_token');
        P.storeApiToken?.(null);
      } else {
        sessionStorage.setItem('urdfw_admin_active', '1');
      }
    }

    if (P.api?.auth?.isAdmin?.() && localStorage.getItem('urdfw_api_token')) {
      enterDashboard();
    }
  };

  P.bindAdminTabNavigation = function () {
    if (document.documentElement.dataset.adminTabNavBound === '1') return;
    document.documentElement.dataset.adminTabNavBound = '1';

    /* Event delegation — survives re-renders and covers sidebar + mobile strip */
    document.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-admin-tab]');
      if (!btn) return;
      /* Only handle nav controls inside the admin app (or mobile strip) */
      const inAdmin = btn.closest('#admin-app, #admin-mobile-tabs, #admin-sidebar');
      if (!inAdmin && !btn.classList.contains('admin-mobile-tab')) return;
      e.preventDefault();
      const tab = btn.dataset.adminTab;
      if (!tab) return;
      if (typeof P.showAdminTab === 'function') {
        P.showAdminTab(tab);
      } else {
        console.error('[URDFW] showAdminTab not loaded');
      }
      /* Close mobile sidebar drawer if open */
      document.getElementById('admin-sidebar')?.classList.remove('mobile-open');
    });

    /* Mobile: open sidebar drawer */
    document.getElementById('admin-nav-toggle')?.addEventListener('click', () => {
      document.getElementById('admin-sidebar')?.classList.toggle('mobile-open');
    });
  };

  P.renderAdminShell = function (rootId) {
    const app = document.getElementById('admin-app');
    const root = document.getElementById(rootId);
    if (!app || !root) return;

    P.bindAdminTabNavigation();
    P.initAdminDashboard(rootId);
    P.renderAdminQuickStats();
    P.renderApiStatusPanel('admin-api-status');
  };

  P.renderAdminQuickStats = async function () {
    const el = document.getElementById('admin-quick-stats');
    if (!el) return;

    let stats = null;
    if (P.apiConfig.mode === 'remote' && localStorage.getItem('urdfw_api_token')) {
      try { stats = await P.api.admin.stats(); } catch { /* fallback */ }
    }

    const clients = stats ? stats.clients : P.get('clients', []).length;
    const orders = stats ? stats.orders : P.get('orders', []).length;
    const subs = stats ? stats.subscribers : P.get('subscribers', []).length;
    const tickets = stats ? stats.tickets : P.get('support_tickets', []).filter((t) => t.status === 'open').length;
    const mrr = stats ? stats.revenue : (() => {
      let n = 0;
      P.get('clients', []).forEach((c) => { if (c.isPaid) n += c.package === 'Premium' ? 79 : 29; });
      return n;
    })();

    el.innerHTML = `
      <button type="button" data-admin-tab="users" class="portal-stat portal-stat-btn"><div class="portal-stat-label">Clients <span aria-hidden="true">→</span></div><div class="portal-stat-value">${clients}</div></button>
      <button type="button" data-admin-tab="billing" class="portal-stat portal-stat-btn"><div class="portal-stat-label">Revenue <span aria-hidden="true">→</span></div><div class="portal-stat-value">${mrr}</div></button>
      <button type="button" data-admin-tab="billing" class="portal-stat portal-stat-btn"><div class="portal-stat-label">Orders <span aria-hidden="true">→</span></div><div class="portal-stat-value">${orders}</div></button>
      <button type="button" data-admin-tab="email" class="portal-stat portal-stat-btn"><div class="portal-stat-label">Subscribers <span aria-hidden="true">→</span></div><div class="portal-stat-value">${subs}</div></button>
      <button type="button" data-admin-tab="support" class="portal-stat portal-stat-btn"><div class="portal-stat-label">Open Tickets <span aria-hidden="true">→</span></div><div class="portal-stat-value">${tickets}</div></button>`;
  };

  P.renderApiStatusPanel = function (containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const st = P.api.getStatus();
    el.textContent = '';
    const badge = document.createElement('span');
    badge.className = 'portal-api-status' + (st.connected ? '' : ' offline');
    const dot = document.createElement('i');
    dot.className = 'fa-solid fa-circle text-[8px]';
    badge.appendChild(dot);
    const suffix = st.mode === 'remote'
      ? (st.endpoints.base ? ' → ' + st.endpoints.base : ' (live server)')
      : ' (localStorage)';
    badge.appendChild(document.createTextNode(' API: ' + st.mode + suffix));
    el.appendChild(badge);
  };

  P.initMemberPortalLogin = function (opts) {
    opts = opts || {};
    const gate = document.getElementById('login-gate');
    if (!gate) return;

    const form = gate.querySelector('#client-login-form');
    const forgotBtn = gate.querySelector('#member-forgot-pass');

    forgotBtn?.addEventListener('click', async (e) => {
      e.preventDefault();
      const email = gate.querySelector('#client-email')?.value?.trim();
      if (!email) { P.portalToast?.('Enter your email first.'); return; }
      const res = await P.api.auth.forgotPassword(email);
      P.portalToast(res.message || 'Check your inbox.');
    });

    gate.querySelector('#member-demo-fill')?.addEventListener('click', (e) => {
      e.preventDefault();
      const em = gate.querySelector('#client-email');
      const pw = gate.querySelector('#client-pass');
      if (em) em.value = 'hello@thegrovearlington.org';
      if (pw) pw.value = 'demo1234';
    });

    if (opts.onReady) opts.onReady();
  };

  P.adminLogout = function () {
    P.api?.auth?.logoutAdmin?.();
    try {
      localStorage.removeItem('urdfw_api_token');
      localStorage.removeItem('urdfw_admin_persist');
      sessionStorage.removeItem('urdfw_admin_active');
    } catch { /* ignore */ }
    document.getElementById('admin-app')?.classList.add('hidden');
    document.getElementById('login-screen')?.classList.remove('hidden');
    const pass = document.getElementById('admin-pass');
    if (pass) pass.value = '';
    const err = document.getElementById('admin-login-error');
    if (err) err.classList.add('hidden');
  };
})(window);