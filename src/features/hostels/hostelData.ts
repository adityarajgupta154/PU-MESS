import type { Hostel, HostelCategory } from '@/types/domain';

export const HOSTEL_CHANGE_COOLDOWN_DAYS = 30;

/**
 * LOCKED 40-hostel list from PRD Section 7 (owner-supplied).
 * MUST be confirmed with Parul University hostel administration before public launch.
 * Stable slug IDs ensure renaming a hostel never breaks dailyMenus or reviews references.
 */
const BOYS_NAMES = [
  'Shastri Bhawan-A',
  'Shastri Bhawan-B',
  'Shastri Bhawan-C',
  'Kalam Bhawan-A',
  'Kalam Bhawan-B',
  'Kalam Bhawan-C',
  'Tagore Bhawan-A',
  'Tagore Bhawan-B',
  'Tagore Bhawan-C',
  'Dhyan Bhawan',
  'Sardar Bhawan-A',
  'Sardar Bhawan-B',
  'Sardar Bhawan-C',
  'Milkha Bhawan-A',
  'Atal Bhawan-A1',
  'Atal Bhawan-A2',
  'Atal Bhawan-B',
  'Azad Bhawan-A',
  'Tilak Bhawan-A',
  'Ratan Tata Bhawan-B',
  'Ratan Tata Bhawan-C (PG)',
] as const;

const GIRLS_NAMES = [
  'Sarojini Bhawan-A',
  'Sarojini Bhawan-B',
  'Sarojini Bhawan-C',
  'Indira Bhawan-A',
  'Indira Bhawan-B',
  'Indira Bhawan-C',
  'Teresa Bhawan-A',
  'Teresa Bhawan-B',
  'Teresa Bhawan-C',
  'Teresa Bhawan-D',
  'Janki Bhawan',
  'Kalpana Bhawan-A',
  'Kalpana Bhawan-B',
  'Shakuntala Bhawan-A',
  'Shakuntala Bhawan-B',
  'Rani Laxmibai Bhawan-A',
  'Rani Laxmibai Bhawan-B',
  'Abraham Lincoln-B',
  'Ratan Tata Bhawan-A',
] as const;

export function toHostelSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[()]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const HOSTEL_SEED_DATA: Hostel[] = [
  ...BOYS_NAMES.map((name, index) => ({
    id: toHostelSlug(name),
    name,
    category: 'boys' as HostelCategory,
    isPG: name.includes('(PG)'),
    active: true,
    sortOrder: index + 1,
  })),
  ...GIRLS_NAMES.map((name, index) => ({
    id: toHostelSlug(name),
    name,
    category: 'girls' as HostelCategory,
    isPG: name.includes('(PG)'),
    active: true,
    sortOrder: index + 1,
  })),
];

export function filterHostels(
  hostels: Hostel[],
  category: HostelCategory,
  searchQuery: string,
): Hostel[] {
  const q = searchQuery.trim().toLowerCase();
  return hostels
    .filter((hostel) => hostel.active && hostel.category === category)
    .filter((hostel) => (q.length === 0 ? true : hostel.name.toLowerCase().includes(q)))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getHostelById(
  hostels: Hostel[],
  id: string | null | undefined,
): Hostel | undefined {
  if (!id) return undefined;
  return hostels.find((h) => h.id === id);
}

/** Calculate remaining cooldown days & next eligible change date. */
export function getHostelCooldownStatus(
  hostelChangedAtMs: number | null,
  cooldownDays = HOSTEL_CHANGE_COOLDOWN_DAYS,
  nowMs = Date.now(),
): { canChange: boolean; nextEligibleDate: Date | null; daysRemaining: number } {
  if (!hostelChangedAtMs) {
    return { canChange: true, nextEligibleDate: null, daysRemaining: 0 };
  }
  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  const nextMs = hostelChangedAtMs + cooldownMs;
  if (nowMs >= nextMs) {
    return { canChange: true, nextEligibleDate: null, daysRemaining: 0 };
  }
  const daysRemaining = Math.ceil((nextMs - nowMs) / (24 * 60 * 60 * 1000));
  return {
    canChange: false,
    nextEligibleDate: new Date(nextMs),
    daysRemaining,
  };
}
