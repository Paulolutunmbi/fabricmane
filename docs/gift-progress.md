# Gift campaign progress (read first in a new session; continue from the first unfinished phase)
- Phase 0 Signature work in the Sheet: done (the Sheet had NO dropdowns or colour rules; gift-sheet-format.ts created them)
- Phase 1 Statuses, hold and release: done
- Phase 2 Customer emails: done in code and tests. now Brevo only (see Phase 8). NOT VERIFIED: a real send (BREVO_API_KEY / BREVO_SENDER_EMAIL not set; GIFT_TEST_EMAIL_TO unset)
- Phase 3 Hourly job: done (schedule only runs after merge to main; CRON_SECRET not set anywhere yet)
- Phase 4 Admin buttons: done (API tested; browser click-through not done)
- Phase 5 Several boxes, several addresses: done (form not clicked through in a browser)
- Phase 6 Final checks and docs: done (type-check, 155 gift tests, lint, build pass; end-to-end in test mode run, test data deleted, test counter reset)
- Phase 7 Pipe label "The ₦59K | ₦99K Gift" (display only; stored names unchanged): done 5d91123
- Phase 8 Email patch: Brevo HTTP API only, nodemailer/Gmail/Resend removed, emailsStartAt guard and admin WhatsApp buttons (both were missing, now built), owner guide: done c7b970a. 166 gift tests, type-check, lint, next build pass (15 Dec 2026)
Commits: see `git log --oneline` on feat/gift-campaign.
