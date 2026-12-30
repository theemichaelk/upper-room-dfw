#!/usr/bin/env node
/**
 * Generate blog post HTML pages, feed.xml (RSS 2.0), and blog index cards.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'blog-posts.json');
const BLOG_DIR = path.join(ROOT, 'blog');
const INDEX_HTML = path.join(ROOT, 'index.html');
const { logoImgTag } = require('./brand-assets');

const HOME_INSIGHTS_START = '<!-- urdfw-home-insights:start -->';
const HOME_INSIGHTS_END = '<!-- urdfw-home-insights:end -->';
const INSIGHTS_ANCHOR = '<!-- urdfw-home-insights-anchor -->';

function esc(s) {
 return String(s || '')
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;');
}

function formatDate(iso) {
 try {
 return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' });
 } catch {
 return iso;
 }
}

/**
 * Drip schedule: surface posts whose publishedAt is on or before now.
 * Status "draft" always stays hidden; "scheduled" with a past date is live.
 * (Status fields can go stale if HTML is not regenerated after the publish date.)
 */
function isPublished(post, now = new Date()) {
  if (!post || !post.publishedAt) return false;
  if (post.status === 'draft') return false;
  return new Date(post.publishedAt).getTime() <= now.getTime();
}

function publishedPosts(data, now = new Date()) {
  return (data.posts || []).filter((p) => isPublished(p, now));
}

/**
 * Keep post.status in sync with publishedAt so admin UI / JSON match the drip gate.
 * Returns { changed, newlyPublished: string[] }.
 */
function syncPublishStatus(data, now = new Date()) {
  const newlyPublished = [];
  let changed = 0;
  for (const post of data.posts || []) {
    if (!post || !post.publishedAt || post.status === 'draft') continue;
    const due = new Date(post.publishedAt).getTime() <= now.getTime();
    if (due) {
      if (post.status !== 'published') {
        post.status = 'published';
        changed += 1;
        newlyPublished.push(post.slug);
      }
    } else if (post.status === 'published' || !post.status) {
      post.status = 'scheduled';
      changed += 1;
    }
  }
  return { changed, newlyPublished };
}

function saveBlogData(data) {
  fs.writeFileSync(DATA, JSON.stringify(data, null, 2) + '\n');
}

function wordCount(html) {
 const t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
 return t ? t.split(' ').filter(Boolean).length : 0;
}

function navBlock(prefix) {
 const p = prefix || '';
 return `
 <nav class="bg-white border-b border-slate-200 sticky top-0 z-50" data-urdfw-shell="global">
 <div class="max-w-screen-2xl mx-auto px-6">
 <div class="flex items-center justify-between h-16">
 <a href="${p}index.html" class="flex items-center gap-x-2.5">
 ${logoImgTag(p.startsWith('../') ? 1 : 0)}
 <span class="font-semibold text-xl">Upper Room DFW</span>
 </a>
 <div class="hidden md:flex gap-6 text-sm font-medium items-center">
 <a href="${p}index.html">Home</a>
 <a href="${p}directory.html">Directory</a>
 <a href="${p}blog.html" class="font-semibold text-[#0369a1]">Blog</a>
 <a href="${p}events.html">Events</a>
 <a href="${p}contact.html">Contact</a>
 <a href="${p}register.html" class="px-3 py-1 bg-[#0369a1] text-white rounded-xl text-xs">Register Church</a>
 </div>
 <button type="button" id="mobile-hamburger" class="md:hidden w-10 h-10"><i class="fa-solid fa-bars"></i></button>
 </div>
 </div>
 </nav>`;
}

function footerBlock(prefix) {
 const p = prefix || '';
 return `
 <footer class="bg-slate-900 text-slate-400 text-sm mt-8" data-urdfw-shell="global">
 <div class="max-w-screen-2xl mx-auto px-6 py-5 text-xs flex flex-wrap gap-x-4 gap-y-1">
 © Upper Room DFW •
 <a href="${p}index.html" class="hover:text-white">Home</a> •
 <a href="${p}directory.html" class="hover:text-white">Directory</a> •
 <a href="${p}blog.html" class="hover:text-white">Blog</a> •
 <a href="${p}feed.xml" class="hover:text-white">RSS</a> •
 <a href="${p}sitemap.html" class="hover:text-white">Sitemap</a> •
 <a href="${p}privacy-policy.html" class="hover:text-white">Privacy</a>
 </div>
 <div class="text-center text-xs py-3 text-slate-500 border-t border-white/10 urdfw-powered-by">Powered By <a href="https://tsbrenterprises.com" class="hover:text-white underline" target="_blank" rel="noopener noreferrer">The Stone Builders Rejected</a></div>
 </footer>`;
}

