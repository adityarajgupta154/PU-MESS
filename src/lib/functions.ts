import './appCheck';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { env } from './env';
import { firebaseApp } from './firebase';

export const functions: Functions = getFunctions(firebaseApp, env.functionsRegion);

if (env.useEmulators) connectFunctionsEmulator(functions, '127.0.0.1', 5001);
