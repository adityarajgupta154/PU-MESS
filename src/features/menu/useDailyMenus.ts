import { useCallback, useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firestore';
import { isScreenFresh, saveScreen } from '@/lib/screenCache';
import type { DailyMenu, MealConfig, MealStatus, MealType } from '@/types/domain';
import { getIstDateKey, isImageVisibleNow } from './istTime';

export interface DashboardData {
  cachedAt: number;
  dateKey: string;
  hostelId: string;
  menus: Record<string, DailyMenu>;
  configs: Partial<Record<MealType, MealConfig>>;
  coverPhotos: Record<string, string>;
}

/** One entry, replaced every day. */
const CACHE_KEY = 'pu_mess_dashboard_v3';

function toMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

/** Today's menus as this device last saw them, for the dashboard and the meal pages. */
export function readCachedDashboard(
  hostelId: string | null | undefined,
  dateKey: string,
): DashboardData | null {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(CACHE_KEY) ?? 'null',
    ) as DashboardData | null;
    return parsed?.hostelId === hostelId && parsed?.dateKey === dateKey ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(data: DashboardData) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    // Earlier versions kept one entry per day and never removed them.
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith('pu_mess_dashboard_v2_')) window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors on low-end devices.
  }
}

function parseUploaderReview(raw: unknown): DailyMenu['uploaderReview'] {
  if (typeof raw !== 'object' || raw === null) return null;
  const { overall, snippet } = raw as Record<string, unknown>;
  return { overall: Number(overall ?? 0), snippet: String(snippet ?? '') };
}

const NO_MENUS: DashboardData['menus'] = {};
const NO_CONFIGS: DashboardData['configs'] = {};
const NO_COVERS: DashboardData['coverPhotos'] = {};

export function useDailyMenus(hostelId: string | null | undefined) {
  const dateKey = getIstDateKey();

  const screenKey = `dashboard:${hostelId}:${dateKey}`;

  const [latest, setLatest] = useState(() => readCachedDashboard(hostelId, dateKey));
  const [refreshing, setRefreshing] = useState(false);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  // After midnight, or a hostel change, the data on screen belongs to another day or hostel.
  const data =
    latest?.hostelId === hostelId && latest?.dateKey === dateKey
      ? latest
      : readCachedDashboard(hostelId, dateKey);
  const failed = failedKey === screenKey;

  const load = useCallback(async () => {
    if (!hostelId) return;
    setRefreshing(true);
    setFailedKey(null);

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

      const next: DashboardData = {
        cachedAt: Date.now(),
        dateKey,
        hostelId,
        menus: nextMenus,
        configs: nextConfigs,
        coverPhotos: nextCovers,
      };
      setLatest(next);
      writeCache(next);
      saveScreen(screenKey, true);
    } catch {
      setFailedKey(screenKey);
    } finally {
      setRefreshing(false);
    }
  }, [hostelId, dateKey, screenKey]);

  useEffect(() => {
    if (!isScreenFresh(screenKey)) void load();
  }, [load, screenKey]);

  return {
    dateKey,
    menus: data?.menus ?? NO_MENUS,
    configs: data?.configs ?? NO_CONFIGS,
    coverPhotos: data?.coverPhotos ?? NO_COVERS,
    loading: Boolean(hostelId) && !data && !failed,
    refreshing,
    error:
      failed && !data
        ? 'Unable to load today’s meals right now. Check your campus Wi-Fi and try again.'
        : null,
    offlineFallback: failed && Boolean(data),
    reload: load,
  };
}