function headBlock(opts) {
 const { title, description, canonical, prefix, keywords } = opts;
 const p = prefix || '';
 const kw = (keywords || []).join(', ');
 return `<!DOCTYPE html>
<html lang="en">
<head>
 <meta charset="UTF-8">
 <link rel="icon" href="${p}images/logo-upper-room-dfw.png" type="image/png" sizes="any">
 <link rel="apple-touch-icon" href="${p}images/logo-upper-room-dfw.png">
 <meta name="viewport" content="width=device-width, initial-scale=1.0">
<!-- urdfw-telemetry:v1 -->
<!-- /urdfw-telemetry:v1 -->
 <title>${esc(title)}</title>
 <meta name="description" content="${esc(description)}">
 ${kw ? `<meta name="keywords" content="${esc(kw)}">` : ''}
 <link rel="canonical" href="${esc(canonical)}">
 <link rel="alternate" type="application/rss+xml" title="Upper Room DFW Blog RSS" href="${p}feed.xml">
 <meta property="og:title" content="${esc(title)}">
 <meta property="og:description" content="${esc(description)}">
 <meta property="og:url" content="${esc(canonical)}">
 <meta property="og:type" content="article">
 <script src="https://cdn.tailwindcss.com"></script>
 <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
 <link rel="stylesheet" href="${p}css/main.css">
 <link rel="stylesheet" href="${p}css/platform.css">
 <link rel="stylesheet" href="${p}css/responsive.css">
 <link rel="stylesheet" href="${p}css/widgets.css">
 <link rel="stylesheet" href="${p}css/blog.css">
</head>
<body class="tail-container bg-slate-50 text-slate-800" data-urdfw-shell="global">`;
}

function blogSidebar(prefix, post) {
  return `
  <aside class="urdfw-blog-sidebar" id="urdfw-sidebar-widgets" aria-label="Blog sidebar">
    <div class="urdfw-widget-card urdfw-blog-subscribe-widget">
      <div class="urdfw-blog-subscribe-widget__badge"><i class="fa-solid fa-envelope-open-text"></i> Free updates</div>
      <h2 class="urdfw-blog-subscribe-widget__title">Join the Upper Room list</h2>
      <p class="urdfw-blog-subscribe-widget__lead">Get a warm welcome note, weekly DFW faith digest, news, partner discounts when available, and church-directory updates—no spam.</p>
      <ul class="urdfw-blog-subscribe-widget__perks">
        <li><i class="fa-solid fa-check text-emerald-600"></i> Welcome email when you join</li>
        <li><i class="fa-solid fa-check text-emerald-600"></i> Weekly church &amp; events digest</li>
        <li><i class="fa-solid fa-check text-emerald-600"></i> News &amp; directory updates</li>
        <li><i class="fa-solid fa-check text-emerald-600"></i> Occasional discounts &amp; invites</li>
      </ul>
      <form id="urdfw-blog-sidebar-subscribe" class="urdfw-blog-subscribe-widget__form" novalidate>
        <label class="sr-only" for="urdfw-blog-sub-email">Email</label>
        <input id="urdfw-blog-sub-email" type="email" name="email" required placeholder="you@email.com" autocomplete="email">
        <button type="submit">Subscribe free</button>
      </form>
      <p class="urdfw-blog-subscribe-widget__fine">Unsubscribe anytime. <a href="${prefix}email-updates.html">Email updates page</a> · <a href="${prefix}privacy-policy.html">Privacy</a></p>
    </div>
    <div class="urdfw-widget-card">
      <h3 class="text-sm font-semibold text-slate-900 mb-2">Find a church</h3>
      <ul class="urdfw-blog-side-links text-sm space-y-1.5">
        <li><a href="${prefix}directory.html"><i class="fa-solid fa-church mr-1 text-sky-600"></i> DFW directory</a></li>
        <li><a href="${prefix}register.html"><i class="fa-solid fa-plus mr-1 text-sky-600"></i> List your church</a></li>
        <li><a href="${prefix}events.html"><i class="fa-solid fa-calendar mr-1 text-sky-600"></i> Faith events</a></li>
        <li><a href="${prefix}index.html"><i class="fa-solid fa-house mr-1 text-sky-600"></i> Homepage</a></li>
      </ul>
    </div>
    <div class="urdfw-widget-card text-xs text-slate-500">
      <p class="mb-1 font-semibold text-slate-700">${esc(post.city || 'DFW')}</p>
      <p>Local guides for families and pastors exploring churches across Dallas–Fort Worth.</p>
    </div>
  </aside>`;
}

