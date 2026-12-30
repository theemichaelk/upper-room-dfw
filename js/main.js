// Upper Room DFW - Shared JS for multi-file static site
// Handles global nav, saved churches (localStorage), toasts, and common utilities

window.URDFW = window.URDFW || {};

let savedChurches = new Set();

function loadSavedChurches() {
  const saved = localStorage.getItem('urdfw_saved');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) savedChurches = new Set(parsed);
    } catch { /* ignore malformed storage */ }
  }
  updateSavedCount();
}

function saveSavedChurches() {
  localStorage.setItem('urdfw_saved', JSON.stringify(Array.from(savedChurches)));
  updateSavedCount();
}

function updateSavedCount() {
  const countEl = document.getElementById('saved-count');
  if (countEl) {
    countEl.textContent = savedChurches.size;
  }
}

function toggleSaveChurch(id, event) {
  if (event) event.stopImmediatePropagation();
  
  if (savedChurches.has(id)) {
    savedChurches.delete(id);
  } else {
    savedChurches.add(id);
  }
  saveSavedChurches();
  
  // Update any visible bookmark icons on the page
  document.querySelectorAll(`[data-church-id="${id}"]`).forEach(el => {
    const isSaved = savedChurches.has(id);
    el.classList.toggle('text-amber-600', isSaved);
    el.classList.toggle('bg-amber-50', isSaved);
    el.classList.toggle('text-slate-500', !isSaved);
    el.classList.toggle('hover:bg-slate-100', !isSaved);
    const icon = el.querySelector('i');
    if (icon) icon.classList.toggle('fa-bookmark', true);
  });
}

function showSavedChurches() {
  // Navigate to directory page with saved filter
  if (window.location.pathname.includes('directory.html')) {
    // Already on directory - trigger filter
    if (typeof window.filterToSaved === 'function') {
      window.filterToSaved();
    }
  } else {
    window.location.href = 'directory.html?saved=true';
  }
}

function showToast(message, duration = 3800) {
  const toast = document.createElement('div');
  toast.className = `fixed bottom-5 right-5 bg-slate-900 text-white px-5 py-3 rounded-2xl text-sm shadow-2xl flex items-center gap-x-2 z-[200]`;
  const span = document.createElement('span');
  span.textContent = String(message == null ? '' : message);
  toast.appendChild(span);
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.style.transition = 'all 0.3s ease';
    toast.style.opacity = '0';
    setTimeout(() => toast.parentNode && toast.parentNode.removeChild(toast), 300);
  }, duration);
}

function fakeAction(title, detail, opts) {
  opts = opts || {};
  const titleStr = String(title || '');
  const detailStr = String(detail || '');

  // Upgrade legacy Directions calls into live Google Maps links
  if (opts.maps || /^directions\b/i.test(titleStr)) {
    const cleanAddr = detailStr
      .replace(/\s*[—–.-]?\s*Google Maps would open(?: here)? in (?:a )?production(?: site)?\.?/gi, '')
      .trim();
    const query = cleanAddr || titleStr.replace(/^directions\s+to\s+/i, '').trim();
    if (query) {
      window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query), '_blank', 'noopener,noreferrer');
      return;
    }
  }
  if (opts.mailto && opts.email) {
    window.location.href = 'mailto:' + encodeURIComponent(opts.email) + '?subject=' + encodeURIComponent(titleStr);
    return;
  }
  if (opts.tel && opts.phone) {
    window.location.href = 'tel:' + opts.phone.replace(/\D/g, '');
    return;
  }
  // Upgrade legacy Contact Church calls to open the page's email link or lead contact modal
  if (/^contact\b/i.test(titleStr)) {
    const mailLink = document.querySelector('a[href^="mailto:"]');
    const churchEmail = opts.email || (mailLink ? mailLink.getAttribute('href').replace(/^mailto:/i, '').split('?')[0] : '');
    if (churchEmail) {
      window.location.href = 'mailto:' + encodeURIComponent(churchEmail) + '?subject=' + encodeURIComponent('Inquiry via Upper Room DFW — ' + titleStr);
      return;
    }
  }

  const modal = document.createElement('div');
  modal.className = 'fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-6';
  const card = document.createElement('div');
  card.className = 'bg-white max-w-sm w-full rounded-3xl p-7 shadow';
  const heading = document.createElement('div');
  heading.className = 'text-xl font-semibold mb-2';
  heading.textContent = titleStr;
  const body = document.createElement('p');
  body.className = 'text-sm text-slate-600';
  body.textContent = detailStr;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mt-6 w-full py-3 bg-indigo-900 text-white text-sm font-semibold rounded-2xl';
  closeBtn.textContent = 'Got it';
  closeBtn.addEventListener('click', () => modal.remove());
  card.append(heading, body, closeBtn);
  modal.appendChild(card);
  document.body.appendChild(modal);
}

