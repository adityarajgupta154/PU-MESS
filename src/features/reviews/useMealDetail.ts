import { useCallback, useEffect, useState } from 'react';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import type { CarouselPhoto } from '@/components/ui';
import { isImageVisibleNow } from '@/features/menu/istTime';
import { formatRelativeTime } from './helpers';
import type { DailyMenu, MealStatus, MealType, ReviewStatus } from '@/types/domain';

export interface FoodReviewItem {
  id: string;
  uid: string;
  hostelId: string;
  menuId: string;
  mealType: MealType;
  taste: number;
  appearance: number;
  freshness: number;
  overall: number;
  comment: string;
  authorNickname: string;
  authorVerified: boolean;
  helpfulCount: number;
  status: ReviewStatus;
  createdAtMs: number;
  editableUntilMs: number;
}

export const flagMealStatusFn = httpsCallable<
  { menuId: string; status: 'finished' | 'changed' },
  { status: MealStatus; flagCount: number; quorum: number; updated: boolean }
>(functions, 'flagMealStatus');

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function useMealDetail(
  mealId: string | undefined,
  userUid: string | undefined,
  userHostelId: string | null | undefined,
) {
  const [menu, setMenu] = useState<DailyMenu | null>(null);
  const [wrongHostel, setWrongHostel] = useState(false);
  const [images, setImages] = useState<CarouselPhoto[]>([]);
  const [reviews, setReviews] = useState<FoodReviewItem[]>([]);
  const [myReview, setMyReview] = useState<FoodReviewItem | null>(null);
  const [votedIds, setVotedIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!mealId || !userUid || !userHostelId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setWrongHostel(false);

    try {
      const menuSnap = await getDoc(doc(db, 'dailyMenus', mealId));
      if (!menuSnap.exists()) {
        setMenu(null);
        setImages([]);
        setReviews([]);
        setMyReview(null);
        setLoading(false);
        return;
      }

      const md = menuSnap.data();
      const menuHostel = String(md.hostelId ?? '');
      // Strict hostel isolation guard on the client (mirrors Firestore rules).
      if (menuHostel !== userHostelId) {
        setWrongHostel(true);
        setMenu(null);
        setImages([]);
        setReviews([]);
        setLoading(false);
        return;
      }

      const parsedMenu: DailyMenu = {
        id: menuSnap.id,
        hostelId: menuHostel,
        date: String(md.date ?? ''),
        mealType: md.mealType as MealType,
        foodItems: Array.isArray(md.foodItems) ? md.foodItems.map(String) : [],
        status: (md.status as MealStatus) ?? 'scheduled',
        menuGroupId: typeof md.menuGroupId === 'string' ? md.menuGroupId : undefined,
        officialImageUrl: typeof md.officialImageUrl === 'string' ? md.officialImageUrl : undefined,
        ratingAvg: Number(md.ratingAvg ?? 0),
        ratingCount: Number(md.ratingCount ?? 0),
        tasteAvg: Number(md.tasteAvg ?? 0),
        appearanceAvg: Number(md.appearanceAvg ?? 0),
        freshnessAvg: Number(md.freshnessAvg ?? 0),
        createdBy: String(md.createdBy ?? ''),
        updatedAt:
          md.updatedAt instanceof Timestamp
            ? md.updatedAt.toDate().toISOString()
            : String(md.updatedAt ?? ''),
      };
      setMenu(parsedMenu);

      // Load active non-expired student photos (with 5-min early-hide margin per PRD §8)
      const [imgSnap, reviewSnap, ownReviewSnap, votesSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'foodImages'),
            where('menuId', '==', mealId),
            where('hostelId', '==', userHostelId),
            where('status', '==', 'active'),
          ),
        ).catch(() => null),
        getDocs(
          query(
            collection(db, 'foodReviews'),
            where('menuId', '==', mealId),
            where('hostelId', '==', userHostelId),
            where('status', '==', 'visible'),
            orderBy('createdAt', 'desc'),
          ),
        ).catch(() => null),
        getDoc(doc(db, 'foodReviews', `${userUid}_${mealId}`)).catch(() => null),
        getDocs(query(collection(db, 'reviewVotes'), where('uid', '==', userUid))).catch(
          () => null,
        ),
      ]);

      const nextImages: CarouselPhoto[] = [];
      if (imgSnap) {
        const sortedDocs = [...imgSnap.docs].sort(
          (a, b) => toMillis(b.data().uploadedAt) - toMillis(a.data().uploadedAt),
        );
        for (const dSnap of sortedDocs) {
          const d = dSnap.data();
          const expiresAtMs =
            d.expiresAt instanceof Timestamp ? d.expiresAt.toMillis() : Number(d.expiresAt ?? 0);
          if (!isImageVisibleNow(expiresAtMs)) continue;
          const url = String(d.imageUrl ?? '');
          if (!url) continue;
          nextImages.push({
            id: dSnap.id,
            url,
            alt: `Student photo of ${parsedMenu.mealType.replace('_', ' ')}`,
            uploaderNickname: String(d.authorNickname ?? 'Student'),
            uploadedAgo: formatRelativeTime(toMillis(d.uploadedAt)),
            verified: d.authorVerified !== false,
          });
        }
      }
      if (nextImages.length === 0 && parsedMenu.officialImageUrl) {
        nextImages.push({
          id: 'official',
          url: parsedMenu.officialImageUrl,
          alt: `Reference photo for ${parsedMenu.mealType.replace('_', ' ')}`,
          uploaderNickname: 'Hostel menu',
          verified: true,
        });
      }
      setImages(nextImages);

      const parseReview = (id: string, d: Record<string, unknown>): FoodReviewItem => ({
        id,
        uid: String(d.uid ?? ''),
        hostelId: String(d.hostelId ?? ''),
        menuId: String(d.menuId ?? ''),
        mealType: d.mealType as MealType,
        taste: Number(d.taste ?? 0),
        appearance: Number(d.appearance ?? 0),
        freshness: Number(d.freshness ?? 0),
        overall: Number(d.overall ?? 0),
        comment: String(d.comment ?? ''),
        authorNickname: String(d.authorNickname ?? 'Student'),
        authorVerified: d.authorVerified !== false,
        helpfulCount: Number(d.helpfulCount ?? 0),
        status: (d.status as ReviewStatus) ?? 'visible',
        createdAtMs: toMillis(d.createdAt),
        editableUntilMs: toMillis(d.editableUntil),
      });

      const list: FoodReviewItem[] = reviewSnap
        ? reviewSnap.docs
            .map((ds) => parseReview(ds.id, ds.data()))
            .filter((r) => r.hostelId === userHostelId)
        : [];
      setReviews(list);

      if (ownReviewSnap && ownReviewSnap.exists()) {
        setMyReview(parseReview(ownReviewSnap.id, ownReviewSnap.data()));
      } else {
        setMyReview(list.find((r) => r.uid === userUid) ?? null);
      }

      const nextVotes = new Set<string>();
      if (votesSnap) {
        for (const v of votesSnap.docs) {
          const rid = v.data().reviewId;
          if (typeof rid === 'string') nextVotes.add(rid);
        }
      }
      setVotedIds(nextVotes);
    } catch {
      setError('Could not load meal details right now. Check your connection and retry.');
    } finally {
      setLoading(false);
    }
  }, [mealId, userUid, userHostelId]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    menu,
    wrongHostel,
    images,
    reviews,
    myReview,
    votedIds,
    setVotedIds,
    loading,
    error,
    reload: load,
  };
}
