# PU Mess Today — Architectural & Product Decisions

*Single source of truth for assumptions, defaults, and open decisions resolving PRD ambiguities.*

> [!NOTE]
> Items marked **LOCKED** in the PRD (palette, tech stack, 40-hostel list, routes, 72-hour image deletion) are never modified here. Any assumption below chooses the safest default until confirmed by the product owner.

---

## 1. Locked Business & Product Rules

| # | Decision | Source |
| --- | --- | --- |
| L-1 | Tagline: *"See today’s food. Know before you eat."* Presented as an **independent student project** — no official Parul University logo or claim of affiliation until approved. | PRD §1, §5, §12 |
| L-2 | Palette locked: `#812F35` (burgundy), `#F8F6F0` (cream), `#FFFFFF` (white), `#D99A55` (amber), `#52745A` (sage), `#292724` (charcoal). | PRD §5 |
| L-3 | Tech stack locked: React + Vite + TypeScript, React Router, Tailwind CSS, Framer Motion, Firebase (Auth, Firestore, Cloud Functions 2nd gen, Cloud Scheduler, App Check), Cloudinary (signed uploads + Admin API delete), Vercel (frontend). | PRD §2 |
| L-4 | 40 hostels locked (21 Boys, 19 Girls), seeded verbatim with stable slug IDs (editable by Super Admin). | PRD §7 |
| L-5 | Routes locked: `/`, `/login`, `/verify`, `/select-category`, `/select-hostel`, `/dashboard`, `/menu/:mealId`, `/reviews/:mealId`, `/upload`, `/profile`, `/settings`, `/admin` (`/overview`, `/menus`, `/reviews`, `/reports`, `/students`, `/hostels`, `/storage`). | PRD §11 |
| L-6 | Every uploaded food image is deleted from Cloudinary **72 hours** after upload (server-set `expiresAt`, hourly cleanup job, orphan reconciliation at 80h). Text reviews and ratings persist. | PRD §8 |
| L-7 | One primary review per student per meal per day, strictly hostel-specific. Shared menus use optional `menuGroupId` while reviews remain keyed by `hostelId`. | PRD §4.4–4.5, §6, §12 |
| L-8 | Email and enrollment number are never public. Public UI displays only `nickname`. | PRD §4.1, §9.5, §12 |
| L-9 | All date logic uses `Asia/Kolkata` (IST). A day rolls over at `00:00 IST`. | PRD §10 |

---

## 2. Assumptions & Safe Defaults (Resolving PRD Ambiguities)

### A. Authentication & Identity

