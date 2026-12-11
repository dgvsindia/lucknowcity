#!/usr/bin/env node
/**
 * LucknowCity.in — static site builder (zero dependencies, Node 18+)
 *
 *   node build.js        ->  creates the finished website in ./dist
 *
 * Input :  content/listings/*.json   (every business / event / place)
 *          content/pages/*.json      (About, Contact, Privacy, Terms)
 *          data/*.json               (site settings, categories, areas)
 *          templates/*.html          (header, hero, sidebar, footer ... from the Blogger theme)
 *          assets/                   (style.css, app.js, uploads ...)
 *          admin/                    (the /admin panel)
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const readJSON = (p) => JSON.parse(read(p));
const exists = (p) => fs.existsSync(path.join(ROOT, p));

/* ------------------------------------------------------------------ helpers */
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const slugify = (s) => String(s).toLowerCase().replace(/['’]/g, '').replace(/&/g, 'and')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');   // same rule as the browser (lcSlug)

const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
const safeUrl = (u) => (/^(https?:\/\/|\/|tel:|mailto:|#)/i.test(u) ? u : '');

/* tiny, safe markdown: # / ## headings, ### sub-headings, - and 1. lists, > quote, ---, **bold**, *italic*,
   [text](url), ![alt](image-url), blank line = new paragraph.  base = heading level of "##" (3 for listings, 2 for blog) */
function md(src, base = 3) {
  if (!src) return '';
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, x, u) => {
      u = u.replace(/&amp;/g, '&');
      return safeUrl(u) ? `<a href="${esc(u)}"${/^https?:/i.test(u) ? ' rel="noopener" target="_blank"' : ''}>${x}</a>` : x;
    });
  const out = [];
  const blocks = String(src).replace(/\r/g, '').split(/\n{2,}/);
  for (let blk of blocks) {
    blk = blk.trim();
    while (blk) {
      let m;
      if ((m = blk.match(/^(#{1,4})\s+([^\n]*)\n?/))) {
        const lvl = Math.min(6, base + Math.max(0, m[1].length - 2));
        out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`); blk = blk.slice(m[0].length).trim(); continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(blk)) { out.push('<hr>'); break; }
      if ((m = blk.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) {
        const u = m[2].replace(/&amp;/g, '&');
        if (safeUrl(u)) out.push(`<figure><img src="${esc(u)}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>`);
        break;
      }
      if (/^>\s?/.test(blk)) { out.push(`<blockquote>${inline(blk.split('\n').map((l) => l.replace(/^>\s?/, '')).join(' '))}</blockquote>`); break; }
      if (/^[-*]\s/.test(blk)) { out.push('<ul>' + blk.split('\n').map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ''))}</li>`).join('') + '</ul>'); break; }
      if (/^\d+[.)]\s/.test(blk)) { out.push('<ol>' + blk.split('\n').map((l) => `<li>${inline(l.replace(/^\d+[.)]\s+/, ''))}</li>`).join('') + '</ol>'); break; }
      out.push(`<p>${inline(blk).replace(/\n/g, '<br>')}</p>`); break;
    }
  }
  return out.join('\n');
}

function write(rel, data) {
  const p = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
}
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}

/* ------------------------------------------------------------------ load data */
const site = readJSON('data/site.json');
const SITE_URL = String(site.url || 'https://lucknowcity.in').replace(/\/$/, '');
const categoriesData = (readJSON('data/categories.json').categories || []);
const areasData = (readJSON('data/areas.json').areas || []).map((a) => (typeof a === 'string' ? a : a.name));

const listings = [];
if (exists('content/listings')) {
  for (const f of fs.readdirSync(path.join(ROOT, 'content/listings')).sort()) {
    if (!f.endsWith('.json')) continue;
    let d;
    try { d = readJSON('content/listings/' + f); } catch (e) { console.warn('! skipped (bad JSON):', f, e.message); continue; }
    if (d.draft) continue;
    d.slug = slugify(d.slug || f.replace(/\.json$/, ''));
    d.title = d.title || d.slug;
    d.cat = d.cat || 'Listings';
    d.area = d.area || 'Lucknow';
    d.tags = (d.tags || []).filter(Boolean);
    d.highlights = (d.highlights || []).filter(Boolean);
    d.gallery = (d.gallery || []).map((g) => (typeof g === 'string' ? g : g && g.image)).filter(Boolean);
    d.created = d.created || d.date_added || '1970-01-01';
    listings.push(d);
  }
}
listings.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || String(b.created).localeCompare(String(a.created)));

/* blog posts: content/blog/*.json  (slug is manual: the "slug" field wins over the file name) */
const posts = [];
if (exists('content/blog')) {
  const seen = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, 'content/blog')).sort()) {
    if (!f.endsWith('.json')) continue;
    let d;
    try { d = readJSON('content/blog/' + f); } catch (e) { console.warn('! skipped blog (bad JSON):', f, e.message); continue; }
    if (d.draft) continue;
    d.slug = slugify(d.slug || f.replace(/\.json$/, ''));
    if (seen.has(d.slug)) { console.warn('! duplicate blog slug, skipped:', d.slug, '(' + f + ')'); continue; }
    seen.add(d.slug);
    d.title = d.title || d.slug;
    d.tags = (d.tags || []).filter(Boolean);
    d.date = String(d.date || '1970-01-01').slice(0, 10);
    d.words = String(d.body || '').replace(/[#>*_`\[\]()!-]/g, ' ').split(/\s+/).filter(Boolean).length;
    d.mins = Math.max(1, Math.round(d.words / 200));
    posts.push(d);
  }
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug));
}

