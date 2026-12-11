export const MAX_WEIGHT_KG = 500;
export const EXTREME_WEIGHT_KG = 250;
export const MAX_REPS = 100;
export const EXTREME_REPS = 50;
export const MIN_DURATION_SEC = 5;
export const MAX_DURATION_SEC = 600;

const MONTHS_SHORT_FR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

/**
 * Parses a decimal number from French or English user input (e.g. "22,5", " 78.4 ").
 * Returns null if the string is empty, just a separator, or non-finite.
 */
export function parseFrenchDecimal(raw: string): number | null {
  const cleaned = String(raw || '')
    .replace(/[\s\u00A0]/g, '')
    .replace(',', '.');
  if (!cleaned || cleaned === '.' || cleaned === '-') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Formats a weight value with a French decimal comma and up to 2 decimal places (e.g. 22.5 -> "22,5").
 * Omits thousands separators so values fit cleanly inside inputs and compact badges.
 */
export function formatWeightFr(val: number): string {
  const safe = Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
  return String(safe).replace('.', ',');
}

/**
 * Formats tonnage or large numbers using French locale spacing and comma decimal separator.
 */
export function formatTonnageFr(val: number): string {
  const safe = Number.isFinite(val) ? Math.round(val * 10) / 10 : 0;
  return safe.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}

/**
 * Formats an ISO date ("YYYY-MM-DD") to "11 déc. 2026". Returns input unchanged if not ISO.
 */
export function formatDateFr(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthLabel = MONTHS_SHORT_FR[monthIdx];
  if (!monthLabel) return isoDate;
  return `${day} ${monthLabel} ${year}`;
}

/**
 * Formats an ISO date ("YYYY-MM-DD") to compact "11 déc." for SVG chart axes.
 */
export function formatDateShortFr(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthLabel = MONTHS_SHORT_FR[monthIdx];
  if (!monthLabel) return isoDate;
  return `${day} ${monthLabel}`;
}

/**
 * French pluralization rule: 0 and 1 take singular; > 1 takes plural.
 */
export function pluralize(count: number, singular: string, plural?: string): string {
  const word = Math.abs(count) > 1 ? plural ?? `${singular}s` : singular;
  return `${count} ${word}`;
}

/**
 * Detects timed/isometric bodyweight exercises such as planks, gainage, hollow hold, wall sit.
 */
export function isDurationExercise(name: string, targetReps?: string): boolean {
  if (/gainage|planche|plank|chaise|wall sit|hollow|suspension|dead hang|l-sit|isom[eé]tri/i.test(name || '')) {
    return true;
  }
  return /^\s*\d+\s*(?:[-–]\s*\d+)?\s*(?:s|sec|secondes?)\s*$/i.test(targetReps || '');
}

/**
 * Extracts target seconds (e.g. "45-60s" -> 53, "30s" -> 30) with a 45s default fallback.
 */
export function parseDurationSecondsTarget(targetReps?: string): number {
  const clean = (targetReps || '').replace(',', '.');
  const range = clean.match(/(\d+)\s*[-–àa]\s*(\d+)/i);
  if (range) {
    const min = parseInt(range[1], 10);
    const max = parseInt(range[2], 10);
    if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
      return Math.round((min + max) / 2);
    }
  }
  const single = clean.match(/(\d+)/);
  if (single) {
    const val = parseInt(single[1], 10);
    if (Number.isFinite(val) && val > 0) return Math.min(MAX_DURATION_SEC, val);
  }
  return 45;
}
