<p align="center">
  <img src="docs/assets/hero.svg" alt="PU Mess Today. See today's food. Know before you eat." width="100%">
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-812F35?logo=react&logoColor=white">
  <img alt="Vite 6" src="https://img.shields.io/badge/Vite-6-812F35?logo=vite&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-812F35?logo=typescript&logoColor=white">
  <img alt="Firebase" src="https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-D99A55?logo=firebase&logoColor=white">
  <img alt="Cloudinary" src="https://img.shields.io/badge/Cloudinary-photos-D99A55?logo=cloudinary&logoColor=white">
  <img alt="Tailwind CSS 3" src="https://img.shields.io/badge/Tailwind%20CSS-3-52745A?logo=tailwindcss&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-hosting%20%2B%20API-292724?logo=vercel&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-52745A?logo=pwa&logoColor=white">
</p>

<p align="center"><a href="https://pumesstoday.vercel.app">Open the app</a></p>

> [!NOTE]
> Independent student project, not affiliated with Parul University.

## Why

Hostel students walk to the mess without knowing what is served or whether it is any good today.

PU Mess Today shows a real photo of the meal, taken by a student of the same hostel, with a short review and a like/dislike count. One look answers "should I go?". Every photo is deleted after 72 hours, so what you see is always recent.

## Features

- **One photo per meal.** The first valid photo during meal time takes the slot for breakfast, lunch, or dinner.
- **Photo and review together.** Stars for taste, appearance, and freshness plus a short comment, all in one form. The review can be skipped.
- **Should I go?** A clear verdict from likes and dislikes, once there are at least 5 votes.
- **Only your hostel.** Students see photos, votes, and comments of their own hostel.
- **Gone after 72 hours.** Photos are removed from Cloudinary and from the database.
- **Works like an app.** It can be installed on a phone and opens from saved data, also on a slow connection.
- **Moderation.** Three reports hide a photo. Admins can review activity and approve first-year students.

| Home | Today's meals | Meal and verdict | Post photo and review | Live votes |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/home.webp" alt="Home page" width="170"> | <img src="docs/screenshots/dashboard.webp" alt="Dashboard with a dinner photo, the uploader's name and the first line of the review" width="170"> | <img src="docs/screenshots/meal.webp" alt="Meal page with the verdict Worth the walk" width="170"> | <img src="docs/screenshots/upload.webp" alt="Upload form with stars and a comment" width="170"> | <img src="docs/screenshots/stats.webp" alt="Reaction statistics with 75 percent likes" width="170"> |

<sub>Screenshots use made-up students and an illustrated plate, from the local test data.</sub>

## Tech stack

| Part | Used |
| --- | --- |
| App | React 18, TypeScript (strict), Vite, React Router, Tailwind CSS, Lucide icons |
| Sign-in | Firebase Authentication: Parul email with password, or Google for first-year students |
| Database | Cloud Firestore with security rules |
| Server | Vercel Functions in [`api/`](api), Node.js 22, `firebase-admin` |
| Photos | Cloudinary with signed uploads |
| Scheduled cleanup | GitHub Actions, every hour |
| Installable app | `vite-plugin-pwa` (Workbox) |
| Tests | Node test runner, Firebase Emulators, Playwright |

The live app runs on free plans. [`functions/`](functions) holds a Cloud Functions and Cloud Scheduler version of the server for a later move to the Firebase Blaze plan. It is **not deployed** today.

## Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="The app reads from Firestore directly under security rules, sends every change to the Vercel API, and uploads photos to Cloudinary with a signature. GitHub Actions deletes old photos every hour." width="100%">
</p>

```mermaid
flowchart LR
  student["Student<br/>phone or desktop, React PWA"]
  admin["Admin panel<br/>/admin"]
  subgraph vercel["Vercel"]
    static["App files"]
    api["/api functions<br/>Mumbai"]
  end
  subgraph firebase["Firebase"]
    auth["Authentication"]
    db[("Firestore")]
    fns["Cloud Functions and<br/>Cloud Scheduler"]
  end
  cloudinary["Cloudinary"]
  cron["GitHub Actions<br/>hourly cleanup"]

  static --> student
  student -->|sign in| auth
  student -->|"live reads, checked by rules"| db
  student -->|"uploads, votes, comments"| api
  student -->|signed upload| cloudinary
  admin -->|"moderation, approvals"| api
  api -->|verify token| auth
  api -->|transactions| db
  api -->|"verify or delete photo"| cloudinary
  cron -->|delete after 72 hours| cloudinary
  cron -->|remove record| db
  fns -.->|"prepared for Blaze, not deployed"| db
```

