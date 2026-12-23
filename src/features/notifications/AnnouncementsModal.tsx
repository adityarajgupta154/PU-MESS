import { useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Bell } from 'lucide-react';
import { Button, EmptyState, Modal, Skeleton } from '@/components/ui';
import { db } from '@/lib/firestore';

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  createdAtMs: number;
}

interface AnnouncementsModalProps {
  open: boolean;
  onClose: () => void;
  hostelName?: string;
}

/**
 * In-app announcements dialog (no push notifications in v1 — PRD Section 4.8 & Task 11).
 */
export function AnnouncementsModal({ open, onClose, hostelName }: AnnouncementsModalProps) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'announcements'),
            where('active', '==', true),
            orderBy('createdAt', 'desc'),
            limit(10),
          ),
        );
        if (!active) return;
        setItems(
          snap.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title ?? 'Notice'),
            body: String(d.data().body ?? ''),
            createdAtMs:
              d.data().createdAt instanceof Timestamp ? d.data().createdAt.toMillis() : 0,
          })),
        );
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Campus announcements"
      description="In-app updates only. Push notifications are planned for a later release."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6 text-burgundy" />}
          title="No active announcements"
          description={
            hostelName
              ? `No new notices for ${hostelName} right now.`
              : 'You’re all caught up on campus mess notices.'
          }
        />
      ) : (
        <ul className="divide-y divide-cream-border">
          {items.map((item) => (
            <li key={item.id} className="py-3.5 first:pt-1 last:pb-1">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-charcoal">{item.title}</h3>
                {item.createdAtMs > 0 && (
                  <span className="shrink-0 text-[11px] tabular-nums text-charcoal-subtle">
                    {new Date(item.createdAtMs).toLocaleDateString('en-IN')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-charcoal-muted">{item.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
