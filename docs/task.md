# Fabricmane — Task List

Work in order. Tick each box when done and lint + build pass. Stop at each STOP and wait for approval.
Deadline: Original date Friday, October 16, 2026 has passed. New date to be confirmed. Priority if time runs short: secure catalogue + core CRUD + WhatsApp enquiry > AI extras.
Last updated: 28 Oct 2026.

## Phase 0 — Foundation
- [x] Inspect existing project and the real image folder; report findings (do not move files)
- [x] Add dependencies, `.env.example`, update `.gitignore` (assets-local, fabric-import-staging, .env*, import-report.json)
- [ ] `lib/db.ts` (cached connection), zod schemas, types
- [x] Fabric model (with `type`, `priceUnit`), counter
- [ ] Design tokens in Tailwind config + fonts + base layout (red #E32F2D only; logos in `public/logos/`)
- STOP: review

## Phase 1 — Image import and data
- [x] `scripts/import-fabrics.ts`: recursive scan, hashing, duplicate skip, Cloudinary upload, DB record after success, resume, report, `--dry-run`, `--limit`
- [x] Dry run, then full import (1087 records), 2 failed uploads repaired and imported (FB-001088, FB-001089)
- [x] Verify data (no duplicate IDs/hashes, all images on Cloudinary)
- [x] Save price with basis (`priceUnit`); same photo with several prices => highest
- [x] Tag the 16 customer photos `type: customer_photo`
- [x] Publish: 1041 fabrics + 16 customer photos; 32 unnamed fabrics stay `needs_review`
- [ ] Clean category taxonomy by fabric type (not weekday), fix `hints.ts`, add `category` slug, backfill (dry run first)
- [ ] Add index `{ type, status, category }` (with owner OK)
- STOP: owner confirms categories

## Phase 2 — Storefront
- [ ] `next.config.ts`: Cloudinary `remotePatterns`; metadata/icons from `/logos/`
- [ ] Header, footer, WhatsApp link helper
- [ ] Home page (featured, new arrivals, categories) using only `type: fabric`
- [ ] Catalogue with search, category filter, pagination; lazy-loaded images; price with basis or "Enquire for Price"
- [ ] `/f/[fabricId]` page with Enquire on WhatsApp + copy link
- [ ] Customer photos (testimonials) section, separate from the catalogue
- [ ] Loading/empty/error states, responsive check
- [ ] Database reads inside `<Suspense>` or `"use cache"` (cacheComponents); verify with `npm run build`
- STOP: review

## Phase 3 — Admin
- [ ] Owner login/logout, middleware, seed script
- [ ] Overview, fabrics list/search, create/edit/delete (with confirm)
- [ ] Image upload (signed), replace, remove
- [ ] Publish/unpublish, featured, new arrival
- [ ] Needs Review screen (the 32 unnamed fabrics) with bulk name/category/color assignment
- STOP: review

## Phase 4 — AI assistant
- [ ] Groq provider wrapper (model from env)
- [ ] Read tools: search, get, list categories, count (fabrics only)
- [ ] Write tools via pending actions + confirm endpoint with revalidation
- [ ] Chat UI with preview cards
- [ ] Rate limiting, error handling, test ambiguity and invalid requests
- STOP: review

## Phase 5 — Delivery
- [ ] Repo cleanup: untrack generated reports and `manifest.json`, remove old root scripts (with owner OK), drop unused `mongodb` dependency
- [ ] Run acceptance tests from PRD section 13
- [ ] Security headers, env audit, no secrets in repo
- [ ] Deploy to Vercel, set env vars, test production
- [ ] Write README (setup, env vars, importer and publish script usage)