### Life of a photo

<p align="center">
  <img src="docs/assets/image-lifecycle.svg" alt="A photo is uploaded, checked, shown for 72 hours, and then deleted, with retries when a deletion fails." width="100%">
</p>

```mermaid
flowchart TD
  pick["Student picks a photo<br/>app shrinks it and removes location data"] --> sign["/api/sign-upload<br/>checks student and meal time"]
  sign --> up["Signed upload to Cloudinary"]
  up --> reg{"/api/register-image<br/>file, student and slot valid?"}
  reg -->|no| drop["Upload is deleted"]
  reg -->|yes| save["Photo and review saved together<br/>expiresAt = now + 72 h"]
  save --> live["Visible to the hostel"]
  live --> cron["GitHub Actions, every hour<br/>expiresAt reached?"]
  cron --> del{"Deleted in Cloudinary?"}
  del -->|yes| rec["Record removed from Firestore<br/>meal slot opens again"]
  del -->|no| failed["Marked delete_failed<br/>next try after 1, 2, 4 ... 24 hours"]
  failed -->|after 5 tries| alert["Alert for the admin"]
  failed --> del
```

Once a day the same job also removes files in Cloudinary that are older than 80 hours and have no record.

### Sign-in

```mermaid
flowchart TD
  start["Sign-in page"] --> kind{"Which account?"}
  kind -->|"@paruluniversity.ac.in"| email["Email and password"]
  email --> confirm{"Email confirmed?"}
  confirm -->|no| mail["Verification email<br/>/verify page"]
  mail --> confirm
  confirm -->|yes| verified
  kind -->|"First year, no Parul email yet"| google["Continue with Google"]
  google --> form["Complete profile<br/>name and enrollment number"]
  form --> unique{"Enrollment number<br/>already used?"}
  unique -->|yes| refuse["Refused, admin is alerted"]
  unique -->|no| allow{"On the allowlist?"}
  allow -->|yes| verified["Verified<br/>can post, vote and comment"]
  allow -->|no| pending["Pending<br/>can only look around"]
  pending --> decide{"Admin decision"}
  decide -->|approve| verified
  decide -->|reject| form
```

### Review and vote

```mermaid
sequenceDiagram
  autonumber
  actor A as Student A
  participant App
  participant API as Vercel /api
  participant C as Cloudinary
  participant DB as Firestore
  actor B as Student B

  A->>App: Photo, stars and comment
  App->>API: sign-upload
  API-->>App: Short-lived signature
  App->>C: Upload photo
  App->>API: register-image with the review
  API->>C: Verify the uploaded file
  API->>DB: One transaction: photo, slot, menu, review, comment
  Note over API,DB: All of it is saved, or none of it
  DB-->>B: Live update on the meal page
  B->>API: vote-photo, like
  API->>DB: One transaction: vote, one of 10 counter shards, hourly bucket
  API->>DB: Add up the shards, update the totals
  DB-->>A: New percentage and graph
```

### Data model

```mermaid
erDiagram
  hostels ||--o{ users : "home of"
  hostels ||--o{ dailyMenus : serves
  dailyMenus ||--o{ foodImages : "shown by"
  users ||--o{ foodImages : uploads
  users ||--o{ foodReviews : writes
  dailyMenus ||--o{ foodReviews : "rated in"
  foodImages ||--o| foodReviews : "posted with"
  foodImages ||--o{ imageVotes : receives
  users ||--o{ imageVotes : casts
  users ||--o{ reports : files
  enrollmentAllowlist |o--o| users : verifies
  users ||--o{ auditLogs : "admin actions"

  users {
    string uid PK
    string nickname
    string hostelId FK
    string accountType "email or first_year"
    string verificationStatus
  }
  hostels {
    string id PK
    string name
    string category "boys or girls"
    boolean active
  }
  dailyMenus {
    string id PK "date_hostel_meal"
    string hostelId FK
    string mealType
    string activePhotoId FK
    int likeCount
    int dislikeCount
  }
  foodImages {
    string id PK
    string menuId FK
    string uploadedBy FK
    string reviewId FK
    timestamp expiresAt "upload + 72 h"
    string status
  }
  foodReviews {
    string id PK "uid_menuId"
    string imageId FK
    map ratings "taste, appearance, freshness"
    string comment
    timestamp editableUntil "30 minutes"
  }
  imageVotes {
    string id PK "imageId_uid"
    int value "1 or -1"
  }
  reports {
    string id PK
    string targetId
    string reason
    string status
  }
  enrollmentAllowlist {
    string enrollmentNumber PK
  }
  auditLogs {
    string id PK
    string actorUid FK
    string action
    timestamp timestamp
  }
```

