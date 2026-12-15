# Fabricmane — Project Memory

Update this file after every task. Keep it short and current.

## Decisions (locked)
- Build tools: Antigravity first, now Claude Code. Stack: Next.js 16.4 App Router (`cacheComponents` on), TypeScript, Tailwind v4, MongoDB Atlas/Mongoose, Cloudinary, Groq, Vercel.
- AI model: `openai/gpt-oss-120b` via `GROQ_MODEL`; test `openai/gpt-oss-20b` as cheaper alternative.
- No payments, checkout, availability status or quantity/ordering by unit. Enquiries go to WhatsApp only.
- **Prices (28 Oct 2026):** show the price with its basis ("₦162,000 · for 5 yards", "per yard", "per set", "for 4 yards") from `priceUnit`; no price => "Enquire for Price". Same photo with several prices => highest. Different photos sharing a name keep their own prices. Expired promo (Glazed Quality Wax) => Enquire for Price.
- **Colours (28 Oct 2026):** logo red #E32F2D on white is the only accent. No gold, beige or warm-neutral accents.
- **Logos:** in `public/logos/` (logo, favicon, social). See `design.md` for paths.
- **Categories (28 Oct 2026):** one top-level section called "Fabrics" (never "General"); no Men/Ladies tabs and no audience field. 13 material categories: Lace, Velvet, Brocade & Damask, Mesh, Wax, Wool, Organza, Silk, Cashmere, Head-tie, Chiffon, Jacquard, Cotton. Rules live in `src/lib/taxonomy.ts` (first match wins). `category` holds the slug. Men's fabrics keep their full names inside their material category and are found by searching "men". Fabrics with no category word (105) stay uncategorised but published. Do not add Appliqué, Embroidered & Beaded or Italian Stock.
- **Customer photos:** 20 records, `CP-0001` to `CP-0020`, `type: "customer_photo"`. Published, but never part of the catalogue, counts or filters. Used for the testimonials section. CP-0001..0016 renumbered from FB-000194..000210 in the 6 Dec 2026 reset; CP-0017..0020 added 8 Dec 2026 by `scripts/add-testimonials.ts` (DSC_2403, DSC_0572, DSC_1449, DSC_2251 from "Festive 2025", landscape, 1600x1067 in `fabricmane/fabrics`; re-runnable, skips known hashes). New CP IDs are written by hand, never from the fabric counter; `verify-catalogue.ts` checks CP-0001..CP-00NN with no gaps.
- **Home hero (8 Dec 2026):** 15 Looks from "Festive 2025", in this order: DSC_0490, DSC_0615, DSC_0668, DSC_1158, DSC_1305, DSC_1833, DSC_1909, DSC_1931, DSC_2037, DSC_2109, DSC_2134, DSC_2221, DSC_2276, DSC_2306, DSC_2330. All portrait (2400x3600 in `fabricmane/looks`), caption "The Fabric Mane", button "Shop fabrics", link `/fabrics/all`. From 768 px a portrait slide shows the whole photo over a blurred copy; phones use object-cover.
- **Testimonials display (8 Dec 2026):** cards share one height (360 px; phones min(93vw, 390px)), width follows the photo (2:3 kept for near-2:3 photos), max 85vw. The row is endless (`ScrollRow` `loop`, copies aria-hidden + inert, wrap math in `src/lib/scroll.ts`); reduced motion = one plain copy. CP-0016 (1712x1144) was already landscape and now shows whole instead of cropped.
- Every fabric has a permanent ID (`FB-000123`) and URL `/f/FB-000123`. IDs restarted at FB-000001 on 6 Dec 2026; they are never reused and rise with every import, so the highest ID is the newest fabric. Default sort everywhere = newest first; a category's cover = its newest fabric (`CATEGORY_COVERS` is empty).
- **Weekly stock (6 Dec 2026):** one SyncBatch per Drive week ("2026-W49.1"); Weeks kept = 20; publishing a new week retires the oldest (fabrics archived, Cloudinary images deleted). Only the newest week is `newArrival`. "Ask me first" is on. Schedule (8 Dec 2026): Tuesdays 12:00 noon Lagos = cron `0 11 * * 2` (UTC); the week comes from the Lagos date at run time.
- Imported images start as `needs_review`. Unnamed ones stay in review.
- Single owner account (env credentials only). AI bulk/destructive writes require owner confirmation in code.
- Local originals stay in `assets-local/` and are never pushed to GitHub.
- Any further import or bulk database write: dry run first, show exact filter and counts, wait for the owner's OK.