| ID | Area | Ambiguity / Risk | Chosen Safe Default | Status |
| --- | --- | --- | --- | --- |
| D-01 | Parul email format | PRD keeps local-part check configurable. | Enforce hard domain rule `@paruluniversity.ac.in` (trimmed, case-insensitive) on client **and** server (`beforeUserCreated`). Do not block non-numeric local parts (allow staff/alumni-style addresses). | Decided |
| D-02 | Blocking function (`beforeUserCreated`) | Requires Firebase Auth upgraded to **Identity Platform** on Blaze plan. | Enable Identity Platform. `beforeUserCreated` rejects **all** client-initiated sign-ups whose email does not end with `@paruluniversity.ac.in`, which also prevents attackers from self-registering `@enroll.pumess.internal` emails directly. Admin SDK `createUser` inside our callable bypasses the client trigger. | Decided |
| D-03 | First-year enrollment auth | Internal email format & duplicate-account probing. | Callable `registerFirstYear` validates `^26ug\d{6}$` (lowercased), checks `enrollmentAllowlist/{enrollment}` with App Check + rate limit, and returns a **generic** response when unavailable/claimed (never discloses whether an enrollment exists). Synthetic email: `<enrollment>@enroll.pumess.internal`. | Decided |
| D-04 | Pending first-year read access | PRD §4.1 says pending is "read-only" while §4.1 also says unverified users cannot read menus and §11 routes unverified users to `/verify`. | **Safest default:** Users with `verificationStatus == "pending"` are held on `/verify` (showing status + option to link an official `@paruluniversity.ac.in` email) and cannot read menus, reviews, or write data until approved by an admin. | Open for owner confirmation |
| D-05 | First-year password reset | PRD §4.1 & §12 explicitly leave recovery open. | **Chosen v1 approach:** Because synthetic `@enroll.pumess.internal` emails cannot receive reset links, recovery uses two paths: (1) **Self-service (preferred once available):** first-year links their official `@paruluniversity.ac.in` email (`accountType` upgrades to `"email"`), unlocking standard Firebase password reset; (2) **Admin-assisted reset:** a Super Admin verifies the student's campus ID in person/official channel and triggers a temporary password reset callable that revokes existing refresh tokens (`revokeRefreshTokens`) and forces a new password on next login. Every reset is logged in `auditLogs`. | Decided |
| D-32 | Atomic enrollment claim lock | Prevent race conditions & double-claiming even for non-allowlisted `26UG` numbers. | Add server-only `enrollmentRegistrations/{enrollment}` lock collection checked inside a Firestore transaction before `adminAuth.createUser()` in `registerFirstYear`. Roll back the lock on Auth failure. Never readable or writable by clients. | Decided |
| D-33 | App Check staged rollout | App Check blocks every callable if `enforceAppCheck: true` is deployed before `VITE_APPCHECK_SITE_KEY` is configured. | Centralize `ENFORCE_APP_CHECK` in `functions/src/lib/firebaseAdmin.ts` (defaults to `false` until `ENFORCE_APP_CHECK=true` is set in `functions/.env`). **MUST be switched ON (`ENFORCE_APP_CHECK=true` + reCAPTCHA Enterprise/v3 site key) before public student launch.** | Temporary — enable before launch |
| D-34 | Spark-plan hostel selection | Callable `setUserHostel` cannot be deployed while on the Spark plan. | **Hostel save uses Firestore rules while on Spark. Switch back to `setUserHostel` (`VITE_USE_FUNCTIONS_HOSTEL=true`) after Blaze upgrade.** | Superseded partially by D-35 |
| D-35 | 100% Free Backend Stack (No Blaze) | Owner chose not to upgrade Firebase to Blaze (no credit card). | Run **Firebase Spark (FREE)** for Auth + Firestore + Rules, **Vercel Serverless Functions (`/api/*`)** for signed Cloudinary upload (`sign-upload`), asset verify/register (`register-image`), photo votes (`vote-photo`), comments (`comment-photo`), reports (`report-photo`), delete/hide (`delete-photo`), and quorum meal flags (`flag-meal-status`), plus **GitHub Actions hourly cron (`.github/workflows/cleanup-cron.yml`)** for locked **72-hour Cloudinary deletion** & daily >80h orphan cleanup. All `/api/*` endpoints verify real Firebase ID tokens via `firebase-admin`. `functions/` remains intact in the repo if upgrading to Blaze later. | Decided |
| D-36 | One Food Photo per Meal + Like/Dislike (Overrides PRD where conflicting) | Requiring an admin-published menu blocked live uploads (`"This meal has not been published yet."`). | Slot ID is `${date}_${hostelId}_${mealType}` (IST). No admin menu required: first upload auto-creates `dailyMenus/{slotId}` (`foodItems: []`) and atomically claims `photoSlots/{slotId}` inside a Firestore transaction (losing concurrent uploads delete their Cloudinary asset and return `409`: `"A photo for this meal was just uploaded. You can vote on it."`). `date`, `hostelId`, and `mealType` are derived server-side. Uploads & self-deletes allowed only during meal time windows (server-only test flag `BYPASS_MEAL_WINDOW=true`, off in prod). Taste/appearance/freshness stars are removed; replaced by server-counted `photoVotes` (one Like/Dislike per verified same-hostel student, uploader excluded) and `photoComments` (one optional comment ≤ 500 chars, 30-min edit window, profanity filter). "Should I go?" uses like percentage (`Great` 75%+, `Okay` 50–74%, `Skip` <50%, `Not enough votes` <3 votes). 3 distinct student reports (or moderator hide) hide the photo, add uploader to `hiddenUploaderUids` for that slot, delete/schedule Cloudinary cleanup, and reopen the slot with zeroed counters (old votes/comments never carry over). Dislikes never hide a photo. | Decided |
| D-37 | Meal Windows & Removal of Evening Snacks | Owner updated daily mess schedule. | Only 3 meals shown and allowed (IST): **Breakfast** `07:00–08:00`, **Lunch** `11:00–13:30` (corrected from typo "11:00 PM"), **Dinner** `19:00–20:00`. `evening_snacks` removed from `MealType`, API windows, upload chips, dashboard cards, and seed script. | Decided |
| D-38 | Comments Invisible Root Cause & Real-Time Fix | Header showed `"Comments (2)"` while list showed `"No comments yet"` even though own comment loaded (`"Edit your comment"`). | **Root causes:** (1) **Missing composite index** — `photoComments` query filtered on `photoId`, `hostelId`, `status`, `orderBy(createdAt desc)`, while `firestore.indexes.json` omitted `hostelId` (also missing `uid + createdAt desc` for `ProfilePage`); (2) **Swallowed error** — `useMealDetail.ts` wrapped `getDocs(...)` in `.catch(() => null)`, silently turning Firestore's `failed-precondition` error into an empty list `[]`; (3) **Count/list mismatch** — header used `activePhoto.commentCount` while list used the failed query. `firestore.rules` was already correct (verified same-hostel read, server-only write) and `users/{uid}` was never queried per item (`authorNickname` & `authorVerified` are written server-side by `/api/comment-photo`; added `authorHostelId` too). **Fix:** Deployed composite indexes, switched to real-time `onSnapshot` (`limit(20)` + Show more), added separate loading/empty/error+Retry states, aligned header count to list length, kept D-36 single-photo like/dislike model (no stars re-added). | Decided |
| D-39 | Branded Verification Flow & Custom HTML Email (`EMAIL_PROVIDER`) | Default Firebase verification email comes from `noreply@<project>.firebaseapp.com` with an unbranded action page. | **Step 1 (now):** Customize Firebase built-in template (Sender name, Subject, body, Reply-to) + set Action URL to `https://pu-mess-today.vercel.app/auth/action`. **Step 2 (now):** Built branded `/auth/action` (`AuthActionPage.tsx`, handles `verifyEmail` & `resetPassword` with verifying/success/expired+60s resend/error states) and upgraded `/verify` (`Open Gmail`, `Check my status`, `Resend email` 60s cooldown, Spam note). **Step 3 (ready behind flag):** Built `api/send-verification-email.ts` (rate-limited per UID & IP, `@paruluniversity.ac.in` only, responsive burgundy HTML + plain-text fallback via **Resend** free tier: 3,000 emails/mo, 100/day). Default `EMAIL_PROVIDER=firebase`. To switch to `custom`: buy a domain (e.g., `pumesstoday.in`), verify DNS (SPF/DKIM/DMARC) in Resend, set Vercel env vars `EMAIL_PROVIDER=custom`, `VITE_EMAIL_PROVIDER=custom`, `RESEND_API_KEY` (secret), `EMAIL_FROM`, `APP_ORIGIN`, and redeploy. | Decided |
| D-40 | Claim-Only Super Admin Panel & Activity Console | Owner needs private visibility into comments, photos, votes, and students without exposing PII to students or putting passwords in code. | Added `scripts/make-super-admin.ts` (reads local gitignored service account JSON, sets `role="super_admin"` claim, revokes refresh tokens, logs `auditLogs`); `ADMIN_EMAILS` env allow-list in `functions/src/auth/index.ts` (never auto-grants admin on sign-up); dedicated lazy-loaded `/admin/login` (no signup link, generic errors, 5-attempt 15-min lockout); upgraded `RequireAdmin` to check `getIdTokenResult(true)`; 30-min idle auto sign-out in `AdminLayout.tsx`; server-only `api/admin-activity.ts` (verifies `decoded.role === 'super_admin'`, uses existing canonical `photoVotes` collection instead of duplicating `imageVotes`, enriches real identities via Admin Auth, writes immutable `auditLogs` on every read & write, supports Cloudinary delete + suspend/reactivate); built `/admin/activity` (overview cards, 4 tabs, filters, pagination, safe CSV export) & `/admin/students/:uid`; updated `PrivacyPage.tsx`. No password or secret committed. | Decided |
| D-41 | Google Sign-In Replacing First-Year Enrollment+Password Login | Enrollment number alone proves nothing, so password-based `26UG` login (`@enroll.pumess.internal`) is replaced with real Google Sign-In + server-verified enrollment profile. | **Audited files containing old flow:** `src/features/auth/LoginPage.tsx`, `src/features/auth/AuthContext.tsx`, `src/features/auth/validators.ts`, `api/admin-activity.ts`, `functions/src/index.ts`, `functions/src/auth/index.ts`, `functions/src/lib/validators.ts`, `tests/rules/auth.rules.test.mjs`, `tests/unit/authValidators.test.mjs`. **New model:** Two login options on `/login` (`Continue with Google` + `Parul email & password`). Server (`api/auth-sync.ts`) sets trust levels: verified `@paruluniversity.ac.in` Google → `domain_verified`; other Google → `first_year` + `incomplete` → `/complete-profile` → `api/submit-enrollment.ts` (`^26UG\d{6}$`, unique nickname, transaction lock on `enrollmentLinks/{ENROLLMENT}`, duplicate attempt alerts admin, reads `settings/auth.firstYearApprovalMode`: `allowlist_or_manual` / `manual_only` / `auto_approve` with `self_declared` 3/day cap). Pending users may browse menus/photos read-only but cannot post, upload, vote, or report. **Migration:** `scripts/migrateOldEnrollmentUsers.mjs` flags existing `@enroll.pumess.internal` users with `needsGoogleMigration: true` without deleting any reviews or photos. Old `registerFirstYear` callable remains unreferenced in `functions/` until migration is confirmed by owner, then remove cleanly. | Decided |
| D-42 | Sharded Photo Voting, Live Reaction Graph & Pinned Uploader Review | Single-doc vote counters contend under burst voting, students want a live visual reaction & hourly trend, and uploader reviews should appear at the top. | **Audit of existing code before changes:** `foodImages/{imageId}` (created by `api/register-image.ts`, read by `useMealDetail.ts`, `api/admin-activity.ts`, currently stores `likeCount`/`dislikeCount`/`commentCount`/`reportCount`), `photoVotes/{photoId}_{uid}` (server-only write via `api/vote-photo.ts`, read by rules & `api/admin-activity.ts`; **`imageVotes` does not exist yet**), `photoComments/{photoId}_{uid}` (real-time `onSnapshot` in `useMealDetail.ts`, written via `api/comment-photo.ts`, zero `isUploaderReview`/`helpfulCount` fields yet), `firestore.rules` (denies all client writes to votes/counters), `firestore.indexes.json` (no `isUploaderReview`/`helpfulCount` index yet), `functions/src/reviews/index.ts` (only legacy `onFoodReviewWritten`/`onReviewVoteWritten` — no `onImageVoteWritten` or scheduled rollup), `src/features/menu/verdict.ts` (previously `< 3` votes threshold). **Design:** (1) Canonical vote collection **`imageVotes/{imageId}_{uid}`** (`value: 1 \| -1`, `createdAt`, `updatedAt`, `hostelId`, `imageId`, `uid`). (2) Distributed shards **`foodImages/{imageId}/voteShards/{0..9}`** (`hash(uid) % 10`, `likes`, `dislikes` via `FieldValue.increment`) + hourly buckets **`foodImages/{imageId}/voteBuckets/{hourKey}`**. (3) **Dual-path compatibility:** `functions/src/votes/index.ts` adds `onImageVoteWritten` (`onDocumentWritten`, non-looping, idempotent) + `rollupPhotoVotes` (`onSchedule` every 1 min for dirty images) for Blaze; the live **Spark + Vercel** stack keeps working without Blaze via upgraded `api/vote-photo.ts` (same 12-function limit, writes vote + shard + bucket without contending on `foodImages` inside the vote tx, then sums shards to update summary). (4) **Firestore Rules** strictly enforce same-hostel, verified, non-pending, non-suspended, no self-vote, active & non-expired photo for `imageVotes`, and deny all client writes to `foodImages` counters, `voteShards`, and `voteBuckets`. (5) **"Should I go?" verdict threshold raised from 3 → 5 votes** with `"X more votes needed"` hint. (6) **Pinned uploader reviews:** `api/comment-photo.ts` stamps `isUploaderReview`, `helpfulCount`, `photoExpiresAt`, `photoThumbnailUrl`; up to 3 active uploader reviews pinned newest-first with `"Photo by [nickname]"` + thumbnail (pin & thumbnail drop automatically after 72h expiry while text stays); rest paginated (20/page) sorted by helpful count then newest, without hiding legacy comments lacking `isUploaderReview`. (7) **Admin compatibility:** `api/admin-activity.ts` reads `imageVotes` (plus falls back to merging any legacy `photoVotes` docs so historical test votes stay visible). | Decided |
| D-06 | Upgrade to Parul email | How first-years transition to full verification. | Callable / linked-account flow requiring email verification on the `@paruluniversity.ac.in` address, updating `accountType: "email"` and `verificationStatus: "verified"` on the same UID so review history is preserved. Reject if the email is already bound to another UID. | Decided |
| D-07 | Nickname rules | PRD specifies nickname display but not validation/onboarding step. | Collect nickname during onboarding (after verify, before/alongside category selection); editable in `/settings`. Length 3–24 chars, profanity-filtered, reject email/phone-number patterns. Fallback suggestion: `Hosteler` + 4 random digits. | Decided |
| D-08 | Rate limiting & privacy | Cloud Functions are stateless; raw IPs are PII. | Store rate-limit counters in `rateLimits/{bucketKey}` with short expiry using **salted SHA-256 hashes** of IP/UID/device token rather than raw IP addresses. | Decided |
| D-09 | Account deletion | PRD §9.9 requires a simple deletion request path. | Provide a `deleteMyAccount` flow in `/settings` (with confirmation modal). It deletes the Firebase Auth account, removes PII (`email`, `enrollmentNumber`) from `users/{uid}`, removes user votes, and anonymizes historical public reviews to `"Former student"` so meal aggregates remain accurate. | Decided |