Smaller helper collections such as `photoSlots`, `photoComments`, `mealConfigs`, `rateLimits`, and `cleanupLogs` are described in [`firestore.rules`](firestore.rules).

### User journey

```mermaid
flowchart LR
  welcome["Welcome"] --> login["Sign in"]
  login --> category["Boys or girls hostel"]
  category --> hostel["Choose hostel"]
  hostel --> dashboard["Today's meals"]
  dashboard --> meal["Meal page<br/>photo, verdict, comments"]
  meal --> vote["Like or dislike"]
  meal --> comment["Comment"]
  dashboard --> upload["Photo and review"]
  upload --> meal
```

### Deployment

```mermaid
flowchart LR
  dev["Developer"] -->|"branch and pull request"| gh["GitHub"]
  gh -->|pull requests and main| ci["CI<br/>types, lint, build, tests on emulators"]
  gh -->|pull request| preview["Vercel preview<br/>use as staging"]
  gh -->|main branch| prod["Vercel production<br/>app and /api"]
  gh -->|every hour| clean["Cleanup job"]
  dev -->|"firebase deploy, by hand"| rules["Live Firestore<br/>rules and indexes"]
  dev -->|"npm run dev:local"| emu["Emulators<br/>on your own computer"]
  prod --> rules
  clean --> rules
```

## Folders

```text
api/                 Server: one file per /api route, shared code in api/_lib
src/
  app/               Routes and page preloading
  components/        Shared interface parts
  features/          One folder per area: auth, menu, reviews, uploads, admin ...
  lib/               Firebase, API client, saved data
public/              Icons, images, offline page
functions/           Cloud Functions version for the Blaze plan (not deployed)
scripts/             Cleanup job, seed data, admin setup
tests/
  unit/  rules/  api/  e2e/  perf/
docs/                Decisions, progress, performance, cleanup
firestore.rules      Who may read and write what
vercel.json          Region, redirects, security headers
```

## Getting started

You need **Node.js 22** and, for the emulators, **Java 21** and the Firebase CLI (`npm install -g firebase-tools@15`).

```bash
git clone https://github.com/adityarajgupta154/pumesstoday.git
cd pumesstoday
npm install
```

**Run everything on your computer, without any account.** This starts the emulators, the app, and the API with sample data. Photo uploads are simulated.

```bash
npm run dev:local
```

Open `http://127.0.0.1:5173` and sign in as `asha@paruluniversity.ac.in` with the password `emulator-only-password`. This account exists only in the emulator. Open `http://127.0.0.1:5173/__test/reset?demo` once to fill today's dinner.

**Work with your own Firebase project:**

```bash
cp .env.example .env.local          # fill in your own values, set VITE_USE_FIREBASE_EMULATORS=false
npm --prefix functions install      # firebase-admin for the scripts
node scripts/seedHostels.mjs --project your-project-id
npm run dev
```

`npm run dev` serves only the app. Use `vercel dev` when you also need `/api`.

| Command | What it does |
| --- | --- |
| `npm run dev:local` | App, API, and emulators with sample data |
| `npm run build` | Type check and production build |
| `npm run lint`, `npm run format:check` | Code checks |
| `npm run emulators` | Only the Firebase emulators |