/** Prefer same-city posts, then fill with other published posts */
function pickRelatedPosts(post, pool, limit = 3) {
  const others = (pool || []).filter((p) => p.slug !== post.slug);
  const sameCity = others.filter((p) => (p.city || '') === (post.city || ''));
  const rest = others.filter((p) => (p.city || '') !== (post.city || ''));
  return [...sameCity, ...rest].slice(0, limit);
}

function relatedPostsSection(prefix, relatedPosts) {
  const list = relatedPosts || [];
  if (!list.length) return '';
  const cards = list.map((r) => {
    const img = r.image || (r.images && r.images[0] && r.images[0].src) || 'images/12.jpg';
    return `
      <article class="urdfw-related-card">
        <a href="${prefix}blog/${r.slug}.html" class="urdfw-related-card__link">
          <img src="${prefix}${img}" alt="${esc(r.title)}" class="urdfw-related-card__img" width="400" height="220" loading="lazy">
          <div class="urdfw-related-card__body">
            <p class="urdfw-related-card__meta"><i class="fa-solid fa-location-dot text-sky-600"></i> ${esc(r.city || 'DFW')} · ${formatDate(r.publishedAt)}</p>
            <h3 class="urdfw-related-card__title">${esc(r.title)}</h3>
            <p class="urdfw-related-card__excerpt">${esc(shortExcerpt(r.excerpt, 110))}</p>
            <span class="urdfw-related-card__cta">Read guide →</span>
          </div>
        </a>
      </article>`;
  }).join('\n');

  return `
  <section class="urdfw-related-posts" id="related-posts" aria-labelledby="urdfw-related-heading">
    <div class="urdfw-related-posts__inner">
      <div class="urdfw-related-posts__header">
        <p class="urdfw-related-posts__eyebrow"><i class="fa-solid fa-book-open"></i> Keep reading</p>
        <h2 id="urdfw-related-heading" class="urdfw-related-posts__title">Related posts</h2>
        <p class="urdfw-related-posts__sub">More DFW church guides and local faith resources you may like.</p>
      </div>
      <div class="urdfw-related-posts__grid">
${cards}
      </div>
      <p class="urdfw-related-posts__all"><a href="${prefix}blog.html">View all blog guides →</a></p>
    </div>
  </section>`;
}

function blogSidebarScript() {
  return `<script>
(function(){
  var form=document.getElementById('urdfw-blog-sidebar-subscribe');
  if(!form) return;
  form.addEventListener('submit', async function(e){
    e.preventDefault();
    var email=new FormData(form).get('email');
    var btn=form.querySelector('button[type="submit"]');
    if(!email) return;
    if(btn){ btn.disabled=true; btn.textContent='Joining…'; }
    try{
      if(window.URDFWPlatform&&window.URDFWPlatform.api&&window.URDFWPlatform.api.integrations&&window.URDFWPlatform.api.integrations.subscribe){
        await window.URDFWPlatform.api.integrations.subscribe(email);
      } else if(window.URDFW&&window.URDFW.subscribeEmail){
        await window.URDFW.subscribeEmail(email);
      } else {
        var res=await fetch('/api/integrations/subscribe',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({email:email})
        });
        if(!res.ok) throw new Error('Subscribe failed');
      }
      try{ localStorage.setItem('urdfw_nl_subscribed','1'); }catch(err){}
      if(btn){ btn.textContent="You're in — thank you!"; }
      if(window.URDFWPlatform&&window.URDFWPlatform.portalToast) window.URDFWPlatform.portalToast('Subscribed — welcome to the list!');
      else if(window.showToast) window.showToast('Subscribed — thank you!');
    }catch(err){
      if(btn){ btn.disabled=false; btn.textContent='Subscribe free'; }
      alert((err&&err.message)||'Could not subscribe. Try the Email Updates page.');
    }
  });
})();
</script>`;
}

