#!/usr/bin/env node
/**
 * Bulk-add listings from an Excel/Google-Sheet CSV.
 *   1. Fill  data/listings-template.csv  in Excel / Google Sheets (File > Download > CSV)
 *   2. node tools/import-csv.js path/to/your-file.csv
 *   3. Upload the new files in content/listings/ to GitHub (or commit)  -> site updates.
 * Use | (pipe) to separate many values in tags / highlights / gallery_urls.
 * Existing listings are NOT overwritten unless you add  --overwrite
 */
const fs = require('fs'), path = require('path');
const file = process.argv[2];
const overwrite = process.argv.includes('--overwrite');
if (!file) { console.log('Usage: node tools/import-csv.js your-file.csv [--overwrite]'); process.exit(1); }

function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}
const slugify = (s) => String(s).toLowerCase().replace(/['’]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const list = (s) => String(s || '').split('|').map((x) => x.trim()).filter(Boolean);
const bool = (s, d) => (String(s || '').trim() === '' ? d : /^(1|y|yes|true)$/i.test(String(s).trim()));

const root = path.join(__dirname, '..');
const cats = JSON.parse(fs.readFileSync(path.join(root, 'data/categories.json'), 'utf8')).categories.map((c) => c.label.toLowerCase());
const areas = JSON.parse(fs.readFileSync(path.join(root, 'data/areas.json'), 'utf8')).areas.map((a) => a.name.toLowerCase());

const rows = parseCSV(fs.readFileSync(file, 'utf8'));
const head = rows.shift().map((h) => h.trim().toLowerCase());
const g = (r, k) => (r[head.indexOf(k)] || '').trim();
let added = 0, skipped = 0;
for (const r of rows) {
  const title = g(r, 'title'); if (!title) continue;
  const cat = g(r, 'category'), area = g(r, 'area');
  if (!cats.includes(cat.toLowerCase())) console.warn(`! "${title}": category "${cat}" is not in data/categories.json (it will be created automatically)`);
  if (area && !areas.includes(area.toLowerCase())) console.warn(`! "${title}": area "${area}" is not in data/areas.json`);
  const d = {
    title, cat, area, address: g(r, 'address'), phone: g(r, 'phone'), whatsapp: g(r, 'whatsapp'), hours: g(r, 'hours'),
    website: g(r, 'website'), image: g(r, 'image_url'), gallery: list(g(r, 'gallery_urls')), tags: list(g(r, 'tags')),
    highlights: list(g(r, 'highlights')), about: g(r, 'about'), description: g(r, 'description').replace(/\\n/g, '\n'),
    open: bool(g(r, 'open'), true), featured: bool(g(r, 'featured'), false), date: g(r, 'date'), free: bool(g(r, 'free'), false),
    book_url: g(r, 'book_url'), ad_image: g(r, 'ad_image'), ad_link: g(r, 'ad_link'),
    created: new Date().toISOString().slice(0, 10),
  };
  Object.keys(d).forEach((k) => { if (d[k] === '' || (Array.isArray(d[k]) && !d[k].length)) delete d[k]; });
  const out = path.join(root, 'content/listings', slugify(title) + '.json');
  if (fs.existsSync(out) && !overwrite) { skipped++; console.log('skip (exists):', path.basename(out)); continue; }
  fs.writeFileSync(out, JSON.stringify(d, null, 2) + '\n'); added++;
}
console.log(`Done. ${added} added, ${skipped} skipped.`);