## The ₦59K Gift campaign (built 9 Dec 2026, branch `feat/gift-campaign`, not merged yet)
- **Owner-approved exception to "no payments/ordering"**: a limited gift-box campaign with an order form. Payment is a bank transfer confirmed on WhatsApp; there is still no online payment. Launch checklist: `docs/gift-campaign.md`.
- Facts from the owner: 100 boxes; ₦59,000 a box; 10+ boxes 10% off (₦53,100); free delivery in Lagos; outside Lagos ₦10,000 per delivery address; 10+ boxes and orders from abroad get a delivery quote on WhatsApp (no total). Cut-offs 20 Dec (outside Lagos) and 23 Dec (Lagos). Campaign ends 24 Dec 2026 23:59 Lagos. Bank: Polaris Bank, Trisync Limited, 4010006505. Campaign WhatsApp 2348130473996 (not the business number). Options: The Matriarch, The Celebrant, The Grace, The New Dawn.
- **All numbers, dates, options and Sheet header names live in `src/lib/gift/settings.ts`** (comment block at the top says which line to change).
- MongoDB (`giftorders`) is the source of truth; the Google Sheet is a mirror (columns found by header name, RAW append, retries, catch-up of up to 5 unsent orders per new order, `scripts/gift-sync-sheet.ts`). Refs GIFT-0001 (counter `giftOrder`); test mode (`GIFT_TEST_MODE=1`, local/preview only) uses TEST-0001 (counter `giftOrderTest`); test orders go to the "Test orders" tab (removed, then restored 10 Dec 2026; never counts towards boxes left). The order email always ends with the Sheet link (from `GIFT_SHEET_ID`). Delivery fee outside Lagos and the bulk discount are owner-editable on the admin page ("Gift" panel, collection `giftprices`, cache tag `gift-prices`); settings.ts holds only their starting values. All gift orders were wiped on 10 Dec 2026 (`scripts/gift-reset.ts`). On 11 Dec 2026 the only order, placed with test mode off on 10 Dec, was renamed GIFT-0001 -> TEST-0001 (DB and "Test orders" tab) and the `giftOrder` counter was deleted, so the first real order is GIFT-0001; `giftOrderTest` is at 1.
- Confirmation is `/gift/thanks/<token>` (24 random bytes), never the ref; no-store, noindex, no-referrer; shows no recipient details or card message.
- Spam: honeypot, signed form-start stamp (under 3 s refused), 5 orders/hour and 20/day per HMAC'd IP (`giftratehits`, TTL 1 day).
- Env: `GIFT_SHEET_ID`, `GIFT_SHEET_TAB`, `GIFT_TEST_MODE`, `GIFT_SECRET` (falls back to `ADMIN_SESSION_SECRET`), `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `GIFT_EMAIL_REPLY_TO`, `GIFT_NOTIFY_EMAIL`, `GIFT_EMAILS_START_AT` (email is Brevo only since 15 Dec 2026).
- Placeholders still in place: fabric IDs FB-01..FB-04 and the 4 photos (`photo: null` shows a plain tile with the name). Lines marked `// WORDING: owner to confirm` wait for the owner.
- Tested 9 Dec 2026 with `next start` in "no sheet" mode (no `GIFT_SHEET_ID` yet); 14 test orders made, then deleted.

## Business facts (supplied by owner; do not add others)
- Brand: The Fabric Mane. Instagram/Threads: @thefabricmane.
- WhatsApp: 2348032006495 (set in `WHATSAPP_NUMBER`).

## Still needed from owner
- Approved categories (a clean list by fabric type, not weekday), domain, admin credentials, production hosting account, a new delivery date (16 Oct 2026 has passed).

