# PU Mess Today: Product Requirements Document and Agent Task Plan

*Version 1.0 · Target builders: Antigravity agents (Helium, Hydrogen) · Language: English*

**Tagline:** See today’s food. Know before you eat.

---

## 0. How the agent must use this document

1. Read the whole document before writing any code. Sections 1 to 12 are the product spec. Section 13 is the task list. Execute tasks in order, one at a time.
2. Each task has Goal, Steps, Deliverables and Acceptance criteria. Do not mark a task done until every acceptance criterion is verified (run it, do not assume).
3. Do not change the decisions marked **LOCKED**. They were fixed by the product owner (the palette, the stack, the hostel list, the routes, the 72-hour image rule).
4. When something is ambiguous, pick the safest option, write the assumption in `/docs/DECISIONS.md`, and continue. Do not stop to ask unless a task says so.
5. Never put secrets (Cloudinary API secret, Firebase service account) in frontend code or in git. Use `.env` files and Cloud Functions secrets.
6. After each task, update `/docs/PROGRESS.md` with what was done, what was tested, and what is left.

### Skills and references to load (if available in the workspace)

- **ponytails**, **grillme**, **claude design**: use for planning review, critique and design direction.
- **github.com/Itsriober/awesome-skills** and **github.com/pbakaus/impeccable**: use for frontend quality, UI polish and anti-generic-design rules.
- Use *impeccable* (or equivalent) as the final polish pass in Task 12 and as a review gate in Tasks 3 and 6. Use *grillme* to interrogate your own plan at the start of Task 1 and before Task 9 (security). If a skill cannot be loaded, say so in PROGRESS.md and follow the written design rules in Section 5 instead.

---

## 1. Product summary

Parul University has a very large hostel population (boys and girls in separate hostels, buildings up to 7 floors, mess on the ground floor). Students come from many Indian states and from abroad. The mess menu shows only dish names, so students walk down to the mess without knowing how the food actually looks or tastes.

**PU Mess Today** is a mobile-first student web app where verified students:

- pick their hostel,
- see **today’s** Breakfast, Lunch, Evening Snacks and Dinner,
- see real food photos uploaded by students,
- read and write short reviews and ratings,
- decide quickly: *Should I go to the mess now?*

It must be presented as an **independent student project** (no official Parul University logo or claim of affiliation) until the university approves otherwise.

### Goals

1. A student can open the app, log in once, and see today’s food for their hostel in under 10 seconds.
2. Food photos are real and fresh: every uploaded image is automatically deleted **72 hours** after upload.
3. Reviews are trustworthy: verified students only, one primary review per meal per day, hostel-specific.
4. Secure by default: no secret keys in the browser, strict Firestore rules, server-side validation.

### Non-goals (v1)

Payments, mess billing, delivery, native apps, push notifications (planned later), and any official university integration.

### Users and roles

| Role | Description |
| --- | --- |
| Student (existing) | Logs in with a verified `@paruluniversity.ac.in` email |
| Student (first year) | Logs in with enrollment number `26UG` + 6 digits after approval |
| Moderator | Handles reviews and reports |
| Hostel Admin | Manages menus for assigned hostel(s) |
| Super Admin | Full access |

---

## 2. Tech stack (LOCKED)

| Layer | Choice |
| --- | --- |
| Frontend | React + Vite (TypeScript preferred), React Router |
| Styling | Tailwind CSS with the design tokens in Section 5 |
| Animation | Framer Motion (subtle, see rules) |
| Auth, DB, backend | Firebase Authentication, Firestore, Cloud Functions (2nd gen), Cloud Scheduler, App Check |
| Images | Cloudinary (signed uploads, Admin API for deletion) |
| Hosting | Vercel (frontend), Firebase (functions/rules) |

Note for the owner: scheduled Cloud Functions require the Firebase **Blaze** (pay-as-you-go) plan. Usage at campus scale should stay near free, but a billing account must be attached. Set a budget alert.

---

## 3. Core user journey

