# Fabricmane — Design System

## Brand direction
Use the REAL logo, already in `public/logos/` (served at `/logos/...`):
- Header/footer: `/logos/logo/logo-full-500w.png` (transparent; `-250w`, `-1000w`, `-2000w` also exist; `logo-full-white-bg.jpg` is a flat white-background copy).
- Icon only: `/logos/logo/icon-256.png`, `icon-512.png`, `icon-1024.png`.
- Favicons and PWA icons: `/logos/favicon/` (`favicon.ico`, 16/32/48/64/96/192/512 PNGs, `apple-touch-icon.png`, `maskable-192/512.png`, `site.webmanifest`).
- Social share image: `/logos/social/og-image-1200x630.png`; profile image `/logos/social/profile-800.png`.
- Note: the supplied `head-snippet.html` and `site.webmanifest` reference `/favicon/...` and `/social/...`, but the files live under `/logos/...`. Use the `/logos/` paths (wire them through Next metadata, not by pasting the snippet).
Page background is pure WHITE. **The logo's red (#E32F2D) is the only accent colour (decided 28 Oct 2026).** No gold, beige or warm-neutral accents. Text is the logo's near-black. Typography matches the logo's bold, tight grotesque wordmark. The fabric photographs are the hero.
Avoid: gold or beige palettes, serif display fonts, purple, blue gradients, neon, glassmorphism, SaaS-style cards, stock illustrations, emoji in UI.
Signature motif: the logo's red lattice. Use it sparingly (hero graphic, divider band, empty states, favicon). Do not tile it behind content.

## Tokens (sampled from the logo)
| Token | Value |
|---|---|
| --bg | #FFFFFF |
| --text | #201414 |
| --muted | #6F6764 |
| --line | #E6E6E6 |
| --tile | #F4F4F4 (photo placeholder) |
| --red | #E32F2D (primary accent, buttons, fabric IDs) |
| --red-dark | #B81F1E (hover) |
| --danger | #B3261E |
| --success | #2F6B3F |

## Typography
- One family: Hanken Grotesk (or Inter Tight), weights 400/500/700/800, via `next/font`.
- Headings 800 weight, letter-spacing -0.035em, tight line height. Body 16px, 1.55 line height.
- Sentence case everywhere. No all-caps labels, with one exception: the category above a fabric name on cards is set in small caps.
- Buttons: fully rounded pill, red fill (primary) or black outline (secondary).

## Layout
- Max content width 1200px, 24px mobile gutters, large vertical rhythm (80-120px between sections on desktop).
- Fabric grid: 2 columns mobile, 3 tablet, 4 desktop. Images 4:5 aspect, `object-cover`.
- Rounded photo tiles (14px), pill buttons and chips, 1.5px borders. Minimal shadows. Photos: a 2px border with an even white gap, brand red (`photoFrame.ts`, and `GiftFrame.tsx` for the gift cards and pop-ups). Only on the gift selection pages near-black, with brand red and "✓ Selected" on the chosen option.

## Storefront pages
- **Header:** logo left, nav (Home, Fabrics, Contact), WhatsApp button right; mobile slide-in menu.
- **Home:** full-width hero with a real fabric photo + headline + "View Fabrics" CTA; Featured fabrics; New arrivals; Browse by category; short brand statement (do not invent claims); WhatsApp CTA band; footer.
- **Catalogue (category pages, All fabrics, search):** a "Browse" sidebar on desktop (All fabrics + the 13 categories with counts, the active one in red with a red bar); on phones the same list is a horizontal scroller of chips. A toolbar shows the result count on the left and "Sort by" on the right (Default, Newest, Price: low to high, Price: high to low, Name: A-Z; kept in the URL as ?sort=). Then the grid with "Load more". Cards show the image, the category in red **small caps** (the one place small caps are used; skipped for uncategorised fabrics), the real fabric name, and the price **with its basis** ("₦162,000 · for 5 yards") or "Enquire for Price". The fabric ID is only shown on the fabric page. Only `type: fabric` items appear here. Lazy-load images: only the hero and the first row use `priority`.
- **Fabric page `/f/[fabricId]`:** large image gallery, fabric ID, category, colors, description, price/"Enquire for Price", primary button "Enquire on WhatsApp", Copy link button, related fabrics from the same category.
- **Customer photos (testimonials):** a separate section for `type: customer_photo` records (not in the catalogue grid, counts or filters). No price, no enquiry button. Route to be decided when built.
- **Footer:** Instagram and Threads @thefabricmane, WhatsApp link, nav links.

## Admin
- Calm, functional, same fonts and colors. Left sidebar (Overview, Fabrics, Needs Review, Assistant) collapsing to a bottom/top bar on mobile.
- Fabrics table/grid with search, bulk select for category assignment, inline quick edit.
- Needs Review: grid of unsorted images, multi-select, assign category/colors, publish.
- Destructive actions use a confirm dialog naming the fabric ID.
- Toasts for success/error.

## Assistant UI
- Chat panel with message bubbles, image upload button, typing/loading indicator.
- Suggested prompts as chips.
- Pending actions appear as a **preview card** (old vs new values, fabric ID, thumbnail) with Confirm and Cancel buttons. Label content clearly as "Suggested" vs "Saved".

## Components to build
Button, Input, Select, Chip, FabricCard, FabricGrid, FabricGallery, EnquireButton, SearchBar, CategoryFilter, Header, Footer, Dialog, Toast, Skeleton, EmptyState, ErrorState, PreviewCard, ChatMessage.

## Motion
red outline on image hover. Respect `prefers-reduced-motion`.

## Accessibility
Contrast AA, focus rings in accent-dark, keyboard-operable menus and dialogs, alt text from fabric name/ID/category.