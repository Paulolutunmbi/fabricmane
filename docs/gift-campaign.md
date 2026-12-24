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
   - Optional email (Brevo): see "Switching on email later" below. Without it the site works and the admin page offers WhatsApp buttons.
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
| Delivery dates a buyer can pick | `firstDeliveryDate`, `latestDeliveryDate` |
| Promo lines (they repeat the dates in words) | `promo` |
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

---

## Hold, release, emails, hourly job (Signature + multi-address update)

**The numbers** (one place, `src/lib/gift/settings.ts`): `holdHours` 24 (pay-by deadline), `reminderAfterHours` 24, `expireAfterHours` 48, `maxBoxes` 100 (shared by both tiers). Rules are in `src/lib/gift/lifecycle.ts`.

**Boxes left** = 100 − boxes on orders that are Paid, plus "Awaiting payment" orders younger than `expireAfterHours`. Expired, cancelled and quote-pending orders do not count (that is how a box is released). Read from the Sheet; if the Sheet is unreachable the database count is used (never "unlimited"). The server refuses an order bigger than boxes left.

**Sheet** has 26 order headers (the last two, "Confirmation email sent" and "Reminder sent", are filled by the website) and the tabs Orders, Test orders, Deliveries, Test deliveries (one row per delivery address; the Orders row says "Multiple addresses (N), see Deliveries tab"). Scripts: `gift-sheet-check.ts` (read-only check), `gift-sheet-format.ts` (dropdowns and colours), `gift-add-email-columns.ts`, `gift-add-deliveries-tabs.ts` (both safe to re-run), `gift-sync-sheet.ts` (retry orders missing from the Sheet), `gift-reset.ts`, `gift-clear-tests.ts`, `gift-test-order.ts` (test mode only).

**Delivery fees** (server only): Lagos free; each distinct address outside Lagos adds ₦10,000; any address abroad, or 10+ boxes, means "to be confirmed". 10+ boxes always go to one address.

**Emails** (`mail.ts`, `customer-emails.ts`): Brevo's HTTP API only (fetch, no SMTP, no SDK). Email is on only when `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` are set; when it is off nothing is sent or stamped, `/admin/gifts` shows "Send confirmation/reminder on WhatsApp" buttons with the same words, and orders still expire at 48 h. Orders placed before `GIFT_EMAILS_START_AT` never get a customer email. Three emails: order received (immediately), payment confirmed (when Paid), one reminder (24 h). They never contain the card message, street address or phone numbers. Each has its own sent-at field set before sending, so nothing is sent twice. A failure is stored on the order (`emailError`) and never fails an order. In test mode mail goes only to `GIFT_TEST_EMAIL_TO` (without it nothing is sent).

**Hourly job** (`POST /api/gift/jobs`, header `Authorization: Bearer <CRON_SECRET>`; locally `npx tsx scripts/gift-run-jobs.ts [--dry-run]`): copies Paid/Expired typed in the Sheet into the database (the Sheet wins), sends confirmations and reminders, expires orders at 48 h. Scheduled by `.github/workflows/gift-jobs.yml` (cron `5 * * * *`, plus manual run). **GitHub only runs schedules from `main`, so it starts after the merge.** No Vercel Cron (Hobby is daily only).

**Admin**: `https://admin.fabricmane.com/admin/gifts` (the "Orders" link in the admin header): mark paid and send confirmation, send reminder, release order, edit name and email. Same login as the rest of the admin.

### Launch checklist
- Vercel env (Production): `GIFT_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `CRON_SECRET` (long random text), `MONGODB_URI`. Email (optional, can come later): see "Switching on email later".
- `GIFT_TEST_MODE=1` and `GIFT_TEST_EMAIL_TO` only in **Preview**, never in Production.
- GitHub repo secrets: `SITE_URL` (e.g. `https://www.fabricmane.com`) and `CRON_SECRET` (same value as Vercel).
- Run once against the real Sheet: `gift-sheet-check.ts` must say all 26 and 10 headers found.
- Check the bank details in `settings.ts` (`GIFT.bank`) are the real ones.
- Send one real test of each email to yourself before launch (not verified in development, see progress file).
- Merge to `main` so the hourly schedule starts; run the workflow once by hand (Actions > gift-jobs > Run workflow).

### Switching on email later (Brevo)
1. Create a free Brevo account. In **Senders, Domains & Dedicated IPs** add and verify the sender address (best: authenticate the fabricmane.com domain, DKIM and DMARC records, so mail does not land in spam).
2. **SMTP & API > API keys**: create a key (starts `xkeysib-`). Keep it secret.
3. Vercel env (Production; Preview too if you test there): `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (the verified address), `BREVO_SENDER_NAME` (default "The Fabric Mane"), `GIFT_EMAIL_REPLY_TO` (where replies go), `GIFT_NOTIFY_EMAIL` (owner notice per order, comma separated) and `GIFT_EMAILS_START_AT` = the time you switch on, e.g. `2026-12-16T09:00:00+01:00`, so orders already handled on WhatsApp get no email. Redeploy.
4. Test on Preview with `GIFT_TEST_MODE=1` and `GIFT_TEST_EMAIL_TO` = your own address: place a test order, check the "received" email, mark it paid on `/admin/gifts` (on a preview URL with `ADMIN_ALLOW_PATH=true`; in production https://admin.fabricmane.com/admin/gifts), check the confirmation. Then `npx tsx scripts/gift-clear-tests.ts --yes`.
5. Brevo's free plan allows 300 emails a day: enough for this campaign.
To switch email off again, remove `BREVO_API_KEY` (the WhatsApp buttons come back).

### How Tope releases an order
- Payment arrived: change **Payment status** to **Paid** in the Sheet (the next hourly run sends the confirmation), or press "Mark paid and send confirmation" in `https://admin.fabricmane.com/admin/gifts`.
- Not paid: do nothing (the reminder goes at 24 h and the order expires at 48 h, freeing its boxes), or set **Expired** / press "Release / expire order" to free the boxes now.

### Retrying failed Sheet syncs
An order that could not reach the Sheet stays safe in MongoDB (`sheetError` is set). Run `npx tsx scripts/gift-sync-sheet.ts`; it sends each missing order once (also its Deliveries rows) and never duplicates.
