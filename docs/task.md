# Fabricmane — Task List

Work in order. Tick each box when done and lint + build pass. Stop at each STOP and wait for approval.
Deadline: Original date Friday, October 16, 2026 has passed. New date to be confirmed. Priority if time runs short: secure catalogue + core CRUD + WhatsApp enquiry > AI extras.
Last updated: 9 Dec 2026 (The ₦59K Gift campaign built on branch feat/gift-campaign).

## Phase 0 — Foundation
- [x] Inspect existing project and the real image folder; report findings (do not move files)
- [x] Add dependencies, `.env.example`, update `.gitignore` (assets-local, fabric-import-staging, .env*, import-report.json)
- [x] `lib/db.ts` (cached connection), zod schema for the public query, types
- [ ] zod schemas for admin writes (Phase 3)
- [x] Fabric model (with `type`, `priceUnit`), counter
- [x] Design tokens + font (Hanken Grotesk) + base layout (red #E32F2D only; logos in `public/logos/`)
- STOP: review

## Phase 1 — Image import and data
- [x] `scripts/import-fabrics.ts`: recursive scan, hashing, duplicate skip, Cloudinary upload, DB record after success, resume, report, `--dry-run`, `--limit`
- [x] Dry run, then full import (1087 records), 2 failed uploads repaired and imported (FB-001088, FB-001089)
- [x] Verify data (no duplicate IDs/hashes, all images on Cloudinary)
- [x] Save price with basis (`priceUnit`); same photo with several prices => highest
- [x] Tag the 16 customer photos `type: customer_photo`
- [x] Publish: 1041 fabrics + 16 customer photos; 32 unnamed fabrics stay `needs_review`
- [x] Category taxonomy: one "Fabrics" section, 13 material categories (no audience level, no "General"); `hints.ts` fixed; `category` slug backfilled on 936 fabrics; 105 fabrics stay uncategorised (published, in All fabrics and search)
- [ ] Add index `{ type, status, category }` (with owner OK)
- STOP: owner confirms categories

## Phase 2 — Storefront
- [x] `next.config.ts`: Cloudinary image loader + `remotePatterns`; metadata/icons from `/logos/`
- [x] Header, footer, WhatsApp link helper
- [x] Home page (hero, browse by fabric, Discover row, testimonials) using only `type: fabric` for fabrics
- [x] Fabrics page with category sections, All fabrics, category pages, search, "Load more"; lazy-loaded images; price with basis or "Enquire for Price"
- [x] `/f/[fabricId]` page with Enquire on WhatsApp + copy link + related fabrics
- [x] Customer photos (testimonials) section, separate from the catalogue
- [x] Skeleton loaders, empty and error states, reduced-motion support
- [x] Testimonials carousel, social icons, brand animation, category cover photos, scroll arrows (28 Oct 2026)
- [ ] Owner review on phone and desktop (browser check)
- [x] Database reads inside `<Suspense>` or `"use cache"` (cacheComponents); `npm run build` passes (run from the lowercase folder)
- [ ] Security headers, rate limiting on `/api/fabrics` (Phase 5)
- STOP: review

## Phase 3 and 4 — Admin and AI assistant (built as ONE chat-based admin, 29 Oct 2026)
- [x] Login from env only (ADMIN_USERNAME/PASSWORD/SESSION_SECRET), constant-time compare, signed 30-day cookie, DB-backed rate limit (5 failures / 15 min / IP)
- [x] admin.fabricmane.com via `src/proxy.ts` + `src/lib/admin/hostRules.ts`: with ADMIN_HOST and PUBLIC_HOST set, admin paths stay /admin/... on the admin host (/ redirects to /admin; public pages go back to fabricmane.com; noindex), fabricmane.com/admin 308-redirects to the admin host, /api/admin/* is 404 on the public host; /admin works on localhost and previews as before
- [x] Installable PWA (admin only): manifest, hand-written service worker (app shell only, never API or pages), offline page, Install button, iOS hint
- [x] Groq tool-calling assistant: search/get/create/update/bulk_update/move/delete (soft)/images/site content/home slides/undo, all zod-validated
- [x] Two-step confirm in code (stored proposal, confirm only via the button or typed "yes", never a model tool); audit log (AdminLog) and undo of the newest change
- [x] Chat UI: streaming, photo upload (button, drag-drop, paste), preview cards, Recent changes, quick actions, mobile-first
- [x] Storefront reads announcement and social links from the database (siteContent); cache tags so edits show immediately
- [ ] Dynamic categories (create / rename / delete-when-empty, slugs permanent): separate step
- [ ] Seed the 13 categories into the Category collection (`scripts/seed-categories.ts`, dry run first, needs owner OK)
- [ ] Vercel: env vars, add admin.fabricmane.com, DNS record
- STOP: review

## Catalogue reset and history import (4-6 Dec 2026)
- [x] Look-alike duplicates in the history import (`scripts/lib/phash.ts`)
- [x] Newest first everywhere; covers = newest fabric of the category; All fabrics shuffle removed
- [x] Admin Stock page: run counts, batches by week, "Removed recently", Clear log, fetched weeks hidden from holds; `scripts/publish-batch.ts`
- [x] Backup `backups/2026-12-06T18-53-01-895Z`, then reset (1,059 fabrics and images deleted; 16 customer photos kept as CP-0001..0016)
- [x] History import: 883 of 884 photos in 20 weeks (2 resized, 3 look-alikes and 19 identical copies left out)
- [x] Week 49 synced (40 new) and published; removed 2026-W17.1 (49 fabrics, 49 images); 874 published fabrics in 20 live weeks
- [x] `scripts/verify-catalogue.ts`: all checks pass (stray Cloudinary image `e89f18fb90deb6bc619b6050` deleted 7 Dec 2026)
- [ ] 1 photo not imported (Week 44 "Exquisite 3D rhinestone embroidery" PNG, Cloudinary timeout): add it by hand if wanted. Do not re-run bootstrap-import.
- [ ] Switch the weekly sync to the new year-folder layout; re-enable the GitHub workflow
- [x] Landing-page photos: 15 hero slides published 8 Dec 2026 (order in memory.md), portrait slides shown whole from 768 px
- [x] Testimonials: CP-0017..CP-0020 added (`scripts/add-testimonials.ts`), cards follow the photo shape, endless autoplay row
- [ ] Owner check on phone and desktop: endless testimonial row, portrait hero slides
- [ ] Clean up `fabricmane/landing-candidates` (41 previews) when the owner says so (`landing:publish -- --cleanup`)
- [x] Upgrade Next.js to 16.4.6 (fixes the advisories on 16.0.0-16.4.4)

## The ₦59K Gift campaign (9 Dec 2026, branch `feat/gift-campaign`; launch 10 Dec 2026)
- [x] Settings file `src/lib/gift/settings.ts` (price, fee, discount, cut-offs, options, Sheet headers, states)
- [x] Pricing, shared zod validation, Lagos-time cut-off warning, `npm run test:gift` (63 tests)
- [x] Order model, GIFT-/TEST- refs, idempotent `POST /api/gift/orders`, Sheet mirror, email, spam protection
- [x] Banner, menu and footer links, `/gift` page and form, `/gift/thanks/<token>`
- [x] HTTP tests with `next start` (no Sheet connected yet); test orders deleted
- [ ] Owner: Sheet created and shared with the service account; `GIFT_SHEET_ID` in Vercel; optional Brevo email vars
- [ ] Owner: 4 photos and real fabric IDs in the settings; confirm every `WORDING: owner to confirm` line
- [ ] Test order on the preview with `GIFT_TEST_MODE=1` (phone layout, copy buttons, date input), delete test rows, unset test mode, merge to main
- [ ] Browser check on a phone: layout, copy buttons, date picker, "Choose this gift" scroll

## Phase 5 — Delivery
- [x] Repo cleanup: untracked generated reports and `manifest.json`, removed old root scripts, dropped unused `mongodb` dependency
- [ ] Run acceptance tests from PRD section 13
- [ ] Security headers, env audit, no secrets in repo
- [ ] Deploy to Vercel, set env vars, test production
- [x] Write README (setup, env vars, scripts); update it when the admin and deploy steps are done
