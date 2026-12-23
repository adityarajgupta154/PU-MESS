import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, Download, Eye, EyeOff, Search, Trash2 } from 'lucide-react';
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
import { cn } from '@/lib/cn';
import { AdminPhotoThumb } from './AdminPhotoThumb';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import { MEAL_LABELS, MEAL_ORDER } from '@/features/menu/istTime';
import type { MealType } from '@/types/domain';

type ActivityTab = 'comments' | 'photos' | 'votes' | 'students';
const PAGE_SIZE = 20;

interface OverviewData {
  todayComments: number;
  totalPhotos: number;
  activeImages: number;
  pendingReports: number;
  failedDeletions: number;
  topMeals: {
    id: string;
    hostelId: string;
    mealType: string;
    likeCount: number;
    dislikeCount: number;
    totalVotes: number;
    likePercent: number;
  }[];
}

interface CommentRow {
  id: string;
  photoId: string;
  slotId: string;
  hostelId: string;
  mealType: string;
  uid: string;
  authorNickname: string;
  authorName: string;
  authorEmail: string;
  authorEnrollment: string;
  comment: string;
  status: string;
  createdAtMs: number;
}

interface PhotoRow {
  id: string;
  slotId: string;
  hostelId: string;
  mealType: string;
  imageUrl: string;
  uid: string;
  uploaderNickname: string;
  uploaderEmail: string;
  uploaderEnrollment: string;
  uploadedAtMs: number;
  expiresAtMs: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  reportCount: number;
  status: string;
}

interface VoteRow {
  id: string;
  photoId: string;
  slotId: string;
  hostelId: string;
  mealType: string;
  imageUrl: string;
  uid: string;
  voterNickname: string;
  voterEmail: string;
  voterEnrollment: string;
  vote: string;
  updatedAtMs: number;
}

interface StudentRow {
  uid: string;
  nickname: string;
  displayName: string;
  email: string;
  enrollmentNumber: string;
  hostelId: string;
  verificationStatus: string;
  disabled: boolean;
  commentsCount: number;
  photosCount: number;
  votesCount: number;
  reportsCount: number;
  lastActiveMs: number | null;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @)
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatExpiryCountdown(expiresAtMs: number): string {
  if (!expiresAtMs) return '—';
  const diffMs = expiresAtMs - Date.now();
  if (diffMs <= 0) return 'Expired';
  const hrs = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  return `${hrs}h ${mins}m left`;
}