function postPage(post, baseUrl, opts = {}) {
 const prefix = '../';
 const url = `${baseUrl}/blog/${post.slug}.html`;
 const title = `${post.title} | Upper Room DFW Blog`;
 const live = opts.live !== false && isPublished(post);
 const hero = post.image || (post.images && post.images[0] && post.images[0].src) || 'images/12.jpg';
 const heroAlt = (post.images && post.images[0] && post.images[0].alt) || post.title;
 const robots = live ? '' : ' <meta name="robots" content="noindex,nofollow">\n';
  const related = pickRelatedPosts(post, opts.relatedPosts || [], 3);
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    author: { '@type': 'Organization', name: 'Upper Room DFW Editorial' },
    publisher: {
      '@type': 'Organization',
      name: 'Upper Room DFW',
      logo: { '@type': 'ImageObject', url: `${baseUrl}/images/logo-upper-room-dfw.png` },
    },
    image: (post.images || [{ src: hero }]).map((im) => `${baseUrl}/${im.src || im}`),
    mainEntityOfPage: url,
    keywords: (post.keywords || []).join(', '),
    articleSection: post.city,
    wordCount: wordCount(post.content),
    about: [
      { '@type': 'Thing', name: 'Church directory' },
      { '@type': 'Place', name: post.city || 'Dallas–Fort Worth' },
    ],
  });

  return `${headBlock({ title, description: post.excerpt, canonical: url, prefix, keywords: post.keywords }).replace('</head>', `${robots}  <meta property="og:image" content="${baseUrl}/${hero}">\n  <meta name="author" content="Upper Room DFW Editorial">\n</head>`)}
${navBlock(prefix)}
<div class="urdfw-blog-layout max-w-screen-2xl mx-auto px-4 sm:px-6 py-10">
  <p class="urdfw-blog-layout__back mb-4"><a href="${prefix}blog.html" class="text-sm text-sky-700 hover:underline"><i class="fa-solid fa-arrow-left mr-1"></i> Back to Blog</a></p>
  ${live ? '' : `<div class="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm"><strong>Scheduled:</strong> Publishes ${formatDate(post.publishedAt)} (Central). Not yet in the public index or RSS.</div>`}
  <div class="urdfw-blog-with-sidebar">
    <main class="urdfw-blog-main min-w-0">
      <article class="bg-white border rounded-2xl overflow-hidden shadow-sm" itemscope itemtype="https://schema.org/BlogPosting">
        <img src="${prefix}${hero}" alt="${esc(heroAlt)}" class="w-full h-56 md:h-72 object-cover" loading="eager" itemprop="image">
        <div class="p-6 md:p-8 prose prose-slate max-w-none">
          <p class="text-xs text-slate-500 mb-2"><i class="fa-solid fa-location-dot text-sky-600"></i> ${esc(post.city)} · <time datetime="${post.publishedAt}" itemprop="datePublished">${formatDate(post.publishedAt)}</time> · ${post.readMinutes || 8} min read</p>
          <h1 class="text-2xl md:text-3xl font-bold text-slate-900 mb-4" itemprop="headline">${esc(post.title)}</h1>
          <div class="urdfw-blog-content text-slate-700 leading-relaxed" itemprop="articleBody">${post.content}</div>
        </div>
      </article>
      <div class="mt-8 p-5 bg-sky-50 border border-sky-100 rounded-2xl text-sm">
        <strong>Find a church in ${esc(post.city)}</strong> — <a href="${prefix}directory.html" class="text-sky-700 underline">Browse the DFW directory</a> or <a href="${prefix}register.html" class="text-sky-700 underline">list your church</a>. Start from the <a href="${prefix}index.html" class="text-sky-700 underline">Upper Room DFW homepage</a>.
      </div>
    </main>
    ${blogSidebar(prefix, post)}
    ${relatedPostsSection(prefix, related)}
  </div>
</div>
<script type="application/ld+json">${jsonLd}</script>
${blogSidebarScript()}
${footerBlock(prefix)}
<script src="${prefix}js/main.js" defer></script>
<script src="${prefix}js/platform/loader.js" defer></script>
</body>
</html>
`;
}

