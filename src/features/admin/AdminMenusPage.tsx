import { useState, type FormEvent } from 'react';
import { Copy, Save, Trash2 } from 'lucide-react';
import { Button, Card, Chip, Input, Textarea, useToast } from '@/components/ui';
import { toSafeAuthError } from '@/features/auth/validators';
import { HOSTEL_SEED_DATA } from '@/features/hostels/hostelData';
import {
  DEFAULT_MEAL_TIMES,
  MEAL_LABELS,
  MEAL_ORDER,
  getIstDateKey,
} from '@/features/menu/istTime';
import type { MealStatus, MealType } from '@/types/domain';
import { adminSaveMenuFn, adminUpdateMealConfigFn } from './adminCallables';

const STATUS_OPTIONS: MealStatus[] = [
  'scheduled',
  'available',
  'finished',
  'changed',
  'not_served',
];

export function AdminMenusPage() {
  const { showToast } = useToast();

  const [date, setDate] = useState(getIstDateKey());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [selectedHostels, setSelectedHostels] = useState<string[]>(['shastri-bhawan-a']);
  const [itemsText, setItemsText] = useState(
    'Dal Fry, Jeera Rice, Paneer Butter Masala, Phulka Roti',
  );
  const [status, setStatus] = useState<MealStatus>('available');
  const [officialImageUrl, setOfficialImageUrl] = useState('');
  const [saving, setSaving] = useState(false);

  // Meal timing & disable editor
  const [cfgHostelId, setCfgHostelId] = useState('shastri-bhawan-a');
  const [cfgMealType, setCfgMealType] = useState<MealType>('lunch');
  const [startTime, setStartTime] = useState(DEFAULT_MEAL_TIMES.lunch.startTime);
  const [endTime, setEndTime] = useState(DEFAULT_MEAL_TIMES.lunch.endTime);
  const [enabled, setEnabled] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);

  function toggleHostel(id: string) {
    setSelectedHostels((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSaveMenu(event: FormEvent) {
    event.preventDefault();
    if (selectedHostels.length === 0) {
      showToast({ tone: 'warning', title: 'Select at least one hostel' });
      return;
    }

    const foodItems = itemsText
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      const res = await adminSaveMenuFn({
        date,
        mealType,
        hostelIds: selectedHostels,
        foodItems,
        status,
        officialImageUrl: officialImageUrl.trim() || undefined,
      });
      showToast({
        tone: 'success',
        title: `Menu saved (${res.data.count} hostel${res.data.count === 1 ? '' : 's'})`,
        description: res.data.menuGroupId
          ? `Shared via menuGroupId ${res.data.menuGroupId}`
          : undefined,
      });
    } catch (err) {
      showToast({ tone: 'error', title: 'Save failed', description: toSafeAuthError(err) });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMenu() {
    if (selectedHostels.length === 0) return;
    setSaving(true);
    try {
      await adminSaveMenuFn({
        date,
        mealType,
        hostelIds: selectedHostels,
        action: 'delete',
      });
      showToast({ tone: 'success', title: 'Menu deleted for selected hostel(s)' });
    } catch (err) {
      showToast({ tone: 'error', title: 'Delete failed', description: toSafeAuthError(err) });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTiming(event: FormEvent) {
    event.preventDefault();
    setSavingCfg(true);
    try {
      await adminUpdateMealConfigFn({
        hostelId: cfgHostelId,
        mealType: cfgMealType,
        startTime,
        endTime,
        enabled,
      });
      showToast({ tone: 'success', title: 'Meal timing updated' });
    } catch (err) {
      showToast({ tone: 'error', title: 'Update failed', description: toSafeAuthError(err) });
    } finally {
      setSavingCfg(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <form onSubmit={handleSaveMenu} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold text-charcoal">
              Publish or bulk-copy daily menu
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-charcoal-muted">
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Select multiple hostels to share a menuGroupId
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Date (IST)"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
            <div className="space-y-1.5">
              <span className="text-sm font-medium text-charcoal">Meal</span>
              <div className="flex flex-wrap gap-1.5">
                {MEAL_ORDER.map((m) => (
                  <Chip key={m} selected={mealType === m} onClick={() => setMealType(m)}>
                    {MEAL_LABELS[m]}
                  </Chip>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-charcoal">
                Hostels ({selectedHostels.length} selected)
              </span>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedHostels(
                      HOSTEL_SEED_DATA.filter((h) => h.category === 'boys').map((h) => h.id),
                    )
                  }
                  className="font-medium text-burgundy underline"
                >
                  All Boys
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedHostels(
                      HOSTEL_SEED_DATA.filter((h) => h.category === 'girls').map((h) => h.id),
                    )
                  }
                  className="font-medium text-burgundy underline"
                >
                  All Girls
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedHostels([])}
                  className="text-charcoal-muted underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-cream-border bg-cream p-3 sm:grid-cols-2 lg:grid-cols-3">
              {HOSTEL_SEED_DATA.map((h) => {
                const checked = selectedHostels.includes(h.id);
                return (
                  <label
                    key={h.id}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-2 text-xs font-medium text-charcoal hover:bg-white"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleHostel(h.id)}
                      className="h-4 w-4 accent-[#812F35]"
                    />
                    <span className="truncate">{h.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <Textarea
            label="Dishes (comma or newline separated)"
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            helperText="Displayed on the dashboard card and meal detail page."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="text-sm font-medium text-charcoal">Status</span>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_OPTIONS.map((s) => (
                  <Chip key={s} selected={status === s} onClick={() => setStatus(s)}>
                    {s.replace('_', ' ')}
                  </Chip>
                ))}
              </div>
            </div>

            <Input
              label="Official menu photo URL (optional)"
              type="url"
              placeholder="https://res.cloudinary.com/..."
              value={officialImageUrl}
              onChange={(e) => setOfficialImageUrl(e.target.value)}
              helperText="Use HTTPS Cloudinary URLs only."
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
              Save menu
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={saving}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void handleDeleteMenu()}
            >
              Delete selected
            </Button>
          </div>
        </form>
      </Card>

      {/* Meal timings & temporary disable */}
      <Card>
        <form onSubmit={handleSaveTiming} className="space-y-4">
          <h2 className="font-serif text-xl font-semibold text-charcoal">
            Meal timings &amp; availability
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-charcoal">
              Hostel
              <select
                value={cfgHostelId}
                onChange={(e) => setCfgHostelId(e.target.value)}
                className="min-h-[44px] rounded-xl border border-charcoal-border bg-white px-3 text-sm"
              >
                {HOSTEL_SEED_DATA.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-medium text-charcoal">
              Meal
              <select
                value={cfgMealType}
                onChange={(e) => {
                  const next = e.target.value as MealType;
                  setCfgMealType(next);
                  setStartTime(DEFAULT_MEAL_TIMES[next].startTime);
                  setEndTime(DEFAULT_MEAL_TIMES[next].endTime);
                }}
                className="min-h-[44px] rounded-xl border border-charcoal-border bg-white px-3 text-sm"
              >
                {MEAL_ORDER.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Start time (IST)"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <Input
              label="End time (IST)"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-charcoal">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#812F35]"
            />
            Meal enabled (uncheck to temporarily disable)
          </label>

          <Button type="submit" loading={savingCfg}>
            Save meal timing
          </Button>
        </form>
      </Card>
    </div>
  );
}
