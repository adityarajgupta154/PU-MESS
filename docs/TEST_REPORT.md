# PU Mess Today — Test Report

*Generated in Task 13 · Observed results only (no extrapolated or assumed passes).*

---

## 1. Summary Matrix

| Suite | Command | Result | Notes |
| --- | --- | --- | --- |
| **TypeScript (Frontend)** | `npm run typecheck` | **PASS** (0 errors) | Strict mode enabled |
| **ESLint** | `npm run lint` | **PASS** (0 errors, 0 warnings) | — |
| **Unit Tests** | `npm run test:unit` | **23 / 23 PASS** | Node `--test` across 7 files |
| **Playwright E2E (Public, Guards, Design System)** | `npx playwright test tests/e2e/app.spec.mjs` | **10 / 10 PASS** (49.9 s) | Mobile (`Pixel 7`) + Desktop (`1440×900`) |
| **Functions Build & Emulator Load** | `npm run functions:build` + `firebase emulators:exec --only auth,functions` | **PASS** (24/24 loaded) | `asia-south1` region |
| **Lighthouse Mobile (`/`)** | `npx lighthouse http://127.0.0.1:4179/` | **100 / 100 / 100** | Perf 100, A11y 100, BP 100, CLS `0`, LCP `1.5 s` |
| **Firestore Rules Emulator Suite** | `npm run test:rules` (`tests/rules/*.rules.test.mjs`) | **BLOCKED LOCALLY** | Requires Java JDK 17+ (configured in `.github/workflows/ci.yml` on Java 21) |
| **Authenticated Emulator E2E** | `RUN_EMULATOR_E2E=1 npx playwright test tests/e2e/emulator-flows.spec.mjs` | **SKIPPED LOCALLY** | Requires Java JDK 17+ for Firestore Emulator + seeded test data |
| **Live 5-min Cloudinary Upload/Delete E2E** | Manual / Staging with `IMAGE_TTL_MINUTES=5` | **PENDING CREDENTIALS** | Needs `CLOUDINARY_CLOUD_NAME` & `CLOUDINARY_API_KEY` |

---

## 2. Unit Test Coverage (`23 / 23 PASS`)

- **`tests/unit/authValidators.test.mjs` (6/6):** `@paruluniversity.ac.in` domain validation (trimmed, case-insensitive), rejection of non-Parul/spoofed/synthetic domains, `^26ug\d{6}$` regex, internal email mapping, nickname PII/email blocking, password length.
- **`tests/unit/hostels.test.mjs` (4/4):** Exact 40 hostels (21 boys, 19 girls), unique slug IDs, `ratan-tata-bhawan-c-pg` `isPG: true`, `ratan-tata-bhawan-a` in girls, category-isolated partial search, 30-day cooldown math.
- **`tests/unit/menuLogic.test.mjs` (3/3):** `Asia/Kolkata` date rollover at `18:30 UTC` (`00:00 IST`), `date_hostelId_mealType` IDs & `menuGroupId`, `"Should I go?"` verdict thresholds (`Great`, `Okay`, `Skip`, `Not enough reviews`, `Finished`, `Not served`).
- **`tests/unit/reviews.test.mjs` (2/2):** English + Hindi/Hinglish + leetspeak profanity filter, overall mean calculation within ±0.02 rules tolerance.
- **`tests/unit/aggregation.test.mjs` (3/3):** Server aggregate computation from compiled `functions/lib`, ignoring hidden & cross-hostel reviews, idempotency, edit/hide/zero updates, server profanity mirror.
- **`tests/unit/images.test.mjs` (4/4):** Cloudinary SHA-1 signature spec, 72h default (`4320m`) & 5m test TTL (`IMAGE_TTL_MINUTES=5`), `expires:<ISO>` tag format, confirmed deletion cleanup, simulated Cloudinary failure keeping metadata + exponential backoff + admin alert at 5 failures.
- **`tests/unit/admin.test.mjs` (1/1):** `parseEnrollmentCsv` deduplication, header skipping, invalid-row filtering.

---

## 3. Playwright E2E Coverage (`10 / 10 PASS`)

Executed against live Chrome (`mobile-chrome` Pixel 7 + `desktop-chrome` 1440×900):
- Welcome page rendering, CTA visibility, zero horizontal overflow, zero `pageerror`s.
- Login page inline validation for `@paruluniversity.ac.in` and `^26ug\d{6}$`, tab switching, and password visibility toggle.
- Route guards redirecting unauthenticated visits (`/dashboard`, `/select-category`, `/upload`, `/admin/overview`) to `/login`.
- Legal pages (`/privacy`, `/rules`).
- `/_design` showcase modal/bottom sheet open/close, toast trigger, and zero horizontal overflow.

---

## 4. Not Covered Locally (Honest Gaps)

1. **Firestore Security Rules (`tests/rules/auth.rules.test.mjs`, `hostels.rules.test.mjs`, `reviews.rules.test.mjs`, `aggregation.rules.test.mjs`, `security.rules.test.mjs`):** Cannot run locally until **Java JDK 17+** (recommended Temurin 21) and `@firebase/rules-unit-testing` are installed. Automatically wired in `.github/workflows/ci.yml`.
2. **Full Authenticated E2E (`tests/e2e/emulator-flows.spec.mjs`):** Hostel selection, dashboard rendering, review creation/edit, upload + 5-min TTL expiry, and admin moderation flows require Java JDK + full Emulator Suite (or live staging).
3. **Authenticated Lighthouse (`/dashboard`, `/menu/:mealId`):** Signed-out Lighthouse audits redirect to `/login`; re-run on populated `/dashboard` and `/menu/:mealId` once seeded on staging/production.