**Deploy.** Vercel builds and publishes every push to `main`. Firestore rules and indexes are deployed by hand:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project your-project-id
```

## Environment variables

Values here are placeholders. Never commit real ones.

**App** (`.env.local` and Vercel). These end up in the browser, so nothing secret belongs here.

| Name | Example | Needed |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | `your-firebase-api-key` | yes |
| `VITE_FIREBASE_AUTH_DOMAIN` | `your-app.vercel.app` or `your-project-id.firebaseapp.com` | yes |
| `VITE_FIREBASE_PROJECT_ID` | `your-project-id` | yes |
| `VITE_FIREBASE_STORAGE_BUCKET` | `your-project-id.firebasestorage.app` | yes |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `000000000000` | yes |
| `VITE_FIREBASE_APP_ID` | `1:000000000000:web:0000` | yes |
| `VITE_CLOUDINARY_CLOUD_NAME` | `your-cloud-name` | yes |
| `VITE_APPCHECK_SITE_KEY` | `your-recaptcha-site-key` | for App Check |
| `VITE_USE_FIREBASE_EMULATORS` | `false` | `true` only on your computer |

**Server** (Vercel only). Keep these secret.

| Name | Example | Needed |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | `{"type":"service_account", ...}` | yes |
| `CLOUDINARY_CLOUD_NAME` | `your-cloud-name` | yes |
| `CLOUDINARY_API_KEY` | `your-api-key` | yes |
| `CLOUDINARY_API_SECRET` | `your-api-secret` | yes |
| `RATE_LIMIT_SALT` | a long random text | yes |
| `ALLOWED_ORIGINS` | `https://your-preview.vercel.app` | for other addresses than the live one |
| `ADMIN_EMAIL` | `admin@example.com` | for the admin account |
| `APP_ORIGIN`, `EMAIL_PROVIDER`, `EMAIL_FROM`, `RESEND_API_KEY` | see `api/send-verification-email.ts` | for branded emails |

The hourly cleanup needs `FIREBASE_SERVICE_ACCOUNT_JSON`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` as **GitHub Actions secrets** as well.

## Security

- **The server decides.** Uploads, votes, comments, and reports go through `/api`, which verifies the Firebase ID token, the hostel, the account status, and the meal time.
- **Firestore rules deny by default.** Students read only their own hostel. Counters, expiry times, roles, and verification can never be written from the browser.
- **Admins by custom claim.** The role is read from the signed token, never from a database field a user could see or change.
- **Signed uploads.** The Cloudinary secret stays on the server. Each upload needs a short-lived signature and is checked again before it is shown.
- **App Check** is prepared in the app and starts once a site key is set. Enforcing it for Firestore is a switch in the Firebase console. The `/api` routes rely on the ID token.
- **Privacy.** Other students see only a nickname. Email and enrollment number are visible to the student and to admins. Location data is removed from photos before the upload, and an account can be deleted in the settings.
- **Browser protection.** A strict Content-Security-Policy, HSTS, and limits on how often an action can be repeated.

Found a problem? See [SECURITY.md](SECURITY.md).

## Tests

```bash
npm run test:unit           # logic, no setup needed
npm run test:rules          # Firestore rules on the emulator
npm run test:api            # server routes on the emulators
npm run test:e2e            # public pages in Chrome
npm run test:e2e:emulator   # signed-in flows in Chrome, phone size
```

The rules, API, and signed-in tests need Java 21 and the Firebase CLI. Measurements and how to repeat them are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Roadmap

- [ ] Move the remaining admin actions (menus, hostels, roles) from Cloud Functions to `/api`
- [ ] Switch on App Check for the live app
- [ ] Verification emails from an own domain
- [ ] Confirm the hostel list with the university
- [ ] Remove the old enrollment-number login after all accounts have moved to Google

## Contributing

1. Create a branch from `main`.
2. Make the change and run `npm run lint`, `npm run format:check`, `npm run build`, and the tests that touch it.
3. Open a pull request that says what changed and how you checked it.

Read [docs/DECISIONS.md](docs/DECISIONS.md) before changing how something works. Never commit `.env` files, service accounts, or real student data.

## License

No license has been chosen yet, so all rights stay with the author. Please ask before reusing the code.

Bundled fonts (Inter, Fraunces) are under the [SIL Open Font License](src/assets/fonts/LICENSE.txt).

## Disclaimer

Independent student project, not affiliated with Parul University.