const pages = [];
if (exists('content/pages')) {
  for (const f of fs.readdirSync(path.join(ROOT, 'content/pages')).sort()) {
    if (f.endsWith('.json')) { const p = readJSON('content/pages/' + f); p.slug = slugify(p.slug || f.replace(/\.json$/, '')); pages.push(p); }
  }
}

/* categories: the ones from data/categories.json + any new one used by a listing */
const cats = categoriesData.map((c) => ({ label: c.label, ic: c.icon || '⭐' }));
for (const l of listings) if (!cats.some((c) => c.label.toLowerCase() === l.cat.toLowerCase())) cats.push({ label: l.cat, ic: '⭐' });
const catIcon = (label) => (cats.find((c) => c.label.toLowerCase() === String(label).toLowerCase()) || { ic: '⭐' }).ic;

/* ------------------------------------------------------------------ templates */
const T = {};
for (const n of ['nav', 'hero', 'sidebar', 'homeextra', 'footer', 'popups']) T[n] = read(`templates/${n}.html`);

const heroImages = (site.hero_images || []).map((h) => (h.link ? `${h.image} | ${h.link}` : h.image)).join('\n');
const counts = { biz: listings.length, areas: areasData.length, cats: cats.length };
T.hero = T.hero
  .replace('{{HERO_IMAGES}}', esc(heroImages))
  .replace(/\{\{AREAS\}\}/g, String(counts.areas))
  .replace('{{COUNT}}', String(counts.biz))
  .replace('{{CATS}}', String(counts.cats));

T.nav = T.nav
  .replace('{{NAV_CATS}}', cats.map((c) => `<a href='/category/${slugify(c.label)}/'>${esc(c.label)}</a>`).join('\n      '))
  .replace('{{NAV_MENU_CATS}}', cats.map((c) => `<a href='/category/${slugify(c.label)}/'>${c.ic} ${esc(c.label)}</a>`).join('\n    '));
T.nav = T.nav.replace("<a href='/#areaGrid'>Areas</a>", "<a href='/blog/'>Blog</a>\n      <a href='/#areaGrid'>Areas</a>")
  .replace("<a href='/#areaGrid'>📌 Popular Areas</a>", "<a href='/blog/'>📰 Blog</a>\n    <a href='/#areaGrid'>📌 Popular Areas</a>");
T.footer = T.footer.replace("<a href='/about/'>About Us</a>", "<a href='/blog/'>Blog</a><a href='/about/'>About Us</a>");
T.footer = T.footer.replace('{{FOOTER_CATS}}', cats.map((c) => `<a href='/category/${slugify(c.label)}/'>${esc(c.label)}</a>`).join(''));

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet">`;

