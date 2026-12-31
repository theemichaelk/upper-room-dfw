#!/usr/bin/env node
/**
 * Portal Sidebar & Navigation Regression Guard
 * Verifies Admin Portal (15 tabs) & Member Portal (19 tabs) structure,
 * icon validity, single-fire event binding, dark-mode sync, and syntax.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const adminHtml = read('admin.html');
const memberHtml = read('member-dashboard.html');
const adminCss = read('css/admin-shell.css');
const memberCss = read('css/member-portal.css');
const adminShellJs = read('js/platform/27-admin-dashboard-shell.js');
const memberJs = read('js/member-dashboard.js');
const globalInitJs = read('js/platform/15-global-init.js');
const dnsJs = read('js/platform/20-dns.js');

const failures = [];
const assert = (cond, msg) => { if (!cond) failures.push(msg); };

// 1. Admin sidebar completeness (all 15 tabs + new 10x features)
const adminTabs = [...adminHtml.matchAll(/data-admin-tab="([a-z0-9-]+)"/g)].map((m) => m[1]);
for (const reqTab of ['overview', 'analytics', 'billing', 'listings', 'discovery', 'users', 'claims', 'ai-studio', 'seo', 'email', 'integrations', 'reviews', 'support', 'api', 'dns']) {
  assert(adminTabs.includes(reqTab), `Admin sidebar missing tab: ${reqTab}`);
}
assert(!adminHtml.includes('href="css/404.css"'), 'admin.html should not load unused css/404.css');
assert(adminHtml.includes('id="shell-workspace-popover"'), 'admin.html missing workspace switcher popover');
assert(adminHtml.includes('id="shell-sidebar-filter"'), 'admin.html missing sidebar filter input');
assert(adminHtml.includes('id="shell-cmd-popover"'), 'admin.html missing command palette popover');
assert(adminHtml.includes('id="shell-badge-users"') && adminHtml.includes('id="shell-badge-support"'), 'admin.html missing live alert badges for users/support');
assert(adminCss.includes('position: sticky;') && adminCss.includes('body.urdfw-admin-dark'), 'admin-shell.css missing sticky sidebar or top-nav dark mode sync');
assert(adminShellJs.includes('urdfw-admin-dark') && adminShellJs.includes("pkgLower === 'standard' ? 2900 : 0"), 'admin shell missing dark sync or $0 Free plan pricing fix');

// 2. Member sidebar completeness (all 19 tabs, zero duplicate inline onclick, zero Pro fa-sparkles)
const memberTabs = [...memberHtml.matchAll(/data-member-tab="([a-z0-9-]+)"/g)].map((m) => m[1]);
assert(memberTabs.length === 19, `Expected 19 member sidebar tabs, found ${memberTabs.length}`);
assert(!memberHtml.includes('onclick="switchMemberTab('), 'member-dashboard.html must not duplicate inline onclick="switchMemberTab" alongside delegated listener');
assert(!memberHtml.includes('fa-sparkles'), 'member-dashboard.html contains Font Awesome Pro-only fa-sparkles icon');
assert(!memberHtml.includes('href="css/404.css"'), 'member-dashboard.html should not load unused css/404.css');
assert(memberHtml.includes('id="member-sidebar-filter"') && memberHtml.includes('id="member-collapse-btn"') && memberHtml.includes('id="member-breadcrumb-current"'),
  'member-dashboard.html missing 10x sidebar filter, collapse toggle, or breadcrumb');
assert(memberCss.includes('position: sticky;') && memberCss.includes('.member-shell.is-collapsed'), 'member-portal.css missing sticky/collapsible sidebar rules');
assert(memberJs.includes('bindMemberLoginShortcuts') && !memberJs.includes('pane.scrollIntoView'),
  'member-dashboard.js missing login shortcut fix or still has destructive scrollIntoView');

// 3. Geolocation policy error, deep-merged endpoints, non-blocking Email/Integrations, & Member DNS UX
const apiBridgeJs = read('js/platform/17-api-bridge.js');
const dashboardsJs = read('js/platform/16-dashboards.js');
const memberPortalJs = read('js/platform/19-member-portal.js');
assert(!globalInitJs.includes('P.useGeolocation();'), '15-global-init.js must not auto-call geolocation on page load');
assert(dnsJs.includes('Custom Domain &amp; DNS Setup'), '20-dns.js missing member-friendly DNS view');
assert(apiBridgeJs.includes('...DEFAULT_ENDPOINTS, ...(P.apiConfig.endpoints'), '17-api-bridge.js must deep-merge DEFAULT_ENDPOINTS to prevent GET /undefined');
assert(dashboardsJs.includes('id="admin-email-smtp-banner"') && dashboardsJs.includes('id="admin-integrations-conn-cards"'), '16-dashboards.js must render Admin Email & Integrations non-blockingly');
assert(!memberJs.includes("alert(res?.error"), 'member-dashboard.js must not use blocking window.alert() on login failure');
assert(memberHtml.includes('id="client-login-error"') && memberHtml.includes('id="member-theme-toggle"'), 'member-dashboard.html missing inline login error or dark theme toggle');
assert(memberHtml.includes('for="client-email"') && memberHtml.includes('for="l-name"') && memberHtml.includes('for="payment-method"'), 'member-dashboard.html form labels must have explicit for="..." attributes');
assert(memberJs.includes('member-step-btn') && memberPortalJs.includes('member-metric-btn'), 'Member overview onboarding steps & quick stats must be interactive buttons');
assert(adminHtml.includes('id="shell-refresh-btn"') && adminHtml.includes('id="shell-shortcuts-modal"') && adminHtml.includes('id="shell-recent-tabs"'), 'admin.html missing 10x refresh button, shortcuts modal, or recent tabs');
assert(adminShellJs.includes('shell-kpi-jump') && adminShellJs.includes('_recordAdminRecentTab') && adminShellJs.includes("window.scrollTo({ top: 0"), 'admin shell missing clickable KPI cards, recent-tabs tracker, or scroll-to-top on tab switch');
assert(!dashboardsJs.includes('JSON.stringify(c)'), '16-dashboards.js must render formatted campaign pills, never raw JSON.stringify(c)');
assert(dashboardsJs.includes('admin-analytics-export') && dashboardsJs.includes('Open Public Claim Wizard'), '16-dashboards.js missing Analytics toolbar or rich Claims/Reviews empty states');
assert(read('js/platform/18-portal.js').includes('portal-stat-btn'), '18-portal.js admin quick-stats cards must be clickable jump buttons');
assert(read('js/analytics-live.js').includes('Optimize My Listing'), 'analytics-live.js must render actionable empty state when 14-day leads are empty');
assert(memberHtml.includes('id="member-shortcuts-modal"') && memberJs.includes('member-shortcuts-btn'), 'Member portal missing keyboard shortcuts modal');
assert(memberHtml.includes('id="member-active-plan-bar"') && memberHtml.includes('id="member-drawer-close"') && memberHtml.includes('id="member-recent-tabs"'), 'member-dashboard.html missing active billing bar, mobile drawer close, or recent tabs');
assert(!memberJs.includes('Math.random() * 30'), 'member-dashboard.js must use real interactive training quizzes instead of Math.random()');
assert(memberJs.includes('copyMyListingLink') && memberJs.includes('member-manual-lead-form'), 'member-dashboard.js missing Copy Listing Link or manual lead logging');
assert(memberJs.includes('waitForPlatformAuth'), 'member-dashboard.js must wait for platform API auth before falling back to local login');
assert(read('js/platform/26-blog-admin.js').includes("fetch('/feed.xml'"), '26-blog-admin.js must verify live CDN /feed.xml and /sitemap.xml status');
assert(read('js/platform/11-integrations.js').includes('aria-label="Your list ID"'), '11-integrations.js inputs must have aria-label');
assert(read('js/platform/30-social-connect.js').includes('aria-label="Optional link'), '30-social-connect.js publish inputs must have aria-label');
for (const legal of ['privacy-policy.html', 'terms-of-service.html']) {
  const h1s = (read(legal).match(/<h1\b/gi) || []).length;
  assert(h1s === 1, `${legal} must have exactly 1 <h1> (found ${h1s})`);
}

// Zero Font Awesome Pro-only icons across portal & key public pages
const proIconRe = /\b(fa-sparkles|fa-check-shield|fa-shield-check|fa-wand-sparkles|fa-radar)\b/;
for (const rel of [
  'index.html', 'directory.html', 'features.html', 'admin.html', 'member-dashboard.html',
  'js/hero-dfw-3d.js', 'js/member-dashboard.js', 'js/platform/19-member-portal.js',
  'js/platform/29-ai-studio.js', 'js/platform/31-admin-church-discovery.js',
]) {
  assert(!proIconRe.test(read(rel)), `${rel} contains a Font Awesome Pro-only icon`);
}

// 4. Syntax checks on all touched portal scripts
for (const rel of [
  'js/hero-dfw-3d.js',
  'js/member-dashboard.js',
  'js/platform/15-global-init.js',
  'js/platform/16-dashboards.js',
  'js/platform/17-api-bridge.js',
  'js/platform/18-portal.js',
  'js/platform/19-member-portal.js',
  'js/platform/20-dns.js',
  'js/platform/25-control-panel.js',
  'js/platform/27-admin-dashboard-shell.js',
  'js/platform/29-ai-studio.js',
  'js/platform/31-admin-church-discovery.js',
]) {
  try {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  } catch (err) {
    failures.push(`Syntax error in ${rel}: ${err.message}`);
  }
}

if (failures.length) {
  console.error('PORTALS_REGRESSION_FAILED:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('PORTALS_REGRESSION_PASSED (15 Admin tabs + 19 Member tabs + 10x UX guards all green)');
