import { useCallback, useEffect, useState } from 'react';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isImageVisibleNow, parseMenuId, resolveMealTimes } from '@/features/menu/istTime';
import type {
  DailyMenu,
  MealConfig,
  MealPhoto,
  MealStatus,
  MealType,
  PhotoComment,
  VoteValue,
} from '@/types/domain';

const COMMENTS_PAGE_SIZE = 20;

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function parseCommentDoc(
  id: string,
  d: Record<string, unknown>,
  fallbackSlotId: string,
  fallbackHostelId: string,
): PhotoComment {
  return {
    id,
    photoId: String(d.photoId ?? ''),
    slotId: String(d.slotId ?? fallbackSlotId),
    hostelId: String(d.hostelId ?? fallbackHostelId),
    uid: String(d.uid ?? ''),
    authorNickname: String(d.authorNickname ?? 'Student'),
    authorVerified: d.authorVerified !== false,
    authorHostelId: typeof d.authorHostelId === 'string' ? d.authorHostelId : undefined,
    comment: String(d.comment ?? ''),
    status: (d.status as PhotoComment['status']) ?? 'visible',
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
    editableUntilMs: toMillis(d.editableUntil),
  };
}

export function useMealDetail(
  mealId: string | undefined,
  userUid: string | undefined,
  userHostelId: string | null | undefined,
) {
  const [menu, setMenu] = useState<DailyMenu | null>(null);
  const [wrongHostel, setWrongHostel] = useState(false);
  const [activePhoto, setActivePhoto] = useState<MealPhoto | null>(null);
  const [comments, setComments] = useState<PhotoComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentLimit, setCommentLimit] = useState(COMMENTS_PAGE_SIZE);
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [commentsRetryKey, setCommentsRetryKey] = useState(0);
  const [myComment, setMyComment] = useState<PhotoComment | null>(null);
  const [myVote, setMyVote] = useState<VoteValue | null>(null);
  const [mealTimes, setMealTimes] = useState<{
    startTime: string;
    endTime: string;
    enabled: boolean;
  }>({
    startTime: '11:00',
    endTime: '13:30',
    enabled: true,
  });
  const [isBannedFromSlot, setIsBannedFromSlot] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!mealId || !userUid || !userHostelId) {
      setLoading(false);
      return;
    }

    const parsed = parseMenuId(mealId);
    if (!parsed) {
      setError('Invalid meal link.');
      setLoading(false);
      return;
    }

    // Strict hostel isolation guard on the client (mirrors Firestore rules).
    if (parsed.hostelId !== userHostelId) {
      setWrongHostel(true);
      setMenu(null);
      setActivePhoto(null);
      setComments([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setWrongHostel(false);

    try {
      const [menuSnap, slotSnap, configSnap] = await Promise.all([
        getDoc(doc(db, 'dailyMenus', mealId)).catch(() => null),
        getDoc(doc(db, 'photoSlots', mealId)).catch(() => null),
        getDocs(query(collection(db, 'mealConfigs'), where('hostelId', '==', userHostelId))).catch(
          () => null,
        ),
      ]);

      const configsMap: Partial<Record<MealType, MealConfig>> = {};
      if (configSnap) {
        for (const ds of configSnap.docs) {
          const d = ds.data();
          const mt = d.mealType as MealType;
          configsMap[mt] = {
            id: ds.id,
            hostelId: String(d.hostelId ?? userHostelId),
            mealType: mt,
            startTime: String(d.startTime ?? ''),
            endTime: String(d.endTime ?? ''),
            enabled: d.enabled !== false,
          };
        }
      }
      setMealTimes(resolveMealTimes(configsMap, parsed.mealType));

      const md = menuSnap?.exists() ? menuSnap.data() : null;
      const sd = slotSnap?.exists() ? slotSnap.data() : null;
      const hiddenUids = Array.from(
        new Set([
          ...(Array.isArray(sd?.hiddenUploaderUids) ? sd.hiddenUploaderUids.map(String) : []),
          ...(Array.isArray(md?.hiddenUploaderUids) ? md.hiddenUploaderUids.map(String) : []),
        ]),
      );
      setIsBannedFromSlot(hiddenUids.includes(userUid));

      const parsedMenu: DailyMenu = {
        id: mealId,
        hostelId: parsed.hostelId,
        date: parsed.date,
        mealType: parsed.mealType,
        foodItems: Array.isArray(md?.foodItems) ? md.foodItems.map(String) : [],
        status: (md?.status as MealStatus) ?? 'available',
        menuGroupId: typeof md?.menuGroupId === 'string' ? md.menuGroupId : undefined,
        officialImageUrl: typeof md?.officialImageUrl === 'string' ? md.officialImageUrl : undefined,
        activePhotoId: typeof sd?.activePhotoId === 'string' ? sd.activePhotoId : null,
        likeCount: Math.max(0, Number(md?.likeCount ?? 0)),
        dislikeCount: Math.max(0, Number(md?.dislikeCount ?? 0)),
        commentCount: Math.max(0, Number(md?.commentCount ?? 0)),
        hiddenUploaderUids: hiddenUids,
        createdBy: String(md?.createdBy ?? ''),
        updatedAt:
          md?.updatedAt instanceof Timestamp
            ? md.updatedAt.toDate().toISOString()
            : String(md?.updatedAt ?? ''),
      };
      setMenu(parsedMenu);

      // Load active photo pointer (ignore expired photos with 5-min early-hide margin)
      const activePhotoId =
        (typeof sd?.activePhotoId === 'string' && sd.activePhotoId) ||
        (typeof md?.activePhotoId === 'string' && md.activePhotoId) ||
        null;

      let loadedPhoto: MealPhoto | null = null;
      if (activePhotoId) {
        const pSnap = await getDoc(doc(db, 'foodImages', activePhotoId)).catch(() => null);
        if (pSnap?.exists()) {
          const pd = pSnap.data();
          const expiresAtMs =
            pd.expiresAt instanceof Timestamp ? pd.expiresAt.toMillis() : Number(pd.expiresAt ?? 0);
          if (
            pd.status === 'active' &&
            isImageVisibleNow(expiresAtMs) &&
            pd.hostelId === userHostelId
          ) {
            loadedPhoto = {
              id: pSnap.id,
              slotId: String(pd.slotId ?? mealId),
              menuId: String(pd.menuId ?? mealId),
              hostelId: String(pd.hostelId ?? userHostelId),
              date: String(pd.date ?? parsed.date),
              mealType: (pd.mealType as MealType) ?? parsed.mealType,
              imageUrl: String(pd.imageUrl ?? ''),
              cloudinaryPublicId: String(pd.cloudinaryPublicId ?? ''),
              uploadedBy: String(pd.uploadedBy ?? ''),
              authorNickname: String(pd.authorNickname ?? 'Student'),
              authorVerified: pd.authorVerified !== false,
              uploadedAtMs: toMillis(pd.uploadedAt),
              expiresAtMs,
              status: 'active',
              likeCount: Math.max(0, Number(pd.likeCount ?? 0)),
              dislikeCount: Math.max(0, Number(pd.dislikeCount ?? 0)),
              commentCount: Math.max(0, Number(pd.commentCount ?? 0)),
              reportCount: Math.max(0, Number(pd.reportCount ?? 0)),
            };
          }
        }
      }

      setActivePhoto(loadedPhoto);

      if (loadedPhoto) {
        const [voteSnap, ownCommentSnap] = await Promise.all([
          getDoc(doc(db, 'photoVotes', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
          getDoc(doc(db, 'photoComments', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
        ]);

        const v = voteSnap?.exists() ? voteSnap.data()?.vote : null;
        setMyVote(v === 'like' || v === 'dislike' ? v : null);

        if (ownCommentSnap?.exists()) {
          setMyComment(
            parseCommentDoc(ownCommentSnap.id, ownCommentSnap.data(), mealId, userHostelId),
          );
        } else {
          setMyComment(null);
        }
      } else {
        setMyVote(null);
        setComments([]);
        setCommentsError(null);
        setMyComment(null);
      }
    } catch {
      setError('Could not load meal details right now. Check your connection and retry.');
    } finally {
      setLoading(false);
    }
  }, [mealId, userUid, userHostelId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Reset pagination when changing photo
  const activePhotoId = activePhoto?.id;
  useEffect(() => {
    setCommentLimit(COMMENTS_PAGE_SIZE);
  }, [activePhotoId]);

  // Real-time comments listener (reads ONLY photoComments — zero per-item users/{uid} reads).
  // Never swallows errors into an empty state.
  useEffect(() => {
    if (!activePhotoId || !userUid || !userHostelId || !mealId) {
      setComments([]);
      setCommentsLoading(false);
      setCommentsError(null);
      setHasMoreComments(false);
      return;
    }

    setCommentsLoading(true);
    setCommentsError(null);

    const commentsQuery = query(
      collection(db, 'photoComments'),
      where('photoId', '==', activePhotoId),
      where('hostelId', '==', userHostelId),
      where('status', '==', 'visible'),
      orderBy('createdAt', 'desc'),
      limit(commentLimit + 1),
    );

    const unsubscribe = onSnapshot(
      commentsQuery,
      (snap) => {
        const docs = snap.docs;
        setHasMoreComments(docs.length > commentLimit);
        const pageDocs = docs.slice(0, commentLimit);
        const list = pageDocs
          .map((ds) => parseCommentDoc(ds.id, ds.data(), mealId, userHostelId))
          .filter((c) => c.hostelId === userHostelId);
        setComments(list);
        const ownFromList = list.find((c) => c.uid === userUid);
        if (ownFromList) {
          setMyComment(ownFromList);
        }
        setCommentsError(null);
        setCommentsLoading(false);
      },
      (err) => {
        if (import.meta.env.DEV) {
          console.error('[photoComments listener error]', err);
        }
        const msg =
          err.code === 'failed-precondition'
            ? 'Comments index is still building. Please retry in a minute.'
            : err.code === 'permission-denied'
              ? 'Verify your Parul University account to view comments for your hostel.'
              : 'Could not load comments right now. Please try again.';
        setCommentsError(msg);
        setCommentsLoading(false);
      },
    );

    return () => unsubscribe();
  }, [activePhotoId, userUid, userHostelId, mealId, commentLimit, commentsRetryKey]);

  const showMoreComments = useCallback(() => {
    setCommentLimit((prev) => prev + COMMENTS_PAGE_SIZE);
  }, []);

  const retryComments = useCallback(() => {
    setCommentsRetryKey((k) => k + 1);
  }, []);

  return {
    menu,
    wrongHostel,
    activePhoto,
    setActivePhoto,
    comments,
    commentsLoading,
    commentsError,
    hasMoreComments,
    showMoreComments,
    retryComments,
    myComment,
    myVote,
    setMyVote,
    mealTimes,
    isBannedFromSlot,
    loading,
    error,
    reload: load,
  };
}