function layout({ title, desc, canonical, body, head = '', ogImage = '', noindex = false, type = 'website', keywords = '', published = '' }) {
  const url = SITE_URL + canonical;
  const img = ogImage || site.og_image || '';
  const imgAbs = img && !/^https?:/.test(img) ? SITE_URL + img : img;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${keywords ? `<meta name="keywords" content="${esc(keywords)}">` : ''}
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="LucknowCity.in">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
${published ? `<meta property="article:published_time" content="${esc(published)}">` : ''}
${imgAbs ? `<meta property="og:image" content="${esc(imgAbs)}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
${FONTS}
<link rel="stylesheet" href="/assets/style.css">
<link rel="stylesheet" href="/assets/custom.css">
${head}
${site.analytics_id ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(site.analytics_id)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${esc(site.analytics_id)}');</script>` : ''}
</head>
<body>
${T.nav}
${body}
${T.footer}
${T.popups}
<script type="module" src="/assets/firebase-init.js"></script>
<script src="/assets/app.js"></script>
</body>
</html>
`;
}

const shell = (main, { home = false } = {}) => `${home ? T.hero : ''}
<div class="layout">
  <div class="main-col" id="mainCol">
${main}
  </div>
</div>
${home ? T.homeextra : ''}`;

/* ------------------------------------------------------------------ pieces */
const ICON = {
  pin: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  phone: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  check: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
  star: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21.1 7 14.2 2 9.3l6.9-1z"/></svg>',
  img: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  globe: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/></svg>',
  clock: '<svg class="cpi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};

/* card used on category pages (same markup as the Blogger theme's postCard) */
function serverCard(l) {
  const url = `/listing/${l.slug}/`;
  const thumb = l.image
    ? `<img src="${esc(l.image)}" alt="${esc(l.title)}" loading="lazy">`
    : `<span class="bcard-ph">${catIcon(l.cat)}</span>`;
  const snip = trunc(strip(l.about || l.description || ''), 130);
  return `<div class="bcard" data-key="${esc(l.slug)}">
  <a class="bcard-thumb" href="${url}">${thumb}</a>
  <div class="bcard-body">
    <div class="bcard-cat">${esc(l.cat)}</div>
    <a class="bcard-name" href="${url}">${esc(l.title)}</a>
    <div class="bcard-area">📍 ${esc(l.area)}</div>
    <div class="bcard-stars lc-srv-rating"><span class="bcard-rcnt" style="font-weight:600">New</span></div>
    <p class="bcard-snip">${esc(snip)}</p>
    <a class="btn-more" href="${url}">View Details</a>
  </div>
</div>`;
}

/* ------------------------------------------------------------------ pages */
function adBlock(l) {
  const ad = site.listing_ad || {};
  const img = l.ad_image || ad.image || '';
  const link = l.ad_link || ad.link || '';
  const alt = l.ad_alt || ad.alt || 'Advertisement';
  if (img && safeUrl(img)) {
    const im = `<img src="${esc(img)}" alt="${esc(alt)}" loading="eager">`;
    return `<div class="ld-ad">${link && safeUrl(link) ? `<a href="${esc(link)}" target="_blank" rel="sponsored nofollow noopener">${im}</a>` : im}<span class="ld-ad-tag">Ad</span></div>`;
  }
  return `<div class="ld-ad"><a class="ld-ad-empty" href="/contact/"><span>📢 Your Ad Here</span><small>Reach Lucknow customers on this page · banner size 1200 × 250 px · Contact us</small></a><span class="ld-ad-tag">Ad</span></div>`;
}

function listingPage(l) {
  const url = `/listing/${l.slug}/`;
  const full = SITE_URL + url;
  const isEvent = l.cat.toLowerCase() === 'events';
  const mapQ = l.map_query || [l.title, l.address || l.area, /lucknow/i.test(l.address || '') ? '' : 'Lucknow'].filter(Boolean).join(' ');
  const mapLink = l.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQ)}`;
  const phone = (l.phone || '').replace(/[^\d+]/g, '');
  const wa = (l.whatsapp || '').replace(/[^\d]/g, '');
  const imgs = [l.image, ...l.gallery].filter((u) => u && safeUrl(u));
  const hero = imgs[0];
  const addr = l.address || `${l.area}, Lucknow`;
  const ic = catIcon(l.cat);

  /* hero */
  const heroMedia = hero
    ? `<img class="ld-hero-img cp-zoom" src="${esc(hero)}" data-full="${esc(hero)}" alt="${esc(l.title)}" fetchpriority="high">`
    : `<div class="ld-hero-emoji">${ic}</div>`;
  const photosBtn = imgs.length > 1 ? `<button type="button" class="ld-photos-btn cp-open">📷 View all ${imgs.length} photos</button>` : '';
  const badges = [
    `<a class="ld-badge" href="/category/${slugify(l.cat)}/">${ic} ${esc(l.cat)}</a>`,
    isEvent ? '' : (l.open === false ? '<span class="ld-badge closed">Closed</span>' : '<span class="ld-badge open">● Open</span>'),
    isEvent && l.date ? `<span class="ld-badge ev">📅 ${esc(l.date)}</span>` : '',
    isEvent ? `<span class="ld-badge">${l.free ? '🎟️ Free entry' : '🎟️ Ticketed'}</span>` : '',
    l.featured ? '<span class="ld-badge">⭐ Featured</span>' : '',
  ].filter(Boolean).join('');
  const meta = [`<span>📍 ${esc(l.area)}, Lucknow</span>`, l.hours ? `<span>🕘 ${esc(l.hours)}</span>` : ''].filter(Boolean).join('');
  const heroBtns = [
    isEvent && l.book_url && safeUrl(l.book_url) ? `<a class="ld-btn main" href="${esc(l.book_url)}" target="_blank" rel="noopener sponsored">🎟️ Book Tickets</a>` : '',
    phone ? `<a class="ld-btn main" href="tel:${esc(phone)}">📞 Call Now</a>` : '',
    wa ? `<a class="ld-btn wa" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : '',
    `<a class="ld-btn ghost" href="${esc(mapLink)}" target="_blank" rel="noopener">🧭 Directions</a>`,
    l.website && safeUrl(l.website) ? `<a class="ld-btn ghost hide-m" href="${esc(l.website)}" target="_blank" rel="noopener nofollow">🌐 Website</a>` : '',
    `<a class="ld-btn ghost hide-m" href="#reviews">⭐ Rate &amp; Review</a>`,
  ].filter(Boolean).join('');

  /* main column */
  const about = (l.about || l.description)
    ? `<div class="ld-card"><h2><i>ℹ️</i>About ${esc(l.title)}</h2>${l.about ? `<p class="ld-lead">${esc(l.about)}</p>` : ''}${l.description ? `<div class="ld-desc">${md(l.description, 3)}</div>` : ''}</div>` : '';
  const hl = l.highlights.length
    ? `<div class="ld-card"><h2><i>✨</i>Highlights</h2><div class="ld-hl">${l.highlights.map((h) => `<div><b>✓</b><span>${esc(h)}</span></div>`).join('')}</div></div>` : '';
  const tags = l.tags.length
    ? `<div class="ld-card"><h2><i>🏷️</i>Features &amp; Tags</h2><div class="ld-tags">${l.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div></div>` : '';
  const gal = l.gallery.filter((u) => safeUrl(u));
  const gallery = gal.length
    ? `<div class="ld-card"><h2><i>📷</i>Photos</h2><div class="ld-gallery">${gal.map((g, i) => `<img class="cp-zoom" src="${esc(g)}" data-full="${esc(g)}" alt="${esc(l.title)} photo ${i + 1}" loading="lazy">`).join('')}</div></div>` : '';
  const reviews = `<div class="ld-card" id="reviews-card"><h2><i>⭐</i>Ratings &amp; Reviews</h2>
  <div class="lc-rate-widget" data-post-id="${esc(l.slug)}" id="reviews">
    <div class="lc-rate-summary"><span class="lc-rate-avg">&#9733; <span class="lc-avg-val">&#8211;</span></span><span class="lc-rate-count">(<span class="lc-count-val">0</span> ratings)</span></div>
    <div class="lc-rate-form">
      <span class="lc-rate-label">Rate &amp; review this listing</span>
      <div class="lc-star-input"><span class="lc-star" data-val="1">&#9733;</span><span class="lc-star" data-val="2">&#9733;</span><span class="lc-star" data-val="3">&#9733;</span><span class="lc-star" data-val="4">&#9733;</span><span class="lc-star" data-val="5">&#9733;</span></div>
      <input class="lc-review-name" maxlength="60" placeholder="Your name (optional)" type="text">
      <textarea class="lc-review-text" maxlength="500" placeholder="Share your experience... (optional)" rows="3"></textarea>
      <button class="lc-review-submit" type="button">Submit Review</button>
      <span class="lc-rate-thanks" hidden>Thanks for your review! &#10003;</span>
    </div>
    <div class="lc-reviews-list"><span class="lc-reviews-loading">Loading reviews&#8230;</span></div>
    <button class="lc-reviews-more" hidden type="button">Show more reviews</button>
  </div></div>`;

  /* side column */
  const rows = [
    `<div class="ld-row"><span class="ic">📍</span><div><small>Address</small>${esc(addr)}</div></div>`,
    phone ? `<div class="ld-row"><span class="ic">📞</span><div><small>Phone</small><a href="tel:${esc(phone)}">${esc(l.phone)}</a></div></div>` : '',
    l.hours ? `<div class="ld-row"><span class="ic">🕘</span><div><small>Timings</small>${esc(l.hours)}</div></div>` : '',
    l.website && safeUrl(l.website) ? `<div class="ld-row"><span class="ic">🌐</span><div><small>Website</small><a href="${esc(l.website)}" target="_blank" rel="noopener nofollow">${esc(l.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></div></div>` : '',
    isEvent && l.date ? `<div class="ld-row"><span class="ic">📅</span><div><small>Date</small>${esc(l.date)}</div></div>` : '',
    `<div class="ld-row"><span class="ic">🗂️</span><div><small>Category · Area</small><a href="/category/${slugify(l.cat)}/">${esc(l.cat)}</a> · ${esc(l.area)}</div></div>`,
  ].filter(Boolean).join('');
  const sideBtns = [
    phone ? `<a class="ld-btn main" href="tel:${esc(phone)}">📞 Call</a>` : '',
    wa ? `<a class="ld-btn wa" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : '',
    `<a class="ld-btn line" href="${esc(mapLink)}" target="_blank" rel="noopener">🧭 Get Directions</a>`,
  ].filter(Boolean).join('');
  const shareText = encodeURIComponent(`${l.title} – ${l.area}, Lucknow\n${full}`);
  const side = `<div class="ld-card"><h2><i>📇</i>Contact &amp; Info</h2>${rows}<div class="ld-side-btns">${sideBtns}</div></div>
<div class="ld-card ld-map"><h2><i>🗺️</i>Location</h2><iframe src="https://www.google.com/maps?q=${encodeURIComponent(mapQ)}&amp;output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map of ${esc(l.title)}"></iframe></div>
<div class="ld-card"><h2><i>🔗</i>Share</h2><div class="ld-share"><a class="wa" href="https://wa.me/?text=${shareText}" target="_blank" rel="noopener">WhatsApp</a><button type="button" onclick="navigator.clipboard&amp;&amp;navigator.clipboard.writeText('${esc(full)}');this.textContent='Copied ✓'">Copy link</button></div></div>`;

  /* similar listings */
  const similar = listings.filter((x) => x.slug !== l.slug && x.cat === l.cat)
    .sort((a, b) => (b.area === l.area) - (a.area === l.area)).slice(0, 4);
  const sim = similar.length
    ? `<section class="ld-similar"><h2>More ${esc(l.cat)} in Lucknow</h2><div class="bgrid">${similar.map(serverCard).join('')}</div></section>` : '';

  const mbar = `<div class="ld-mbar">${phone ? `<a class="ld-btn main" href="tel:${esc(phone)}">📞 Call</a>` : ''}${wa ? `<a class="ld-btn wa" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">💬 Chat</a>` : ''}<a class="ld-btn main" style="background:#fff;color:#c94e00;border-color:#f2c3a5;box-shadow:none" href="${esc(mapLink)}" target="_blank" rel="noopener">🧭 Directions</a></div>`;

  const post = `<div class="ld cp-post">
${adBlock(l)}
<nav class="ld-crumbs"><a href="/">Home</a><span>›</span><a href="/category/${slugify(l.cat)}/">${esc(l.cat)}</a><span>›</span><b style="color:#555">${esc(l.title)}</b></nav>
<section class="ld-hero">
  ${heroMedia}${photosBtn}
  <div class="ld-hero-body">
    <div class="ld-badges">${badges}</div>
    <h1>${esc(l.title)}</h1>
    <div class="ld-meta">${meta}</div>
    <div class="lc-rate-summary-bar" data-post-id="${esc(l.slug)}"><span class="lc-rate-avg">&#9733; <span class="lc-avg-val">&#8211;</span></span><span class="lc-rate-count">(<span class="lc-count-val">0</span> ratings)</span><a class="lc-jump-reviews" href="#reviews">Read reviews &#8595;</a></div>
    <div class="ld-actions">${heroBtns}</div>
  </div>
</section>
<div class="ld-grid">
  <div class="ld-main">${about}${hl}${tags}${gallery}${reviews}</div>
  <aside class="ld-side">${side}</aside>
</div>
${sim}
${mbar}
</div>`;

  const ld = {
    '@context': 'https://schema.org',
    '@type': isEvent ? 'Event' : 'LocalBusiness',
    name: l.title,
    description: trunc(strip(l.about || l.description || ''), 300),
    url: full,
    ...(hero ? { image: /^https?:/.test(hero) ? hero : SITE_URL + hero } : {}),
    ...(phone && !isEvent ? { telephone: phone } : {}),
    ...(isEvent ? { location: { '@type': 'Place', name: l.area + ', Lucknow' } } : {
      address: { '@type': 'PostalAddress', streetAddress: l.address || l.area, addressLocality: 'Lucknow', addressRegion: 'Uttar Pradesh', addressCountry: 'IN' },
    }),
  };
  const title = l.meta_title || `${l.title} – ${l.cat} in ${l.area}, Lucknow | LucknowCity.in`;
  const desc2 = l.meta_desc || trunc(strip(l.about || l.description || `${l.title} in ${l.area}, Lucknow`), 155);
  return layout({
    title, desc: desc2, canonical: url, body: shell(post), ogImage: hero, type: 'article',
    head: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  });
}


function categoryPage(c, items) {
  const url = `/category/${slugify(c.label)}/`;
  const main = `<nav class="ld-crumbs"><a href="/">Home</a><span>›</span><b style="color:#555">${esc(c.label)}</b></nav>
<div class="cat-sec" id="catList" data-cat="${esc(c.label)}">
  <div class="cat-sec-head"><div class="cat-sec-title"><div class="cat-sec-icon">${c.ic}</div>${esc(c.label)} in Lucknow</div>
  <span style="font-size:.76rem;color:#aaa">${items.length} listing${items.length === 1 ? '' : 's'}</span></div>
  ${items.length ? `<div class="bgrid">${items.map(serverCard).join('\n')}</div>` : '<div class="empty-state">No listings in this category yet. Please check back soon.</div>'}
</div>`;
  return layout({
    title: `Best ${c.label} in Lucknow – Reviews, Phone & Address | LucknowCity.in`,
    desc: `Find the best ${c.label.toLowerCase()} in Lucknow. Browse ${items.length} listing${items.length === 1 ? '' : 's'} with ratings, reviews, phone numbers and directions on LucknowCity.in.`,
    canonical: url, body: shell(main),
  });
}

function searchPage() {
  const main = `<div class="cat-sec">
  <div class="cat-sec-head"><div class="cat-sec-title"><div class="cat-sec-icon">🔍</div><span id="searchTitle">Search</span></div></div>
  <form class="search-wrap" style="margin-bottom:18px;max-width:520px" onsubmit="location.href='/search/?q='+encodeURIComponent(document.getElementById('searchInput2').value);return false">
    <input id="searchInput2" placeholder="Search hotels, doctors, cafes…" type="text"><button type="submit">Search</button>
  </form>
  <div id="searchResults"><div class="lc-loading">Loading…</div></div>
</div>`;
  return layout({ title: 'Search | LucknowCity.in', desc: 'Search businesses, places and events in Lucknow.', canonical: '/search/', body: shell(main), noindex: true });
}

function staticPage(p) {
  const main = `<div class="single-page"><h1>${esc(p.title)}</h1><div class="post-body">${md(p.body)}</div></div>`;
  return layout({ title: `${p.title} | LucknowCity.in`, desc: trunc(strip(md(p.body)), 155) || p.title, canonical: `/${p.slug}/`, body: shell(main) });
}

function homePage() {
  const noscript = `<noscript><div class="cat-sec"><div class="cat-sec-title">Browse categories</div><ul>${cats.map((c) => `<li><a href="/category/${slugify(c.label)}/">${esc(c.label)}</a></li>`).join('')}</ul></div></noscript>`;
  const tiles = `<div class="cat-tiles">${cats.map((c) => { const n = listings.filter((l) => l.cat.toLowerCase() === c.label.toLowerCase()).length; return `<a class="cat-tile" href="/category/${slugify(c.label)}/"><span class="ct-ic">${c.ic}</span><b>${esc(c.label)}</b><small>${n} listing${n === 1 ? '' : 's'}</small></a>`; }).join('')}</div>`;
  const latest = posts.length ? `<div class="cat-sec" style="margin-top:10px"><div class="cat-sec-head"><div class="cat-sec-title"><div class="cat-sec-icon">📰</div>Latest from the Blog</div><a class="see-all" href="/blog/">All posts &#8594;</a></div><div class="bl-grid">${posts.slice(0, 3).map(blogCard).join('')}</div></div>` : '';
  const main = `    ${tiles}\n    <div id="catSections"><div class="lc-loading">Loading listings&#8230;</div></div>\n    ${latest}\n    ${noscript}`;
  const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'LucknowCity.in', url: SITE_URL + '/', potentialAction: { '@type': 'SearchAction', target: SITE_URL + '/search/?q={q}', 'query-input': 'required name=q' } };
  return layout({
    title: site.home_title || "LucknowCity.in – Lucknow's Trusted Local Business Directory",
    desc: site.home_description || 'Find the best hotels, restaurants, doctors, hospitals, schools, events and places to visit in Lucknow with ratings, reviews and phone numbers.',
    canonical: '/', body: shell(main, { home: true }),
    head: `<script type="application/ld+json">${JSON.stringify(ld)}</script>`,
  });
}


/* ------------------------------------------------------------------ blog */
function mdBlog(src) {
  const inline = (t) => esc(t)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => { u = u.replace(/&amp;/g, '&'); return /^(https?:\/\/|\/)/i.test(u) ? `<img src="${esc(u)}" alt="${a}" loading="lazy">` : ''; })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, a, u) => { u = u.replace(/&amp;/g, '&'); return safeUrl(u) ? `<a href="${esc(u)}"${/^https?:/i.test(u) ? ' rel="noopener"' : ''}>${a}</a>` : a; })
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_([^_\s][^_]*?)_(?=[^\w]|$)/g, '$1<i>$2</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  const L = String(src || '').replace(/\r/g, '').split('\n'); const out = []; let i = 0;
  const BLOCK = /^(#{1,4}\s|```|>|\s*[-*+]\s|\s*\d+[.)]\s|(-{3,}|\*{3,})\s*$)/;
  while (i < L.length) {
    const ln = L[i]; let m;
    if (!ln.trim()) { i++; continue; }
    if (/^```/.test(ln)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) { b.push(L[i]); i++; } i++; out.push(`<pre><code>${esc(b.join('\n'))}</code></pre>`); continue; }
    if ((m = ln.match(/^(#{1,4})\s+(.*)$/))) { const n = Math.max(2, m[1].length); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(ln)) { out.push('<hr>'); i++; continue; }
    if (/^>/.test(ln)) { const b = []; while (i < L.length && /^>/.test(L[i])) { b.push(L[i].replace(/^>\s?/, '')); i++; } out.push(`<blockquote>${inline(b.join(' '))}</blockquote>`); continue; }
    if (/^\s*[-*+]\s+/.test(ln)) { const it = []; while (i < L.length && /^\s*[-*+]\s+/.test(L[i])) { it.push(L[i].replace(/^\s*[-*+]\s+/, '')); i++; } out.push('<ul>' + it.map((t) => `<li>${inline(t)}</li>`).join('') + '</ul>'); continue; }
    if (/^\s*\d+[.)]\s+/.test(ln)) { const it = []; while (i < L.length && /^\s*\d+[.)]\s+/.test(L[i])) { it.push(L[i].replace(/^\s*\d+[.)]\s+/, '')); i++; } out.push('<ol>' + it.map((t) => `<li>${inline(t)}</li>`).join('') + '</ol>'); continue; }
    const b = []; while (i < L.length && L[i].trim() && !BLOCK.test(L[i])) { b.push(L[i].trim()); i++; }
    if (!b.length) { b.push(ln.trim()); i++; }
    out.push(`<p>${inline(b.join(' '))}</p>`);
  }
  return out.join('\n');
}

const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const BLOG_PER_PAGE = 12;

function blogCard(p) {
  const url = `/blog/${p.slug}/`;
  const thumb = p.cover_image && safeUrl(p.cover_image)
    ? `<img src="${esc(p.cover_image)}" alt="${esc(p.cover_alt || p.title)}" loading="lazy">` : '<span class="bl-ph">📰</span>';
  const ex = trunc(strip(p.excerpt || p.meta_description || mdBlog(p.body)), 140);
  return `<article class="bl-card"><a class="bl-thumb" href="${url}">${thumb}</a><div class="bl-card-body">
<div class="bl-meta">${p.category ? `<span class="bl-cat">${esc(p.category)}</span>` : ''}<span>${fmtDate(p.date)}</span><span>${p.mins} min read</span></div>
<h3><a href="${url}">${esc(p.title)}</a></h3><p>${esc(ex)}</p><a class="bl-more" href="${url}">Read more →</a></div></article>`;
}

function blogIndexPage(page, total) {
  const slice = posts.slice((page - 1) * BLOG_PER_PAGE, page * BLOG_PER_PAGE);
  const url = page === 1 ? '/blog/' : `/blog/page/${page}/`;
  const pager = total > 1 ? `<nav class="bl-pager">${page > 1 ? `<a href="${page === 2 ? '/blog/' : `/blog/page/${page - 1}/`}">← Newer</a>` : ''}<span>Page ${page} of ${total}</span>${page < total ? `<a href="/blog/page/${page + 1}/">Older →</a>` : ''}</nav>` : '';
  const main = `<nav class="ld-crumbs"><a href="/">Home</a><span>›</span><b style="color:#555">Blog</b></nav>
<div class="bl-head"><h1>Lucknow Blog</h1><p>Food, places, events, hotels and health guides for Lucknow.</p></div>
${slice.length ? `<div class="bl-grid">${slice.map(blogCard).join('\n')}</div>` : '<div class="empty-state">No blog posts yet. Please check back soon.</div>'}
${pager}`;
  return layout({
    title: page === 1 ? 'Lucknow Blog – Food, Places, Events & Guides | LucknowCity.in' : `Lucknow Blog – Page ${page} | LucknowCity.in`,
    desc: 'Read the LucknowCity.in blog: Lucknow food guides, places to visit, hotels, events and local tips.',
    canonical: url, body: shell(main),
  });
}

function blogPostPage(p) {
  const url = `/blog/${p.slug}/`; const full = SITE_URL + url;
  const hasCover = p.cover_image && safeUrl(p.cover_image);
  const bodyHtml = mdBlog(p.body);
  const title = p.meta_title || `${p.title} | LucknowCity.in Blog`;
  const desc = p.meta_description || trunc(strip(p.excerpt || bodyHtml), 158);
  const keywords = p.meta_keywords || p.tags.join(', ');
  const related = posts.filter((x) => x.slug !== p.slug).slice(0, 3);
  const shareText = encodeURIComponent(`${p.title}\n${full}`);
  const main = `<article class="bl-post">
<nav class="ld-crumbs"><a href="/">Home</a><span>›</span><a href="/blog/">Blog</a><span>›</span><b style="color:#555">${esc(trunc(p.title, 60))}</b></nav>
<header class="bl-post-head">
${p.category ? `<span class="bl-cat">${esc(p.category)}</span>` : ''}
<h1>${esc(p.title)}</h1>
<div class="bl-byline">${p.author ? `<span>✍️ ${esc(p.author)}</span>` : ''}<span>📅 ${fmtDate(p.date)}</span><span>⏱️ ${p.mins} min read</span></div>
</header>
${hasCover ? `<figure class="bl-cover"><img src="${esc(p.cover_image)}" alt="${esc(p.cover_alt || p.title)}" fetchpriority="high"></figure>` : ''}
<div class="bl-body">${bodyHtml}</div>
${p.tags.length ? `<div class="ld-tags bl-tags">${p.tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
<div class="ld-share bl-share"><b>Share:</b><a class="wa" href="https://wa.me/?text=${shareText}" target="_blank" rel="noopener">WhatsApp</a><button type="button" onclick="navigator.clipboard&amp;&amp;navigator.clipboard.writeText('${esc(full)}');this.textContent='Copied ✓'">Copy link</button></div>
</article>
${related.length ? `<section class="ld-similar"><h2>More from the blog</h2><div class="bl-grid">${related.map(blogCard).join('')}</div></section>` : ''}`;
  const img = hasCover ? (/^https?:/.test(p.cover_image) ? p.cover_image : SITE_URL + p.cover_image) : undefined;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: desc,
    mainEntityOfPage: full, url: full, datePublished: p.date, dateModified: p.updated || p.date,
    ...(img ? { image: img } : {}), ...(keywords ? { keywords } : {}),
    author: { '@type': 'Person', name: p.author || 'LucknowCity.in' },
    publisher: { '@type': 'Organization', name: 'LucknowCity.in', url: SITE_URL },
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE_URL + '/blog/' },
      { '@type': 'ListItem', position: 3, name: p.title, item: full }],
  }];
  return layout({
    title, desc, keywords, canonical: url, body: shell(main), ogImage: hasCover ? p.cover_image : '', type: 'article', published: p.date,
    head: ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n'),
  });
}