function blogIndexPage(data) {
 const posts = publishedPosts(data).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
 const scheduled = (data.posts || []).filter((p) => !isPublished(p)).sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
 const cards = posts.map((post) => {
 const img = post.image || (post.images && post.images[0] && post.images[0].src) || 'images/12.jpg';
 return `
 <article class="urdfw-blog-card bg-white border rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
 <a href="blog/${post.slug}.html" class="block">
 <img src="${img}" alt="${esc(post.title)}" class="w-full h-48 object-cover" loading="lazy">
 <div class="p-5">
 <p class="text-xs text-slate-500 mb-1"><i class="fa-solid fa-location-dot text-sky-600"></i> ${esc(post.city)} · ${formatDate(post.publishedAt)}</p>
 <h2 class="text-lg font-semibold text-slate-900 leading-snug">${esc(post.title)}</h2>
 <p class="text-sm text-slate-600 mt-2 line-clamp-3">${esc(post.excerpt)}</p>
 <span class="inline-block mt-3 text-sm font-semibold text-sky-700">Read more →</span>
 </div>
 </a>
 </article>`;
 }).join('\n');

 const dripNote = scheduled.length
 ? `<p class="text-sm text-sky-100/90 mt-3 max-w-2xl">${scheduled.length} additional local faith guides are scheduled weekly (1 per week). Next: <strong>${esc(scheduled[0].title)}</strong> on ${formatDate(scheduled[0].publishedAt)}.</p>`
 : '';

 const jsonLd = JSON.stringify({
 '@context': 'https://schema.org',
 '@type': 'Blog',
 name: 'Upper Room DFW Faith Blog',
 url: `${data.baseUrl}/blog.html`,
 description: 'Local church insights, DFW faith stories, and directory tips for families across North Texas.',
 blogPost: posts.map((p) => ({
 '@type': 'BlogPosting',
 headline: p.title,
 url: `${data.baseUrl}/blog/${p.slug}.html`,
 datePublished: p.publishedAt,
 image: `${data.baseUrl}/${p.image || (p.images && p.images[0] && p.images[0].src) || 'images/12.jpg'}`,
 })),
 });

 return `${headBlock({
 title: 'Blog | Upper Room DFW — DFW Church Guides for Families',
 description: 'Practical guides for finding churches near you, exploring the DFW church directory, and connecting with congregations across North Texas.',
 canonical: `${data.baseUrl}/blog.html`,
 prefix: '',
 keywords: ['churches near me', 'church directory', 'churches in DFW', 'churches in Texas', 'Upper Room DFW', 'best directory in Texas'],
 })}
${navBlock('')}
<header class="bg-gradient-to-br from-sky-900 to-sky-600 text-white py-14">
 <div class="max-w-screen-2xl mx-auto px-6">
 <h1 class="text-3xl md:text-4xl font-bold">DFW Faith Blog</h1>
 <p class="mt-2 text-sky-100 max-w-2xl">Long-form local guides for choosing churches, youth programs, outreach, and community across Dallas–Fort Worth—written for families and church leaders.</p>
 ${dripNote}
 <div class="mt-4 flex flex-wrap gap-3 text-sm">
 <a href="feed.xml" class="px-3 py-1.5 bg-white/15 rounded-xl hover:bg-white/25"><i class="fa-solid fa-rss mr-1"></i> RSS Feed</a>
 <a href="sitemap.xml" class="px-3 py-1.5 bg-white/15 rounded-xl hover:bg-white/25"><i class="fa-solid fa-sitemap mr-1"></i> Sitemap</a>
 <a href="directory.html" class="px-3 py-1.5 bg-white text-sky-900 rounded-xl font-semibold">Browse Directory</a>
 <a href="index.html" class="px-3 py-1.5 bg-white/15 rounded-xl hover:bg-white/25">Homepage</a>
 </div>
 </div>
</header>
<main class="max-w-screen-2xl mx-auto px-6 py-12">
 <p class="text-sm text-slate-600 mb-6">${posts.length} published guides · weekly drip continues through scheduled local discovery topics</p>
 <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" id="urdfw-blog-grid">
${cards || '<p class="text-slate-500">No published posts yet.</p>'}
 </div>
</main>
<script type="application/ld+json">${jsonLd}</script>
${footerBlock('')}
<script src="js/main.js" defer></script>
<script src="js/platform/loader.js" defer></script>
</body>
</html>
`;
}