1. **Welcome** (`/`): branding, tagline, “Continue” button.
2. **Login** (`/login`): choose “Parul email” or “First-year enrollment”.
3. **Verify** (`/verify`): email verification link, or enrollment approval status.
4. **Select category** (`/select-category`): Boys or Girls.
5. **Select hostel** (`/select-hostel`): searchable list, only hostels of the chosen category.
6. **Dashboard** (`/dashboard`): today’s four meals for the selected hostel.
7. **Meal detail** (`/menu/:mealId`): photos, ratings, reviews, upload.
8. Returning users skip steps 1 to 5 and land on the dashboard. Hostel can be changed in `/settings`.

---

## 4. Functional requirements

### 4.1 Authentication

**Option A, existing students (Parul email)**

- Input must be a full email that ends with `@paruluniversity.ac.in` (case-insensitive, trimmed). Example: `2503051050624@paruluniversity.ac.in`.
- Use Firebase Email/Password (or email link) with **mandatory email verification**. An unverified account cannot read menus or write anything beyond the verify screen.
- The domain is validated on the client for UX **and** in a blocking Cloud Function (`beforeUserCreated`) or equivalent server check. Client-only validation is not acceptable.
- Keep the local-part format check configurable (currently numeric enrollment-style IDs), but the domain check is the hard rule. Do not reject valid staff or alumni-style addresses unless the owner decides to.

**Option B, first-year students (enrollment number)**

- Format: `26UG` followed by 6 digits, 10 characters total, case-insensitive. Regex: `^26ug\d{6}$`. Example: `26ug050693`.
- Firebase Email/Password cannot use an enrollment number directly. Implement this flow:
  1. Student enters enrollment number and creates a password.
  2. A callable Cloud Function checks the number against an **admin-managed allowlist** (`enrollmentAllowlist` collection, uploaded by Super Admin as CSV). Never expose a public lookup endpoint and never reveal whether a number exists (return a generic message, rate-limit by IP and device).
  3. If allowed and not already claimed, the function creates the Firebase user through Custom Auth or a synthetic internal email (`<enrollment>@enroll.pumess.internal`), marks the number as claimed, and sets `accountType: "first_year"`.
  4. If the number is not on the allowlist, the account goes to **pending** state: read-only, cannot post reviews or photos, until an admin approves it.
- **Security warning to implement as documented:** an enrollment number alone is not proof of identity because numbers can be guessed. The allowlist plus claim-once rule plus admin approval is the mitigation. Add an “upgrade to Parul email” flow so first-years can link their official email later and become fully verified.
- Password reset for enrollment accounts must go through admin-assisted or email-linked recovery. Document the chosen approach in DECISIONS.md.

**Common rules**

- Firebase UID is the primary key of the student profile (`users/{uid}`).
- Add Firebase **App Check** (reCAPTCHA Enterprise or v3) and rate limits on sign-up and sign-in functions.
- Public display uses a **nickname**, never email or enrollment number.

### 4.2 Hostel selection

- After login the student picks **Boys** or **Girls**, then one hostel from a searchable list of that category only.
- Selection is saved to the profile and can be changed no more than once per 30 days (configurable) to prevent review manipulation across hostels.
- Hostel records are seeded from Section 7 and are editable by Super Admin only.

### 4.3 Dashboard

**Header:** logo, selected hostel, date and weekday, notification icon (placeholder in v1), profile menu.

**Four meal cards:** Breakfast, Lunch, Evening Snacks, Dinner. Each card shows:

- a large food photo (most recent approved photo, or a tasteful placeholder),
- dish names,
- average rating and review count,
- status: Available, Finished, Menu changed, Not served,
- time window (admin-configurable; the times below are only examples).

| Meal | Example time |
| --- | --- |
| Breakfast | 7:00 AM to 9:00 AM |
| Lunch | 12:00 PM to 2:00 PM |
| Evening Snacks | 5:00 PM to 6:00 PM |
| Dinner | 7:00 PM to 9:00 PM |

