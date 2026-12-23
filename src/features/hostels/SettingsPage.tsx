import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Clock, LogOut, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Button,
  Card,
  Input,
  Modal,
  StatusBadge,
  VerificationBadge,
  useToast,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { callFreeApi } from '@/lib/apiClient';
import { db } from '@/lib/firestore';
import { APP_VERSION, ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError, validateNickname } from '@/features/auth/validators';
import { getHostelCooldownStatus, HOSTEL_CHANGE_COOLDOWN_DAYS } from './hostelData';
import { resolveHostelName } from './useHostels';

export function SettingsPage() {
  const { profile, reloadProfile, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [nickname, setNickname] = useState(profile?.nickname ?? '');
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [savingNickname, setSavingNickname] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  async function handleClearAppCache() {
    setClearingCache(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.unregister()));
      }
    } catch {
      // Reload even if a browser restricts cache clearing APIs.
    }
    window.location.reload();
  }

  const cooldown = getHostelCooldownStatus(
    profile?.hostelChangedAt ?? null,
    HOSTEL_CHANGE_COOLDOWN_DAYS,
  );
  const hostelName = resolveHostelName(profile?.hostelId);
  const nextDateFormatted = cooldown.nextEligibleDate
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(cooldown.nextEligibleDate)
    : null;

  async function handleSaveNickname(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    setNicknameError(null);

    const err = validateNickname(nickname);
    if (err) {
      setNicknameError(err);
      return;
    }

    setSavingNickname(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        nickname: nickname.trim().replace(/\s+/g, ' '),
        updatedAt: serverTimestamp(),
      });
      await reloadProfile();
      showToast({
        tone: 'success',
        title: 'Nickname updated',
        description: 'Reviews will show your updated nickname.',
      });
    } catch (error) {
      showToast({
        tone: 'error',
        title: 'Could not update nickname',
        description: toSafeAuthError(error),
      });
    } finally {
      setSavingNickname(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.login, { replace: true });
  }

  async function handleDeleteAccount() {
    setDeletingAccount(true);
    try {
      await callFreeApi<{ deleted: boolean }>('/api/auth-sync', { action: 'delete_account' });
      await signOut().catch(() => undefined);
      showToast({
        tone: 'success',
        title: 'Account deleted',
        description: 'Your private data has been removed and reviews anonymized.',
      });
      navigate(ROUTES.welcome, { replace: true });
    } catch (error) {
      showToast({
        tone: 'error',
        title: 'Could not delete account',
        description: toSafeAuthError(error),
      });
    } finally {
      setDeletingAccount(false);
      setDeleteOpen(false);
    }
  }

  return (
    <PageMotion className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal">
          Settings
        </h1>
        <p className="text-sm text-charcoal-muted">
          Manage your public nickname, hostel assignment, and account preferences.
        </p>
      </header>

      {/* Public nickname */}
      <Card>
        <form onSubmit={handleSaveNickname} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold text-charcoal">Public nickname</h2>
            {profile && <VerificationBadge status={profile.verificationStatus} />}
          </div>
          <Input
            label="Display name"
            value={nickname}
            maxLength={24}
            onChange={(e) => setNickname(e.target.value)}
            error={nicknameError ?? undefined}
            helperText="Your email and enrollment number are never shown publicly."
          />
          <Button type="submit" loading={savingNickname} leftIcon={<Save className="h-4 w-4" />}>
            Save nickname
          </Button>
        </form>
      </Card>

      {/* Hostel assignment & 30-day lock */}
      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-charcoal">Your hostel</h2>
            <p className="mt-1 text-sm text-charcoal-muted">
              Hostel can be changed once every {HOSTEL_CHANGE_COOLDOWN_DAYS} days to keep reviews
              accurate.
            </p>
          </div>
          <Building2 className="h-5 w-5 shrink-0 text-burgundy" aria-hidden="true" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream px-4 py-3.5">
          <div>
            <p className="font-semibold text-charcoal">{hostelName}</p>
            <p className="text-xs capitalize text-charcoal-muted">
              {profile?.hostelCategory
                ? `${profile.hostelCategory} hostel`
                : 'No category selected'}
            </p>
          </div>

          {!cooldown.canChange && nextDateFormatted ? (
            <StatusBadge tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
              Locked until {nextDateFormatted}
            </StatusBadge>
          ) : (
            <StatusBadge tone="sage">Eligible to change</StatusBadge>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {!cooldown.canChange && (
            <p className="text-xs text-charcoal-muted">
              {cooldown.daysRemaining} day{cooldown.daysRemaining === 1 ? '' : 's'} remaining.
              Enforced on the server.
            </p>
          )}
          <div className="ml-auto">
            {cooldown.canChange || profile?.role === 'super_admin' ? (
              <Link to={ROUTES.selectCategory}>
                <Button variant="outline">Change hostel</Button>
              </Link>
            ) : (
              <Button variant="outline" disabled>
                Change hostel
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Account & privacy */}
      <Card className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-sage" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold text-charcoal">Account &amp; privacy</h2>
        </div>

        <div className="flex flex-wrap gap-3 text-sm">
          <Link
            to={ROUTES.privacy}
            className="font-medium text-burgundy underline hover:opacity-80"
          >
            Privacy Policy
          </Link>
          <Link to={ROUTES.rules} className="font-medium text-burgundy underline hover:opacity-80">
            Community Rules
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-border pt-4 text-xs text-charcoal-muted">
          <span className="tabular-nums">App version v{APP_VERSION}</span>
          <Button
            variant="ghost"
            size="sm"
            loading={clearingCache}
            onClick={() => void handleClearAppCache()}
          >
            Clear app cache and reload
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-cream-border pt-4">
          <Button
            variant="secondary"
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={handleSignOut}
          >
            Sign out
          </Button>
          <Button
            variant="danger"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => setDeleteOpen(true)}
          >
            Delete account
          </Button>
        </div>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account?"
        description="This permanently removes your login, email/enrollment, and votes."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletingAccount}
              onClick={() => void handleDeleteAccount()}
            >
              Permanently delete
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-charcoal-muted">
          This action cannot be undone. Your past ratings remain anonymous under “Former student” so
          hostel averages stay accurate.
        </p>
      </Modal>
    </PageMotion>
  );
}
