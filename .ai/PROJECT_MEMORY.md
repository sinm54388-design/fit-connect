# FIT-CONNECT Shared Project Memory

- **Repository**: `sinm54388-design/fit-connect`
- **Production Runtime**: Cloudflare Workers (`fit-connect`) — `https://fit-connect.sinm54388.workers.dev/`
- **Legacy Redirect**: Vercel (`vercel.json` redirects `/`, `/index.html`, `/v2`, `/v2.html` to Cloudflare Workers)
- **Storage & AI Bindings** (`wrangler.jsonc`):
  - Static Assets: `./cloudflare-assets` (binding: `ASSETS`)
  - Object Storage: Cloudflare R2 (binding: `FIT_MEDIA`, preview bucket: `fit-connect-media-preview`)
  - Workers AI: binding `AI`
  - Database: Supabase (`supabase/migrations/*`, tables include `fit_daily_records`, `fit_meal_photos`, `fit_coach_feedback`, `fit_weight_records`, `fit_ai_briefings`)
- **Existing Scheduled Automation**:
  - Cloudflare Worker Cron: `0 3 * * *` (UTC 03:00 = KST 12:00) -> `scheduledAutomation(env, event.scheduledTime)` in `cloudflare-worker.js`
  - Writes daily report to R2 (`AUTOMATION_REPORT_KEY`) and reads `fit_ai_briefings` from Supabase.
  - **Rule**: Never duplicate this cron in GitHub Actions or external schedulers.

## Critical Build & Test Rules
- Runtime target in CI: **Node.js 22** (required for `globalThis.File` in `v2-release-safety.test.mjs`).
- Asset version hash rule: `cloudflare-assets/fit-app.js` and `cloudflare-assets/v2.tailwind.css` have SHA-256 (16-char) hashes embedded in `cloudflare-assets/index.html`, `cloudflare-assets/v2.html`, and `cloudflare-worker.js`. Run `node scripts/update-asset-versions.cjs` after editing either file.
- `cloudflare-assets/index.html` and `cloudflare-assets/v2.html` must remain byte-for-byte identical.
- Existing offline test command: `node --experimental-vm-modules scripts/smoke-check.cjs`

## Known Active Issues (Tracked in `.ai/ERRORS.json`)
- `ERR-001`: Commit `8aea85f` updated `cloudflare-assets/fit-app.js` without running `node scripts/update-asset-versions.cjs`, causing `FIT-CONNECT smoke checks` to fail with `stale HTML asset version: fit-app.js`.
- `ERR-002`: Vercel Hobby plan hit 100 deployments/day (`api-deployments-free-per-day`) due to redundant preview builds on `fit-connect` and `fit-connect-xm2l`; production is served by Cloudflare Workers.
