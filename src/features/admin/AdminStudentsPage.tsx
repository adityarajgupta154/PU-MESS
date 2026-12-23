import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { Ban, CheckCircle2, Upload } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  StatusBadge,
  VerificationBadge,
  useToast,
} from '@/components/ui';
import { db } from '@/lib/firestore';
import { toSafeAuthError } from '@/features/auth/validators';
import type { UserRole, VerificationStatus } from '@/types/domain';
import {
  approveStudent,
  parseAllowlist,
  setStudentSuspended,
  setUserRole,
  uploadAllowlist,
} from './adminApi';
import { PagedList } from './PagedList';

interface StudentRow {
  uid: string;
  nickname: string;
  accountType: string;
  verificationStatus: VerificationStatus;
  hostelId: string;
  role: UserRole;
}

export function AdminStudentsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const [csvText, setCsvText] = useState('');
  const [uploadingCsv, setUploadingCsv] = useState(false);

  const [roleUid, setRoleUid] = useState('');
  const [targetRole, setTargetRole] = useState<UserRole>('moderator');
  const [hostelIdsText, setHostelIdsText] = useState('');
  const [savingRole, setSavingRole] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(60)));
      setRows(
        snap.docs.map((d) => ({
          uid: d.id,
          nickname: String(d.data().nickname ?? 'Student'),
          accountType: String(d.data().accountType ?? 'email'),
          verificationStatus: (d.data().verificationStatus as VerificationStatus) ?? 'pending',
          hostelId: String(d.data().hostelId ?? '—'),
          role: (d.data().role as UserRole) ?? 'student',
        })),
      );
    } catch {
      setError('Could not load student directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateStatus(student: StudentRow, status: 'verified' | 'suspended') {
    setBusyUid(student.uid);
    try {
      if (status === 'suspended') {
        await setStudentSuspended(student.uid, true);
      } else if (student.verificationStatus === 'suspended') {
        await setStudentSuspended(student.uid, false);
      } else {
        await approveStudent(student.uid);
      }
      showToast({ tone: 'success', title: `Student marked ${status}` });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Update failed', description: toSafeAuthError(err) });
    } finally {
      setBusyUid(null);
    }
  }

  async function handleCsvFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  }

  async function handleUploadAllowlist() {
    const { rows: entries, invalidCount } = parseAllowlist(csvText);
    if (entries.length === 0) {
      showToast({
        tone: 'error',
        title: 'No valid enrollment numbers found',
        description: 'Format: 26UG050693, one per line or separated by commas.',
      });
      return;
    }
    setUploadingCsv(true);
    try {
      const added = await uploadAllowlist(entries);
      showToast({
        tone: 'success',
        title: `Allowlist updated (${added} valid)`,
        description: invalidCount > 0 ? `${invalidCount} invalid rows skipped.` : undefined,
      });
      setCsvText('');
    } catch (err) {
      showToast({ tone: 'error', title: 'CSV upload failed', description: toSafeAuthError(err) });
    } finally {
      setUploadingCsv(false);
    }
  }

  async function handleSetRole() {
    if (!roleUid.trim()) return;
    setSavingRole(true);
    try {
      const hostelIds = hostelIdsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await setUserRole(roleUid.trim(), targetRole, hostelIds);
      showToast({
        tone: 'success',
        title: 'Role updated',
        description: 'It applies after their next sign-in.',
      });
      setRoleUid('');
      setHostelIdsText('');
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Role update failed', description: toSafeAuthError(err) });
    } finally {
      setSavingRole(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Enrollment allowlist CSV upload */}
      <Card className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-charcoal">
          Enrollment allowlist CSV upload
        </h2>
        <p className="text-xs text-charcoal-muted">
          Upload or paste first-year enrollment numbers (<code>26UG</code> + 6 digits, comma or
          newline separated). Existing claimed entries are never overwritten.
        </p>
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={(e) => void handleCsvFile(e)}
          className="text-sm text-charcoal-muted file:mr-3 file:min-h-[40px] file:rounded-xl file:border-0 file:bg-cream-deep file:px-4 file:text-xs file:font-medium file:text-charcoal"
        />
        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={'26UG050693\n26UG050694'}
          rows={4}
          className="w-full rounded-xl border border-charcoal-border bg-white p-3 text-sm"
        />
        <Button
          disabled={!csvText.trim()}
          loading={uploadingCsv}
          leftIcon={<Upload className="h-4 w-4" />}
          onClick={() => void handleUploadAllowlist()}
        >
          Upload allowlist
        </Button>
      </Card>

      {/* Role assignment */}
      <Card className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-charcoal">Assign admin role</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="User UID"
            placeholder="Paste Firebase UID"
            value={roleUid}
            onChange={(e) => setRoleUid(e.target.value)}
          />
          <label className="flex flex-col gap-1.5 text-sm font-medium text-charcoal">
            Role
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as UserRole)}
              className="min-h-[44px] rounded-xl border border-charcoal-border bg-white px-3 text-sm"
            >
              <option value="student">student</option>
              <option value="moderator">moderator</option>
              <option value="hostel_admin">hostel_admin</option>
              <option value="super_admin">super_admin</option>
            </select>
          </label>
          <Input
            label="Hostel IDs (for hostel_admin)"
            placeholder="shastri-bhawan-a,shastri-bhawan-b"
            value={hostelIdsText}
            onChange={(e) => setHostelIdsText(e.target.value)}
          />
        </div>
        <Button
          loading={savingRole}
          disabled={!roleUid.trim()}
          onClick={() => void handleSetRole()}
        >
          Save role claim
        </Button>
      </Card>

      {/* Student list */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-charcoal">Students</h2>
        {loading ? (
          <Skeleton className="h-56 rounded-card" />
        ) : error ? (
          <ErrorState description={error} onRetry={() => void load()} />
        ) : rows.length === 0 ? (
          <EmptyState title="No students found" description="Registered users will appear here." />
        ) : (
          <PagedList className="space-y-2.5" items={rows}>
            {(s) => (
              <Card
                key={s.uid}
                variant="flat"
                padding="sm"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-charcoal">{s.nickname}</strong>
                    <VerificationBadge status={s.verificationStatus} />
                    {s.role !== 'student' && <StatusBadge tone="burgundy">{s.role}</StatusBadge>}
                  </div>
                  <p className="truncate text-xs text-charcoal-subtle">
                    {s.accountType} · {s.hostelId} · <code>{s.uid}</code>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {s.verificationStatus !== 'verified' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyUid === s.uid}
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => void updateStatus(s, 'verified')}
                    >
                      {s.verificationStatus === 'suspended' ? 'Reactivate' : 'Approve'}
                    </Button>
                  )}
                  {s.verificationStatus !== 'suspended' && s.role !== 'super_admin' && (
                    <Button
                      size="sm"
                      variant="danger"
                      loading={busyUid === s.uid}
                      leftIcon={<Ban className="h-4 w-4" />}
                      onClick={() => void updateStatus(s, 'suspended')}
                    >
                      Suspend
                    </Button>
                  )}
                </div>
              </Card>
            )}
          </PagedList>
        )}
      </section>
    </div>
  );
}
