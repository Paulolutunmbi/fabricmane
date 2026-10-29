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
- **Customer photos:** 16 records (FB-000194..000210 except FB-000197) have `type: "customer_photo"`. Published, but never part of the catalogue, counts or filters. Used for a separate testimonials section. Never delete them.
- Every fabric has a permanent ID (`FB-000123`) and URL `/f/FB-000123`.
- Imported images start as `needs_review`. Unnamed ones stay in review.
- Single owner account (env credentials only). AI bulk/destructive writes require owner confirmation in code.
- Local originals stay in `assets-local/` and are never pushed to GitHub.
- Any further import or bulk database write: dry run first, show exact filter and counts, wait for the owner's OK.

## Business facts (supplied by owner; do not add others)
- Brand: The Fabric Mane. Instagram/Threads: @thefabricmane.
- WhatsApp: 2348032006495 (set in `WHATSAPP_NUMBER`).

## Still needed from owner
- Approved categories (a clean list by fabric type, not weekday), domain, admin credentials, production hosting account, a new delivery date (16 Oct 2026 has passed).

## Progress (as of 28 Oct 2026)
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
- Security: `next` 16.4.0 has critical advisories; upgrade to 16.4.3 (in progress, separate commit).
- 32 unnamed fabrics need names (admin review queue).
- `fabric-metadata.json` was generated on the old laptop. The staging copy here lacks 21 photos from three long-path folders, so do NOT regenerate it here without them (it would drop those entries).
- Planned index `{ type, status, category }` is not created yet.
- Cleaned up (28 Oct 2026): `manifest.json`, `old-import-report.json`, `verify-report.json` and `folders-report.csv` are no longer tracked (git-ignored, still on disk); root `import-fabrics.js` and `verify-images.mjs` were deleted (replaced by `scripts/import-fabrics.ts`). `manifest.json` IDs never matched the database.
- Removed the unused `mongodb` dependency (Mongoose brings its own driver). `groq-sdk` stays: it is for the admin assistant (Phase 4).
- Supplied `head-snippet.html` / `site.webmanifest` use `/favicon/...` and `/social/...` but files live under `/logos/...`.
- Two source photos were truncated JPEGs; repaired copies are in `assets-local/failed-upload-repair/` (originals untouched).

## Ideas (not in scope)
- A "starting from" label for "Price starts at" items (e.g. Blue Cotton Cashmere).
