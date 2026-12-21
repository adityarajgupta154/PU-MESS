/** Server-side profanity filter mirroring src/features/reviews/profanity.ts. */
const BLOCKED_TERMS = [
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'pussy',
  'cunt',
  'retard',
  'motherfucker',
  'bc',
  'mc',
  'bhenchod',
  'behenchod',
  'madarchod',
  'chutiya',
  'chutia',
  'gandu',
  'gaandu',
  'harami',
  'kamina',
  'kamine',
  'kutte',
  'kutta',
  'kutti',
  'randi',
  'saala',
  'sala',
  'bsdk',
  'bhosdike',
  'lodu',
  'laudu',
  'jhatu',
];

function normalizeForCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ');
}

export function hasProfanity(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.trim().length === 0) return false;
  const words = new Set(normalizeForCheck(raw).split(/\s+/).filter(Boolean));
  return BLOCKED_TERMS.some((term) => words.has(term));
}
