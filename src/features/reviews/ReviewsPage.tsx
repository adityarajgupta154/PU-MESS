import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { buildMenuId, getDefaultMeal, getIstDateKey } from '@/features/menu/istTime';
import { readCachedDashboard } from '@/features/menu/useDailyMenus';
import { MealDetailPage } from './MealDetailPage';

/**
 * `/reviews/:mealId` route. Also resolves the BottomNav/SideNav shortcut `/reviews/today`
 * to the currently serving meal (or upcoming meal) for the student's hostel in IST.
 */
export function ReviewsPage() {
  const { mealId } = useParams<{ mealId: string }>();
  const { profile } = useAuth();

  if (mealId === 'today' && profile?.hostelId) {
    const today = getIstDateKey();
    const configs = readCachedDashboard(profile.hostelId, today)?.configs ?? {};
    const resolvedId = buildMenuId(today, profile.hostelId, getDefaultMeal(configs));
    return <Navigate to={`/reviews/${resolvedId}`} replace />;
  }

  return <MealDetailPage />;
}
