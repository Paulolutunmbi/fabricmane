# Fabricmane — Project Memory

Update this file after every task. Keep it short and current.

## Decisions (locked)
- Build tools: Antigravity first, now Claude Code. Stack: Next.js 16.4 App Router (`cacheComponents` on), TypeScript, Tailwind v4, MongoDB Atlas/Mongoose, Cloudinary, Groq, Vercel.
- AI model: `openai/gpt-oss-120b` via `GROQ_MODEL`; test `openai/gpt-oss-20b` as cheaper alternative.
- No payments, checkout, availability status or quantity/ordering by unit. Enquiries go to WhatsApp only.
- **Prices (28 Oct 2026):** show the price with its basis ("₦162,000 · for 5 yards", "per yard", "per set", "for 4 yards") from `priceUnit`; no price => "Enquire for Price". Same photo with several prices => highest. Different photos sharing a name keep their own prices. Expired promo (Glazed Quality Wax) => Enquire for Price.
- **Colours (28 Oct 2026):** logo red #E32F2D on white is the only accent. No gold, beige or warm-neutral accents.
- **Logos:** in `public/logos/` (logo, favicon, social). See `design.md` for paths.
- **Customer photos:** 16 records (FB-000194..000210 except FB-000197) have `type: "customer_photo"`. Published, but never part of the catalogue, counts or filters. Used for a separate testimonials section. Never delete them.
- Every fabric has a permanent ID (`FB-000123`) and URL `/f/FB-000123`.
- Imported images start as `needs_review`. Unnamed ones stay in review.
- Single owner account. AI writes require owner confirmation.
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
- Not started: storefront (`src/app/page.tsx` is still the stock page), admin, AI assistant, `lib/db.ts`, zod schemas, design tokens/fonts, `next.config.ts` Cloudinary host, deploy.
- Current phase: 2 (storefront), after foundation items in Phase 0.

## Known issues
- `scripts/lib/hints.ts` `suggestCategory` returns junk (weekday + price folder names, "Fri", "Edited"). No real `category` yet: needs the approved list and a backfill.
- 32 unnamed fabrics need names (admin review queue).
- `fabric-metadata.json` was generated on the old laptop. The staging copy here lacks 21 photos from three long-path folders, so do NOT regenerate it here without them (it would drop those entries).
- Planned index `{ type, status, category }` is not created yet.
- `manifest.json`, `old-import-report.json`, `verify-report.json`, `folders-report.csv`, root `import-fabrics.js` and `verify-images.mjs` are old/generated files still tracked in git (cleanup pending). `manifest.json` IDs do not match the database.
- `mongodb` dependency is unused (Mongoose is enough).
- Supplied `head-snippet.html` / `site.webmanifest` use `/favicon/...` and `/social/...` but files live under `/logos/...`.
- Two source photos were truncated JPEGs; repaired copies are in `assets-local/failed-upload-repair/` (originals untouched).

## Ideas (not in scope)
- A "starting from" label for "Price starts at" items (e.g. Blue Cotton Cashmere).
