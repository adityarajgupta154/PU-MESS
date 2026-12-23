import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { db } from '@/lib/firestore';
import { isScreenFresh, readScreen, saveScreen } from '@/lib/screenCache';
import { readCachedDashboard } from '@/features/menu/useDailyMenus';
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
const MAX_PINNED_REVIEWS = 3;
const MEAL_LOAD_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms = MEAL_LOAD_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => {
      reject(Object.assign(new Error('Request timed out'), { code: 'deadline-exceeded' }));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(id);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(id);
        reject(err);
      },
    );
  });
}

/**
 * Rules answer "permission-denied" for documents that do not exist yet (for example the slot of a
 * meal without a photo), so that means "nothing there". Being offline is still an error.
 */
function orNull<T>(promise: Promise<T>): Promise<T | null> {
  return promise.catch((err: unknown) => {
    if ((err as { code?: string })?.code === 'unavailable') throw err;
    return null;
  });
}

function parseRatings(raw: unknown): PhotoComment['ratings'] {
  if (typeof raw !== 'object' || raw === null) return null;
  const { taste, appearance, freshness } = raw as Record<string, unknown>;
  return { taste: Number(taste), appearance: Number(appearance), freshness: Number(freshness) };
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function toNullableMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  return null;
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
    isUploaderReview: d.isUploaderReview === true,
    helpfulCount: Math.max(0, Math.round(Number(d.helpfulCount ?? 0))),
    photoExpiresAtMs: toNullableMillis(d.photoExpiresAt),
    photoThumbnailUrl: typeof d.photoThumbnailUrl === 'string' ? d.photoThumbnailUrl : null,
    ratings: parseRatings(d.ratings),
    comment: String(d.comment ?? ''),
    status: (d.status as PhotoComment['status']) ?? 'visible',
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
    editableUntilMs: toMillis(d.editableUntil),
  };
}

type MealTimes = ReturnType<typeof resolveMealTimes>;
interface ShardTotals {
  likeCount: number;
  dislikeCount: number;
  hasShards: boolean;
}

/** What a meal page last showed. */
interface MealScreen {
  menu: DailyMenu;
  activePhoto: MealPhoto | null;
  mealTimes: MealTimes;
  isBannedFromSlot: boolean;
  shardTotals: ShardTotals;
  myVote: VoteValue | null;
  myComment: PhotoComment | null;
  /** Missing until the comments have arrived. */
  comments?: { pinned: PhotoComment[]; regular: PhotoComment[]; hasMore: boolean };
}

const NO_SHARDS: ShardTotals = { likeCount: 0, dislikeCount: 0, hasShards: false };

/** The dashboard already holds the photo and votes of today's meals, so a first visit can start there. */
function mealFromDashboard(mealId: string | undefined, hostelId: string | null | undefined) {
  const parsed = parseMenuId(mealId ?? '');
  if (!parsed || parsed.hostelId !== hostelId) return undefined;
  const dashboard = readCachedDashboard(hostelId, parsed.date);
  const menu = dashboard?.menus[parsed.mealType];
  if (!dashboard || !menu) return undefined;

  const screen: MealScreen = {
    menu,
    activePhoto:
      menu.activePhotoId && menu.activePhotoUrl
        ? {
            id: menu.activePhotoId,
            slotId: menu.id,
            menuId: menu.id,
            hostelId,
            date: menu.date,
            mealType: menu.mealType,
            imageUrl: menu.activePhotoUrl,
            cloudinaryPublicId: '',
            uploadedBy: menu.activePhotoUploaderUid ?? '',
            authorNickname: menu.activePhotoUploaderNickname ?? 'Student',
            authorVerified: true,
            uploadedAtMs: menu.activePhotoUploadedAtMs ?? Date.now(),
            expiresAtMs: menu.activePhotoExpiresAtMs ?? 0,
            status: 'active',
            likeCount: menu.likeCount ?? 0,
            dislikeCount: menu.dislikeCount ?? 0,
            commentCount: menu.commentCount ?? 0,
            reportCount: 0,
          }
        : null,
    mealTimes: resolveMealTimes(dashboard.configs, parsed.mealType),
    isBannedFromSlot: false,
    shardTotals: NO_SHARDS,
    myVote: null,
    myComment: null,
  };
  return screen;
}

