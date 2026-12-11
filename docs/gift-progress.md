# Gift campaign progress (read first in a new session; continue from the first unfinished phase)
- Phase 0 Signature work in the Sheet: done (note: the Sheet had NO dropdowns or colour rules; Phase 1 creates them). Commit: see git log "phase 0"
- Phase 1 Statuses, hold and release: done (lifecycle.ts, boxes-left from Sheet with DB fallback, dropdowns+colours via scripts/gift-sheet-format.ts). Sheet-to-DB mirroring is in Phase 3 job
- Phase 2 Customer emails: done in code and tests. NOT VERIFIED: a real send (GMAIL_USER and GMAIL_APP_PASSWORD are empty in .env.local, GIFT_TEST_EMAIL_TO unset). Sheet now has 26 headers
- Phase 3 Hourly job: done (jobs.ts, /api/gift/jobs, scripts/gift-run-jobs.ts, .github/workflows/gift-jobs.yml; schedule only runs after merge to main). CRON_SECRET not yet set anywhere
- Phase 4 Admin buttons: done (/admin/gifts, /api/admin/gifts, admin-ops.ts, "Orders" link in admin header). Tested edit validation and remind via API; browser click-through not done
- Phase 5 Several boxes, several addresses: done (form, server validation and pricing, Deliveries and Test deliveries tabs, confirmation breakdown, tests). Form not clicked through in a browser
- Phase 6 Final checks and docs: todo
