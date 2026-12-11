# The ₦59K Gift: launch checklist

Built 9 Dec 2026 on branch `feat/gift-campaign`. Target: live Thursday 10 December 2026.
How it works: the buyer fills in the form on `/gift`, the order is saved in MongoDB (always), then copied to the Google Sheet and emailed (if set up). The buyer pays by bank transfer and sends proof on WhatsApp. The owner marks **Paid** in the Sheet; "boxes left" counts those rows.

## Only Paul and the owner can do these
1. **Google Sheets API**: make sure it is enabled in the Google Cloud project of the service account (a test call already got "not found" rather than "API disabled", so it looks enabled).
2. **Create the Sheet** from `gift-orders-template.xlsx` (File > Import in Google Sheets). Keep the tab name `Orders` and the 23 headers in row 1. Test orders (made with `GIFT_TEST_MODE=1`) go to a second tab, `Test orders`, with the same headers; it never counts towards boxes left.
3. **Share it as Editor with the service account only** (the `client_email` in `GOOGLE_SERVICE_ACCOUNT_JSON`). Never "Anyone with the link".
4. **Vercel env vars** (Production and Preview):
   - `GIFT_SHEET_ID`: the long ID in the Sheet's URL (between `/d/` and `/edit`).
   - Optional: `GIFT_SHEET_TAB` (default `Orders`), `GIFT_SHEET_TAB_TEST` (default `Test orders`).
   - Optional email: `RESEND_API_KEY`, `GIFT_NOTIFY_EMAIL` (comma separated), `GIFT_FROM_EMAIL` (default `The Fabric Mane <onboarding@resend.dev>`, which can only send to the Resend account's own email address).
   - Optional: `GIFT_SECRET` (any long random string). Without it `ADMIN_SESSION_SECRET` is used.
5. **Check the Sheet** locally after adding `GIFT_SHEET_ID` to `.env.local`: `npx tsx scripts/gift-sheet-check.ts` (read only).
6. **Photos and real fabric IDs**: upload the 4 photos to Cloudinary and put each public ID in `photo`, and the real fabric ID (like `FB-000123`) in `fabricId`, in `src/lib/gift/settings.ts`. Until then the page shows a plain tile with the gift name and the placeholder IDs FB-01 to FB-04.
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
| Box price | `boxPrice` |
| Christmas cut-offs | `cutoffs.lagos`, `cutoffs.outsideLagos` |
| Number of boxes | `maxBoxes` |
| A renamed Sheet header | `sheetColumns` |

## Scripts
- `npx tsx scripts/gift-setup-indexes.ts`: creates the indexes of the gift collections (already run on the current database on 9 Dec 2026; run it again on any new database).
- `npx tsx scripts/gift-sheet-check.ts`: read-only Sheet check.
- `npx tsx scripts/gift-sync-sheet.ts`: sends every order that is not in the Sheet yet (for example after the Sheet was down or `GIFT_SHEET_ID` was wrong).
- `npx tsx scripts/gift-clear-tests.ts [--yes]`: counts, then deletes, test orders only.
- `npx tsx scripts/gift-reset.ts [--yes]`: starts again from nothing: deletes ALL gift orders (real and test) and the per-IP counts, restarts numbers at GIFT-0001, empties the Sheet's `Orders` tab (headers kept). Last run 10 Dec 2026. Gift prices are kept.
- `npm run test:gift`: the pricing, validation, Sheet-row, email and WhatsApp tests.
