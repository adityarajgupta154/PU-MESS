import { RouterProvider } from 'react-router-dom';
import { ToastProvider } from '@/components/ui';
import { PwaPrompts } from '@/components/pwa/PwaPrompts';
import { AuthProvider } from '@/features/auth/AuthContext';
import { router } from './router';

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        {/* Keeps the current screen up, instead of a blank one, while the next page loads. */}
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
        <PwaPrompts />
      </AuthProvider>
    </ToastProvider>
  );
}
