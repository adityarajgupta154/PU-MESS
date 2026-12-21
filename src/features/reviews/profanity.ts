/**
 * Client-side profanity filter (English + common Hindi/Hinglish terms).
 * Server-side mirror runs in Task 7 Cloud Functions so bypassing the UI is still caught.
 */
const BLOCKED_TERMS = [
  // English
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
  // Common Hindi / Hinglish (transliterated)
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

export function checkProfanity(raw: string): { hasProfanity: boolean; matchedTerm?: string } {
  const normalized = normalizeForCheck(raw);
  const words = new Set(normalized.split(/\s+/).filter(Boolean));

  for (const term of BLOCKED_TERMS) {
    if (words.has(term)) {
      return { hasProfanity: true, matchedTerm: term };
    }
  }
  return { hasProfanity: false };
}
