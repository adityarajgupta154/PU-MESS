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
| D-35 | 100% Free Backend Stack (No Blaze) | Owner chose not to upgrade Firebase to Blaze (no credit card). | Run **Firebase Spark (FREE)** for Auth + Firestore + Rules, **Vercel Serverless Functions (`/api/*`)** for signed Cloudinary upload (`sign-upload`), asset verify/register (`register-image`), rating & helpful-vote aggregation (`recompute-rating`), and quorum meal flags (`flag-meal-status`), plus **GitHub Actions hourly cron (`.github/workflows/cleanup-cron.yml`)** for locked **72-hour Cloudinary deletion** & daily >80h orphan cleanup. All `/api/*` endpoints verify real Firebase ID tokens via `firebase-admin`. `functions/` remains intact in the repo if upgrading to Blaze later. | Decided |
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