The card for the currently serving meal is visually emphasized.

**“Should I go?” widget:** for the current meal, show a clear verdict computed from recent ratings: Great (4.0+), Okay (3.0 to 3.9), Skip (below 3.0), or Not enough reviews (fewer than 3). Show the review count so the student can judge confidence.

### 4.4 Meal detail page

- Image carousel of student photos (only non-expired, approved images), with the uploader’s verified badge and “uploaded X hours ago”.
- Overall rating plus Taste, Appearance and Freshness averages.
- Reviews list: nickname, verified badge, text, sub-ratings, time, “Helpful” button, “Report” button.
- Actions: rate, write review, upload photo, mark as Finished or Menu changed.
- **All ratings and reviews are hostel-specific.** Shastri Bhawan-A lunch must never mix with Shastri Bhawan-B lunch.
- Text reviews and ratings persist after images expire. Expired images simply disappear from the UI.

### 4.5 Review and photo submission

- One primary review per student per meal per day. Enforce it by using the document ID `${uid}_${menuId}` and Firestore rules.
- Edit allowed for 30 minutes after posting (configurable).
- Photo: JPG, PNG or WEBP, max 5 MB, client-side compression to about 1600 px on the long side before upload.
- Required fields: meal, taste/appearance/freshness stars (1 to 5), optional comment (max 500 characters).
- Rules shown on the form: real photo of today’s mess food only, no photos of people, no downloaded images.
- Spam controls: per-user daily limit, duplicate image detection (perceptual hash or Cloudinary’s duplicate detection), profanity filter on text (English plus common Hindi and Hinglish terms), report button.
- Aggregates (average rating, count) are computed **only by Cloud Functions** from validated reviews. The client never writes aggregates.

### 4.6 Moderation and reporting

- Any verified student can report a review or image with a reason.
- Reports go to a moderation queue. Admin can hide, delete, or dismiss. Hidden content leaves aggregates.
- Repeat offenders can be suspended by admin.

### 4.7 Admin dashboard (`/admin`)

- Sub-routes: `/admin/overview`, `/menus`, `/reviews`, `/reports`, `/students`, `/hostels`, `/storage`.
- Capabilities: add, edit, delete daily menus; select hostel and meal; upload official menu photos; view and remove reviews; manage students; manage hostels and categories; temporarily disable a hostel or meal; view image expiry and cleanup logs; upload enrollment allowlist CSV; bulk-copy a menu to several hostels.
- Roles via **Firebase custom claims** (`role: super_admin | hostel_admin | moderator`, plus `hostelIds` for hostel admins). Every admin action is also enforced by Firestore rules and Cloud Functions. Hiding the route in the UI is not security.
- Every admin write is logged in `auditLogs`.

### 4.8 Post-MVP backlog (do not build in v1)

Food of the Day, Today’s Most Loved, compare across dates, menu-changed alerts and push notifications, dietary tags (spicy, mild, dairy), Hindi language support, review helpful-vote ranking, regional taste feedback.

---

## 5. Design system (LOCKED palette)

**Direction:** *Warm Editorial + Modern Campus App*. Friendly, community-oriented, food-first. Inspired by the campus mood of the official Parul University hostel page (comfort, community, greenery) but **not a copy** of it. Do not use official university logos.

### Colour tokens

| Token | Hex | Use |
| --- | --- | --- |
| `--burgundy` | `#812F35` | Primary buttons, active nav, key accents |
| `--cream` | `#F8F6F0` | App background |
| `--white` | `#FFFFFF` | Cards |
| `--amber` | `#D99A55` | Highlights, star fill, badges |
| `--sage` | `#52745A` | Positive reviews, Available status, success |
| `--charcoal` | `#292724` | Main text |

Derive hover, pressed, border and muted-text shades from these tokens. Check text contrast against WCAG AA (4.5:1 for body text). A red/amber error and warning shade may be added for states, but must harmonize with the palette.

### Typography