async function subscribeNewsletter(e) {
  e.preventDefault();
  const input = document.getElementById('newsletter-email');
  if (!input) return;
  const email = input.value.trim();
  if (!email) return;

  const form = e.target;
  const originalText = form.innerHTML;
  form.innerHTML = `<span class="font-semibold">Subscribing…</span>`;

  try {
    if (window.URDFW?.subscribeEmail) {
      await window.URDFW.subscribeEmail(email);
    } else if (window.URDFWPlatform?.api?.integrations?.subscribe) {
      await window.URDFWPlatform.api.integrations.subscribe(email);
    }
    form.innerHTML = `<span class="font-semibold">Thank you! You're subscribed.</span>`;
    setTimeout(() => {
      showToast(`Welcome! We'll send the next DFW faith digest to ${email}.`);
      input.value = '';
      form.innerHTML = originalText;
    }, 1400);
  } catch (err) {
    form.innerHTML = originalText;
    showToast(err.message || 'Subscription failed. Please try again.');
  }
}

// Login dropdown: click to choose Member vs Admin (hover-only was broken on click/touch)
function initLoginDropdowns() {
  const closeAll = () => {
    document.querySelectorAll('.login-dropdown.login-open').forEach((wrapper) => {
      wrapper.classList.remove('login-open');
      const trigger = wrapper.querySelector(':scope > a, :scope > button.login-dropdown-btn');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  };

  document.querySelectorAll('.relative.group').forEach((wrapper) => {
    const trigger = wrapper.querySelector(':scope > a, :scope > button.login-dropdown-btn');
    const menu = wrapper.querySelector(':scope > .absolute');
    if (!trigger || !menu) return;
    if (!/login/i.test(trigger.textContent)) return;
    const menuLinks = menu.querySelectorAll('a[href]');
    if (menuLinks.length < 2) return;

    wrapper.classList.add('login-dropdown');
    const loginHref =
      (trigger.tagName === 'A' && trigger.getAttribute('href') && trigger.getAttribute('href') !== '#')
        ? trigger.getAttribute('href')
        : 'member-dashboard.html';
    if (trigger.tagName === 'A') {
      trigger.dataset.loginHref = loginHref;
      trigger.setAttribute('href', '#');
    }
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = !wrapper.classList.contains('login-open');
      closeAll();
      if (willOpen) {
        wrapper.classList.add('login-open');
        trigger.setAttribute('aria-expanded', 'true');
      } else if (loginHref && loginHref !== '#') {
        window.location.href = loginHref;
      }
    });

    menuLinks.forEach((link) => {
      link.addEventListener('click', () => closeAll());
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.login-dropdown')) closeAll();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });
}

// Global mobile menu (works on all pages)
function initMobileMenu() {
  const hamburger = document.getElementById('mobile-hamburger');
  const mobileMenu = document.getElementById('mobile-menu');
  
  if (hamburger && mobileMenu) {
    hamburger.addEventListener('click', () => {
      mobileMenu.classList.toggle('hidden');
    });
  }
}

// Keyboard shortcut "/" to focus search if present
function initKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName === 'BODY') {
      const search = document.getElementById('search-input');
      if (search) {
        e.preventDefault();
        search.focus();
        search.select();
      }
    }
  });
}

async function upgradeSimilarChurches() {
  const container = document.getElementById('similar-churches');
  if (!container) return;
  const match = (window.location.pathname || '').match(/\/churches\/([^/]+)\.html$/i);
  if (!match || match[1].toLowerCase() === 'index') return;
  try {
    const res = await fetch('/api/listings/' + encodeURIComponent(match[1]) + '/similar?topK=3');
    if (!res.ok) return;
    const data = await res.json();
    if (!data?.ok || !Array.isArray(data.results) || !data.results.length) return;
    container.textContent = '';
    data.results.forEach((s) => {
      const a = document.createElement('a');
      a.href = encodeURIComponent(s.slug) + '.html';
      a.className = 'block bg-white border hover:border-indigo-200 rounded-2xl p-4 text-sm transition';
      const title = document.createElement('div');
      title.className = 'font-semibold';
      title.textContent = s.name || '';
      const meta = document.createElement('div');
      meta.className = 'text-emerald-700 text-xs';
      meta.textContent = [s.area, s.denomination || s.category].filter(Boolean).join(' • ');
      const desc = document.createElement('div');
      desc.className = 'text-slate-500 text-xs mt-1 line-clamp-2';
      desc.textContent = s.description || '';
      a.append(title, meta, desc);
      container.appendChild(a);
    });
  } catch { /* keep static fallback */ }
}

function initGlobal() {
  loadSavedChurches();
  initLoginDropdowns();
  initMobileMenu();
  initKeyboardShortcuts();
  upgradeSimilarChurches();
  
  // Update any initial saved counts
  updateSavedCount();
  
  // Make helpers globally available
  window.toggleSaveChurch = toggleSaveChurch;
  window.showSavedChurches = showSavedChurches;
  window.showToast = showToast;
  window.fakeAction = fakeAction;
  window.subscribeNewsletter = subscribeNewsletter;
  
  // Console helper
  console.log('%c[Upper Room DFW] Multi-file static site loaded. Data in data/churches.json', 'color:#64748b');
}

document.addEventListener('DOMContentLoaded', initGlobal);