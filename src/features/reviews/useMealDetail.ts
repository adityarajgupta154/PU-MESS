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
import { db } from '@/lib/firebase';
import {
  isImageVisibleNow,
  parseMenuId,
  resolveMealTimes,
} from '@/features/menu/istTime';
import type {
  DailyMenu,
  MealConfig,
  MealPhoto,
  MealStatus,
  MealType,
  PhotoComment,
  VoteValue,
} from '@/types/domain';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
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
  const [myComment, setMyComment] = useState<PhotoComment | null>(null);
  const [myVote, setMyVote] = useState<VoteValue | null>(null);
  const [mealTimes, setMealTimes] = useState<{ startTime: string; endTime: string; enabled: boolean }>({
    startTime: '12:00',
    endTime: '14:00',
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
          if (pd.status === 'active' && isImageVisibleNow(expiresAtMs) && pd.hostelId === userHostelId) {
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
        const [voteSnap, commentsSnap, ownCommentSnap] = await Promise.all([
          getDoc(doc(db, 'photoVotes', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
          getDocs(
            query(
              collection(db, 'photoComments'),
              where('photoId', '==', loadedPhoto.id),
              where('hostelId', '==', userHostelId),
              where('status', '==', 'visible'),
              orderBy('createdAt', 'desc'),
            ),
          ).catch(() => null),
          getDoc(doc(db, 'photoComments', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
        ]);

        const v = voteSnap?.exists() ? voteSnap.data()?.vote : null;
        setMyVote(v === 'like' || v === 'dislike' ? v : null);

        const parseComment = (id: string, d: Record<string, unknown>): PhotoComment => ({
          id,
          photoId: String(d.photoId ?? ''),
          slotId: String(d.slotId ?? mealId),
          hostelId: String(d.hostelId ?? userHostelId),
          uid: String(d.uid ?? ''),
          authorNickname: String(d.authorNickname ?? 'Student'),
          authorVerified: d.authorVerified !== false,
          comment: String(d.comment ?? ''),
          status: (d.status as PhotoComment['status']) ?? 'visible',
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
          editableUntilMs: toMillis(d.editableUntil),
        });

        const commentList = commentsSnap
          ? commentsSnap.docs
              .map((ds) => parseComment(ds.id, ds.data()))
              .filter((c) => c.hostelId === userHostelId)
          : [];
        setComments(commentList);

        if (ownCommentSnap?.exists()) {
          setMyComment(parseComment(ownCommentSnap.id, ownCommentSnap.data()));
        } else {
          setMyComment(commentList.find((c) => c.uid === userUid) ?? null);
        }
      } else {
        setMyVote(null);
        setComments([]);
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

  return {
    menu,
    wrongHostel,
    activePhoto,
    setActivePhoto,
    comments,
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