### B. Hostels & Menus

| ID | Area | Ambiguity / Risk | Chosen Safe Default | Status |
| --- | --- | --- | --- | --- |
| D-10 | Hostel seed data (**MUST confirm before launch**) | Owner-supplied 40-hostel list is **not yet officially verified** (e.g., `Ratan Tata Bhawan-A` is listed under Girls while `B` and `C (PG)` are under Boys; `Abraham Lincoln-B` omits "Bhawan"). | Seeded verbatim from PRD §7 via `scripts/seedHostels.mjs` (21 boys, 19 girls, total 40) with stable slug IDs (e.g., `shastri-bhawan-a`, `ratan-tata-bhawan-c-pg`, `abraham-lincoln-b`). `isPG: true` only for `ratan-tata-bhawan-c-pg`. **Action required before public launch:** confirm every hostel name, category allocation, and PG flag with Parul University hostel administration. | Pending hostel admin confirmation |
| D-11 | Hostel change cooldown | Enforce 30-day limit reliably. | First hostel assignment has no wait. Subsequent changes require `now >= hostelChangedAt + 30 days` enforced server-side (callable `changeHostel` / Firestore rules). Super Admin can override for genuine room transfers. | Decided |
| D-12 | Meal time windows & fallback | Example times in §4.3 may differ per hostel. | Store configurable `startTime`/`endTime` (24h `HH:mm` IST) in `mealConfigs/{hostelId}_{mealType}` defaulting to Breakfast `07:00–09:00`, Lunch `12:00–14:00`, Evening Snacks `17:00–18:00`, Dinner `19:00–21:00`. Emphasize the currently serving meal; outside windows, show subtle "Next up" label on the upcoming meal (or "Done for today" after Dinner). | Decided |
| D-13 | "Should I go?" verdict edge cases | What if status is `finished` or `not_served`? | If status is `finished`, `not_served`, or `changed`, display status prominently ahead of rating verdict. Otherwise: `< 3` visible reviews → `Not enough reviews`; `>= 4.0` → `Great`; `3.0–3.9` → `Okay`; `< 3.0` → `Skip`. Always show review count. | Decided |
| D-14 | Student meal status flags | One student marking "Finished" could mislead a whole hostel. | Do not allow students to overwrite `dailyMenus.status` directly. Record flags via callable `flagMealStatus` (one per user per menu per status); auto-transition to `finished`/`changed` only after a configurable quorum (default: **3 distinct verified students** from that hostel within 30 minutes). Admins can override immediately. | Decided |