One expressive serif for headings (for example Fraunces or Playfair Display) and one clean sans for UI and body (for example Inter or DM Sans). Self-host or load via Google Fonts with proper fallbacks.

### Layout and components

- Light theme by default. Optional dark mode is allowed only after v1 is done.
- **Mobile-first.** Bottom navigation on mobile (Home, Reviews, Upload, Profile). Sidebar navigation on desktop (1024 px and up).
- Rounded cards (16 to 20 px radius), soft shadows, generous spacing, food photography occupying a large part of each card.
- Avoid heavy gradients, neon, stock-template look and excessive animation.

### Animation rules (professional and restrained)

- Page transitions: short fade and slight slide (150 to 250 ms).
- Cards: gentle stagger on load, subtle press and hover feedback.
- Star rating: small scale pop on selection. Status chips and counters may animate once.
- Loading: skeleton screens, never blank screens.
- Image carousel: smooth swipe with snap.
- Respect `prefers-reduced-motion`. Keep animations on transform and opacity only. Target 60 fps on a mid-range Android phone.

### Quality bar

Every screen needs designed empty, loading, error and offline states. Touch targets at least 44 px. Keyboard and screen-reader accessible. Lighthouse mobile scores of 90+ for Performance, Accessibility and Best Practices.

---

## 6. Data model (Firestore)

```
users/{uid}
  nickname, email (private), enrollmentNumber (private), accountType ("email"|"first_year"),
  verificationStatus ("verified"|"pending"|"suspended"), hostelCategory, hostelId,
  hostelChangedAt, role (default "student"), createdAt

hostels/{hostelId}
  name, category ("boys"|"girls"), isPG (bool), active, sortOrder

mealConfigs/{hostelId}_{mealType}
  startTime, endTime, enabled

dailyMenus/{menuId}          // menuId = `${date}_${hostelId}_${mealType}`
  hostelId, date (YYYY-MM-DD, Asia/Kolkata), mealType, foodItems[], status
  ("scheduled"|"available"|"finished"|"changed"|"not_served"),
  officialImageUrl?, ratingAvg, ratingCount, tasteAvg, appearanceAvg, freshnessAvg,
  createdBy, updatedAt

foodReviews/{uid}_{menuId}
  uid, hostelId, menuId, mealType, taste, appearance, freshness, overall,
  comment, helpfulCount, status ("visible"|"hidden"), createdAt, editableUntil

foodImages/{imageId}
  reviewId?, menuId, hostelId, cloudinaryPublicId, imageUrl, uploadedBy,
  uploadedAt, expiresAt (= uploadedAt + 72h, set server-side), status
  ("active"|"expired"|"delete_failed"|"hidden"), deleteAttempts, lastError?

reviewVotes/{reviewId}_{uid}      reports/{reportId}
enrollmentAllowlist/{enrollment}  auditLogs/{logId}   cleanupLogs/{runId}
```

The app must support multiple hostels sharing one menu: add an optional `menuGroupId` so a Super Admin can publish one menu to many hostels, while reviews stay keyed by `hostelId`.

---

## 7. Hostel seed data (LOCKED, supplied by owner)

This is the owner’s supplied list, not a verified official allocation. Seed it as-is, flag it in `/docs/DECISIONS.md` for confirmation with hostel administration before launch, and keep names editable from the admin panel.

**Boys (21):** Shastri Bhawan-A, Shastri Bhawan-B, Shastri Bhawan-C, Kalam Bhawan-A, Kalam Bhawan-B, Kalam Bhawan-C, Tagore Bhawan-A, Tagore Bhawan-B, Tagore Bhawan-C, Dhyan Bhawan, Sardar Bhawan-A, Sardar Bhawan-B, Sardar Bhawan-C, Milkha Bhawan-A, Atal Bhawan-A1, Atal Bhawan-A2, Atal Bhawan-B, Azad Bhawan-A, Tilak Bhawan-A, Ratan Tata Bhawan-B, Ratan Tata Bhawan-C (PG).

