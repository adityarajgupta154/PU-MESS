import { useCallback, useEffect, useState } from 'react';
import { Save, Upload } from 'lucide-react';
import { Button, Card, ErrorState, Skeleton, Textarea, useToast } from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';

type ApprovalMode = 'allowlist_or_manual' | 'manual_only' | 'auto_approve';

const MODE_OPTIONS: { value: ApprovalMode; title: string; description: string }[] = [
  {
    value: 'allowlist_or_manual',
    title: 'Allowlist or Manual (default)',
    description:
      'Matches against the uploaded enrollment CSV for instant verification; unlisted students stay pending for admin approval.',
  },
  {
    value: 'manual_only',
    title: 'Manual Only (strictest)',
    description:
      'Every first-year Google account enters the /admin/approvals queue until a Super Admin approves it.',
  },
  {
    value: 'auto_approve',
    title: 'Auto Approve (self_declared)',
    description:
      'Valid unique 26UG numbers verify immediately as self_declared with stricter daily limits (3 photos/day, 3 comments/day).',
  },
];

export function AdminSettingsPage() {
  const { showToast } = useToast();
  const [mode, setMode] = useState<ApprovalMode>('allowlist_or_manual');
  const [csvText, setCsvText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await callFreeApi<{ firstYearApprovalMode: ApprovalMode }>(
        '/api/admin-approvals',
        { action: 'get_settings' },
      );
      setMode(data.firstYearApprovalMode);
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not load auth settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveMode() {
    setSaving(true);
    try {
      await callFreeApi('/api/admin-approvals', {
        action: 'save_settings',
        firstYearApprovalMode: mode,
      });
      showToast({ tone: 'success', title: 'Approval mode saved' });
    } catch (err) {
      showToast({ tone: 'error', title: 'Save failed', description: toSafeAuthError(err) });
    } finally {
      setSaving(false);
    }
  }

  async function uploadCsv() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows = lines
      .map((line) => {
        const [enrollmentNumber = '', name = ''] = line.split(',').map((s) => s.trim());
        return { enrollmentNumber, name };
      })
      .filter((r) => /^26UG\d{6}$/i.test(r.enrollmentNumber));

    if (rows.length === 0) {
      showToast({
        tone: 'error',
        title: 'No valid rows found',
        description: 'Format: 26UG050693,Student Name (one per line).',
      });
      return;
    }

    setUploading(true);
    try {
      const res = await callFreeApi<{ added: number }>('/api/admin-approvals', {
        action: 'upload_allowlist',
        rows,
      });
      showToast({ tone: 'success', title: `Uploaded ${res.added} allowlist rows` });
      setCsvText('');
    } catch (err) {
      showToast({ tone: 'error', title: 'Upload failed', description: toSafeAuthError(err) });
    } finally {
      setUploading(false);
    }
  }

  if (loading) return <Skeleton className="h-56 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-charcoal">
            First-year approval mode
          </h2>
          <p className="mt-1 text-sm text-charcoal-muted">
            Stored in <code>settings/auth</code>. Changes take effect immediately for new sign-ups.
          </p>
        </div>

        <div className="space-y-2.5">
          {MODE_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-cream-border bg-cream/60 p-3.5 hover:border-burgundy/50"
            >
              <input
                type="radio"
                name="approval-mode"
                value={opt.value}
                checked={mode === opt.value}
                onChange={() => setMode(opt.value)}
                className="mt-1 h-4 w-4 accent-burgundy"
              />
              <div>
                <p className="text-sm font-semibold text-charcoal">{opt.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-charcoal-muted">
                  {opt.description}
                </p>
              </div>
            </label>
          ))}
        </div>

        <Button
          leftIcon={<Save className="h-4 w-4" />}
          loading={saving}
          onClick={() => void saveMode()}
        >
          Save approval mode
        </Button>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-charcoal">
            Enrollment allowlist CSV upload
          </h2>
          <p className="mt-1 text-sm text-charcoal-muted">
            Paste one student per line: <code>enrollmentNumber,Optional Name</code>
          </p>
        </div>

        <Textarea
          label="CSV rows"
          placeholder={'26UG050693,Aarav Patel\n26UG050694,Diya Shah'}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
        />

        <Button
          variant="secondary"
          leftIcon={<Upload className="h-4 w-4" />}
          loading={uploading}
          onClick={() => void uploadCsv()}
        >
          Upload allowlist
        </Button>
      </Card>
    </div>
  );
}