### C. Reviews, Moderation & Images

| ID | Area | Ambiguity / Risk | Chosen Safe Default | Status |
| --- | --- | --- | --- | --- |
| D-15 | Review write path & profanity | Rules must block duplicate reviews directly, yet profanity & daily caps need server code. | Allow verified students to create `foodReviews/{uid}_${menuId}` directly under strict Firestore rules (hostel match, stars 1–5, comment ≤ 500 chars, `status == "visible"`, `helpfulCount == 0`, server timestamp, `editableUntil <= now + 31m`) and update only during `editableUntil` (30 min). A `onReviewWrite` Cloud Function handles **server-side profanity flagging/hiding** (English + Hindi + Hinglish list) and recomputes all aggregates transactionally. Client also runs a soft profanity check and daily cap UX warning via helper/callable. | Decided |
| D-16 | Overall rating formula | PRD defines Taste, Appearance, Freshness (1–5) and overall. | Compute `overall = (taste + appearance + freshness) / 3` (recomputed server-side in aggregation trigger; display rounded to 1 decimal place). Rules also require client-submitted `overall` to be within 0.01 of the mean. | Decided |
| D-17 | Helpful votes | Prevent double-voting and client tampering. | Use `reviewVotes/{reviewId}_{uid}` (one per user per review, own UID only). `helpfulCount` on `foodReviews` is updated exclusively by a Cloud Function trigger. | Decided |
| D-18 | Reporting & moderation | Should reports auto-hide content? | **No auto-hide on a single report** (prevents brigading). Reports enter `reports` queue (`status: "open"`) for Moderator/Admin review (hide, delete, dismiss). Repeat-offender suspension is manual by Admin/Super Admin. | Decided |
| D-19 | Cloudinary upload limits & EXIF | Signed uploads need size/type enforcement and EXIF removal. | Enforce JPG/PNG/WEBP and ≤ 5 MB via a **signed Cloudinary upload preset** + client compression (canvas re-encode to ≤ 1600 px long side, stripping EXIF/GPS). `registerImage` re-verifies `bytes`, `format`, and `folder` via Cloudinary Admin API and deletes any non-compliant asset immediately. | Decided |
| D-20 | Duplicate image detection | Needs reliable spam protection without heavy ML dependencies. | Compute exact SHA-256 + lightweight 64-bit perceptual hash (`dHash`) client-side (re-verified/stored on `foodImages`) and block duplicate uploads to the same `menuId` within 24 hours. | Decided |
| D-21 | Image TTL configurability | Task 8 needs a shortened test TTL. | Read `IMAGE_TTL_MINUTES` from Cloud Functions env/config (default `4320` = 72 hours; never client-supplied). Orphan reconciliation runs daily for assets older than `IMAGE_TTL_MINUTES + 8 hours` (80 hours in prod). | Decided |
| D-22 | Expired image Firestore record | §8 says "delete doc (or mark expired)"; Task 8 acceptance says "removed". | Delete the `foodImages/{id}` document once Cloudinary confirms deletion, and record counts in `cleanupLogs/{runId}`. Keep failed deletions as `status: "delete_failed"` with `deleteAttempts`, `lastError`, exponential backoff, and alert after 5 failures. | Decided |
| D-23 | Official menu photo expiry | Should admin `officialImageUrl` photos also expire after 72h? | **Safest default:** Follow the locked 72-hour rule for **all** user/daily uploads in `pu-mess/`. Static tasteful fallback illustrations/placeholders live in app assets and do not expire. | Open for owner confirmation |
| D-24 | Daily upload cap | Spam control. | Default **5 food photos per verified student per IST day** (configurable via server config). | Decided |

