import { MotionConfig } from 'framer-motion';
import { RouterProvider } from 'react-router-dom';
import { ToastProvider } from '@/components/ui';
import { PwaPrompts } from '@/components/pwa/PwaPrompts';
import { AuthProvider } from '@/features/auth/AuthContext';
import { router } from './router';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
          <PwaPrompts />
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
