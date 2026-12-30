#!/usr/bin/env node
/**
 * Homepage Regression Guard — verifies layout, accessibility, SEO/AEO/GEO,
 * hero collision guards, and script syntax for Upper Room DFW index.html.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const indexPath = path.join(ROOT, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const genBlog = fs.readFileSync(path.join(ROOT, 'scripts', 'generate-blog.js'), 'utf8');
const heroJs = fs.readFileSync(path.join(ROOT, 'js', 'hero-dfw-3d.js'), 'utf8');
const heroCss = fs.readFileSync(path.join(ROOT, 'css', 'hero-dfw-3d.css'), 'utf8');

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

// 1. SEO & Schema integrity
const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
assert(descMatch && descMatch[1].length >= 110 && descMatch[1].length <= 160,
  `Meta description length should be 110-160 chars (got ${descMatch ? descMatch[1].length : 0})`);
assert(!html.includes('href="css/404.css"'), 'index.html should not load unused css/404.css');
assert(!html.includes('The Stone Bilders'), 'Found typo "The Stone Bilders" in index.html');
assert(html.includes('The Stone Builders Rejected LLC'), 'Missing corrected parentOrganization name');

const jsonLdBlocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
const types = new Set();
for (const m of jsonLdBlocks) {
  try {
    const parsed = JSON.parse(m[1]);
    if (parsed['@type']) types.add(parsed['@type']);
    if (parsed.aggregateRating) types.add('AggregateRating');
    if (Array.isArray(parsed.review) && parsed.review.length >= 4) types.add('Reviews>=4');
    if (parsed.speakable) types.add('SpeakableSpecification');
  } catch (e) {
    failures.push('Invalid JSON-LD block: ' + e.message);
  }
}
['Organization', 'WebSite', 'WebPage', 'FAQPage', 'AggregateRating', 'Reviews>=4', 'SpeakableSpecification'].forEach((t) => {
  assert(types.has(t), `Missing JSON-LD schema feature: ${t}`);
});

// 2. Insights grid layout & copy integrity
assert(!html.includes('urdfw-insights-featured-wrap lg:col-span-2'),
  'index.html insights featured card must not span 2 columns of a 2-column grid');
assert(!genBlog.includes('urdfw-insights-featured-wrap lg:col-span-2'),
  'scripts/generate-blog.js must not emit lg:col-span-2 on urdfw-insights-featured-wrap');

// 3. Accessibility: labeled controls, ARIA tabs, image dimensions in <main>
const mainMatch = html.match(/<main[\s\S]*?<\/main>/i);
assert(!!mainMatch, 'Missing <main> landmark');
const mainHtml = mainMatch ? mainMatch[0] : '';
const imgsMissingDim = [...mainHtml.matchAll(/<img\b[^>]*>/gi)].filter(
  (m) => !/\bwidth=/i.test(m[0]) || !/\bheight=/i.test(m[0])
);
assert(imgsMissingDim.length === 0, `${imgsMissingDim.length} <img> tag(s) in <main> missing width/height`);
assert(/role="tab"[^>]*data-mode="skyline"/.test(html), '3D mode buttons missing role="tab"');
assert(/id="contact-name"/.test(mainHtml) && /for="contact-name"/.test(mainHtml), 'Contact form labels missing id/for linkage');
assert(/id="home-directory-empty"/.test(mainHtml), 'Live directory missing empty state container');
assert(/id="home-directory-status"/.test(mainHtml), 'Live directory missing live status caption');

// 4. Hero collision & mobile responsiveness guards
assert(heroJs.includes('exclusionZones') && heroJs.includes('hitsExclusion'),
  'js/hero-dfw-3d.js missing UI exclusion zone collision avoidance for 3D pin labels');
assert(heroCss.includes('.urdfw-3d-pin-label:not(.is-selected)'),
  'css/hero-dfw-3d.css missing mobile pin-label declutter rule');
assert(html.includes('whitespace-nowrap shrink-0'),
  'Mobile navbar Saved button missing whitespace-nowrap shrink-0 guard');

// 5. CSP parity guard — every external <script src="https://..."> in index.html must be allowed in server CSP
const { CSP_DIRECTIVES } = require(path.join(ROOT, 'server', 'middleware', 'security.js'));
const scriptSrcMatch = CSP_DIRECTIVES.match(/script-src\s+([^;]+)/i);
const scriptSrc = scriptSrcMatch ? scriptSrcMatch[1] : '';
assert(scriptSrc.includes('https://cdn.tailwindcss.com'),
  'CSP script-src missing https://cdn.tailwindcss.com (would break all Tailwind CSS styling!)');
assert(scriptSrc.includes('https://pagead2.googlesyndication.com'),
  'CSP script-src missing https://pagead2.googlesyndication.com');
for (const m of html.matchAll(/<script[^>]+src="(https:\/\/[^/"]+)/gi)) {
  const origin = m[1];
  assert(scriptSrc.includes(origin), `index.html loads ${origin} which is blocked by CSP script-src`);
}

// 6. JS syntax verification
for (const rel of ['js/hero-dfw-3d.js', 'js/urdfw-fx.js', 'js/scroll-video.js', 'scripts/generate-blog.js', 'server/middleware/security.js']) {
  try {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  } catch (err) {
    failures.push(`Syntax check failed for ${rel}: ${err.message}`);
  }
}

if (failures.length) {
  console.error('HOMEPAGE_REGRESSION_FAILED:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('HOMEPAGE_REGRESSION_PASSED (all layout, SEO/AEO/GEO, accessibility & syntax guards green)');
