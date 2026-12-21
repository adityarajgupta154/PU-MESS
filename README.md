# PU Mess Today

*See today’s food. Know before you eat.*

An independent, mobile-first student web app for Parul University hostel students to see today’s meals, real food photos (automatically deleted after 72 hours), ratings, and short reviews before walking down to the mess.

> **Disclaimer:** Independent student project — not officially affiliated with or endorsed by Parul University.

## Tech Stack

- **Frontend:** React 18, Vite, TypeScript (strict), React Router, Tailwind CSS, Framer Motion
- **Backend:** Firebase Authentication, Firestore, Cloud Functions (2nd gen, `asia-south1`), Cloud Scheduler, App Check
- **Images:** Cloudinary (signed uploads + Admin API 72-hour deletion — added in Task 8)
- **Hosting:** Vercel (frontend), Firebase (functions, rules, indexes)

## Prerequisites

- **Node.js** 20+ (22 recommended for Cloud Functions parity)
- **npm** 10+
- **Java JDK 17+** (required by the Firebase Firestore Emulator)
- **Firebase CLI** (`npm install -g firebase-tools`)

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   npm --prefix functions install
   ```

2. **Create local environment files (never commit real secrets):**
   ```bash
   cp .env.example .env.local
   cp functions/.env.example functions/.env
   ```
   Keep `VITE_USE_FIREBASE_EMULATORS=true` in `.env.local` for local development.

3. **Run the frontend:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.

4. **Build Cloud Functions & run Firebase Emulators (Auth, Firestore, Functions, UI):**
   ```bash
   npm run functions:build
   firebase emulators:start
   ```
   Emulator ports:
   - Emulator UI: `http://127.0.0.1:4000`
   - Auth: `127.0.0.1:9099`
   - Firestore: `127.0.0.1:8080`
   - Functions: `127.0.0.1:5001`

## Useful Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and build production bundle to `dist/` |
| `npm run preview` | Preview production build locally |
| `npm run lint` | Run ESLint across the frontend |
| `npm run typecheck` | Run strict TypeScript type-check |
| `npm run format:check` | Check Prettier formatting |
| `npm run functions:build` | Compile Cloud Functions TypeScript to `functions/lib/` |
| `npm run emulators` | Start Firebase Emulator Suite |

## Docs

- [PRD & Agent Task Plan](./PU%20Mess%20Today%20%E2%80%93%20PRD%20and%20Agent%20Task%20Plan.md)
- [Decisions & Assumptions](./docs/DECISIONS.md)
- [Progress Log](./docs/PROGRESS.md)
