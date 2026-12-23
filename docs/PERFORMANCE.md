# Performance

Measured on 2026-12-23 against the local Firebase emulators, with production builds.

- **Home page:** Lighthouse mobile (Slow 4G and 4x CPU slowdown, simulated). Median of 3 runs, old and new build alternating on the same machine.
- **Signed-in screens:** `tests/perf/measure.mjs`. Chrome as a Pixel 5, 4x CPU slowdown, Slow 4G (1.6 Mbps, 562 ms added latency). One run per build.
- **Not measured:** the live site, a real phone, and real Cloudinary delivery. Emulators answer faster than the live server, so expect the live times to be longer. The size of the improvement is what to compare.

## Results of item 2

| Home page (Lighthouse mobile) | Before | After | Target |
| --- | --- | --- | --- |
| Performance score | 69 | 99 | 90+ |
| Largest Contentful Paint | 5.7 s | 2.1 s | under 2.5 s |
| Total Blocking Time | 0 ms | 0 ms | low |
| Cumulative Layout Shift | 0.19 | 0 | near 0 |
| Downloaded | 1,705 KB | 418 KB | |
| JavaScript needed to start (gzip) | 230 KB | 130 KB | about 200 KB |

| Signed-in student | Before | After |
| --- | --- | --- |
| First visit, empty cache: today's meals on screen | 10.3 s | 4.6 s |
| Reopening the installed app: today's meals on screen | 6.3 s | 0.7 s |

| Tap on a section until its content is drawn | Before, first / next visit | After, first / next visit |
| --- | --- | --- |
| Reviews | 3,297 / 2,113 ms | 98 / 43 ms |
| Upload | 673 / 9 ms | 47 / 30 ms |
| Profile | 613 / 9 ms | 24 / 18 ms |
| Home | 44 / 35 ms | 35 / 33 ms |
| Meal detail | 1,962 / 1,904 ms | 34 / 37 ms |

On a first visit the comment list and "Your recent comments" still show a placeholder until they arrive. The rest of the page is already there.

## What was slow, and the fix

1. **Google sign-in scripts blocked students who were already signed in.** On phones, `getAuth()` downloads `apis.google.com` scripts and an iframe before it reports the signed-in user (2.8 s to 7.4 s in the waterfall). `src/lib/firebase.ts` now skips this when the device has a saved profile.
2. **Requests ran one after another:** session, `/api/auth-sync`, new ID token, own profile, then the page code, then the menus. Screens now open from the saved profile and the last menus and refresh in the background. The page code downloads together with the app, a new token is requested only when its claims changed, and signing in no longer syncs the profile twice.
3. **Huge images.** Mascots and logo were PNG files of 150 to 976 KB. The WebP versions are 7 to 72 KB and have a fixed width and height, which also removed the layout shift.
4. **Firestore was part of the first download** for visitors who are not signed in. It now loads only when needed, as do App Check, Functions, and the announcements dialog.
5. **Page code was fetched on tap.** The other sections now download when the first screen is idle, or as soon as a finger touches the link. The old screen stays up until the new one is ready.
6. **Meal pages reloaded everything on each visit.** They now start from what the dashboard or the last visit showed.
7. **Fonts came from Google.** Two subset files (66 KB together) are now served with the app and preloaded.

Already in place and kept: code splitting, purged Tailwind CSS, long cache headers for `/assets`, and a service worker that never caches Firestore, Auth, Functions, App Check, `/api`, or admin pages. Vercel compresses files and revalidates `index.html` by default.

## Intro curtain (item 3)

| Home page (Lighthouse mobile, median of 3) | Without curtain | With curtain |
| --- | --- | --- |
| Performance score | 99 | 99 |
| First Contentful Paint | 0.76 s | 0.60 s |
| Largest Contentful Paint | 2.11 s | 2.19 s |
| Total Blocking Time / Layout Shift | 0 / 0 | 0 / 0 |

In a recording of the first 3 seconds at 4x CPU slowdown, the three long tasks (80, 57, and 53 ms) are the app starting, all before 0.26 s. There is none while the curtain opens (0.94 s to 1.58 s in that recording).

## Scrolling (item 5)

`tests/perf/scroll.mjs`: phone-sized page, 4x CPU slowdown, a fast scroll down and up at 3,000 px per second.

| Screen | Before: dropped / all frames | After: dropped / all frames | Page length before, after |
| --- | --- | --- | --- |
| Home | 0 / 136 | 0 / 134 | 710, 710 px |
| Reviews and meal detail, 40 comments | 5 / 859 | 5 / 877 | 5,769, 5,769 px |
| Admin photos | 0 / 756 | 0 / 397 | 3,940, 2,256 px |
| Admin approvals, 60 students | 0 / 1,135 | 0 / 631 | 11,072, 3,358 px |

Scrolling was already close to perfect, because blur and heavy shadows had been removed earlier. No frame had unpainted parts. Meal detail varied from 5 to 7 dropped frames between runs, under 1%.

## Measure again

```bash
npm run build:emulator
npm run emulators -- --only auth,firestore        # terminal 1
node tests/e2e/emulator/serve.mjs dist-emulator   # terminal 2
node tests/perf/measure.mjs                       # terminal 3
node tests/perf/scroll.mjs
```