function rssFeed(data) {
 const posts = publishedPosts(data).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
 const items = posts.map((p) => ` <item>
 <title>${esc(p.title)}</title>
 <link>${data.baseUrl}/blog/${p.slug}.html</link>
 <guid isPermaLink="true">${data.baseUrl}/blog/${p.slug}.html</guid>
 <pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate>
 <description><![CDATA[${p.excerpt}]]></description>
 <category>${esc(p.city)}</category>
 </item>`).join('\n');

 return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
 <channel>
 <title>Upper Room DFW Blog</title>
 <link>${data.baseUrl}/blog.html</link>
 <description>DFW church insights, churches near me guides, and local directory tips for Texas</description>
 <language>en-us</language>
 <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
 <atom:link href="${data.baseUrl}/feed.xml" rel="self" type="application/rss+xml"/>
${items}
 </channel>
</rss>
`;
}

function shortTitle(title, max = 58) {
 const t = String(title || '').trim();
 if (t.length <= max) return t;
 const cut = t.slice(0, max);
 const lastSpace = cut.lastIndexOf(' ');
 return (lastSpace > 28 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function shortExcerpt(text, max = 88) {
 const t = String(text || '').replace(/\s+/g, ' ').trim();
 if (t.length <= max) return t;
 const cut = t.slice(0, max);
 const lastSpace = cut.lastIndexOf(' ');
 return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function cityPill(city) {
 const label = String(city || 'DFW').replace('DFW Metroplex', 'DFW');
 return `<span class="urdfw-insights-pill">${esc(label)}</span>`;
}

function cleanExcerptSentence(text, maxLen = 155) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const sentences = clean.match(/[^.!?]+[.!?]/g);
  if (sentences && sentences[0] && sentences[0].trim().length <= maxLen + 25) {
    let out = sentences[0].trim();
    if (sentences[1] && (out + ' ' + sentences[1].trim()).length <= maxLen + 25) {
      out += ' ' + sentences[1].trim();
    }
    return out;
  }
  const cut = clean.slice(0, maxLen).replace(/[,;:\s]+$/, '');
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim();
  return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
}

function insightsFeaturedCard(post) {
 const href = `blog/${post.slug}.html`;
 return `<article class="urdfw-insights-featured-wrap">
 <a href="${href}" class="urdfw-insights-featured-card group">
 <div class="urdfw-insights-featured-media">
 <img src="${post.image}" alt="${esc(post.title)}" width="640" height="320" loading="eager">
 </div>
 <div class="urdfw-insights-featured-content">
 <div class="urdfw-insights-meta">
 ${cityPill(post.city)}
 <time datetime="${post.publishedAt}" class="urdfw-insights-date">${formatDate(post.publishedAt)}</time>
 </div>
 <h3 class="urdfw-insights-featured-title">${esc(post.title)}</h3>
 <p class="urdfw-insights-featured-excerpt">${esc(cleanExcerptSentence(post.excerpt, 155))}</p>
 <span class="urdfw-insights-cta">Read the guide <i class="fa-solid fa-arrow-right ml-1 text-xs" aria-hidden="true"></i></span>
 </div>
 </a>
 </article>`;
}

function insightsCompactCard(post) {
 const href = `blog/${post.slug}.html`;
 return `<article>
 <a href="${href}" class="urdfw-insights-compact-card group">
 <img src="${post.image}" alt="${esc(post.title)}" class="urdfw-insights-compact-img" width="400" height="160" loading="lazy">
 <div class="urdfw-insights-compact-body">
 <div class="urdfw-insights-meta">
 ${cityPill(post.city)}
 <time datetime="${post.publishedAt}" class="urdfw-insights-date">${formatDate(post.publishedAt)}</time>
 </div>
 <h3 class="urdfw-insights-compact-title">${esc(post.title)}</h3>
 </div>
 </a>
 </article>`;
}

function buildHomeInsightsSection(posts, totalCount) {
 const latest = posts.slice(0, 3);
 const [featured, ...rest] = latest;
 const countLabel = totalCount || posts.length;

 return `${HOME_INSIGHTS_START}
 <section id="dfw-faith-insights" class="urdfw-home-insights" aria-labelledby="urdfw-insights-heading">
 <div class="max-w-screen-2xl mx-auto px-6 py-10 md:py-12">
 <header class="urdfw-home-insights-header">
 <div>
 <p class="urdfw-insights-eyebrow">Guides for North Texas families &amp; pastors</p>
 <h2 id="urdfw-insights-heading" class="urdfw-home-insights-title">DFW Faith Insights</h2>
 <p class="urdfw-home-insights-sub">Local church guides written for Dallas–Fort Worth search — choosing a congregation, youth programs, outreach, and listing your church.</p>
 </div>
 <a href="blog.html" class="urdfw-home-insights-cta" title="Browse all ${countLabel} articles">View all ${countLabel} guides <i class="fa-solid fa-arrow-right ml-1.5 text-xs"></i></a>
 </header>
 <div class="urdfw-home-insights-grid">
 ${featured ? insightsFeaturedCard(featured) : ''}
 ${rest.length ? `<div class="urdfw-insights-compact-stack">${rest.map((p) => insightsCompactCard(p)).join('')}</div>` : ''}
 </div>
 </div>
 </section>
${HOME_INSIGHTS_END}`;
}

function stripLegacyHeroBlog(html) {
 html = html.replace(/<!-- urdfw-hero-blog:start -->[\s\S]*?<!-- urdfw-hero-blog:end -->/g, '');
 html = html.replace(/<!-- urdfw-hero-blog-mobile:start -->[\s\S]*?<!-- urdfw-hero-blog-mobile:end -->/g, '');
 html = html.replace(
 /<header id="hero-slider" class="([^"]*)">/,
 (_, cls) => {
 const base = cls
 .replace(/\burdfw-hero-with-blog\b/g, '')
 .replace(/\blg:pr-\[[^\]]+\]/g, '')
 .replace(/\s+/g, ' ')
 .trim();
 return `<header id="hero-slider" class="${base}">`;
 }
 );
 return html;
}

function patchHomeInsights(data) {
 if (!fs.existsSync(INDEX_HTML)) return false;
 let html = fs.readFileSync(INDEX_HTML, 'utf8');
 html = stripLegacyHeroBlog(html);

 const live = publishedPosts(data);
 const posts = [...live].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
 const section = buildHomeInsightsSection(posts, live.length);

 if (html.includes(HOME_INSIGHTS_START)) {
 html = html.replace(
 new RegExp(`${HOME_INSIGHTS_START}[\\s\\S]*?${HOME_INSIGHTS_END}`),
 section
 );
 } else if (html.includes(INSIGHTS_ANCHOR)) {
 html = html.replace(INSIGHTS_ANCHOR, section);
 } else {
 html = html.replace(
 /( <\/div>\s*\n)(\s*<!-- TESTIMONIES with 5-star reviews[^>]*-->)/,
 `$1\n${section}\n\n$2`
 );
 }

 fs.writeFileSync(INDEX_HTML, html);
 return true;
}

function main() {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  fs.mkdirSync(BLOG_DIR, { recursive: true });

  const now = new Date();
  const sync = syncPublishStatus(data, now);
  if (sync.changed) {
    saveBlogData(data);
    console.log(`Synced ${sync.changed} post status field(s) to publishedAt`);
    if (sync.newlyPublished.length) {
      console.log(`Newly live (${sync.newlyPublished.length}): ${sync.newlyPublished.slice(0, 12).join(', ')}${sync.newlyPublished.length > 12 ? '…' : ''}`);
    }
  }

  let count = 0;
  let liveCount = 0;
  let scheduledCount = 0;
  const relatedPool = publishedPosts(data, now);
  for (const post of data.posts) {
    const live = isPublished(post, now);
    if (live) liveCount += 1;
    else scheduledCount += 1;
    const file = path.join(BLOG_DIR, `${post.slug}.html`);
    fs.writeFileSync(file, postPage(post, data.baseUrl, {
      live,
      relatedPosts: relatedPool.filter((p) => p.slug !== post.slug),
    }));
    count += 1;
  }

  fs.writeFileSync(path.join(ROOT, 'blog.html'), blogIndexPage(data));
  fs.writeFileSync(path.join(ROOT, 'feed.xml'), rssFeed(data));
  if (patchHomeInsights(data)) console.log('Patched index.html home insights section');

  const next = (data.posts || [])
    .filter((p) => !isPublished(p, now))
    .sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt))[0];
  console.log(`Generated ${count} blog HTML files (${liveCount} published, ${scheduledCount} scheduled/noindex), blog.html, and feed.xml`);
  if (next) {
    console.log(`Next drip: ${next.slug} on ${formatDate(next.publishedAt)} (${next.publishedAt})`);
  } else {
    console.log('Next drip: none — all non-draft posts are live');
  }

  return { liveCount, scheduledCount, newlyPublished: sync.newlyPublished, next };
}

if (require.main === module) {
  main();
}

module.exports = {
  isPublished,
  publishedPosts,
  syncPublishStatus,
  saveBlogData,
  main,
  formatDate,
};