/** Give the calling component `key={mealId}`: the state here belongs to one meal. */
export function useMealDetail(
  mealId: string | undefined,
  userUid: string | undefined,
  userHostelId: string | null | undefined,
) {
  const screenKey = `meal:${mealId}`;
  const [saved] = useState(
    () => readScreen<MealScreen>(screenKey) ?? mealFromDashboard(mealId, userHostelId),
  );

  const [menu, setMenu] = useState<DailyMenu | null>(saved?.menu ?? null);
  const [wrongHostel, setWrongHostel] = useState(false);
  const [activePhoto, setActivePhoto] = useState<MealPhoto | null>(saved?.activePhoto ?? null);
  const [shardTotals, setShardTotals] = useState<ShardTotals>(saved?.shardTotals ?? NO_SHARDS);
  const [shardsLoading, setShardsLoading] = useState(false);
  const [shardsError, setShardsError] = useState<string | null>(null);
  const [shardsRetryKey, setShardsRetryKey] = useState(0);

  const [pinnedCandidates, setPinnedCandidates] = useState<PhotoComment[]>(
    saved?.comments?.pinned ?? [],
  );
  const [regularRaw, setRegularRaw] = useState<PhotoComment[]>(saved?.comments?.regular ?? []);
  const [commentsLoading, setCommentsLoading] = useState(
    Boolean(saved?.activePhoto) && !saved?.comments,
  );
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentLimit, setCommentLimit] = useState(COMMENTS_PAGE_SIZE);
  const [hasMoreComments, setHasMoreComments] = useState(saved?.comments?.hasMore ?? false);
  const [commentsRetryKey, setCommentsRetryKey] = useState(0);
  const [myComment, setMyComment] = useState<PhotoComment | null>(saved?.myComment ?? null);
  const [myVote, setMyVote] = useState<VoteValue | null>(saved?.myVote ?? null);
  const [mealTimes, setMealTimes] = useState<MealTimes>(
    saved?.mealTimes ?? resolveMealTimes({}, 'lunch'),
  );
  const [isBannedFromSlot, setIsBannedFromSlot] = useState(saved?.isBannedFromSlot ?? false);
  const [loading, setLoading] = useState(!saved);
  const [error, setError] = useState<string | null>(null);
  /** A meal already on screen is refreshed in place, without going back to a skeleton. */
  const isShown = useRef(Boolean(saved));
  /** The photo whose comments are on screen. */
  const commentsFor = useRef(saved?.comments ? saved.activePhoto?.id : undefined);

  /** When the meal was last read from the server. */
  const [loadedAt, setLoadedAt] = useState(0);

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
      setPinnedCandidates([]);
      setRegularRaw([]);
      setLoading(false);
      return;
    }

    if (!isShown.current) setLoading(true);
    setError(null);
    setWrongHostel(false);

    try {
      const [menuSnap, slotSnap, configSnap] = await withTimeout(
        Promise.all([
          orNull(getDoc(doc(db, 'dailyMenus', mealId))),
          orNull(getDoc(doc(db, 'photoSlots', mealId))),
          getDocs(
            query(collection(db, 'mealConfigs'), where('hostelId', '==', userHostelId)),
          ).catch(() => null),
        ]),
      );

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
        officialImageUrl:
          typeof md?.officialImageUrl === 'string' ? md.officialImageUrl : undefined,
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
        const pSnap = await withTimeout(orNull(getDoc(doc(db, 'foodImages', activePhotoId))));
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
        const [newVoteSnap, legacyVoteSnap, ownCommentSnap] = await Promise.all([
          getDoc(doc(db, 'imageVotes', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
          getDoc(doc(db, 'photoVotes', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
          getDoc(doc(db, 'photoComments', `${loadedPhoto.id}_${userUid}`)).catch(() => null),
        ]);

        if (newVoteSnap?.exists()) {
          const val = newVoteSnap.data()?.value;
          setMyVote(val === 1 ? 'like' : val === -1 ? 'dislike' : null);
        } else if (legacyVoteSnap?.exists()) {
          const v = legacyVoteSnap.data()?.vote;
          setMyVote(v === 'like' || v === 'dislike' ? v : null);
        } else {
          setMyVote(null);
        }

        if (ownCommentSnap?.exists()) {
          setMyComment(
            parseCommentDoc(ownCommentSnap.id, ownCommentSnap.data(), mealId, userHostelId),
          );
        } else {
          setMyComment(null);
        }
      } else {
        setMyVote(null);
        setPinnedCandidates([]);
        setRegularRaw([]);
        setCommentsError(null);
        setMyComment(null);
      }
      isShown.current = true;
      setLoadedAt(Date.now());
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (import.meta.env.DEV) {
        console.error('[useMealDetail load error]', { code, err });
      }
      if (isShown.current) return;
      setError(
        code === 'deadline-exceeded'
          ? 'Loading took too long. Check your connection and tap Retry.'
          : code === 'permission-denied'
            ? 'You do not have permission to view this hostel meal.'
            : 'Could not load meal details right now. Check your connection and retry.',
      );
    } finally {
      setLoading(false);
    }
  }, [mealId, userUid, userHostelId]);

  useEffect(() => {
    if (!isScreenFresh(screenKey)) void load();
  }, [load, screenKey]);

  // Real-time listener on distributed voteShards (at most 10 small docs) for live graph
  const activePhotoId = activePhoto?.id;
  useEffect(() => {
    if (!activePhotoId || !userUid || !userHostelId) {
      setShardTotals(NO_SHARDS);
      setShardsLoading(false);
      setShardsError(null);
      return;
    }

    setShardsLoading(true);
    setShardsError(null);

    const shardsRef = collection(db, 'foodImages', activePhotoId, 'voteShards');
    const unsubscribe = onSnapshot(
      shardsRef,
      (snap) => {
        let likes = 0;
        let dislikes = 0;
        for (const d of snap.docs) {
          likes += Math.max(0, Number(d.data().likes ?? 0));
          dislikes += Math.max(0, Number(d.data().dislikes ?? 0));
        }
        setShardTotals({
          likeCount: Math.max(0, Math.round(likes)),
          dislikeCount: Math.max(0, Math.round(dislikes)),
          hasShards: !snap.empty,
        });
        setShardsError(null);
        setShardsLoading(false);
      },
      (err) => {
        if (import.meta.env.DEV) {
          console.error('[voteShards listener]', err);
        }
        setShardsError('Live vote count unavailable.');
        setShardsLoading(false);
      },
    );

    return () => unsubscribe();
  }, [activePhotoId, userUid, userHostelId, shardsRetryKey]);

  // Reset pagination when changing photo
  useEffect(() => {
    setCommentLimit(COMMENTS_PAGE_SIZE);
  }, [activePhotoId]);

  // Small pinned query: up to 3 uploader reviews for this meal slot, newest first.
  useEffect(() => {
    if (!mealId || !userUid || !userHostelId) {
      setPinnedCandidates([]);
      return;
    }

    const pinnedQuery = query(
      collection(db, 'photoComments'),
      where('slotId', '==', mealId),
      where('hostelId', '==', userHostelId),
      where('status', '==', 'visible'),
      where('isUploaderReview', '==', true),
      orderBy('createdAt', 'desc'),
      limit(MAX_PINNED_REVIEWS),
    );

    const unsubscribe = onSnapshot(
      pinnedQuery,
      (snap) => {
        setPinnedCandidates(
          snap.docs.map((ds) => parseCommentDoc(ds.id, ds.data(), mealId, userHostelId)),
        );
      },
      (err) => {
        // Non-fatal while new composite index is building; fallback pins from regular list
        if (import.meta.env.DEV) {
          console.warn('[pinned comments listener]', err.code);
        }
      },
    );

    return () => unsubscribe();
  }, [mealId, userUid, userHostelId, commentsRetryKey]);

  // Real-time paginated comments listener (reads ONLY photoComments — zero per-item users/{uid} reads).
  // Never swallows errors into an empty state.
  useEffect(() => {
    if (!activePhotoId || !userUid || !userHostelId || !mealId) {
      setRegularRaw([]);
      setCommentsLoading(false);
      setCommentsError(null);
      setHasMoreComments(false);
      return;
    }

    setCommentsLoading(commentsFor.current !== activePhotoId);
    setCommentsError(null);

    let receivedSnapshot = false;
    const timeoutId = window.setTimeout(() => {
      if (!receivedSnapshot && commentsFor.current !== activePhotoId) {
        setCommentsError(
          'Comments are taking too long to load. Check your connection and tap Retry.',
        );
        setCommentsLoading(false);
      }
    }, MEAL_LOAD_TIMEOUT_MS);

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
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
        const docs = snap.docs;
        setHasMoreComments(docs.length > commentLimit);
        const pageDocs = docs.slice(0, commentLimit);
        const list = pageDocs
          .map((ds) => parseCommentDoc(ds.id, ds.data(), mealId, userHostelId))
          .filter((c) => c.hostelId === userHostelId);
        setRegularRaw(list);
        const ownFromList = list.find((c) => c.uid === userUid);
        if (ownFromList) {
          setMyComment(ownFromList);
        }
        commentsFor.current = activePhotoId;
        setCommentsError(null);
        setCommentsLoading(false);
      },
      (err) => {
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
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

    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [activePhotoId, userUid, userHostelId, mealId, commentLimit, commentsRetryKey]);

  useEffect(() => {
    if (!menu || loadedAt === 0) return;
    const screen: MealScreen = {
      menu,
      activePhoto,
      mealTimes,
      isBannedFromSlot,
      shardTotals,
      myVote,
      myComment,
      comments:
        commentsLoading || commentsError
          ? undefined
          : { pinned: pinnedCandidates, regular: regularRaw, hasMore: hasMoreComments },
    };
    saveScreen(screenKey, screen, loadedAt);
  }, [
    activePhoto,
    commentsError,
    commentsLoading,
    hasMoreComments,
    isBannedFromSlot,
    loadedAt,
    mealTimes,
    menu,
    myComment,
    myVote,
    pinnedCandidates,
    regularRaw,
    screenKey,
    shardTotals,
  ]);

  // Split into pinned active uploader reviews (up to 3, dropped after 72h expiry) and rest
  // (sorted by helpfulCount desc, then newest).
  const { pinnedComments, regularComments, comments } = useMemo(() => {
    const isCommentPinActive = (c: PhotoComment): boolean => {
      const flaggedUploader =
        c.isUploaderReview === true ||
        Boolean(activePhoto && c.photoId === activePhoto.id && c.uid === activePhoto.uploadedBy);
      if (!flaggedUploader) return false;
      const expiryMs =
        c.photoExpiresAtMs ??
        (activePhoto && c.photoId === activePhoto.id ? activePhoto.expiresAtMs : null);
      if (expiryMs === null) return Boolean(activePhoto && c.photoId === activePhoto.id);
      return isImageVisibleNow(expiryMs);
    };

    const pinnedMap = new Map<string, PhotoComment>();
    for (const c of [...pinnedCandidates, ...regularRaw]) {
      if (isCommentPinActive(c) && !pinnedMap.has(c.id)) {
        pinnedMap.set(c.id, c);
      }
    }

    const pinned = Array.from(pinnedMap.values())
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, MAX_PINNED_REVIEWS);

    const pinnedIds = new Set(pinned.map((c) => c.id));
    const rest = regularRaw
      .filter((c) => !pinnedIds.has(c.id))
      .sort((a, b) => {
        const diff = (b.helpfulCount ?? 0) - (a.helpfulCount ?? 0);
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs;
      });

    return {
      pinnedComments: pinned,
      regularComments: rest,
      comments: [...pinned, ...rest],
    };
  }, [pinnedCandidates, regularRaw, activePhoto]);

  const showMoreComments = useCallback(() => {
    setCommentLimit((prev) => prev + COMMENTS_PAGE_SIZE);
  }, []);

  const retryComments = useCallback(() => {
    setCommentsRetryKey((k) => k + 1);
  }, []);

  const retryShards = useCallback(() => {
    setShardsRetryKey((k) => k + 1);
  }, []);

  return {
    menu,
    wrongHostel,
    activePhoto,
    setActivePhoto,
    shardTotals,
    shardsLoading,
    shardsError,
    retryShards,
    pinnedComments,
    regularComments,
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
