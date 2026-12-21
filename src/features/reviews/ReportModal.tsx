import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Button, Chip, Modal, Textarea, useToast } from '@/components/ui';
import { db } from '@/lib/firebase';
import { toSafeAuthError } from '@/features/auth/validators';
import { REPORT_REASONS } from './helpers';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  reporterUid: string;
  hostelId: string;
  targetType: 'review' | 'image';
  targetId: string;
}

export function ReportModal({
  open,
  onClose,
  reporterUid,
  hostelId,
  targetType,
  targetId,
}: ReportModalProps) {
  const { showToast } = useToast();
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'reports'), {
        reporterUid,
        hostelId,
        targetType,
        targetId,
        reason,
        note: note.trim().slice(0, 300),
        status: 'open',
        createdAt: serverTimestamp(),
      });
      showToast({
        tone: 'success',
        title: 'Report submitted',
        description: 'Moderators will review this item shortly.',
      });
      setNote('');
      onClose();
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
      title={`Report ${targetType}`}
      description="Reports go to campus moderators. Single reports never auto-hide content."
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
          placeholder="Briefly explain what seems wrong…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          showCount
        />
      </div>
    </Modal>
  );
}
