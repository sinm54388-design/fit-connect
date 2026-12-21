# FIT-CONNECT app reliability and opt-in web push

## Release gate
The code does not enable push until two dedicated Cloudflare Worker secrets are configured. Do not reuse passwords, member/session secrets, or paste any private key into chat, source, PRs, logs or the browser. A human administrator must configure the secrets through the approved production process and approve the central deployment workflow; no direct deployment. No Supabase schema or real member data was changed.

- `FIT_PUSH_VAPID_JWK`: a dedicated P-256 ECDSA private JWK with x, y, d. Keep it in Worker secrets only; rotate intentionally (clients need resubscription).
- `FIT_PUSH_SUBJECT`: administrator's contact, in mailto form.
- Existing private FIT_MEDIA R2 binding: subscriptions/ownership and dedup markers under private-push/v1/. No public storage access. Set retention for event markers (e.g., 30 days) only after policy review; never expire active subscriptions indiscriminately.
- User must explicitly click the home-screen alert control and grant permission. On iOS, use a supported home-screen web app; Android browser behavior varies. The public key may be exposed only through the member-authenticated config route. If settings are missing, the control stays hidden. If a device is already subscribed for another member, do not transfer ownership silently; unsubscribe from the original member first.
- Notification body contains only event category, no member name, exercise name, feedback content, token or signed URL. Clicking opens the root and uses the usual authenticated session. Workout notices are deduplicated per member/generation, date and category; changed feedback may generate a new notice. Delivery is best effort and journal saves never fail because notification delivery failed.
- A subscription must be re-established after member link rotation. Expired/archived member links are not sent to. Push services are limited to supported Apple/Google/Mozilla endpoints; redirects are rejected. Sending to actual devices is not verified by offline tests.
- Disable push by removing the dedicated VAPID configuration (human administrator); existing R2 objects remain private. Browser permission removal and app unsubscribe are distinct.

## Approved one-time provisioning
Use the existing Central Production Deploy workflow on main and select initialize_push. A human administrator must authorize the production job; the protected production environment must already contain its Cloudflare credentials and FIT_PUSH_CONTACT (a mailto contact). The runner generates the dedicated private key, writes it only to a mode-0600 temporary file for the single deployment, removes it, and checks secret names after deployment. Existing push keys are preserved; partial configuration or missing existing production secrets stops deployment. No secret values are printed or committed. Verify the authenticated pushConfig result and real test-device delivery separately. A workflow run that cannot access the protected environment does not activate push.

## Release verification (test member only)
1. Offline Node smoke and collaboration tests, CI at exact PR head; deployment after human approval.
2. In an isolated approved test environment: enroll synthetic test member on iPhone installed web app and Galaxy Chrome; confirm permission prompt is user initiated, subscription survives reopen, PT/homework/feedback each deliver one alert, lock screen contains no personal details, tapping opens correct authenticated view. Unsubscribe and verify no more notifications. Test different member, key rotation, archived/expired link, and a provider returning 404/410; no real member notification or production credential in logs.
3. Interrupt an upload, reconnect, check automatic retry (up to three transient attempts), verify identical routine and video IDs, and confirm all selected videos are linked. Verify app closed and reopened restores pending job once coach opens quick registration. Background execution is not guaranteed while OS suspends or terminates the web app.
4. Coach detail: change name/weight/sets and add/remove a routine; close and reopen, explicitly recover within seven days, review before save. Ensure newer server records are never replaced by stale routines, and existing video links are preserved. Recover fields only; direct video files remain in the quick registration IndexedDB workspace, not in detail text drafts. Verify logout clears coach local drafts. Shared devices should use logout.
5. Confirm ordinary member set edits retry on network return only for the currently authenticated member/day. Do not replay full routine snapshots automatically.
6. Verify the exact deployed commit, all feature smoke checks, and existing member data remains unchanged.

References: RFC 8291 (web push encryption), RFC 8292 (VAPID), MDN PushManager.subscribe.
