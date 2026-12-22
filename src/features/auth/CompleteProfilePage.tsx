import { useMemo, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { IdCard, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { callFreeApi } from '@/lib/apiClient';
import { ROUTES } from '@/lib/constants';
import { checkProfanity } from '@/features/reviews/profanity';
import { useAuth } from './AuthContext';
import { isValidEnrollment, toSafeAuthError } from './validators';

function suggestNickname(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? 'Hosteler';
  const clean = first.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'Hosteler';
  return `${clean}${Math.floor(100 + Math.random() * 900)}`.slice(0, 20);
}

export function CompleteProfilePage() {
  const { firebaseUser, profile, needsCompleteProfile, reloadProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const defaultNick = useMemo(
    () =>
      profile?.nickname && !profile.nickname.startsWith('Hosteler')
        ? profile.nickname.slice(0, 20)
        : suggestNickname(firebaseUser?.displayName ?? profile?.fullName ?? ''),
    [profile?.nickname, profile?.fullName, firebaseUser?.displayName],
  );

  const [fullName, setFullName] = useState(
    profile?.fullName || firebaseUser?.displayName || '',
  );
  const [enrollment, setEnrollment] = useState('');
  const [nickname, setNickname] = useState(defaultNick);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!needsCompleteProfile) {
    return (
      <Navigate
        to={profile?.hostelId ? ROUTES.dashboard : ROUTES.selectCategory}
        replace
      />
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim().replace(/\s+/g, ' ');
    const normalizedEnroll = enrollment.trim().toUpperCase();
    const trimmedNick = nickname.trim().replace(/\s+/g, ' ');

    if (trimmedName.length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!isValidEnrollment(normalizedEnroll)) {
      setError('Enter 26UG followed by 6 digits (example: 26UG050693).');
      return;
    }
    if (trimmedNick.length < 3 || trimmedNick.length > 20) {
      setError('Nickname must be between 3 and 20 characters.');
      return;
    }
    if (trimmedNick.includes('@') || /\d{6,}/.test(trimmedNick)) {
      setError('Do not include emails or enrollment/phone numbers in your nickname.');
      return;
    }
    if (checkProfanity(trimmedNick).hasProfanity || checkProfanity(trimmedName).hasProfanity) {
      setError('Please choose a respectful name and nickname.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await callFreeApi<{
        verificationStatus: 'verified' | 'pending';
        verificationLevel: string | null;
      }>('/api/submit-enrollment', {
        fullName: trimmedName,
        enrollmentNumber: normalizedEnroll,
        nickname: trimmedNick,
      });

      await reloadProfile();

      if (res.verificationStatus === 'verified') {
        showToast({
          tone: 'success',
          title: 'Profile verified',
          description: 'Next, choose your hostel to see today’s meals.',
        });
        navigate(ROUTES.selectCategory, { replace: true });
      } else {
        showToast({
          tone: 'info',
          title: 'Submitted for admin approval',
          description: 'You can browse menus while an admin reviews your enrollment.',
        });
        navigate(ROUTES.selectCategory, { replace: true });
      }
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not submit your enrollment details right now.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-6">
      <Card padding="lg" className="space-y-5">
        <header className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-burgundy">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>First-year verification</span>
          </div>
          <h1 className="font-serif text-2xl font-semibold text-charcoal sm:text-3xl">
            Complete your profile
          </h1>
          <p className="text-sm text-charcoal-muted">
            Add your enrollment number once so our team can verify your campus account.
          </p>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Input
            label="Full name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={80}
            required
          />

          <Input
            label="Enrollment number"
            type="text"
            autoCapitalize="characters"
            placeholder="26UG050693"
            maxLength={10}
            value={enrollment}
            onChange={(e) => setEnrollment(e.target.value.toUpperCase())}
            leftIcon={<IdCard className="h-4 w-4" />}
            required
            helperText="Format: 26UG followed by 6 digits (10 characters total)."
          />

          <div className="flex items-start gap-2 rounded-xl bg-cream px-3.5 py-2.5 text-xs leading-relaxed text-charcoal-muted">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage" aria-hidden="true" />
            <span>
              Only administrators can see your enrollment number. It is never shown to other
              students.
            </span>
          </div>

          <Input
            label="Public nickname"
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={20}
            required
            helperText="3 to 20 characters, unique. Shown beside your comments and photos."
          />

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
            >
              {error}
            </div>
          )}

          <Button type="submit" size="lg" fullWidth loading={submitting}>
            Submit &amp; continue
          </Button>
        </form>

        <div className="border-t border-cream-border pt-3">
          <Button
            variant="ghost"
            fullWidth
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={() => void signOut().then(() => navigate(ROUTES.login, { replace: true }))}
          >
            Sign out
          </Button>
        </div>
      </Card>
    </PageMotion>
  );
}
