import { useCallback, useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { DailyMenu, MealConfig, MealStatus, MealType } from '@/types/domain';
import { getIstDateKey, isImageVisibleNow } from './istTime';

interface CachedDashboardPayload {
  cachedAt: number;
  dateKey: string;
  hostelId: string;
  menus: Record<string, DailyMenu>;
  configs: Partial<Record<MealType, MealConfig>>;
  coverPhotos: Record<string, string>;
}

const CACHE_PREFIX = 'pu_mess_dashboard_v2_';

function toMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

function readCache(hostelId: string, dateKey: string): CachedDashboardPayload | null {
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${hostelId}_${dateKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedDashboardPayload;
    if (parsed.hostelId !== hostelId || parsed.dateKey !== dateKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload: CachedDashboardPayload) {
  try {
    window.localStorage.setItem(
      `${CACHE_PREFIX}${payload.hostelId}_${payload.dateKey}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota errors on low-end devices.
  }
}

function parseUploaderReview(raw: unknown): DailyMenu['uploaderReview'] {
  if (typeof raw !== 'object' || raw === null) return null;
  const { overall, snippet } = raw as Record<string, unknown>;
  return { overall: Number(overall ?? 0), snippet: String(snippet ?? '') };
}

export function useDailyMenus(hostelId: string | null | undefined) {
  const dateKey = getIstDateKey();

  const [menus, setMenus] = useState<Record<string, DailyMenu>>({});
  const [configs, setConfigs] = useState<Partial<Record<MealType, MealConfig>>>({});
  const [coverPhotos, setCoverPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!hostelId) {
      setLoading(false);
      return;
    }

    const cached = readCache(hostelId, dateKey);
    if (cached) {
      setMenus(cached.menus);
      setConfigs(cached.configs);
      setCoverPhotos(cached.coverPhotos);
      setLastUpdated(cached.cachedAt);
      setLoading(false);
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);
    setOfflineFallback(false);

    try {
      const [menuSnap, configSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'dailyMenus'),
            where('hostelId', '==', hostelId),
            where('date', '==', dateKey),
          ),
        ),
        getDocs(query(collection(db, 'mealConfigs'), where('hostelId', '==', hostelId))),
      ]);

      const nextMenus: Record<string, DailyMenu> = {};
      const nextCovers: Record<string, string> = {};

      for (const docSnap of menuSnap.docs) {
        const d = docSnap.data();
        const mealType = d.mealType as MealType;
        const expiresAtMs = toMillis(d.activePhotoExpiresAt);
        const photoVisible =
          Boolean(d.activePhotoId && d.activePhotoUrl) && isImageVisibleNow(expiresAtMs);

        const menu: DailyMenu = {
          id: docSnap.id,
          hostelId: String(d.hostelId ?? hostelId),
          date: String(d.date ?? dateKey),
          mealType,
          foodItems: Array.isArray(d.foodItems) ? d.foodItems.map(String) : [],
          status: (d.status as MealStatus) ?? 'available',
          menuGroupId: typeof d.menuGroupId === 'string' ? d.menuGroupId : undefined,
          officialImageUrl: typeof d.officialImageUrl === 'string' ? d.officialImageUrl : undefined,
          activePhotoId: photoVisible ? String(d.activePhotoId) : null,
          activePhotoUrl: photoVisible ? String(d.activePhotoUrl) : null,
          activePhotoUploaderUid: photoVisible
            ? typeof d.activePhotoUploaderUid === 'string'
              ? d.activePhotoUploaderUid
              : null
            : null,
          activePhotoUploaderNickname: photoVisible
            ? typeof d.activePhotoUploaderNickname === 'string'
              ? d.activePhotoUploaderNickname
              : null
            : null,
          activePhotoUploadedAtMs: photoVisible ? toMillis(d.activePhotoUploadedAt) : null,
          activePhotoExpiresAtMs: photoVisible ? expiresAtMs : null,
          uploaderReview: photoVisible ? parseUploaderReview(d.uploaderReview) : null,
          likeCount: photoVisible ? Math.max(0, Number(d.likeCount ?? 0)) : 0,
          dislikeCount: photoVisible ? Math.max(0, Number(d.dislikeCount ?? 0)) : 0,
          commentCount: photoVisible ? Math.max(0, Number(d.commentCount ?? 0)) : 0,
          hiddenUploaderUids: Array.isArray(d.hiddenUploaderUids)
            ? d.hiddenUploaderUids.map(String)
            : [],
          createdBy: String(d.createdBy ?? ''),
          updatedAt:
            d.updatedAt instanceof Timestamp
              ? d.updatedAt.toDate().toISOString()
              : String(d.updatedAt ?? ''),
        };

        nextMenus[mealType] = menu;
        if (photoVisible && menu.activePhotoUrl) {
          nextCovers[menu.id] = menu.activePhotoUrl;
        }
      }

      const nextConfigs: Partial<Record<MealType, MealConfig>> = {};
      for (const docSnap of configSnap.docs) {
        const d = docSnap.data();
        const mealType = d.mealType as MealType;
        nextConfigs[mealType] = {
          id: docSnap.id,
          hostelId: String(d.hostelId ?? hostelId),
          mealType,
          startTime: String(d.startTime ?? ''),
          endTime: String(d.endTime ?? ''),
          enabled: d.enabled !== false,
        };
      }

      const now = Date.now();
      setMenus(nextMenus);
      setConfigs(nextConfigs);
      setCoverPhotos(nextCovers);
      setLastUpdated(now);

      writeCache({
        cachedAt: now,
        dateKey,
        hostelId,
        menus: nextMenus,
        configs: nextConfigs,
        coverPhotos: nextCovers,
      });
    } catch {
      if (cached) {
        setOfflineFallback(true);
      } else {
        setError('Unable to load today’s meals right now. Check your campus Wi-Fi and try again.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hostelId, dateKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    dateKey,
    menus,
    configs,
    coverPhotos,
    loading,
    refreshing,
    error,
    offlineFallback,
    lastUpdated,
    reload: load,
  };
}