**Girls (19):** Sarojini Bhawan-A, Sarojini Bhawan-B, Sarojini Bhawan-C, Indira Bhawan-A, Indira Bhawan-B, Indira Bhawan-C, Teresa Bhawan-A, Teresa Bhawan-B, Teresa Bhawan-C, Teresa Bhawan-D, Janki Bhawan, Kalpana Bhawan-A, Kalpana Bhawan-B, Shakuntala Bhawan-A, Shakuntala Bhawan-B, Rani Laxmibai Bhawan-A, Rani Laxmibai Bhawan-B, Abraham Lincoln-B, Ratan Tata Bhawan-A.

Total 40. Use stable slug IDs (for example `shastri-bhawan-a`) so renaming a hostel never breaks references.

---

## 8. Image lifecycle: automatic deletion after 72 hours (LOCKED)

**Rule:** every uploaded food image is deleted from Cloudinary exactly 72 hours after upload. Reviews (text and ratings) stay.

**Upload flow (signed, secure)**

1. Client asks a callable function `getUploadSignature` (requires verified, non-suspended user, rate-limited, App Check on).
2. Function returns a short-lived Cloudinary signature locked to folder `pu-mess/{hostelId}/{date}`, allowed formats, and max size. The API secret never leaves the server.
3. Client uploads directly to Cloudinary, then calls `registerImage` with the returned `public_id`.
4. `registerImage` verifies the asset exists via the Admin API, then creates `foodImages/{id}` with `uploadedAt = serverTimestamp()` and `expiresAt = uploadedAt + 72h`. **Timestamps are server-set, never client-set.**
5. Also tag the Cloudinary asset with `expires:<ISO date>` as a backup record.

**Cleanup flow**

1. Scheduled function `cleanupExpiredImages` runs **every hour**.
2. It queries `foodImages` where `status == "active"` and `expiresAt <= now` (batches of up to 100).
3. It calls Cloudinary Admin API `delete_resources` with `invalidate: true` (so CDN copies are purged).
4. On confirmed deletion it deletes the Firestore image document (or marks `expired` if audit is needed) and removes the URL from any denormalized fields.
5. If deletion fails: **do not remove the metadata**. Set `status: "delete_failed"`, increment `deleteAttempts`, store `lastError`, retry on the next run with backoff, and raise an admin alert after 5 failures.
6. Write a `cleanupLogs` record per run (counts of attempted, deleted, failed).

**Client-side guard:** the UI must never show an image whose `expiresAt` has passed, even if cleanup has not yet run. Add a 5-minute grace margin so the UI hides it slightly earlier.

**Backup safety net:** a daily reconciliation function lists Cloudinary assets in `pu-mess/` older than 80 hours that have no active Firestore record and deletes them (orphans from failed registrations).

Note: Firestore TTL only deletes Firestore documents, not Cloudinary files. It cannot replace this cleanup function.

---

## 9. Security requirements

1. **Firestore rules:** deny by default. Students can read menus, hostels, visible reviews and active images; create only their own review (doc ID must equal `${request.auth.uid}_${menuId}`, valid ranges, length limits, hostel must match their profile); never write aggregates, roles, `expiresAt`, verification status or other users’ data.
2. **Server-side validation** in Cloud Functions for sign-up, enrollment claim, review creation (or rules plus trigger), image registration and aggregation.
3. **Custom claims** for admin roles; check claims in rules and in every admin callable. Never trust a role stored only in a client-readable field.
4. **Secrets:** Cloudinary key, secret and cloud name for admin operations live only in Cloud Functions secrets. Frontend gets only the public cloud name.
5. **Privacy:** email and enrollment number are never shown or queryable by other students. Reviews show nickname only.
6. **Abuse protection:** App Check, per-user and per-IP rate limits, daily submission caps, duplicate detection, profanity filter.
7. **Uploads:** type and size enforced at signature time and re-checked on registration. Strip EXIF location data.
8. **HTTP hardening:** CSP, HTTPS only, no `dangerouslySetInnerHTML` on user content (escape all review text).
9. **Compliance:** privacy policy and community rules page, and a simple way to request account deletion.
10. **Testing:** write Firebase Emulator tests for the rules (allowed and denied cases) and run them in CI.