## Catalogue reset and history import (6 Dec 2026)
- Backup before the reset: `backups/2026-12-06T18-53-01-895Z` (JSON of every catalogue collection; git-ignored; the only copy: keep it).
- Reset: 1,059 old fabric records and their 1,059 Cloudinary images deleted, 26 old batches and 6 sync logs deleted; 16 customer photos kept (CP-0001..0016); counter reset.
- History import from the Drive "2026" folder: weeks 48, 47, 45, 44, 43, 38, 37, 36, 35, 34, 33, 32, 31, 30, 27, 23, 22, 20, 19, 17 (26 left out on purpose). Planned 884 photos; **883 imported**, 2 resized (over 10 MB); not imported: 32 unnamed, 19 identical duplicates, 3 look-alikes (same photo saved again, `scripts/lib/phash.ts`).
- 1 photo failed (Cloudinary timeout on a bad connection): Week 44 "Exquisite 3D rhinestone embroidery_N179000/5yards" `e1497cf0-...png`. Its upload had reached Cloudinary anyway as `fabricmane/fabrics/e89f18fb90deb6bc619b6050` with no record; that stray image was deleted on 7 Dec 2026 (no collection referenced it), and Cloudinary now matches the database (890 = 890). The photo is still not on the site. Do NOT re-run `bootstrap-import.ts` to add it (it would give that photo the highest ID and move newArrival back to Week 48); add it by hand if wanted.
- Week 49 sync: 40 new fabrics (3 more were the same files as older weeks), published with `scripts/publish-batch.ts`; it removed exactly `2026-W17.1` (49 fabrics, 49 images).
- Result (`scripts/verify-catalogue.ts`): 874 published fabrics in 20 live weeks (19, 20, 22, 23, 27, 30-38, 43-45, 47-49), newest FB-000924. Lace 285, no category 188, Velvet 94, Mesh 73, Wool 58, Wax 43, Organza 42, Brocade & Damask 40, Silk 22, Cotton 18, Chiffon 9, Cashmere 2.
- The admin Stock page shows run counts, batches by week ("Weeks on the site: N of 20"), "Removed recently", and a Clear log button; weeks already fetched are no longer offered for a hold.
- Removed (7 Dec 2026): `scripts/archive-fabrics.ts`, `scripts/import-fabrics.ts` and their npm scripts (`archive:dry`, `archive:apply`, `import:dry`, `import:test`, `import`); the npm shortcuts `reset:catalog` and `bootstrap` (the scripts stay; run them with `npx tsx`); the unused `src/components/CategorySections.tsx`; the Blue Cotton Cashmere archive task (obsolete after the 6 Dec reset).

## Progress (as of 28 Oct 2026, before the reset: numbers below are history)
- Done: importer; full import (1087 records) plus 2 repaired uploads (FB-001088, FB-001089); price basis saved for every price; customer photos tagged; catalogue published.
- Database now: 1089 records. Published fabrics 1041, published customer photos 16, `needs_review` 32 (fabrics with no name, from `drive-download-*/Fri_`, `Wed_`, etc. folders).
- All image URLs are on res.cloudinary.com. No duplicate IDs or content hashes. Counter = 1089.
- Categories backfilled: 936 fabrics have a `category` slug (Lace 440, Velvet 84, Brocade & Damask 71, Mesh 70, Wax 60, Wool 56, Organza 42, Silk 33, Cashmere 25, Head-tie 19, Chiffon 16, Jacquard 11, Cotton 9); 105 uncategorised.
- Storefront built (28 Oct 2026): `/`, `/fabrics`, `/fabrics/all`, `/fabrics/[category]`, `/f/[fabricId]`, `/search`, `GET /api/fabrics` (Load more). Testimonials use the 16 customer photos. Waiting for owner review.
- Storefront polish (28 Oct 2026): shared `ScrollRow` (arrows that hide at the ends, fading edges, swipe; autoplay only for the testimonials carousel, paused on hover/touch/focus and off for reduced motion); Instagram, Threads and WhatsApp icon links in the footer and the home contact band; animated brand heading and hero crossfade (CSS only); category cover photos chosen by hand in `src/lib/covers.ts` (IDs only; data still comes from MongoDB; falls back to a random fabric of the category if a cover is unpublished). `devIndicators` is off.
- New `archived` status for duplicates. Blue Cotton Cashmere: keep FB-000592 and FB-000600; the other 10 published records (FB-000593 to 599, 601, 602, 001088) wait for the owner's OK before `npm run archive:apply`.
- Admin built (29 Oct 2026): chat-based admin at admin.fabricmane.com (localhost: /admin). Code in `src/lib/admin/*`, `src/app/admin`, `src/app/api/admin/*`, `src/proxy.ts` (Next 16 name for middleware), prompt in `src/lib/admin-assistant-prompt.ts`. The model never sees photos (text only) and cannot confirm its own proposals: Confirm button or typed "yes" calls `/api/admin/proposals/[id]/confirm`. Storefront pages live in the `(site)` route group (own layout); `/admin` has its own layout. Cache tags: `fabrics`, `site-content`. Tested against a scratch database (`fabricmane_admin_scratch`, dropped afterwards), never the live one.
- Not started: deploy, security headers on the storefront, dynamic categories (next step, own commit; slugs never change, deleting a category with fabrics is blocked).
- Current phase: 2 (storefront review), then 3 (admin) only after the owner approves.