### D. Routes, Hosting, Region & Operations

| ID | Area | Ambiguity / Risk | Chosen Safe Default | Status |
| --- | --- | --- | --- | --- |
| D-25 | URL identifiers & auxiliary routes | `mealId` format; `/upload`; legal pages required by §9.9. | `:mealId` = `dailyMenus` doc ID (`${date}_${hostelId}_${mealType}`). `/upload` defaults to the currently serving meal (with meal selector). `/reviews/:mealId` shows the focused reviews view for that meal. `/admin` redirects to `/admin/overview`. Add `/privacy` and `/rules` (linked in footer/onboarding/settings) and dev-only `/_design` showcase without changing locked routes. | Decided |
| D-26 | Firebase region | Latency for campus in Gujarat, India. | Deploy Firestore and Cloud Functions (2nd gen) to **`asia-south1` (Mumbai)**. | Decided |
| D-27 | Secrets & App Check | Zero secrets in frontend or git. | Frontend `.env` holds only public Firebase config, App Check site key, Cloudinary **cloud name**, and optional Sentry DSN. Cloudinary API key/secret and any signing salt live exclusively in **Firebase Cloud Functions Secret Manager**. App Check uses reCAPTCHA Enterprise/v3 in prod and debug token locally. | Decided |
| D-28 | Design system & typography | Expressive serif + clean sans from §5. | **Fraunces** (headings, editorial warmth) + **Inter** (UI & body, high legibility on Android) via Google Fonts with `font-display: swap` and system fallbacks. Derived accessible shades validated against WCAG AA (4.5:1). | Decided |
| D-29 | Data retention & privacy | User PII in `users/{uid}` and logs. | Split private user data if needed or lock `users/{uid}` read strictly to owner + admins; expose public review author info via denormalized `authorNickname` and `authorVerified` on `foodReviews` / `foodImages` so no student ever reads another student's `users/{uid}` doc. | Decided |
| D-30 | Audit logging | Admin accountability. | Every admin callable writes an immutable record to `auditLogs` (`actorUid`, `actorRole`, `action`, `targetType`, `targetId`, `summary`, `timestamp`). Clients cannot write or delete `auditLogs` or `cleanupLogs`. | Decided |
| D-31 | Skill availability | PRD §0 references `ponytails`, `grillme`, `claude design`, `Itsriober/awesome-skills`, `pbakaus/impeccable`. | Available and used in this workspace: **`grilling`** (grillme), **`ponytail`** (ponytails), **`impeccable`** (pbakaus/impeccable). Not available: `claude design`, `Itsriober/awesome-skills` — following written PRD §5 design rules as fallback. | Noted |

