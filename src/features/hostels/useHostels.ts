import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { env } from '@/lib/env';
import type { Hostel, HostelCategory } from '@/types/domain';
import { HOSTEL_SEED_DATA } from './hostelData';

interface SetUserHostelResponse {
  hostelCategory: HostelCategory;
  hostelId: string;
  hostelChangedAt: number | null;
}

export const setUserHostelFn = httpsCallable<
  { hostelCategory: HostelCategory; hostelId: string },
  SetUserHostelResponse
>(functions, 'setUserHostel');

/**
 * Save user hostel using either:
 * - Cloud Function `setUserHostel` when `VITE_USE_FUNCTIONS_HOSTEL === "true"` (Blaze), OR
 * - Direct Firestore write strictly validated by `firestore.rules` (Spark temporary path).
 */
export async function saveUserHostel(params: {
  uid: string;
  nickname: string;
  hostelCategory: HostelCategory;
  hostelId: string;
}): Promise<void> {
  if (env.useFunctionsHostel) {
    await setUserHostelFn({
      hostelCategory: params.hostelCategory,
      hostelId: params.hostelId,
    });
    return;
  }

  const userRef = doc(db, 'users', params.uid);
  const existing = await getDoc(userRef);

  if (existing.exists()) {
    // Update touches STRICTLY hostelId, hostelCategory, and hostelChangedAt per firestore.rules.
    await updateDoc(userRef, {
      hostelId: params.hostelId,
      hostelCategory: params.hostelCategory,
      hostelChangedAt: serverTimestamp(),
    });
    return;
  }

  // First-time Spark onboarding: create minimal student-only profile (no private email stored).
  const safeNickname =
    params.nickname.trim().length >= 3 && params.nickname.trim().length <= 24
      ? params.nickname.trim()
      : `Hosteler ${params.uid.slice(0, 4).toUpperCase()}`;

  await setDoc(userRef, {
    uid: params.uid,
    nickname: safeNickname,
    accountType: 'email',
    verificationStatus: 'verified',
    hostelCategory: params.hostelCategory,
    hostelId: params.hostelId,
    hostelChangedAt: serverTimestamp(),
    role: 'student',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Loads active hostels strictly filtered by category (`boys` or `girls`).
 * Falls back to empty/error state cleanly when Firestore isn't seeded or reachable.
 */
export function useHostelsByCategory(category: HostelCategory) {
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = query(collection(db, 'hostels'), where('category', '==', category));
      const snap = await getDocs(q);
      const rows: Hostel[] = snap.docs
        .map((doc) => {
          const data = doc.data();
          return {
            id: doc.id,
            name: String(data.name ?? doc.id),
            category: data.category as HostelCategory,
            isPG: Boolean(data.isPG),
            active: data.active !== false,
            sortOrder: Number(data.sortOrder ?? 999),
          };
        })
        .filter((h) => h.active && h.category === category)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      setHostels(rows);
    } catch {
      setError('Could not load hostels right now. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void load();
  }, [load]);

  return { hostels, loading, error, reload: load };
}

/** Look up hostel display name using locked seed fallback while fresh data loads. */
export function resolveHostelName(hostelId: string | null | undefined, loaded?: Hostel[]): string {
  if (!hostelId) return 'Not selected';
  const match =
    loaded?.find((h) => h.id === hostelId) ?? HOSTEL_SEED_DATA.find((h) => h.id === hostelId);
  return match?.name ?? hostelId;
}
