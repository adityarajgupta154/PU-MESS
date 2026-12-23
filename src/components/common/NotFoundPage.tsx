import { useNavigate } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import { ROUTES } from '@/lib/constants';

/** Signed-in students are sent on from the welcome page to their dashboard. */
export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <EmptyState
      icon={<SearchX className="h-6 w-6 text-burgundy" />}
      title="Page not found"
      description="This page does not exist, or the link is old."
      action={
        <Button onClick={() => navigate(ROUTES.welcome, { replace: true })}>Go to home</Button>
      }
    />
  );
}
