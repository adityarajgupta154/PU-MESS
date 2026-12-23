/** Production build that talks to the local emulators: `npm run build:emulator [outDir]`. */
import { build } from 'vite';

Object.assign(process.env, {
  VITE_USE_FIREBASE_EMULATORS: 'true',
  VITE_BYPASS_MEAL_WINDOW: 'true',
});
await build({ build: { outDir: process.argv[2] ?? 'dist-emulator', emptyOutDir: true } });
