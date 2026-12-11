# LucknowCity.in — GitHub version (Blogger theme ka same design)

Listing URL: `lucknowcity.in/listing/sharma-chai/` — hamesha fix rahega.

## Folder
| Folder / file | Kaam |
|---|---|
| `content/listings/*.json` | Har listing ek file (admin panel se banti hai) |
| `content/pages/` | About, Contact, Privacy, Terms |
| `data/` | Categories, Areas, Site settings, Redirects |
| `templates/` | Header, Hero, Sidebar, Footer (Blogger theme se) |
| `assets/` | style.css, app.js, uploads (photos) |
| `admin/` | `/admin` panel |
| `build.js` | Poori website banata hai (`node build.js` -> `dist/`) |


## Local test (optional)
    node build.js
    npx serve dist

## Live karne ke steps
1. GitHub par naya repo banao (jaise `lucknowcity`) aur ye saari files upload karo.
2. `admin/config.yml` me `repo: YOUR-GITHUB-USERNAME/lucknowcity` ko apne repo se badlo.
3. **Cloudflare Pages** -> Create project -> GitHub repo connect:
   - Build command: `node build.js`
   - Output directory: `dist`
4. Cloudflare Pages -> Custom domains -> `lucknowcity.in` add karo, DNS wahi batayega.
   (Blogger se custom domain pehle hata do.)
5. Admin login ke liye GitHub token: GitHub -> Settings -> Developer settings -> Fine-grained token
   -> sirf is repo ko select karo -> Permission: **Contents: Read and write**.
6. `https://lucknowcity.in/admin/` kholo -> "Sign in with GitHub token" -> token paste.
7. Listings -> New Listing -> Save/Publish. 1-2 minute me site par live.

## GitHub Pages chahiye?
`.github/workflows/deploy.yml` already hai. Repo Settings -> Pages -> Source: GitHub Actions.
`data/site.json` me `github_pages_cname` ko true karo.

## Reviews / ratings / "List Business" form
Wahi Firebase project (`lucknow-travel`) use hota hai jo Blogger theme me tha.
Naye listing ki rating key = listing ka slug. Firebase Console -> Firestore me
`listingRequests` collection me businesses ki requests aati hain.

## Old Blogger links
`data/redirects.txt` me `/purana-link  /naya-link  301` likho (Cloudflare Pages ke liye).

## Naye changes (December 2026)
- **Full width** website (left/right gap: `assets/custom.css` me `--gap`), sidebar hata diya.
- **Sirf 5 categories**: Events, Places to Visit, Hotels, Restaurants, Doctors (`data/categories.json`).
- **Listing page** naya design: top par **Ad banner**, bada hero, Contact card, map, gallery, similar listings, mobile Call bar.
- **Ad banner**: `Admin > Settings > Website settings > Ad banner` me image URL daalo (sab listing pages par),
  ya kisi listing me alag `AD banner image URL` daalo. Size: 1200 x 250 px.
- **Images URL se**: admin me photo upload nahi, direct image link (https://...jpg) paste karte hain.
- **Bulk upload**: `data/listings-template.csv` Excel me bharo, phir `node tools/import-csv.js file.csv`.

## Blog (daily posts)
Admin -> **Blog Posts** -> New Blog Post. Fields: Title, **URL slug (manual)**, **Meta title**, **Meta description**,
**Meta keywords**, date, author, category, cover image URL, excerpt, tags, content, draft.
Post link: `lucknowcity.in/blog/<slug>/`. Blog list: `/blog/` (12 per page), RSS: `/blog/rss.xml`.
Sitemap me blog posts apne-aap judte hain.

## Baad me kuch badalna ho to (repo delete NAHI karna)
- **Listings / Blog / Pages / Settings**: sirf Admin panel se. GitHub kholne ki zarurat nahi.
- **Design / code (jo main bhejta hu)**: GitHub repo -> Add file -> Upload files -> sirf badli hui files
  (folder ke saath) drag karo -> Commit. Same naam ki file **replace** ho jati hai.
- Apni likhi hui `content/` aur `data/` folders ko purani zip se overwrite **mat** karo.

## Cloudflare
`wrangler.jsonc` ko hatana mat: ye Cloudflare ko batati hai ki tayyar site `dist` folder me hai.
Build command: `node build.js`   |   Deploy command: `npx wrangler deploy`