---

## 10. Non-functional requirements

- Works well on low-end Android phones and on slow campus Wi-Fi (lazy-load images, use Cloudinary `f_auto,q_auto` and responsive widths, cache menus).
- Time zone is `Asia/Kolkata` for all date logic. A “day” rolls over at 00:00 IST.
- Basic PWA support (installable, offline shell showing last loaded menu).
- Error monitoring (for example Sentry free tier) and Firebase Analytics with no personal data.
- Code quality: TypeScript strict mode, ESLint, Prettier, feature-based folder structure, small reusable components.

---

## 11. Routes (LOCKED)

```
/               welcome
/login  /verify  /select-category  /select-hostel
/dashboard
/menu/:mealId
/reviews/:mealId
/upload
/profile  /settings
/admin
  /overview /menus /reviews /reports /students /hostels /storage
```

Add route guards: unauthenticated users go to `/login`; unverified users to `/verify`; users without a hostel to `/select-category`; non-admins never receive admin bundles’ data.

---

## 12. Business rules to record in DECISIONS.md

- Menus are per hostel but can be shared via `menuGroupId`.
- Photos must be actual mess food; no internet images.
- One primary review per meal per day per student.
- Reviews permanent; images deleted at 72 hours.
- Email and enrollment number are never public.
- App is an independent student project (no official affiliation claim).
- Hostel list needs confirmation by hostel administration before launch.
- Open decision: password recovery method for enrollment-based accounts.

---

## 13. Agent task plan

Execute in order. Do not skip acceptance criteria.

### Task 0: Read and plan

- **Goal:** fully understand the PRD before coding.
- **Steps:** read Sections 1 to 12 completely; use the *grillme* skill (or self-critique) to list risks and ambiguities; create `/docs/DECISIONS.md` and `/docs/PROGRESS.md`; write a short implementation plan with the folder structure.
- **Acceptance:** DECISIONS.md lists every assumption; the plan covers all later tasks; no code written yet.

### Task 1: Project foundation

- **Steps:** scaffold React + Vite + TypeScript; add Tailwind, React Router, Framer Motion, ESLint, Prettier; set up `.env.example`, folder structure, path aliases; create Firebase project config (Auth, Firestore, Functions, App Check, Emulator Suite).
- **Acceptance:** `npm run dev` and `npm run build` pass; emulators start; no secrets in git.

### Task 2: Design system

- **Steps:** implement tokens from Section 5 in Tailwind config; fonts; base components (Button, Card, Input, Chip, StarRating, Skeleton, Modal, Toast, BottomNav, SideNav, EmptyState); motion presets honoring reduced-motion.
- **Deliverable:** an internal `/_design` page showing every component and state.
- **Acceptance:** contrast checks pass; components responsive from 360 px to 1440 px.

### Task 3: Auth and onboarding UI plus logic

- **Steps:** build Welcome, Login (two modes), Verify screens; implement email verification, domain validation (client plus server), enrollment regex `^26ug\d{6}$`, allowlist callable function, pending state, rate limiting, App Check; route guards.
- **Acceptance:** non-Parul emails are rejected at the server; unverified accounts cannot read menus; enrollment numbers not on allowlist cannot post; emulator tests cover these cases. Run the *impeccable* review on the screens.

### Task 4: Hostel selection and seed data

- **Steps:** seed the 40 hostels from Section 7; build category and searchable hostel screens; save to profile; 30-day change limit; settings page to change hostel.
- **Acceptance:** boys never see girls hostels and the reverse; exactly 21 and 19 records; search works on partial text.

### Task 5: Menu data and dashboard

- **Steps:** implement `dailyMenus`, `mealConfigs`; dashboard with header, four meal cards, current-meal emphasis, status chips, “Should I go?” widget, skeletons and empty states; IST date logic.
- **Acceptance:** dashboard loads from cache quickly; correct meal highlighted by time; works with no menu published (friendly empty state).

