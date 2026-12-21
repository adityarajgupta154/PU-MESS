import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { buildMenuId, getIstDateKey, getServingMealInfo } from '@/features/menu/istTime';
import { MealDetailPage } from './MealDetailPage';

/**
 * `/reviews/:mealId` route. Also resolves the BottomNav/SideNav shortcut `/reviews/today`
 * to the currently serving meal (or upcoming meal) for the student's hostel in IST.
 */
export function ReviewsPage() {
  const { mealId } = useParams<{ mealId: string }>();
  const { profile } = useAuth();

  if (mealId === 'today' && profile?.hostelId) {
    const { currentMeal, nextMeal } = getServingMealInfo({});
    const targetMeal = currentMeal ?? nextMeal ?? 'lunch';
    const resolvedId = buildMenuId(getIstDateKey(), profile.hostelId, targetMeal);
    return <Navigate to={`/reviews/${resolvedId}`} replace />;
  }

  return <MealDetailPage />;
}
