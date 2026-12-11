# The ₦59K Gift: launch checklist

Built 9 Dec 2026 on branch `feat/gift-campaign`. Target: live Thursday 10 December 2026.
How it works: the buyer fills in the form on `/gift`, the order is saved in MongoDB (always), then copied to the Google Sheet and emailed (if set up). The buyer pays by bank transfer and sends proof on WhatsApp. The owner marks **Paid** in the Sheet; "boxes left" counts those rows.

## Only Paul and the owner can do these
1. **Google Sheets API**: make sure it is enabled in the Google Cloud project of the service account (a test call already got "not found" rather than "API disabled", so it looks enabled).
2. **Create the Sheet** from `gift-orders-template.xlsx` (File > Import in Google Sheets). Keep the tab name `Orders` and the headers in row 1 (24 since The Signature Gift: the template has 23, so run `scripts/gift-add-tier-column.ts` once, see "The Gift tier column" below). Test orders (made with `GIFT_TEST_MODE=1`) go to a second tab, `Test orders`, with the same headers; it never counts towards boxes left.
3. **Share it as Editor with the service account only** (the `client_email` in `GOOGLE_SERVICE_ACCOUNT_JSON`). Never "Anyone with the link".
4. **Vercel env vars** (Production and Preview):
   - `GIFT_SHEET_ID`: the long ID in the Sheet's URL (between `/d/` and `/edit`).
   - Optional: `GIFT_SHEET_TAB` (default `Orders`), `GIFT_SHEET_TAB_TEST` (default `Test orders`).
   - Optional email: `RESEND_API_KEY`, `GIFT_NOTIFY_EMAIL` (comma separated), `GIFT_FROM_EMAIL` (default `The Fabric Mane <onboarding@resend.dev>`, which can only send to the Resend account's own email address).
   - Optional: `GIFT_SECRET` (any long random string). Without it `ADMIN_SESSION_SECRET` is used.
5. **Check the Sheet** locally after adding `GIFT_SHEET_ID` to `.env.local`: `npx tsx scripts/gift-sheet-check.ts` (read only).
6. **Photos and real fabric IDs**: upload the photos to Cloudinary and put each public ID in `photo`, and the real fabric ID (like `FB-000123`) in `fabricId`: The ₦59K Gift in `src/lib/gift/settings.ts` (placeholders FB-01 to FB-04), The Signature Gift in `src/lib/gift/signature-options.ts` (placeholders "Signature 1" to "Signature 4", FB-S1 to FB-S4, names to replace too). Until then the page shows a plain tile with the gift name.
7. **Confirm the wording**: search the code for `WORDING: owner to confirm` and approve or change each line.
8. **Test on the preview deployment** with `GIFT_TEST_MODE=1` (Preview only): place a real order on a phone, check the email (it links to the Sheet) and the WhatsApp button; test orders (TEST-0001, ...) go to the `Test orders` tab. Then run `npx tsx scripts/gift-clear-tests.ts --yes` and delete the test rows by hand.
9. **Production**: make sure `GIFT_TEST_MODE` is NOT set, then merge `feat/gift-campaign` into `main`.

## Changing things later
The **delivery fee outside Lagos** and the **bulk discount** (percent and from how many boxes) are changed on the admin page: **Gift** in the top bar. Saving updates `/gift` and new orders straight away; orders already placed keep their prices. The values in `settings.ts` are only the starting values until the first save.

Everything else is in one file, `src/lib/gift/settings.ts`:

| What | Setting |
|---|---|
| Switch the campaign off now | `active: false` |
| End date (banner and menu go, `/gift` says it has ended, the API refuses orders) | `endsAt` |
| Box price of each tier (59,000 and 99,000) | `boxPrice` in `TIERS` |
| Tier names and descriptions | `name`, `description` in `TIERS` |
| The Signature Gift's fabric options | `src/lib/gift/signature-options.ts` |
| Christmas cut-offs | `cutoffs.lagos`, `cutoffs.outsideLagos` |
| Number of boxes (shared by both tiers for now) | `maxBoxes` |
| A renamed Sheet header | `sheetColumns` |

## The Gift tier column (added 11 Dec 2026)
Orders now carry a tier: **The ₦59K Gift** or **The Signature Gift**. The Sheet has a 24th header, **Gift tier**, right after **Order ref**, in `Orders` and `Test orders`. The website finds columns by header name, so its own writing is not affected by the move. Until the header exists, new orders cannot be written to the Sheet (they stay in MongoDB; `gift-sync-sheet.ts` sends them afterwards).

Run once, before the deploy: `npx tsx scripts/gift-add-tier-column.ts` (dry run), then with `--yes`. It inserts the column (as Insert > Column would), fills "The ₦59K Gift" on the existing order rows and prints the Read me formulas. Then `npx tsx scripts/gift-sheet-check.ts` must say "all 24 headers found".

Everything in the Sheet that depends on column **positions** (template layout; inserting a column shifts them all by one, so they should follow on their own, but check them by eye):

| Where | What | Before | After |
|---|---|---|---|
| Read me B4 (boxes sold) | `=SUMIFS(Orders!$G:$G,Orders!$U:$U,"Paid")` | G = Quantity, U = Payment status | `$H:$H`, `$V:$V` |
| Read me (boxes left) | `=MAX(0,B5-B4)` | reads B4 | unchanged |
| Read me (waiting for payment) | `=COUNTIF(Orders!$U:$U,"Awaiting payment")` | U | `$V:$V` |
| Read me (waiting for a quote) | `=COUNTIF(Orders!$U:$U,"Awaiting delivery quote")` | U | `$V:$V` |
| Orders, Test orders | dropdowns: Delivery area, Corporate, Payment status, Fulfilment status | J, N, U, V | K, O, V, W |
| Orders, Test orders | colour rules on Payment status | U | V |
| Orders, Test orders | filter range | A1:W2001 | A1:X2001 |
| Orders, Test orders | frozen first column (Order ref) | A | unchanged |

Safer Read me formulas that find the columns by header name, so no future column move can break them (paste over the old ones if wanted):
- Boxes sold: `=SUMIFS(INDEX(Orders!A:AZ,0,MATCH("Quantity",Orders!1:1,0)),INDEX(Orders!A:AZ,0,MATCH("Payment status",Orders!1:1,0)),"Paid")`
- Waiting for payment: `=COUNTIF(INDEX(Orders!A:AZ,0,MATCH("Payment status",Orders!1:1,0)),"Awaiting payment")`
- Waiting for a quote: `=COUNTIF(INDEX(Orders!A:AZ,0,MATCH("Payment status",Orders!1:1,0)),"Awaiting delivery quote")`

Read me **text** to update by hand (no script touches it): the example order row (add "Gift tier: The ₦59K Gift"), and "Corporate order = Yes: 10 or more boxes (₦53,100 per box)", which should also say ₦89,100 for The Signature Gift.

In the code nothing reads a column by position: the writer (`sheets.ts` `buildRow`) and the website's boxes-left count (`readPaidBoxes`) look up "Quantity" and "Payment status" by name. Boxes left counts both tiers together (one limit of 100).

## Scripts
- `npx tsx scripts/gift-add-tier-column.ts [--yes]`: adds the "Gift tier" column (one-off, see above).
- `npx tsx scripts/gift-setup-indexes.ts`: creates the indexes of the gift collections (already run on the current database on 9 Dec 2026; run it again on any new database).
- `npx tsx scripts/gift-sheet-check.ts`: read-only Sheet check.
- `npx tsx scripts/gift-sync-sheet.ts`: sends every order that is not in the Sheet yet (for example after the Sheet was down or `GIFT_SHEET_ID` was wrong).
- `npx tsx scripts/gift-clear-tests.ts [--yes]`: counts, then deletes, test orders only.
- `npx tsx scripts/gift-reset.ts [--yes]`: starts again from nothing: deletes ALL gift orders (real and test) and the per-IP counts, restarts numbers at GIFT-0001, empties the Sheet's `Orders` tab (headers kept). Last run 10 Dec 2026. Gift prices are kept.
- `npm run test:gift`: the pricing (both tiers), validation (tier and option must match), Sheet-row, email and WhatsApp tests.