function rssFeed() {
  const x = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>LucknowCity.in Blog</title><link>${SITE_URL}/blog/</link><description>Lucknow food, places, events and guides</description>\n` +
    posts.slice(0, 30).map((p) => `<item><title>${x(p.title)}</title><link>${SITE_URL}/blog/${p.slug}/</link><guid>${SITE_URL}/blog/${p.slug}/</guid><pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate><description>${x(trunc(strip(p.excerpt || mdBlog(p.body)), 300))}</description></item>`).join('\n') + '\n</channel></rss>\n';
}

/* ------------------------------------------------------------------ run */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
copyDir(path.join(ROOT, 'admin'), path.join(DIST, 'admin'));
copyDir(path.join(ROOT, 'public'), DIST);              // favicon.ico, verification files, etc.

/* push categories / areas from data files into app.js */
let app = fs.readFileSync(path.join(DIST, 'assets/app.js'), 'utf8');
app = app.replace(/^var CATS=\[.*\];\s*$/m, 'var CATS=' + JSON.stringify(cats.map((c) => ({ ic: c.ic, label: c.label }))) + ';');
app = app.replace(/^var AREAS=\[.*\];\s*$/m, 'var AREAS=' + JSON.stringify(areasData) + ';');
if (site.category_order && site.category_order.length) app = app.replace(/^var LC_ORDER=\[.*\];\s*$/m, 'var LC_ORDER=' + JSON.stringify(site.category_order) + ';');
fs.writeFileSync(path.join(DIST, 'assets/app.js'), app);

write('index.html', homePage());
for (const l of listings) write(`listing/${l.slug}/index.html`, listingPage(l));
for (const c of cats) {
  const items = listings.filter((l) => l.cat.toLowerCase() === c.label.toLowerCase());
  write(`category/${slugify(c.label)}/index.html`, categoryPage(c, items));
}
write('search/index.html', searchPage());
const blogPages = Math.max(1, Math.ceil(posts.length / BLOG_PER_PAGE));
for (let n = 1; n <= blogPages; n++) write(n === 1 ? 'blog/index.html' : `blog/page/${n}/index.html`, blogIndexPage(n, blogPages));
for (const p of posts) write(`blog/${p.slug}/index.html`, blogPostPage(p));
write('blog/rss.xml', rssFeed());
for (const p of pages) write(`${p.slug}/index.html`, staticPage(p));

/* data for the homepage JS + search */
write('listings.json', JSON.stringify(listings.map((l) => ({
  slug: l.slug, title: l.title, cat: l.cat, area: l.area, image: l.image || '', phone: l.phone || '',
  tags: l.tags, about: trunc(strip(l.about || l.description || ''), 220), open: l.open !== false,
  free: !!l.free, date: l.date || '', book_url: l.book_url || '', slider: !!l.slider,
}))));

/* 404 */
write('404.html', layout({ title: 'Page not found | LucknowCity.in', desc: 'Page not found', canonical: '/404.html', noindex: true,
  body: shell('<div class="single-page" style="text-align:center"><h1>Page not found</h1><p style="margin:12px 0 20px">The page you are looking for does not exist.</p><a class="btn-orange" style="display:inline-block;text-decoration:none" href="/">Go to Home</a></div>') }));

/* sitemap + robots */
const urls = ['/', '/blog/', ...posts.map((p) => `/blog/${p.slug}/`), ...cats.map((c) => `/category/${slugify(c.label)}/`), ...listings.map((l) => `/listing/${l.slug}/`), ...pages.map((p) => `/${p.slug}/`)];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /search/\nSitemap: ${SITE_URL}/sitemap.xml\n`);

/* redirects for old Blogger links (Cloudflare Pages / Netlify format) + CNAME for GitHub Pages */
if (exists('data/redirects.txt')) write('_redirects', read('data/redirects.txt'));
if (site.github_pages_cname) write('CNAME', SITE_URL.replace(/^https?:\/\//, '') + '\n');
write('.nojekyll', '');

console.log(`✓ Built ${posts.length} blog posts, ${listings.length} listings, ${cats.length} categories, ${pages.length} pages → dist/`);
