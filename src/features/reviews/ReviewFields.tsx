import { StarRating, Textarea } from '@/components/ui';
import type { ReviewRatings } from '@/types/domain';
import { MAX_COMMENT_LENGTH } from './helpers';

export interface ReviewDraft extends ReviewRatings {
  comment: string;
}

interface ReviewFieldsProps {
  value: ReviewDraft;
  onChange: (next: ReviewDraft) => void;
  disabled?: boolean;
}

const RATING_FIELDS = [
  { key: 'taste', label: 'Taste' },
  { key: 'appearance', label: 'Appearance' },
  { key: 'freshness', label: 'Freshness' },
] as const;

/** Star ratings and optional comment, shared by the upload form and the meal page. */
export function ReviewFields({ value, onChange, disabled = false }: ReviewFieldsProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <div className="space-y-1">
        {RATING_FIELDS.map(({ key, label }) => (
          <StarRating
            key={key}
            label={label}
            value={value[key]}
            showValue={false}
            onChange={(stars) => onChange({ ...value, [key]: stars })}
          />
        ))}
      </div>
      <Textarea
        label="Short comment (optional)"
        placeholder="How was it? Fresh, cold, good portion?"
        value={value.comment}
        onChange={(event) => onChange({ ...value, comment: event.target.value })}
        maxLength={MAX_COMMENT_LENGTH}
        showCount
      />
    </fieldset>
  );
}