---

## 3. Open Questions for Owner Confirmation (Non-Blocking for Task 1)

1. **Pending first-year access (D-04):** Should unapproved `26UG` students be completely blocked at `/verify`, or allowed read-only access to today's menu? *(Current safe default: blocked at `/verify` until approved.)*
2. **Enrollment password recovery (D-05):** Confirm admin-assisted reset + optional Parul email linking as the v1 recovery mechanism.
3. **Hostel list verification (D-10):** Confirm the 40-hostel allocation (notably `Ratan Tata Bhawan-A` in Girls vs `B`/`C (PG)` in Boys, and `Abraham Lincoln-B`) with Parul hostel administration before public launch.
4. **Official menu photos (D-23):** Should admin-uploaded reference menu photos also auto-delete at 72 hours, or persist longer? *(Current safe default: 72-hour deletion for all uploaded food photos.)*
5. **Firebase Identity Platform & Blaze Plan:** Confirm billing account + budget alert (e.g., ₹500 / \$5) and Identity Platform upgrade are acceptable before Task 3/8 deployment.


---

## D-43: PWA stability fixes, zero-animation policy, and Firestore mobile transport (2026-12-22)

**Owner decision (overrides earlier animation guidance):** ALL animations and transitions are removed across the entire app for instant, lag-free scrolling on phone and laptop.

### Confirmed Root Causes
- **Symptom A (Phone PWA shows "Photo unavailable or expired" while desktop works):**
  1. Legacy Workbox cache `cloudinary-food-images-24h` used `cacheableResponse: { statuses: [0, 200] }`, trapping opaque status-0 errors/truncated responses for 24h on Android PWA.
  2. `ImageCarousel.tsx` locked failed images in `failedIds` permanently with no raw-URL fallback and no Retry button.
  3. `isImageVisibleNow()` compared `expiresAt` against raw device `Date.now()` instead of calibrated server time.
- **Symptom B (Reviews & Profile skeletons hanging forever on PWA):**
  1. `firebase.ts` used default `getFirestore()` without `experimentalAutoDetectLongPolling: true` or `persistentLocalCache`, causing WebChannel stalls on mobile networks.
  2. `ProfilePage.tsx` stayed `loading: true` if `profile?.uid` wasn't hydrated yet, silently swallowed errors into `[]`, and had no timeout/Retry.
  3. `useMealDetail.ts` lacked an 8-second timeout on `getDoc`/`onSnapshot`.
