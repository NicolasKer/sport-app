import { ActiveWorkoutSession } from '../types/workout';
import { isDurationExercise, parseDurationSecondsTarget } from './formatters';

export interface EstimatableExercise {
  name?: string;
  setsCount: number;
  targetReps: string;
  restSeconds: number;
  supersetGroup?: string | null;
  isCardio?: boolean;
}

/**
 * Extracts target cardio duration in minutes from a string like "25-30 min" or "12 min".
 * Averages ranges and falls back to 15 min if unparseable.
 */
export function parseCardioMinutes(targetReps: string): number {
  const normalized = (targetReps || '').replace(/,/g, '.');
  const rangeMatch = normalized.match(/(\d+(?:\.\d+)?)\s*[-–àa]\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1]);
    const max = parseFloat(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
      return (min + max) / 2;
    }
  }
  const singleMatch = normalized.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    const val = parseFloat(singleMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return 15;
}

/**
 * Estimates total seconds required for an exercise (effort, rest, and optional setup/warm-up).
 */
export function estimateExerciseSeconds(
  ex: EstimatableExercise,
  remainingSets: number,
  includeSetup = true
): number {
  if (remainingSets <= 0) return 0;

  if (ex.isCardio) {
    return parseCardioMinutes(ex.targetReps) * 60 + (includeSetup ? 90 : 0);
  }

  if (isDurationExercise(ex.name || '', ex.targetReps)) {
    const effortPerSet = parseDurationSecondsTarget(ex.targetReps);
    const restSec = ex.restSeconds > 0 ? ex.restSeconds : 60;
    const restTotal = Math.max(0, remainingSets - 1) * restSec;
    const setupSec = includeSetup ? (remainingSets <= 1 ? 25 : 45) : 0;
    return remainingSets * effortPerSet + restTotal + setupSec;
  }

  const effortPerSet = /jambe|unilat/i.test(ex.targetReps) ? 75 : 45;
  const restSec = ex.restSeconds > 0 ? ex.restSeconds : 90;
  const restTotal = ex.supersetGroup
    ? remainingSets * restSec
    : Math.max(0, remainingSets - 1) * restSec;
  const setupSec = includeSetup ? (remainingSets <= 1 ? 45 : ex.supersetGroup ? 60 : 120) : 0;

  return remainingSets * effortPerSet + restTotal + setupSec;
}

/**
 * Estimates full template workout duration in minutes, scaling general warm-up overhead
 * so short 1-exercise templates remain realistic.
 */
export function estimateTemplateDurationMinutes(exercises: EstimatableExercise[]): number {
  if (exercises.length === 0) return 0;

  const totalSets = exercises.reduce((acc, e) => acc + Math.max(1, e.setsCount || 1), 0);
  let totalSec = exercises.length >= 3 ? 180 : totalSets >= 3 ? 60 : 0;

  for (const ex of exercises) {
    totalSec += estimateExerciseSeconds(ex, Math.max(1, ex.setsCount || 1), true);
  }

  const rawMinutes = totalSec / 60;
  if (rawMinutes >= 15) {
    return Math.round(rawMinutes / 5) * 5;
  }
  return Math.max(1, Math.round(rawMinutes));
}

/**
 * Estimates remaining workout duration in minutes for an active session based on incomplete sets.
 */
export function estimateRemainingSessionMinutes(session: ActiveWorkoutSession): number {
  let totalSec = 0;

  for (const ex of session.exercises) {
    const remainingSets = ex.sets.filter((s) => !s.completed).length;
    if (remainingSets === 0) continue;

    const includeSetup = remainingSets === ex.sets.length;
    totalSec += estimateExerciseSeconds(
      {
        name: ex.exerciseName,
        setsCount: ex.sets.length,
        targetReps: ex.sets[0]?.targetReps || '',
        restSeconds: ex.restSeconds,
        supersetGroup: ex.supersetGroup,
        isCardio: ex.isCardio,
      },
      remainingSets,
      includeSetup
    );
  }

  if (totalSec <= 0) return 0;
  return Math.max(1, Math.round(totalSec / 60));
}
