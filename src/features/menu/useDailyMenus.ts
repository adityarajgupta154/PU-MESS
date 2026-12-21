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

const CACHE_PREFIX = 'pu_mess_dashboard_v1_';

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
      const menuIds: string[] = [];

      for (const docSnap of menuSnap.docs) {
        const d = docSnap.data();
        const mealType = d.mealType as MealType;
        const menu: DailyMenu = {
          id: docSnap.id,
          hostelId: String(d.hostelId ?? hostelId),
          date: String(d.date ?? dateKey),
          mealType,
          foodItems: Array.isArray(d.foodItems) ? d.foodItems.map(String) : [],
          status: (d.status as MealStatus) ?? 'scheduled',
          menuGroupId: typeof d.menuGroupId === 'string' ? d.menuGroupId : undefined,
          officialImageUrl: typeof d.officialImageUrl === 'string' ? d.officialImageUrl : undefined,
          ratingAvg: Number(d.ratingAvg ?? 0),
          ratingCount: Number(d.ratingCount ?? 0),
          tasteAvg: Number(d.tasteAvg ?? 0),
          appearanceAvg: Number(d.appearanceAvg ?? 0),
          freshnessAvg: Number(d.freshnessAvg ?? 0),
          createdBy: String(d.createdBy ?? ''),
          updatedAt:
            d.updatedAt instanceof Timestamp
              ? d.updatedAt.toDate().toISOString()
              : String(d.updatedAt ?? ''),
        };
        nextMenus[mealType] = menu;
        menuIds.push(menu.id);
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

      // Fetch latest approved non-expired student photo per meal (client-side 5-min expiry guard).
      const nextCovers: Record<string, string> = {};
      if (menuIds.length > 0) {
        try {
          const imgSnap = await getDocs(
            query(
              collection(db, 'foodImages'),
              where('menuId', 'in', menuIds.slice(0, 10)),
              where('status', '==', 'active'),
            ),
          );
          const newestByMenu: Record<string, { url: string; uploadedAtMs: number }> = {};
          for (const docSnap of imgSnap.docs) {
            const d = docSnap.data();
            const expiresAtMs =
              d.expiresAt instanceof Timestamp ? d.expiresAt.toMillis() : Number(d.expiresAt ?? 0);
            if (!isImageVisibleNow(expiresAtMs)) continue;

            const menuId = String(d.menuId ?? '');
            const url = String(d.imageUrl ?? '');
            const uploadedAtMs =
              d.uploadedAt instanceof Timestamp
                ? d.uploadedAt.toMillis()
                : Number(d.uploadedAt ?? 0);
            if (!url) continue;

            const prev = newestByMenu[menuId];
            if (!prev || uploadedAtMs > prev.uploadedAtMs) {
              newestByMenu[menuId] = { url, uploadedAtMs };
            }
          }
          for (const [mId, val] of Object.entries(newestByMenu)) {
            nextCovers[mId] = val.url;
          }
        } catch {
          // Non-fatal: dashboard still renders cleanly with official/placeholder image.
        }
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
        setError('Unable to load today’s menu right now. Check your campus Wi-Fi and try again.');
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
