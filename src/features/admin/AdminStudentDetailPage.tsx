import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, CheckCircle2, Edit3, XCircle } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { ROUTES } from '@/lib/constants';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import { AdminPhotoThumb } from './AdminPhotoThumb';
import { PagedList } from './PagedList';

interface StudentProfile {
  uid: string;
  email: string;
  displayName: string;
  nickname: string;
  enrollmentNumber: string;
  hostelId: string;
  verificationStatus: string;
  disabled: boolean;
  lastActiveMs: number | null;
}

interface TimelineItem {
  type: 'comment' | 'photo' | 'vote' | 'report';
  id: string;
  slotId: string;
  hostelId: string;
  text: string;
  imageUrl?: string;
  status: string;
  timestampMs: number;
}

export function AdminStudentDetailPage() {
  const { uid } = useParams<{ uid: string }>();
  const { showToast } = useToast();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newEnroll, setNewEnroll] = useState('');
  const [editReason, setEditReason] = useState('');

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setError(null);
    try {
      const data = await callFreeApi<{ profile: StudentProfile | null; timeline: TimelineItem[] }>(
        '/api/admin-activity',
        { action: 'student_detail', uid },
      );
      setProfile(data.profile);
      setTimeline(data.timeline);
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not load student activity.'));
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSuspend() {
    if (!profile) return;
    const isSuspended = profile.disabled || profile.verificationStatus === 'suspended';
    setBusy(true);
    try {
      await callFreeApi('/api/admin-activity', {
        action: 'update_student_status',
        uid: profile.uid,
        status: isSuspended ? 'reactivate' : 'suspend',
      });
      showToast({
        tone: 'success',
        title: isSuspended ? 'Student reactivated' : 'Student suspended',
      });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveOrReject(mode: 'approve' | 'reject') {
    if (!profile) return;
    setBusy(true);
    try {
      await callFreeApi('/api/admin-approvals', { action: mode, uid: profile.uid });
      showToast({
        tone: 'success',
        title: mode === 'approve' ? 'Student approved' : 'Student rejected',
      });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleEditEnrollment() {
    if (!profile) return;
    if (!/^26UG\d{6}$/i.test(newEnroll.trim()) || editReason.trim().length < 3) {
      showToast({
        tone: 'error',
        title: 'Invalid input',
        description: 'Enter a valid 26UGxxxxxx number and a brief reason.',
      });
      return;
    }
    setBusy(true);
    try {
      await callFreeApi('/api/admin-approvals', {
        action: 'edit_enrollment',
        uid: profile.uid,
        enrollmentNumber: newEnroll.trim().toUpperCase(),
        reason: editReason.trim(),
      });
      showToast({ tone: 'success', title: 'Enrollment updated & logged to auditLogs' });
      setNewEnroll('');
      setEditReason('');
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Update failed', description: toSafeAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Skeleton className="h-64 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-5">
      <Link
        to={ROUTES.adminActivity}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted hover:text-burgundy"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to activity
      </Link>

      {profile && (
        <Card className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-semibold text-charcoal">
              {profile.displayName || profile.nickname}
            </h2>
            <p className="text-sm text-charcoal-muted">
              Nickname: <strong className="text-charcoal">{profile.nickname}</strong>
              {profile.email ? ` · ${profile.email}` : ''}
              {profile.enrollmentNumber ? ` · ${profile.enrollmentNumber}` : ''}
            </p>
            <p className="text-xs text-charcoal-subtle">
              UID: <code>{profile.uid}</code> ·{' '}
              {profile.hostelId ? resolveHostelName(profile.hostelId) : 'No hostel'} · Last active:{' '}
              {profile.lastActiveMs ? new Date(profile.lastActiveMs).toLocaleString('en-IN') : '—'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge
              tone={
                profile.disabled || profile.verificationStatus === 'suspended' ? 'danger' : 'sage'
              }
            >
              {profile.disabled ? 'suspended' : profile.verificationStatus}
            </StatusBadge>
            <Button
              size="sm"
              loading={busy}
              variant={
                profile.disabled || profile.verificationStatus === 'suspended'
                  ? 'secondary'
                  : 'danger'
              }
              leftIcon={
                profile.disabled || profile.verificationStatus === 'suspended' ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Ban className="h-4 w-4" />
                )
              }
              onClick={() => void toggleSuspend()}
            >
              {profile.disabled || profile.verificationStatus === 'suspended'
                ? 'Reactivate'
                : 'Suspend'}
            </Button>
            {profile.verificationStatus !== 'verified' && (
              <Button
                size="sm"
                loading={busy}
                variant="secondary"
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={() => void handleApproveOrReject('approve')}
              >
                Approve
              </Button>
            )}
            <Button
              size="sm"
              loading={busy}
              variant="outline"
              leftIcon={<XCircle className="h-4 w-4" />}
              onClick={() => void handleApproveOrReject('reject')}
            >
              Reject
            </Button>
          </div>

          <div className="mt-4 grid w-full gap-2 border-t border-cream-border pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Input
              label="Edit enrollment number"
              placeholder="26UG050693"
              maxLength={10}
              value={newEnroll}
              onChange={(e) => setNewEnroll(e.target.value.toUpperCase())}
            />
            <Input
              label="Reason (required for audit log)"
              placeholder="ID card verified manually"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
            />
            <Button
              variant="outline"
              loading={busy}
              leftIcon={<Edit3 className="h-4 w-4" />}
              onClick={() => void handleEditEnrollment()}
            >
              Save
            </Button>
          </div>
        </Card>
      )}

      <section className="space-y-3">
        <h3 className="font-serif text-xl font-semibold text-charcoal">
          Activity timeline ({timeline.length})
        </h3>
        {timeline.length === 0 ? (
          <EmptyState
            title="No recorded activity"
            description="Comments, photo uploads, votes, and reports will appear here newest first."
          />
        ) : (
          <PagedList className="space-y-2.5" items={timeline}>
            {(item) => (
              <Card key={`${item.type}_${item.id}`} variant="flat" className="flex gap-3">
                {item.imageUrl && (
                  <AdminPhotoThumb
                    url={item.imageUrl}
                    status={item.status}
                    alt="Activity thumbnail"
                    width={240}
                    compact
                    className="h-16 w-20 rounded-lg"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge tone="neutral">{item.type}</StatusBadge>
                      <StatusBadge tone={item.status === 'hidden' ? 'danger' : 'sage'}>
                        {item.status}
                      </StatusBadge>
                    </div>
                    <span className="text-xs tabular-nums text-charcoal-subtle">
                      {item.timestampMs ? new Date(item.timestampMs).toLocaleString('en-IN') : '—'}
                    </span>
                  </div>
                  <p className="text-sm text-charcoal">{item.text}</p>
                  {item.slotId && <p className="text-xs text-charcoal-subtle">{item.slotId}</p>}
                </div>
              </Card>
            )}
          </PagedList>
        )}
      </section>
    </div>
  );
}
