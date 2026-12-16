# The Fabric Mane

Website for The Fabric Mane, a Nigerian fabric business. Visitors browse fabric photos by type, search them, and enquire about a fabric on WhatsApp. There is no checkout and no payment.

- **Stack:** Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4, MongoDB Atlas (Mongoose), Cloudinary for images, Groq for the planned admin assistant. Deploys to Vercel.
- **Docs:** `docs/` holds the requirements (`prd.md`), architecture, design system, rules, task list and project memory. Read `AGENTS.md` and `docs/rules.md` before changing code: this Next.js version differs from older ones, and its guides are in `node_modules/next/dist/docs/`.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values (never commit real values):

   | Variable | Used for |
   |---|---|
   | `MONGODB_URI` | MongoDB Atlas connection |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`) | image uploads (import scripts and the admin) |
   | `WHATSAPP_NUMBER` | enquiry links, international format without `+` |
   | `NEXT_PUBLIC_SITE_URL` | permanent fabric links inside WhatsApp messages |
   | `GROQ_API_KEY`, `GROQ_MODEL` | the admin assistant (server-side only) |
   | `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | admin sign-in. All three required (secret 32+ characters); the admin refuses to work without them. Never committed. |
   | `ADMIN_HOST`, `PUBLIC_HOST` (Production) | `admin.fabricmane.com` and `fabricmane.com`. With both set, the admin lives only at https://admin.fabricmane.com/admin (fabricmane.com/admin 308-redirects there, /api/admin is 404 on the public host, the admin host serves nothing else and is noindex). Unset (local, previews): routing as before. |
   | `FABRIC_IMPORT_ROOT` | local folder of fabric photos for the importer |

3. `npm run dev` and open http://localhost:3000. The admin is at http://localhost:3000/admin (or http://admin.localhost:3000 to test the real subdomain behaviour and the installable app).

**Windows:** run every `npm` command from the folder's real, lowercase path (`C:\Users\USER\Coding\fabricmane`). Opening it as `FabricMane` makes the build load React twice and fail.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | normal Next.js workflow |
| `npm run import:dry` | scan the photo folder and report; uploads nothing |
| `npm run import -- --limit 10` / `-- --all` | upload new photos to Cloudinary and create records (always dry-run first) |
| `npm run archive:dry -- --name "..." --keep FB-000001` / `archive:apply -- ...` | hide duplicate records (kept in the database, image hash included) |

Every script that writes to the database does a dry run by default and prints exact counts. Run it, check the counts, then apply.

`parse-fabric-names.js` regenerates `fabric-metadata.json` (names and prices read from the photo folder names, keyed by image hash). Run `node parse-fabric-names.js "<photo folder>"` only with the complete photo folder, since the importer and publish scripts read that file.

## How the catalogue works

- Every fabric has a permanent ID (`FB-000123`) and URL (`/f/FB-000123`).
- **Prices** show their basis ("₦162,000 · for 5 yards"); no price shows "Enquire for Price". If one photo has several prices, the highest is used.
- **Categories** come from words in the fabric name (`src/lib/taxonomy.ts`): Lace, Velvet, Brocade & Damask, Mesh, Wax, Wool, Organza, Silk, Cashmere, Head-tie, Chiffon, Jacquard, Cotton. Fabrics with no such word stay uncategorised and show under "All fabrics" and in search.
- **`type`:** `fabric` or `customer_photo`. Customer photos appear only in Testimonials, never in the catalogue, counts or search.
- **`status`:** only `published` records are public. `needs_review` (for example fabrics without a name) and `archived` (duplicates) are hidden.

## Project layout

```
src/app/          pages: home, /fabrics, /fabrics/[category], /fabrics/all, /f/[fabricId], /search, GET /api/fabrics
src/components/   Header, Footer, FabricCard, FabricGrid, ScrollRow (carousel/arrows), SocialLinks, ErrorState, ...
src/lib/          db, models (Fabric, Counter), data queries (fabrics.ts), taxonomy, covers, price, whatsapp
scripts/          importer and one-off maintenance scripts (+ scripts/lib)
public/logos/     brand logo, favicons, social images
assets-local/     local photos and backups (git-ignored)
```

### Admin subdomain (production)
Production sets `ADMIN_HOST=admin.fabricmane.com` and `PUBLIC_HOST=fabricmane.com`. The admin is then https://admin.fabricmane.com/admin; the session cookie is host-only (no Domain), so signing in on the new host is required once. The installed admin app (PWA) from fabricmane.com/admin no longer works: reinstall it from https://admin.fabricmane.com/admin. `SITE_URL` (GitHub secret for `/api/gift/jobs`) and `NEXT_PUBLIC_SITE_URL` (for `/api/revalidate`) must stay the public host: the admin host answers 404 to every API outside /api/admin.