### Task 6: Meal detail, reviews and ratings

- **Steps:** meal detail page, image carousel, sub-ratings, reviews list, helpful votes, report flow, mark Finished or Menu changed; review form with one-per-meal-per-day rule and 30-minute edit window.
- **Acceptance:** reviews are strictly hostel-specific; second review on the same meal is blocked by rules, not only by UI. Run *impeccable* polish on this page.

### Task 7: Aggregation Cloud Functions

- **Steps:** triggers that recompute `ratingAvg`, counts and sub-averages on review create, update, hide and delete; idempotent and transaction-safe.
- **Acceptance:** clients cannot write aggregates (rules test); hiding a review updates the average.

### Task 8: Cloudinary signed upload and 72-hour deletion

- **Steps:** `getUploadSignature`, `registerImage`, client compression, upload UI; hourly `cleanupExpiredImages`; retry and failure handling; `cleanupLogs`; daily orphan reconciliation; client-side expiry guard.
- **Acceptance:** with a shortened test TTL (for example 5 minutes via env flag) an uploaded image disappears from the UI, is deleted from Cloudinary, and its Firestore record is removed; a simulated Cloudinary failure keeps metadata and retries; API secret is absent from the frontend bundle (verify by searching the build output).

### Task 9: Security rules and hardening

- **Steps:** write full Firestore rules per Section 9; run *grillme* to attack your own design; emulator test suite for allowed and denied cases; CSP and headers on Vercel; text escaping; EXIF stripping.
- **Acceptance:** all rule tests pass in CI; a manual checklist in `/docs/SECURITY.md` is completed.

### Task 10: Admin dashboard

- **Steps:** custom-claims roles (super admin, hostel admin, moderator) with a secure bootstrap script; all `/admin` pages from Section 4.7; menu editor with bulk copy; moderation queue; storage and cleanup log view; allowlist CSV upload; audit logs.
- **Acceptance:** a hostel admin can edit only assigned hostels (verified by rules tests); a normal student cannot read admin data even by calling Firestore directly.

### Task 11: Reports, notifications placeholder and PWA

- **Steps:** report handling end to end; notification icon placeholder with in-app announcements only; PWA manifest and offline shell.
- **Acceptance:** report appears in queue, hiding removes content and updates aggregates; app installs on Android Chrome.

### Task 12: Final polish and animation pass

- **Steps:** use *impeccable* and *claude design* skills for a full visual audit; refine spacing, typography, motion and states; verify reduced-motion; run Lighthouse.
- **Acceptance:** Lighthouse mobile 90+ (Performance, Accessibility, Best Practices); no layout shift on card load; consistent look across all screens.

### Task 13: Testing

- **Steps:** unit tests for validators and verdict logic; emulator tests for rules and functions; end-to-end tests (Playwright) for login, hostel selection, review, upload and admin flows at mobile and desktop sizes.
- **Acceptance:** all tests green; test report saved in `/docs/TEST_REPORT.md`.

### Task 14: Deployment and beta

- **Steps:** Vercel deployment with environment variables; deploy functions, rules and indexes to Firebase; set budget alerts and Sentry; write `README.md` and an owner runbook (seed data, create first Super Admin, upload allowlist, publish a menu); prepare a small student beta checklist.
- **Acceptance:** production site works end to end on a real phone; first Super Admin can publish today’s menu; image expiry verified in production with a real 72-hour test.

---

## 14. Definition of done for v1

- All tasks 0 to 14 complete and their acceptance criteria verified.
- Both login paths work, with server-side enforcement.
- All 40 hostels selectable by correct category.
- Reviews are hostel-specific, one per meal per day.
- Images vanish from Cloudinary and the UI at 72 hours, with logs.
- Admin panel is role-protected at the data layer.
- No secrets in the frontend; rules tests pass.
- UI follows Section 5 and feels polished on mobile and desktop.