function formatDateTime(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminActivityPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<ActivityTab>('comments');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [votes, setVotes] = useState<VoteRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [hostelFilter, setHostelFilter] = useState('');
  const [mealFilter, setMealFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const loadOverview = useCallback(async () => {
    const data = await callFreeApi<OverviewData>('/api/admin-activity', { action: 'overview' });
    setOverview(data);
  }, []);

  const loadTab = useCallback(
    async (target: ActivityTab) => {
      setLoading(true);
      setError(null);
      try {
        await loadOverview();
        if (target === 'comments') {
          const data = await callFreeApi<{ items: CommentRow[] }>('/api/admin-activity', {
            action: 'comments',
          });
          setComments(data.items);
        } else if (target === 'photos') {
          const data = await callFreeApi<{ items: PhotoRow[] }>('/api/admin-activity', {
            action: 'photos',
          });
          setPhotos(data.items);
        } else if (target === 'votes') {
          const data = await callFreeApi<{ items: VoteRow[] }>('/api/admin-activity', {
            action: 'votes',
          });
          setVotes(data.items);
        } else {
          const data = await callFreeApi<{ items: StudentRow[] }>('/api/admin-activity', {
            action: 'students',
          });
          setStudents(data.items);
        }
      } catch (err) {
        setError(toSafeAuthError(err, 'Could not load admin activity.'));
      } finally {
        setLoading(false);
      }
    },
    [loadOverview],
  );

  useEffect(() => {
    setPage(1);
    void loadTab(tab);
  }, [tab, loadTab]);

  const inDateRange = useCallback(
    (ms: number) => {
      if (fromDate && ms < Date.parse(`${fromDate}T00:00:00+05:30`)) return false;
      if (toDate && ms > Date.parse(`${toDate}T23:59:59+05:30`)) return false;
      return true;
    },
    [fromDate, toDate],
  );

  const q = search.trim().toLowerCase();

  const filteredComments = useMemo(
    () =>
      comments.filter((c) => {
        if (hostelFilter && c.hostelId !== hostelFilter) return false;
        if (mealFilter && c.mealType !== mealFilter) return false;
        if (!inDateRange(c.createdAtMs)) return false;
        if (!q) return true;
        return [c.authorNickname, c.authorName, c.authorEmail, c.authorEnrollment, c.comment, c.uid]
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [comments, hostelFilter, mealFilter, inDateRange, q],
  );

  const filteredPhotos = useMemo(
    () =>
      photos.filter((p) => {
        if (hostelFilter && p.hostelId !== hostelFilter) return false;
        if (mealFilter && p.mealType !== mealFilter) return false;
        if (!inDateRange(p.uploadedAtMs)) return false;
        if (!q) return true;
        return [p.uploaderNickname, p.uploaderEmail, p.uploaderEnrollment, p.hostelId, p.uid]
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [photos, hostelFilter, mealFilter, inDateRange, q],
  );

  const filteredVotes = useMemo(
    () =>
      votes.filter((v) => {
        if (hostelFilter && v.hostelId !== hostelFilter) return false;
        if (mealFilter && v.mealType !== mealFilter) return false;
        if (!inDateRange(v.updatedAtMs)) return false;
        if (!q) return true;
        return [v.voterNickname, v.voterEmail, v.voterEnrollment, v.vote, v.uid]
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [votes, hostelFilter, mealFilter, inDateRange, q],
  );

  const filteredStudents = useMemo(
    () =>
      students.filter((s) => {
        if (hostelFilter && s.hostelId !== hostelFilter) return false;
        if (!q) return true;
        return [s.nickname, s.displayName, s.email, s.enrollmentNumber, s.uid]
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [students, hostelFilter, q],
  );

  const hostelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of comments) if (r.hostelId) set.add(r.hostelId);
    for (const r of photos) if (r.hostelId) set.add(r.hostelId);
    for (const r of votes) if (r.hostelId) set.add(r.hostelId);
    for (const r of students) if (r.hostelId) set.add(r.hostelId);
    return Array.from(set).sort();
  }, [comments, photos, votes, students]);

  async function moderateComment(commentId: string, mode: 'hide' | 'restore' | 'delete') {
    setBusyId(commentId);
    try {
      await callFreeApi('/api/admin-activity', { action: 'moderate_comment', commentId, mode });
      showToast({
        tone: 'success',
        title: `Comment ${mode === 'delete' ? 'deleted' : `${mode}d`}`,
      });
      await loadTab('comments');
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  async function moderatePhoto(photoId: string, mode: 'hide' | 'delete') {
    setBusyId(photoId);
    try {
      await callFreeApi('/api/admin-activity', { action: 'moderate_photo', photoId, mode });
      showToast({
        tone: 'success',
        title: mode === 'delete' ? 'Photo deleted from Cloudinary & slot reopened' : 'Photo hidden',
      });
      await loadTab('photos');
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStudentStatus(uid: string, suspend: boolean) {
    setBusyId(uid);
    try {
      await callFreeApi('/api/admin-activity', {
        action: 'update_student_status',
        uid,
        status: suspend ? 'suspend' : 'reactivate',
      });
      showToast({
        tone: 'success',
        title: suspend ? 'Student suspended' : 'Student reactivated',
      });
      await loadTab(tab);
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  function handleExportCsv() {
    if (tab === 'comments') {
      downloadCsv(
        'pu-mess-comments.csv',
        ['Time', 'Nickname', 'Name', 'Email', 'Enrollment', 'Hostel', 'Meal', 'Status', 'Comment'],
        filteredComments.map((c) => [
          new Date(c.createdAtMs).toISOString(),
          c.authorNickname,
          c.authorName,
          c.authorEmail,
          c.authorEnrollment,
          resolveHostelName(c.hostelId),
          c.mealType,
          c.status,
          c.comment,
        ]),
      );
    } else if (tab === 'photos') {
      downloadCsv(
        'pu-mess-photos.csv',
        [
          'Uploaded',
          'Expires',
          'Uploader',
          'Email',
          'Enrollment',
          'Hostel',
          'Meal',
          'Likes',
          'Dislikes',
          'Reports',
          'Status',
          'URL',
        ],
        filteredPhotos.map((p) => [
          new Date(p.uploadedAtMs).toISOString(),
          new Date(p.expiresAtMs).toISOString(),
          p.uploaderNickname,
          p.uploaderEmail,
          p.uploaderEnrollment,
          resolveHostelName(p.hostelId),
          p.mealType,
          p.likeCount,
          p.dislikeCount,
          p.reportCount,
          p.status,
          p.imageUrl,
        ]),
      );
    } else if (tab === 'votes') {
      downloadCsv(
        'pu-mess-votes.csv',
        ['Time', 'Voter', 'Email', 'Enrollment', 'Hostel', 'Meal', 'Vote', 'Photo ID'],
        filteredVotes.map((v) => [
          new Date(v.updatedAtMs).toISOString(),
          v.voterNickname,
          v.voterEmail,
          v.voterEnrollment,
          resolveHostelName(v.hostelId),
          v.mealType,
          v.vote,
          v.photoId,
        ]),
      );
    } else {
      downloadCsv(
        'pu-mess-students.csv',
        [
          'UID',
          'Nickname',
          'Name',
          'Email',
          'Enrollment',
          'Hostel',
          'Status',
          'Comments',
          'Photos',
          'Votes',
          'Reports',
          'Last Active',
        ],
        filteredStudents.map((s) => [
          s.uid,
          s.nickname,
          s.displayName,
          s.email,
          s.enrollmentNumber,
          resolveHostelName(s.hostelId),
          s.verificationStatus,
          s.commentsCount,
          s.photosCount,
          s.votesCount,
          s.reportsCount,
          s.lastActiveMs ? new Date(s.lastActiveMs).toISOString() : '',
        ]),
      );
    }
  }

  const activeListLength =
    tab === 'comments'
      ? filteredComments.length
      : tab === 'photos'
        ? filteredPhotos.length
        : tab === 'votes'
          ? filteredVotes.length
          : filteredStudents.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  return (
    <div className="space-y-6">
      {/* Overview KPI Cards */}
      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card variant="flat" padding="sm">
            <p className="text-xs text-charcoal-muted">Today’s comments</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-charcoal">
              {overview.todayComments}
            </p>
          </Card>
          <Card variant="flat" padding="sm">
            <p className="text-xs text-charcoal-muted">Total photos</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-charcoal">
              {overview.totalPhotos}
            </p>
          </Card>
          <Card variant="flat" padding="sm">
            <p className="text-xs text-charcoal-muted">Active images</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-sage-text">
              {overview.activeImages}
            </p>
          </Card>
          <Card variant="flat" padding="sm">
            <p className="text-xs text-charcoal-muted">Pending reports</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-amber-text">
              {overview.pendingReports}
            </p>
          </Card>
          <Card variant="flat" padding="sm">
            <p className="text-xs text-charcoal-muted">Failed deletions</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-danger-text">
              {overview.failedDeletions}
            </p>
          </Card>
        </div>
      )}

      {overview && overview.topMeals.length > 0 && (
        <Card variant="flat" padding="sm" className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            Top-rated meals today (by like %)
          </h2>
          <div className="flex flex-wrap gap-2">
            {overview.topMeals.map((m) => (
              <StatusBadge key={m.id} tone="sage">
                {resolveHostelName(m.hostelId)} · {m.mealType} — {m.likePercent}% ({m.totalVotes})
              </StatusBadge>
            ))}
          </div>
        </Card>
      )}

      {/* Tabs + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['comments', 'photos', 'votes', 'students'] as ActivityTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                'min-h-[44px] rounded-xl px-4 text-sm font-medium capitalize',
                tab === t
                  ? 'bg-burgundy text-white'
                  : 'border border-cream-border bg-white text-charcoal-muted hover:text-charcoal',
              )}
            >
              {t}
            </button>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<Download className="h-4 w-4" />}
          onClick={handleExportCsv}
        >
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <Card variant="flat" padding="sm" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          placeholder="Search name, email, text…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          leftIcon={<Search className="h-4 w-4" />}
        />
        <select
          aria-label="Filter by hostel"
          value={hostelFilter}
          onChange={(e) => {
            setHostelFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-cream-border bg-cream px-3 text-base text-charcoal lg:text-sm"
        >
          <option value="">All hostels</option>
          {hostelOptions.map((h) => (
            <option key={h} value={h}>
              {resolveHostelName(h)}
            </option>
          ))}
        </select>
        {tab !== 'students' && (
          <select
            aria-label="Filter by meal"
            value={mealFilter}
            onChange={(e) => {
              setMealFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] rounded-xl border border-cream-border bg-cream px-3 text-base text-charcoal lg:text-sm"
          >
            <option value="">All meals</option>
            {MEAL_ORDER.map((m: MealType) => (
              <option key={m} value={m}>
                {MEAL_LABELS[m]}
              </option>
            ))}
          </select>
        )}
        {tab !== 'students' && (
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] rounded-xl border border-cream-border bg-cream px-3 text-base text-charcoal lg:text-sm"
          />
        )}
        {tab !== 'students' && (
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] rounded-xl border border-cream-border bg-cream px-3 text-base text-charcoal lg:text-sm"
          />
        )}
      </Card>

      {/* Tab Content */}
      {loading ? (
        <Skeleton className="h-64 rounded-card" />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void loadTab(tab)} />
      ) : activeListLength === 0 ? (
        <EmptyState
          title={`No matching ${tab}`}
          description="Try clearing your search or filters."
        />
      ) : (
        <div className="space-y-3">
          {tab === 'comments' &&
            filteredComments.slice(sliceStart, sliceStart + PAGE_SIZE).map((c) => (
              <Card key={c.id} variant="flat" className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Link
                        to={`/admin/students/${c.uid}`}
                        className="font-semibold text-burgundy hover:underline"
                      >
                        {c.authorName || c.authorNickname}
                      </Link>
                      <span className="text-xs text-charcoal-muted">({c.authorNickname})</span>
                      {c.authorEmail && (
                        <span className="text-xs text-charcoal-muted">{c.authorEmail}</span>
                      )}
                      {c.authorEnrollment && (
                        <StatusBadge tone="neutral">{c.authorEnrollment}</StatusBadge>
                      )}
                    </div>
                    <p className="text-xs text-charcoal-subtle">
                      {resolveHostelName(c.hostelId)} · {c.mealType} ·{' '}
                      {formatDateTime(c.createdAtMs)}
                    </p>
                  </div>
                  <StatusBadge tone={c.status === 'visible' ? 'sage' : 'danger'}>
                    {c.status}
                  </StatusBadge>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm text-charcoal">{c.comment}</p>
                <div className="flex flex-wrap gap-2">
                  {c.status === 'visible' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyId === c.id}
                      leftIcon={<EyeOff className="h-4 w-4" />}
                      onClick={() => void moderateComment(c.id, 'hide')}
                    >
                      Hide
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === c.id}
                      leftIcon={<Eye className="h-4 w-4" />}
                      onClick={() => void moderateComment(c.id, 'restore')}
                    >
                      Restore
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    loading={busyId === c.id}
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    onClick={() => void moderateComment(c.id, 'delete')}
                  >
                    Delete
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busyId === c.uid}
                    leftIcon={<Ban className="h-4 w-4" />}
                    onClick={() => void toggleStudentStatus(c.uid, true)}
                  >
                    Suspend student
                  </Button>
                </div>
              </Card>
            ))}

          {tab === 'photos' &&
            filteredPhotos.slice(sliceStart, sliceStart + PAGE_SIZE).map((p) => (
              <Card key={p.id} variant="flat" className="flex flex-col gap-4 sm:flex-row">
                <AdminPhotoThumb
                  url={p.imageUrl}
                  status={p.status}
                  alt={`Uploaded ${p.mealType} photo`}
                  width={480}
                  className="aspect-[16/10] w-full sm:aspect-auto sm:h-28 sm:w-40"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/admin/students/${p.uid}`}
                        className="text-sm font-semibold text-burgundy hover:underline"
                      >
                        {p.uploaderNickname}
                      </Link>
                      {p.uploaderEmail && (
                        <span className="ml-2 text-xs text-charcoal-muted">{p.uploaderEmail}</span>
                      )}
                      {p.uploaderEnrollment && (
                        <span className="ml-2 text-xs text-charcoal-muted">
                          {p.uploaderEnrollment}
                        </span>
                      )}
                      <p className="text-xs text-charcoal-subtle">
                        {resolveHostelName(p.hostelId)} · {p.mealType} ·{' '}
                        {formatDateTime(p.uploadedAtMs)} ·{' '}
                        <strong className="text-charcoal">
                          {formatExpiryCountdown(p.expiresAtMs)}
                        </strong>
                      </p>
                    </div>
                    <StatusBadge tone={p.status === 'active' ? 'sage' : 'danger'}>
                      {p.status}
                    </StatusBadge>
                  </div>
                  <p className="text-xs tabular-nums text-charcoal-muted">
                    Likes: {p.likeCount} · Dislikes: {p.dislikeCount} · Comments: {p.commentCount} ·
                    Reports: {p.reportCount}
                  </p>
                  {p.status === 'active' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === p.id}
                        leftIcon={<EyeOff className="h-4 w-4" />}
                        onClick={() => void moderatePhoto(p.id, 'hide')}
                      >
                        Hide
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyId === p.id}
                        leftIcon={<Trash2 className="h-4 w-4" />}
                        onClick={() => void moderatePhoto(p.id, 'delete')}
                      >
                        Delete now
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))}

          {tab === 'votes' &&
            filteredVotes.slice(sliceStart, sliceStart + PAGE_SIZE).map((v) => (
              <Card
                key={v.id}
                variant="flat"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {v.imageUrl && (
                    <AdminPhotoThumb
                      url={v.imageUrl}
                      alt="Voted photo"
                      width={240}
                      compact
                      className="h-12 w-12 rounded-lg"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Link
                        to={`/admin/students/${v.uid}`}
                        className="font-semibold text-burgundy hover:underline"
                      >
                        {v.voterNickname}
                      </Link>
                      {v.voterEmail && (
                        <span className="truncate text-xs text-charcoal-muted">{v.voterEmail}</span>
                      )}
                      {v.voterEnrollment && (
                        <span className="text-xs text-charcoal-muted">{v.voterEnrollment}</span>
                      )}
                    </div>
                    <p className="text-xs text-charcoal-subtle">
                      {resolveHostelName(v.hostelId)} · {v.mealType} ·{' '}
                      {formatDateTime(v.updatedAtMs)}
                    </p>
                  </div>
                </div>
                <StatusBadge tone={v.vote === 'like' ? 'sage' : 'danger'}>{v.vote}</StatusBadge>
              </Card>
            ))}

          {tab === 'students' &&
            filteredStudents.slice(sliceStart, sliceStart + PAGE_SIZE).map((s) => (
              <Card
                key={s.uid}
                variant="flat"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      to={`/admin/students/${s.uid}`}
                      className="font-semibold text-burgundy hover:underline"
                    >
                      {s.displayName || s.nickname}
                    </Link>
                    <span className="text-xs text-charcoal-muted">({s.nickname})</span>
                    {s.email && <span className="text-xs text-charcoal-muted">{s.email}</span>}
                    {s.enrollmentNumber && (
                      <StatusBadge tone="neutral">{s.enrollmentNumber}</StatusBadge>
                    )}
                    <StatusBadge
                      tone={
                        s.disabled || s.verificationStatus === 'suspended'
                          ? 'danger'
                          : s.verificationStatus === 'verified'
                            ? 'sage'
                            : 'amber'
                      }
                    >
                      {s.disabled ? 'suspended' : s.verificationStatus}
                    </StatusBadge>
                  </div>
                  <p className="text-xs tabular-nums text-charcoal-subtle">
                    {s.hostelId ? resolveHostelName(s.hostelId) : 'No hostel'} · Comments:{' '}
                    {s.commentsCount} · Photos: {s.photosCount} · Votes: {s.votesCount} · Reports:{' '}
                    {s.reportsCount} · Last active: {formatDateTime(s.lastActiveMs)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={
                    s.disabled || s.verificationStatus === 'suspended' ? 'secondary' : 'danger'
                  }
                  loading={busyId === s.uid}
                  leftIcon={
                    s.disabled || s.verificationStatus === 'suspended' ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <Ban className="h-4 w-4" />
                    )
                  }
                  onClick={() =>
                    void toggleStudentStatus(
                      s.uid,
                      !(s.disabled || s.verificationStatus === 'suspended'),
                    )
                  }
                >
                  {s.disabled || s.verificationStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                </Button>
              </Card>
            ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs tabular-nums text-charcoal-muted">
                Page {page} of {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
