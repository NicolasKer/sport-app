import { Feeling } from '../types/workout';

export interface AutoregulationAdvice {
  action: 'increase' | 'consolidate' | 'maintain';
  deltaKg: number;
  reason: string;
}

export interface ExerciseSessionSnapshot {
  date: string;
  bestWeight: number;
  totalReps: number;
  repsAtBest: number;
  levelValidated: boolean;
  feelings: Feeling[];
}

/**
 * Returns true when target RIR expects near-failure / failure effort (e.g. '0', '0-1').
 * In that case, 'Difficile' is expected and should NOT block palier validation.
 */
export function isLowRirTarget(rir?: string): boolean {
  const norm = (rir || '').trim().toLowerCase();
  if (!norm) return false;
  if (/^0(\s*[-–à/]\s*1)?$/.test(norm)) return true;
  return norm.includes('échec') || norm.includes('echec');
}

/**
 * Determines if completing all sets at or above maxTargetRep should auto-validate the palier.
 * Blocks auto-validation when target RIR is moderate (not 0 / 0-1) AND every set was rated 'Difficile'.
 */
export function shouldAutoValidatePalier(
  sets: { reps: number; feeling: Feeling; completed: boolean }[],
  maxTargetRep: number | null,
  targetRir?: string
): boolean {
  if (sets.length === 0 || maxTargetRep === null) return false;
  if (!sets.every((s) => s.completed && (s.reps || 0) >= maxTargetRep)) return false;

  const recorded = sets.filter((s) => s.feeling !== '');
  const allHard =
    recorded.length === sets.length && recorded.every((s) => s.feeling === 'Difficile');

  if (allHard && !isLowRirTarget(targetRir)) {
    return false;
  }
  return true;
}

/**
 * Computes autoregulation guidance from historical snapshots (sorted oldest -> newest)
 * cross-referencing Column J 'Ressenti' with target RIR.
 */
export function evaluateAutoregulation(
  snapshots: ExerciseSessionSnapshot[],
  targetRir?: string,
  isTimedOrCardio = false
): AutoregulationAdvice | null {
  if (snapshots.length === 0 || isTimedOrCardio) return null;

  const latest = snapshots[snapshots.length - 1];
  if (latest.bestWeight <= 0) return null;

  const prev = snapshots.length >= 2 ? snapshots[snapshots.length - 2] : null;
  const recorded = latest.feelings.filter(
    (f): f is Exclude<Feeling, ''> => f !== ''
  );
  const hasAllFeelings =
    recorded.length > 0 && recorded.length === latest.feelings.length;
  const allEasy = hasAllFeelings && recorded.every((f) => f === 'Facile');
  const allHard = hasAllFeelings && recorded.every((f) => f === 'Difficile');
  const lowRir = isLowRirTarget(targetRir);

  if (allEasy) {
    return {
      action: 'increase',
      deltaKg: 2.5,
      reason: latest.levelValidated
        ? 'Palier validé & ressenti Facile : +2,5 kg suggéré.'
        : 'Dernière séance Facile sur toutes les séries : +2,5 kg suggéré.',
    };
  }

  if (latest.levelValidated && allHard && !lowRir) {
    return {
      action: 'consolidate',
      deltaKg: 0,
      reason: `Cible atteinte mais ressenti Difficile (RIR ${targetRir || '1-2'}) : consolide à la même charge.`,
    };
  }

  if (latest.levelValidated) {
    return {
      action: 'increase',
      deltaKg: 2.5,
      reason:
        lowRir && allHard
          ? `Palier validé (RIR ${targetRir || '0-1'} attendu) : +2,5 kg suggéré.`
          : 'Palier validé avec ressenti maîtrisé : +2,5 kg suggéré.',
    };
  }

  if (allHard && !lowRir) {
    const prevAllHard =
      prev !== null &&
      prev.feelings.length > 0 &&
      prev.feelings.every((f) => f === 'Difficile');
    const stalledTwice =
      Boolean(prev) &&
      prevAllHard &&
      latest.bestWeight <= (prev?.bestWeight ?? 0) &&
      latest.totalReps <= (prev?.totalReps ?? 0);

    return {
      action: 'consolidate',
      deltaKg: 0,
      reason: stalledTwice
        ? '2 séances Difficiles sans gain de reps : consolide la charge avant de monter.'
        : 'Ressenti Difficile sur toutes les séries : consolide à la même charge.',
    };
  }

  return null;
}

/**
 * Detects a progression plateau across the last >= 3 sessions of a strength exercise.
 * Returns 0 when progressing or < 3 sessions, otherwise the count of stagnant sessions (>= 3).
 */
export function detectExercisePlateau(
  snapshots: ExerciseSessionSnapshot[],
  isTimedOrCardio = false
): number {
  if (isTimedOrCardio || snapshots.length < 3) return 0;

  const n = snapshots.length;
  const s0 = snapshots[n - 3];
  const s1 = snapshots[n - 2];
  const s2 = snapshots[n - 1];

  if (s0.bestWeight <= 0 || s1.bestWeight <= 0 || s2.bestWeight <= 0) return 0;

  const noGain1 = s1.bestWeight <= s0.bestWeight && s1.totalReps <= s0.totalReps;
  const noGain2 = s2.bestWeight <= s0.bestWeight && s2.totalReps <= s0.totalReps;
  if (!noGain1 || !noGain2) return 0;

  let count = 3;
  for (let i = n - 4; i >= 0; i--) {
    const cand = snapshots[i];
    if (
      cand.bestWeight === s0.bestWeight &&
      cand.totalReps === s0.totalReps
    ) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/**
 * Computes whole days elapsed between lastDateIso ('YYYY-MM-DD') and referenceDateIso ('YYYY-MM-DD').
 */
export function computeDaysSinceLastWorkout(
  lastDateIso: string | null | undefined,
  referenceDateIso: string
): number | null {
  if (!lastDateIso || !referenceDateIso) return null;
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(lastDateIso.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDateIso.trim());
  if (!m1 || !m2) return null;

  const lastMs = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const refMs = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  if (!Number.isFinite(lastMs) || !Number.isFinite(refMs) || refMs < lastMs) {
    return null;
  }
  return Math.floor((refMs - lastMs) / 86_400_000);
}

/**
 * Reduces a weight by reductionRatio (default -10%) and rounds to nearest 2.5 kg step (min 2.5 kg).
 */
export function roundDeloadWeight(weightKg: number, reductionRatio = 0.1): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const raw = weightKg * (1 - reductionRatio);
  let rounded = Math.round(raw / 2.5) * 2.5;
  if (rounded >= weightKg && weightKg > 2.5) {
    rounded = Math.max(2.5, weightKg - 2.5);
  }
  return Math.max(2.5, rounded);
}