- **Symptom C (Slow sign-in & unexpected page refresh):**
  1. Cross-origin `signInWithRedirect` on standalone PWAs without `/__/auth/*` proxy suffered storage partitioning.
  2. `vite-plugin-pwa` `autoUpdate` + `skipWaiting` + `clientsClaim` force-reloaded active login tabs after deploys.
  3. Missing `authReady` gating and silent `getRedirectResult` error swallowing.
- **Symptom D (Animations & scrolling lag):**
  1. `framer-motion` (~122.86 kB / 40.76 kB gzip), shimmer keyframes, `backdrop-blur`, heavy shadows, and CSS transitions degraded low/mid-tier Android scrolling.

### Changes Applied
- `src/lib/firebase.ts`: `initializeFirestore` with `experimentalAutoDetectLongPolling: true` + `persistentLocalCache({ tabManager: persistentSingleTabManager({}) })`.
- `src/lib/serverTime.ts` + `src/lib/apiClient.ts` + `src/features/menu/istTime.ts`: server-clock offset calibration via HTTP `Date` headers; uncalibrated device clocks never hide valid photos.
- `vite.config.ts`: `registerType: 'prompt'`, `NetworkOnly` for Firestore/Auth/Functions/AppCheck/`/__/`, `StaleWhileRevalidate` status-200-only (max 24h, max 60 entries) on renamed `cloudinary-food-images-v3-24h` cache.
- `src/main.tsx`: purges legacy opaque caches (`cloudinary-food-images-24h`, `cloudinary-food-images-v2-24h`, `daily-menus-cache`).
- `src/features/auth/AuthContext.tsx` & `RouteGuards.tsx`: added `authReady` flag + static `"Signing you in…"` guard; `PwaPrompts.tsx` suppresses update/install banners during auth routes.
- `src/features/profile/ProfilePage.tsx` & `src/features/reviews/useMealDetail.ts`: 8s timeout, real error messaging (permission/index/network), Retry button, `limit(10)` on Profile comments.
- `src/features/hostels/SettingsPage.tsx`: shows app version (`v1.2.0`) and **Clear app cache and reload** action.
- Removed `framer-motion` from `package.json` & all 14 importing files, deleted `src/components/motion/presets.ts`, stripped all `animate-*` / `transition-*` / `backdrop-blur` classes, added global `animation/transition/scroll-behavior: none/auto !important` safety net, static skeletons, `touch-action: manipulation`, `content-visibility: auto` on `.long-list`, `React.memo` on `ReviewCard`, explicit `width`/`height` on images, and lazy-loaded `VoteStatsSheet`.
- `npm run test:rules` requires local Java JDK 17+ (runs in `.github/workflows/ci.yml`); not modified or weakened.

---

## D-44: Photo and star review in one form (2026-12-23)

**Owner decision (supersedes the part of D-36 that removed star ratings and made `foodReviews` a read-only archive).**

- **One request, one transaction.** The spec asked for a callable such as `submitPhotoWithReview`. The live stack is Vercel `/api` on the Hobby plan, which allows 12 functions, and all 12 are in use. `POST /api/register-image` therefore accepts an optional `review` and writes `foodImages/{id}`, `photoSlots`, `dailyMenus`, `foodReviews/{uid}_{menuId}`, and the pinned comment in one Firestore transaction. An invalid review rejects the whole request and removes the unused Cloudinary upload.
- **`foodReviews` is canonical, `photoComments` is its display copy.** The meal page already streams and pins `photoComments`, so the review is copied there with `ratings` and `reviewId`. No new query or index is needed. Every write path (edit, moderation, photo removal) keeps the copies equal.
- **Dashboard line.** `dailyMenus.uploaderReview` (`overall`, `snippet`) lets the card show photo, uploader, and first line of the review without another read. It is server-only in `firestore.rules`.
- **Adding or retrying a review later** goes through `POST /api/comment-photo` with `review`. Only the uploader of that photo may send it.
- **30-minute window.** Posting a new photo for a meal already reviewed updates that review while the window is open. After it closes the photo is still saved, and the student is told why the review was not changed.
- **Retry safety.** Registering the same Cloudinary asset twice returns the existing photo. A caller can no longer have another student's registered asset deleted by sending its `public_id`.
- **Not changed:** meal-window checks, one photo per slot, 72-hour expiry, daily upload limits, and client write denial.

---

## D-45: Open from saved data, refresh in the background (2026-12-23)

- **Saved profile.** A verified student's public profile (no email, enrollment number, or full name) is kept in `localStorage` so their screens can be drawn before Firebase restores the session. It decides only what is drawn. Firestore rules and `/api` still check every request, admin pages still check the ID token claim, and a missing session clears it and returns to sign-in. Tests in `tests/e2e/emulator/session.spec.mjs` cover a made-up profile and a made-up admin role.
- **Small in-memory cache instead of TanStack Query.** `src/lib/screenCache.ts` keeps what each screen last showed. Data is considered fresh for 30 seconds, and any vote, comment, upload, or delete marks everything stale. This avoids a dependency of about 13 KB.
- **Google sign-in preparation is skipped for signed-in students.** Phones block a sign-in popup that was not prepared before the tap, so the sign-in page reloads once after signing out.
- **App Check is unchanged in effect.** It starts with the Firestore or Functions module, always before their first request, instead of with the first download.
- **Region.** `vercel.json` runs `/api` in Mumbai (`bom1`), next to Firestore in `asia-south1` (D-26). If the live Firestore database is in another region, change this value to match.
- **Fonts.** Inter and Fraunces are self-hosted (SIL Open Font License, text in `src/assets/fonts/LICENSE.txt`), so the Google Fonts hosts were removed from the Content-Security-Policy.

