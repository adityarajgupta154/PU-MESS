import { useState } from 'react';
import { Button, Chip, Modal, Textarea, useToast } from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';
import { REPORT_REASONS } from './helpers';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  photoId: string;
  onReported?: (result: { hidden: boolean; reopened: boolean }) => Promise<void> | void;
}

export function ReportModal({ open, onClose, photoId, onReported }: ReportModalProps) {
  const { showToast } = useToast();
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const res = await callFreeApi<{
        hidden: boolean;
        reopened: boolean;
        reportCount: number;
        threshold: number;
      }>('/api/report-photo', {
        photoId,
        reason,
        note: note.trim().slice(0, 300),
      });

      showToast({
        tone: 'success',
        title: res.hidden ? 'Photo hidden & slot reopened' : 'Report submitted',
        description: res.hidden
          ? '3 distinct students reported this photo. Anyone else can upload now.'
          : `${res.reportCount}/${res.threshold} reports needed to auto-hide this photo.`,
      });
      setNote('');
      onClose();
      if (onReported) await onReported({ hidden: res.hidden, reopened: res.reopened });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Could not submit report',
        description: toSafeAuthError(err),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Report wrong photo"
      description="Reports from 3 different students automatically hide the photo and reopen the meal slot. Dislikes never hide a photo."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={submitting} onClick={() => void handleSubmit()}>
            Submit report
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {REPORT_REASONS.map((item) => (
            <Chip key={item} selected={reason === item} onClick={() => setReason(item)}>
              {item}
            </Chip>
          ))}
        </div>

        <Textarea
          label="Extra context (optional)"
          placeholder="Briefly explain why this photo is wrong…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          showCount
        />
      </div>
    </Modal>
  );
}