## Known issues
- Storefront soft 404: an unknown category or invalid fabric ID shows the not-found page (noindex) but returns HTTP 200 (`dynamicParams` is not allowed with Cache Components).
- `NEXT_PUBLIC_SITE_URL` is `http://localhost:3000` locally; WhatsApp links show it until the real domain is set.
- Run `next build`/`dev`/`start` from the lowercase folder `C:\Users\USER\Coding\fabricmane` (path casing otherwise breaks React; see Claude memory).
- Security: `next` 16.4.3 is installed, and Next now reports a known advisory for it (the first `npm run build` stops with SecurityFatalError, and a retry builds). Upgrade in a separate commit after the owner's OK.
- Still open after the reset: switch the weekly sync to the new year-folder layout, re-enable the GitHub workflow.
- Home hero looks and testimonial photos are shuffled per request on the server (8 Dec 2026): `await connection()` + `shuffle()` (`src/lib/shuffle.ts`, Fisher-Yates on a copy) inside `<Suspense>`, so the rest of `/` stays prerendered. `getLooks()`/`getTestimonials()` stay cached; nothing is written. The first slide can repeat between two visits by chance (1 in 15).
- `fabricmane/landing-candidates` on Cloudinary still holds the 41 previews: clean up with `landing:publish -- --cleanup` only when Paul says so.
- Not checked in a browser yet (8 Dec 2026): smoothness of the endless testimonial row, touch swipes across the wrap point (iOS momentum), the portrait hero look on desktop, and (8 Dec 2026) that the hero and testimonials keep moving under the mouse and pause only for touch and keyboard focus (focus-visible).
- `LANDING_FOLDER_ID` (7 Dec 2026, `.env.local` only, blank in `.env.example`): Drive folder id of **"Festive 2025 with The FabricMane"** (owner's decision, 7 Dec 2026; about 2,000 event photos at several depths), the source of the home hero photos. Access works (the earlier 404 was the id pasted twice; fixed). `npm run landing:candidates` finds the 41 wanted photos (`WANTED_NAMES` in `scripts/lib/landing.ts`), uploads previews to Cloudinary `fabricmane/landing-candidates` and writes `reports/landing-candidates.{html,md,json}`. `npm run landing:publish -- --pick "DSC_0490,DSC_0615=lace" [--dry-run] [--cleanup]` turns the picks into Looks (`sourceFile` "drive:<file>", images in `fabricmane/looks`); dry run first, and `--cleanup` only on the owner's word.
- 32 unnamed fabrics need names (admin review queue).
- `fabric-metadata.json` was generated on the old laptop. The staging copy here lacks 21 photos from three long-path folders, so do NOT regenerate it here without them (it would drop those entries).
- Planned index `{ type, status, category }` is not created yet.
- Cleaned up (28 Oct 2026): `manifest.json`, `old-import-report.json`, `verify-report.json` and `folders-report.csv` are no longer tracked (git-ignored, still on disk); root `import-fabrics.js` and `verify-images.mjs` were deleted (replaced by `scripts/import-fabrics.ts`). `manifest.json` IDs never matched the database.
- Removed 7 Dec 2026 (finished one-off jobs; they live in git history): `scripts/publish-fabrics.ts`, `scripts/backfill-categories.ts`, `scripts/backfill-price-sort.ts`, `scripts/import-looks.ts`, `scripts/looks.json`, `reports/inspect-folders.txt`, and their npm scripts (`catalogue:*`, `categories:*`, `pricesort:*`, `looks:*`).
- Removed the unused `mongodb` dependency (Mongoose brings its own driver). `groq-sdk` stays: it is for the admin assistant (Phase 4).
- Supplied `head-snippet.html` / `site.webmanifest` use `/favicon/...` and `/social/...` but files live under `/logos/...`.
- Two source photos were truncated JPEGs; repaired copies are in `assets-local/failed-upload-repair/` (originals untouched).

## Ideas (not in scope)
- A "starting from" label for "Price starts at" items (e.g. Blue Cotton Cashmere).