---

## D-46: Two animations are allowed again (2026-12-23)

**Owner decision (replaces the "no animations at all" part of the earlier performance decision).**

- **Only these two:** the intro curtain in `index.html`, and the sideways text slide between the home and sign-in pages. The global rule in `src/index.css` still turns off everything else. The class `motion-ok` is the only exception and must not be used anywhere else.
- **The curtain is plain HTML and CSS in `index.html`.** It is drawn before any app code arrives. The stylesheet link is moved behind it at build time (`vite.config.ts`), because a stylesheet in `<head>` would hold back the first paint.
- **Timing:** the logo appears in 0.5 s, stays until 0.8 s, and the panels open in 0.6 s. If the app is not ready the logo waits, for at most 4 seconds. `main.tsx` sends `app-ready` when the first page can be drawn. If no script runs at all, CSS hides the curtain after 6 seconds.
- **Once per session** (`sessionStorage`), and never with reduced motion.
- **Security header.** Its one inline script is allowed by hash in `vercel.json`, not with `unsafe-inline`. `tests/unit/curtain.test.mjs` fails, and prints the new hash, when the script changes.
- **Android start screen.** The manifest background is now burgundy `#812F35` and the maskable icon is the logo on the same colour, so the system start screen runs into the curtain. An installed app picks this up only after Android refreshes it or it is installed again.

---

## D-47: Text slide between home and sign-in (2026-12-23)

- **One small hook instead of the View Transitions API** (`src/features/auth/textSlide.ts`). That API holds back drawing until the next page is ready and needs a second method for browsers without it. The hook opens the new page at once and works the same everywhere: a copy of the old texts slides out over the new page while its own texts slide in.
- **Only the heading and the paragraph move.** The spec named "buttons" in the slide, and also asked for buttons and fields to be in place without effects. The second was chosen, so the form can be used at once.
- 360 ms, with 50 ms between heading and paragraph. Off with reduced motion, and never for any other pair of pages.
- **Scroll position** (`src/app/Root.tsx`): a page used to open at the scroll position of the page before it. It now opens at the top, and going back returns to the old position.

---

## D-48: Lists and scrolling (2026-12-23)

- Scrolling is the browser's own. The photo carousel uses `IntersectionObserver` instead of a scroll listener that set state on every frame, and its arrows jump instead of gliding (D-46 allows no other motion).
- Long lists show 20 rows and a "Show more" button: comments, and in the admin area photos, reports, students, approvals, storage, and a student's timeline (`PagedList.tsx`). No list draws more than 100 rows at once unless an admin keeps opening more, so no virtualisation library was added.
- What was deleted, and what still needs a decision, is in `docs/CLEANUP.md`.

## D-49: README drawings, and security findings stay out of git (2026-12-23)

- The README uses Mermaid, which GitHub draws itself, and hand-made animated SVG files. The "archify" skill was looked at but not installed: its main output is an interactive HTML page, which a GitHub README cannot show, and installing it would change the developer's own Claude setup.
- The drawings show what really runs: Vercel `/api` and GitHub Actions. Cloud Functions and Cloud Scheduler appear only as "prepared, not deployed".
- The animations in the README drawings are not part of the app, so the two-animations rule is unaffected. They stop with `prefers-reduced-motion`.
- `docs/SECURITY.md` lists open findings and an admin email, so it is ignored by git from now on and stays only on the computers that have it. It is still visible in the git history. `SECURITY.md` in the main folder says how to report a problem.
- No `LICENSE` file until the owner chooses one.

## D-50: All admin actions run on Vercel (2026-12-23)

- Menus, meal times, hostels, reports, and roles are actions of `/api/admin-activity`; the code is in `api/_lib/adminActions.ts`. No new Vercel function: the Hobby plan allows 12 and all are used.
- The role comes from the signed token. A super admin may do everything, a hostel admin only menus and meal times of the assigned hostels, a moderator only reports. A suspended admin is refused, and so is a session from before a role change.
- Stricter than the old Cloud Functions: impossible dates and times are refused, a hostel admin needs at least one existing hostel, and nobody can change their own role, so the last super admin cannot be locked out by mistake.
- Deleting a menu clears the dishes but keeps the document while a student photo or a moderator's block is stored in it. Deleting it would hide the photo while its slot stays taken.
- Hiding or deleting a photo closes the open reports about it.
- `functions/` is unchanged and still not deployed.
