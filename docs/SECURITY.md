# PU Mess Today — Security Hardening Checklist & Risk Register

*Updated in Task 9 after running a `grillme` self-attack audit across auth, rules, uploads, headers, and Cloud Functions.*

---

## 1. Completed Security Controls Checklist (PRD Section 9)

- [x] **Deny-by-default Firestore rules (`firestore.rules`):** Catch-all `match /{document=**} { allow read, write: if false; }`.
- [x] **Role separation via Firebase Auth custom claims only:** `isSuperAdmin()`, `isModerator()`, `isHostelAdminFor(hostelId)` check `request.auth.token.role` and `request.auth.token.hostelIds` — never a client-readable Firestore field.
- [x] **Strict hostel isolation:** `foodReviews`, `foodImages`, and `reviewVotes` enforce `hostelId == myHostelId()` at the database layer.
- [x] **One review per student per meal per day:** Enforced via doc ID `${request.auth.uid}_${menuId}`, valid stars `1–5`, `overall` mean tolerance ±0.02, comment ≤ 500 chars, `authorNickname == myUserDoc().nickname`, and 30-min edit window.
- [x] **Server-only immutable fields:** Clients (including admins!) can **never** write `dailyMenus` rating aggregates, `helpfulCount`, `users.role`, `users.verificationStatus`, `users.hostelId`/`hostelChangedAt`, `foodImages.expiresAt`, `auditLogs`, `cleanupLogs`, or `rateLimits`.
- [x] **Server-side auth enforcement:** `beforeUserCreated` rejects all non-`@paruluniversity.ac.in` client sign-ups (blocking synthetic `@enroll.pumess.internal` self-registration); `beforeUserSignedIn` blocks suspended users and throttles floods; `registerFirstYear` enforces `^26ug\d{6}$`, App Check, IP/enrollment rate limits, atomic claim-once lock, and generic non-enumerating errors.
- [x] **Zero secrets in frontend or git:** Cloudinary API secret & `RATE_LIMIT_SALT` live only in Cloud Functions Secret Manager (`functions/.secret.local` gitignored locally); `dist/` scanned clean (zero matches).
- [x] **Privacy isolation:** `users/{uid}` readable only by owner, moderator, or super admin. Reviews display denormalized `authorNickname` only. Rate-limit buckets store salted SHA-256 hashes, never raw IPs.
- [x] **Image upload hardening:** Server-signed short-lived upload payload locked to `pu-mess/{hostelId}/{date}`, JPG/PNG/WEBP ≤ 5 MB; Admin API verification + duplicate SHA-256/dHash rejection; client canvas compression strips **all EXIF/GPS metadata**; server-set `expiresAt` (+72h prod) and hourly deletion with `invalidate: true` + daily >80h orphan cleanup.
- [x] **XSS & HTTP hardening:** Zero `dangerouslySetInnerHTML` anywhere in `src/`; strict CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` in `vercel.json`.
- [x] **Compliance & user rights:** `/privacy` (`PrivacyPage.tsx`), `/rules` (`CommunityRulesPage.tsx`), and self-service `deleteMyAccount` callable wired in `/settings` (anonymizes historical reviews to `"Former student"`, deletes Auth user + PII + votes).
- [x] **CI security rules workflow:** `.github/workflows/ci.yml` runs Node 22 + Java 21 + typecheck/lint/build/unit tests + all `tests/rules/*.rules.test.mjs` against the Firestore Emulator Suite.

---

## 2. `grillme` Self-Attack Fixes Applied in Task 9

1. **Over-broad `isAdmin()` helper** → Split into `isSuperAdmin()`, `isModerator()`, and `isHostelAdminFor(hostelId)` so a `hostel_admin` cannot edit unassigned hostels, read `auditLogs`/`cleanupLogs`, or alter `hostels`.
2. **`authorNickname` spoofing on review create** → Enforced `request.resource.data.authorNickname == myUserDoc().nickname` in rules.
3. **Cross-hostel `reviewVotes` creation** → Enforced `reviewHostelId(reviewId) == myHostelId()`.
4. **Missing legal pages & account deletion flow** → Added `/privacy`, `/rules`, and `deleteMyAccount` callable + confirmation modal.

---

## 3. Honest Remaining Risks & Required Owner Actions

| Risk / Item | Severity | Mitigation / Next Action |
| --- | --- | --- |
| **Cloudinary API secret pasted in chat (Task 8)** | **High (immediate action)** | Secret is only in gitignored `functions/.secret.local` (absent from `src/`, `dist/`, git). **Rotate it in Cloudinary Dashboard** and set the new value with `firebase functions:secrets:set CLOUDINARY_API_SECRET`. |
| **Local Firestore Rules emulator tests not yet executed on this machine** | Medium (local env) | Java JDK 17+ is missing locally. CI workflow (`.github/workflows/ci.yml`) runs all 4 rule suites on Ubuntu + Java 21; install JDK 21 locally to verify before deploying. |
| **Blocking Auth functions require Identity Platform** | Medium (deploy blocker) | Enable **Blaze plan + Identity Platform** in Firebase Console for `studio-8058186239-31b1b` so `beforeUserCreated` and `beforeUserSignedIn` execute in production. |
| **First-year `26UG` distributed enumeration / claiming** | Medium (inherent) | Mitigated by App Check (`enforceAppCheck: true` in prod), IP (5/hr) + enrollment (3/hr) rate limits, atomic claim-once lock, generic error messages, and admin approval for unlisted numbers. Still encourage linking official `@paruluniversity.ac.in` email once issued. |
| **CSP `style-src 'unsafe-inline'`** | Low | Needed for Framer Motion/Tailwind inline style attributes (`transform: scaleX`). Scripts remain strictly locked without `'unsafe-inline'`. |
| **Client-side profanity & `dHash` lists** | Low | Mirrored server-side in `onFoodReviewWritten` and `registerImage`, but determined users can still paraphrase abusive language; human moderation (`reports` queue) covers edge cases. |
| **Admin password pasted in chat (D-40)** | **High (immediate action)** | Never stored in code, config, tests, or git. **Use a brand-new strong password** when creating `adityarajguptacahs@gmail.com` in Firebase Console > Authentication > Add user. |
| **Admin MFA (TOTP)** | Medium | Firebase Spark does not include TOTP MFA without Identity Platform (Blaze). Strongly recommended once upgrading to Blaze; until then `/admin/login` enforces 5-attempt lockout, `getIdTokenResult(true)`, and 30-min idle auto sign-out. |
| **Google Sign-In `auto_approve` (`self_declared`) mode** | Medium (if enabled) | In `auto_approve` mode, valid unique `26UG` numbers bypass manual approval but are marked `verificationLevel: "self_declared"` and throttled to **3 photos/day and 3 comments/day**. Default remains `allowlist_or_manual` (safer). |
| **Legacy `registerFirstYear` function** | Low | Kept unreferenced in `functions/src/auth/index.ts` until owner confirms `scripts/migrateOldEnrollmentUsers.mjs` ran cleanly; remove once migration finishes. Blocking trigger already rejects direct `@enroll.pumess.internal` self-registration. |


---

## 4. Pre-Launch Audit Fix Round (2026-12-22)

- **Role escalation fix (`3.2`):** `api/auth-sync.ts` now reads `role` **exclusively** from Firebase Auth custom claims (`userRecord.customClaims?.role`), never from Firestore `users/{uid}.role`.
- **Origin / CORS allow-list (`6.2`):** Added `enforceAllowedOrigin(req, res)` in `api/_lib/auth.ts` allowing only `https://pu-mess-today.vercel.app` (plus optional `ALLOWED_ORIGINS` env var; localhost only outside production). No wildcard `*`.
- **Trusted proxy IP + full rate limiting (`2.4`, `6.1`):** Added `getTrustedClientIp(req)` reading `x-vercel-forwarded-for` (never client-spoofable first entry of `X-Forwarded-For`); updated `functions/src/lib/rateLimit.ts`; added Firestore-backed `assertRateLimit()` to `vote-photo`, `report-photo`, `delete-photo`, `flag-meal-status`, `auth-sync`, `admin-activity`, and `admin-approvals`.
- **Safe error responses (`1.4`, `5.6`):** Removed raw `err.message` leaks from `api/admin-activity.ts`, `api/register-image.ts`, `api/sign-upload.ts`, and `api/_lib/auth.ts`.
- **ID path-traversal checks (`4.1`, `5.1`):** Added `isSafeDocId()` (`/^[A-Za-z0-9_-]{1,128}$/`) and `isPlainObject()` across all API handlers, plus explicit `..`/`/` suffix checks on `publicId` in `api/register-image.ts`.
- **Complete self-service account deletion (`12.3`):** Added `action: 'delete_account'` in `api/auth-sync.ts` (wired in `SettingsPage.tsx`) and updated `functions/src/admin/accountDeletion.ts` to cover `users`, `enrollmentLinks`, `nicknames`, `imageVotes`, `photoVotes`, `reviewVotes`, anonymize `photoComments` & `foodReviews`, delete uploaded `foodImages` from Cloudinary, reopen slots, log PII-free `auditLogs`, and delete Firebase Auth user.
- **Failed admin login audit (`10.5`):** Added rate-limited PII-free `action: 'log_admin_login_failure'` (salted IP hash only, no email/password/token).
- **Admin pagination past 500 users (`6.4`):** `api/admin-activity.ts` now paginates `auth.listUsers(1000, pageToken)` (up to 10 pages / 10k users).
- **Daily orphan cleanup cron (`11.2`):** Added `0 3 * * *` daily schedule to `.github/workflows/cleanup-cron.yml` running `--reconcile-orphans` automatically.
- **Privacy, `security.txt` & rules cleanup (`12.1`, `11.3`):** Updated `PrivacyPage.tsx` (processors: Google/Firebase, Cloudinary, Vercel; contact `pumesstoday@gmail.com`; DPDP Act under-18 note; removed stale `"star ratings"` wording); added `public/.well-known/security.txt`; removed unused `menuHostelId` helper from `firestore.rules`.
