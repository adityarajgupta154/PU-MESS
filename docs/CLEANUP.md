# Cleanup (2026-12-23)

Found with `knip`, ESLint, and a text search over the whole repository. After the deletions the build, type checks, lint, and all tests pass.

| | Before | After |
| --- | --- | --- |
| Files in git | 258 | 232 |
| Files in the published site | 93 | 80 |
| Size of the published site | 5.4 MB | 2.0 MB |

"Before" is the state after item 4. The JavaScript itself changed little (1,130 KB to 1,115 KB, uncompressed), because `framer-motion` had already been removed.

## Safe to delete: deleted

Not used by the app, the scripts, the workflows, or the tests. All of it can be restored from git.

- **Six old images** replaced by WebP files in item 2: `panda-mascot.png`, `campus-bg.jpg`, `chef-panda-desktop.png`, `chef-panda-mobile.png`, `panda-peeking.png`, `panda-thumbs-up.png` (3.4 MB). The original logo is kept.
- **Old icon generator:** `scripts/generatePwaIcons.mjs`, `public/icons/logo.svg`, `public/icons/logo-maskable.svg`. Running it would have replaced the current icons with an older logo.
- **`PageMotion.tsx`:** a leftover wrapper from the removed animations. Pages use a plain element now.
- **`RoutePlaceholder.tsx`:** the "page not found" screen listed every internal route, admin pages included. `NotFoundPage.tsx` replaces it.
- **Unused code:** `APP_TAGLINE`, `COMMENT_EDIT_WINDOW_MS`, `MAX_REVIEW_COMMENT_LENGTH`, `getHostelById`, `adminModerateReviewFn`, the duplicate name `isValidPassword`, and two unused Tailwind entries. Helpers used in only one file are no longer exported.
- **Empty `.gitkeep` files** in folders that have content.
- The `/_design` page was built into the live app although it opens only in development. It is no longer part of the build.

## Needs approval: nothing changed

| What | Why it was not deleted |
| --- | --- |
| `functions/` (26 Cloud Functions) | Not deployed: the live backend is Vercel `/api` (D-35). It is the prepared way to the Firebase Blaze plan. |
| `registerFirstYear`, `adminResetFirstYearPassword`, `enrollmentToInternalEmail`, `SYNTHETIC_ENROLL_DOMAIN`, and the accounts ending in `@enroll.pumess.internal` | Old enrollment number and password login. Needed until every old account has moved to Google sign-in. |
| `scripts/migrateOldEnrollmentUsers.mjs` | Same migration. |
| `scripts/make-super-admin.ts` and `scripts/bootstrapSuperAdmin.mjs` | Both make an admin. One is enough, but the bootstrap script must be kept. |
| `src/features/design-system` and `/_design` | Development showcase, decided in D-25 and used by a test. |
| `scripts/auditMobilePwa.mjs` | Manual layout check for phones. `tests/e2e` covers part of it. |
| `tests/e2e/emulator-flows.spec.mjs` | Skipped by default and written for the old login. `tests/e2e/emulator` replaces it. |
| `VITE_SENTRY_DSN`, `VITE_EMAIL_PROVIDER` | Listed as settings, but no code reads them. |

If any Cloud Function was deployed in the past, `firebase functions:list` shows it. The two of the old login would be removed with:

```bash
firebase functions:delete registerFirstYear adminResetFirstYearPassword --region asia-south1
```

## Found on the way: admin buttons without a server

These buttons call Cloud Functions, and those are not deployed. On the live site they can only show an error:

- **Menus:** save or delete a menu, change meal times
- **Hostels:** switch a hostel on or off
- **Students:** approve or suspend, upload the allowlist, change a role
- **Reports:** dismiss

Approving and suspending students and uploading the allowlist also exist under **Approvals**, **Activity**, and **Settings**, which use `/api`. The others would have to move to `/api`. That is possible without another Vercel function by adding actions to `api/admin-activity.ts`.
