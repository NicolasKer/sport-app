import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Dumbbell,
  Flame,
  History,
  Info,
  Moon,
  Plus,
  Repeat,
  Sparkles,
  Sun,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ActiveExerciseState,
  ActiveSetState,
  ActiveWorkoutSession,
  Feeling,
} from '../types/workout';
import { getSoundEnabled, setSoundEnabled } from '../services/sheetsApi';
import { unlockAudioContext } from '../utils/audioAlert';
import {
  EXTREME_REPS,
  EXTREME_WEIGHT_KG,
  formatDateFr,
  formatTonnageFr,
  formatWeightFr,
  isDurationExercise,
  MAX_DURATION_SEC,
  MAX_REPS,
  MAX_WEIGHT_KG,
  MIN_DURATION_SEC,
  parseDurationSecondsTarget,
  parseFrenchDecimal,
  pluralize,
} from '../utils/formatters';
import { estimateRemainingSessionMinutes } from '../utils/workoutEstimator';
import { roundDeloadWeight, shouldAutoValidatePalier } from '../utils/autoregulation';
import { RestTimer } from './RestTimer';
import { formatWorkoutDuration } from './WorkoutSummaryModal';

interface WorkoutSessionViewProps {
  session: ActiveWorkoutSession;
  syncStatusText: string;
  isSyncing: boolean;
  isCloudMode: boolean;
  isOnline: boolean;
  daysSinceLastWorkout?: number | null;
  onUpdateSession: (updated: ActiveWorkoutSession, triggerSync?: boolean) => void;
  onFinishWorkout: (durationMinutes?: number | null) => void;
  onExitWithoutFinishing: () => void;
}

const FEELING_OPTIONS: { value: Feeling; label: string; emoji: string; colorClass: string }[] = [
  { value: 'Facile', label: 'Facile', emoji: '🟢', colorClass: 'feel-easy' },
  { value: 'Modéré', label: 'Modéré', emoji: '🟡', colorClass: 'feel-med' },
  { value: 'Difficile', label: 'Difficile', emoji: '🔴', colorClass: 'feel-hard' },
];

const EXERCISE_ALTERNATIVES: Record<string, string[]> = {
  pec: ['Pec Deck', 'Écartés Poulie Vis-à-Vis', 'Développé Couché Haltères', 'Développé Incliné Machine'],
  abdos: ['Machine à abdos', 'Crunch Poulie Haute', 'Gainage / Relevé de jambes'],
  mollets: ['Mollets Debout / Presse', 'Mollets Assis Machine'],
  triceps: ['Extensions Triceps Poulie Corde', 'Extensions Triceps Poulie (ou Barre au front)', 'Barre au front Haltères / EZ'],
  row: ['Chest-Supported Row (Machine ou banc avec appui poitrine)', 'Tirage Horizontal Poulie Basse', 'Rowing Haltères Unilatéral'],
  legs: ['Presse à Cuisses', 'Hack Squat', 'Squat Guidé (Smith Machine)'],
  sdt: ['Soulevé de Terre Roumain', 'Soulevé de Terre Roumain Barre', 'Hip Thrust Machine'],
};

function getAlternativesForExercise(name: string): string[] {
  const n = name.toLowerCase();
  if (n.includes('pec deck') || n.includes('écartés') || n.includes('ecartes')) return EXERCISE_ALTERNATIVES.pec;
  if (n.includes('abdos') || n.includes('crunch')) return EXERCISE_ALTERNATIVES.abdos;
  if (n.includes('mollets')) return EXERCISE_ALTERNATIVES.mollets;
  if (n.includes('triceps') || n.includes('barre au front')) return EXERCISE_ALTERNATIVES.triceps;
  if (n.includes('row') || n.includes('tirage horizontal')) return EXERCISE_ALTERNATIVES.row;
  if (n.includes('presse') || n.includes('squat')) return EXERCISE_ALTERNATIVES.legs;
  if (n.includes('roumain')) return EXERCISE_ALTERNATIVES.sdt;
  return [];
}

function getWeightBreakdownHint(exerciseName: string, weightKg: number): string | null {
  if (!weightKg || weightKg <= 0) return null;
  const n = exerciseName.toLowerCase();
  const isDumbbellDual =
    n.includes('haltères') ||
    n.includes('halteres') ||
    n.includes('roumain') ||
    n.includes('fentes bulgares') ||
    n.includes('marteau') ||
    n.includes('élévations latérales');

  if (isDumbbellDual) {
    const perHand = Math.round((weightKg / 2) * 100) / 100;
    return `🏋️ 2 × ${formatWeightFr(perHand)} kg / main`;
  }

  if (n.includes('presse à cuisses')) {
    const perSide = Math.round((weightKg / 2) * 100) / 100;
    return `⚙️ 2 × ${formatWeightFr(perSide)} kg / côté`;
  }

  return null;
}

function roundToPlateStep(kg: number): number {
  return Math.max(2.5, Math.round(kg / 2.5) * 2.5);
}

function buildWarmupSets(exerciseName: string, workingWeightKg: number) {
  if (!workingWeightKg || workingWeightKg < 20) return [];
  const specs =
    workingWeightKg >= 60
      ? [
          { pct: 0.5, reps: 8, label: '50%' },
          { pct: 0.725, reps: 4, label: '72%' },
          { pct: 0.875, reps: 2, label: '88%' },
        ]
      : [
          { pct: 0.55, reps: 8, label: '55%' },
          { pct: 0.8, reps: 4, label: '80%' },
        ];

  return specs.map((spec) => {
    const weightKg = roundToPlateStep(workingWeightKg * spec.pct);
    return {
      label: spec.label,
      weightKg,
      reps: spec.reps,
      breakdown: getWeightBreakdownHint(exerciseName, weightKg),
    };
  });
}

export const WorkoutSessionView: React.FC<WorkoutSessionViewProps> = ({
  session,
  syncStatusText,
  isSyncing,
  isCloudMode,
  isOnline,
  daysSinceLastWorkout = null,
  onUpdateSession,
  onFinishWorkout,
  onExitWithoutFinishing,
}) => {
  const [activeExIdx, setActiveExIdx] = useState<number>(0);
  const [timerEndMs, setTimerEndMs] = useState<number | null>(null);
  const [timerTotalSec, setTimerTotalSec] = useState<number>(90);
  const [timerHint, setTimerHint] = useState<string>('');
  const [showSwapPicker, setShowSwapPicker] = useState<boolean>(false);
  const [customSwapName, setCustomSwapName] = useState<string>('');
  const [showAddExerciseModal, setShowAddExerciseModal] = useState<boolean>(
    session.exercises.length === 0
  );
  const [newExName, setNewExName] = useState<string>('');
  const [newExSetsRaw, setNewExSetsRaw] = useState<string>('3');
  const [newExTargetReps, setNewExTargetReps] = useState<string>('10-12');
  const [showWarmups, setShowWarmups] = useState<boolean>(false);
  const [completedWarmups, setCompletedWarmups] = useState<Record<string, boolean>>({});
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [repsDrafts, setRepsDrafts] = useState<Record<string, string>>({});
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const [extremeConfirmKey, setExtremeConfirmKey] = useState<string | null>(null);
  const [showFinishConfirm, setShowFinishConfirm] = useState<boolean>(false);
  const [finishDurationInput, setFinishDurationInput] = useState<string>('');
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [repriseOriginalWeights, setRepriseOriginalWeights] = useState<Record<string, number> | null>(null);
  const [repriseDismissed, setRepriseDismissed] = useState<boolean>(false);
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(true);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  useEffect(() => {
    if (!wakeLockSupported || !wakeLockEnabled) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }

    let cancelled = false;
    const requestLock = async () => {
      try {
        const wl = (
          navigator as unknown as {
            wakeLock: {
              request: (type: 'screen') => Promise<{
                release: () => Promise<void>;
                addEventListener: (ev: string, cb: () => void) => void;
              }>;
            };
          }
        ).wakeLock;
        const sentinel = await wl.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && wakeLockEnabled) {
        requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [wakeLockEnabled, wakeLockSupported]);

  // Cardio helper fields adapted to session type (Full Body = Course 12min/10,5kmh, Lower = Marche inclinée 25min/5,3kmh/10%)
  const isFullBodySession = session.sessionName.toLowerCase().includes('full');
  const [cardioDuration, setCardioDuration] = useState<string>(isFullBodySession ? '12' : '25');
  const [cardioSpeed, setCardioSpeed] = useState<string>(isFullBodySession ? '10,5' : '5,3');
  const [cardioIncline, setCardioIncline] = useState<string>(isFullBodySession ? '0' : '10');

  const currentEx: ActiveExerciseState | undefined =
    session.exercises[activeExIdx] || session.exercises[0];

  const stats = useMemo(() => {
    let totalSets = 0;
    let completedSets = 0;
    let totalTonnage = 0;
    for (const ex of session.exercises) {
      for (const s of ex.sets) {
        totalSets++;
        if (s.completed) {
          completedSets++;
          if (!ex.isCardio) {
            totalTonnage += (s.weightKg || 0) * (s.reps || 0);
          }
        }
      }
    }
    const progressPct = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;
    return { totalSets, completedSets, totalTonnage, progressPct };
  }, [session]);

  const remainingMinutes = useMemo(() => estimateRemainingSessionMinutes(session), [session]);

  // Identify superset partners if current exercise has supersetGroup
  const supersetPartnerIndices = useMemo(() => {
    if (!currentEx?.supersetGroup) return [];
    return session.exercises
      .map((ex, idx) => ({ ex, idx }))
      .filter((item) => item.ex.supersetGroup === currentEx.supersetGroup)
      .map((item) => item.idx);
  }, [session.exercises, currentEx]);

  const startRestTimer = (seconds: number, hint: string) => {
    unlockAudioContext();
    setTimerTotalSec(seconds);
    setTimerEndMs(Date.now() + seconds * 1000);
    setTimerHint(hint);
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    if (next) unlockAudioContext();
    setSoundEnabled(next);
    setSoundEnabledState(next);
  };

  const adjustRestTimer = (deltaSec: number) => {
    if (!timerEndMs) return;
    setTimerEndMs(timerEndMs + deltaSec * 1000);
    setTimerTotalSec((prev) => Math.max(15, prev + deltaSec));
  };

  const clearWeightDraftsFrom = (exIndex: number, startSetIdx: number) => {
    setWeightDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const k of Object.keys(next)) {
        if (k.startsWith(`${exIndex}-`)) {
          const sIdx = parseInt(k.split('-')[1], 10);
          if (sIdx >= startSetIdx) {
            delete next[k];
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  };

  const clearSetError = (key: string) => {
    setSetErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const updateSetWeightWithCascade = (exIndex: number, setIndex: number, newWeight: number) => {
    const cleanWeight = Math.min(MAX_WEIGHT_KG, Math.max(0, Number(newWeight.toFixed(2))));
    const nextExercises = session.exercises.map((ex, i) => {
      if (i !== exIndex) return ex;
      const nextSets = ex.sets.map((s, si) => {
        if (si === setIndex) {
          return { ...s, weightKg: cleanWeight };
        }
        // Auto-propagate weight to subsequent unvalidated sets of the same exercise
        if (si > setIndex && !s.completed) {
          return { ...s, weightKg: cleanWeight };
        }
        return s;
      });
      return { ...ex, sets: nextSets };
    });
    onUpdateSession({ ...session, exercises: nextExercises }, false);
  };

  const updateSet = (
    exIndex: number,
    setIndex: number,
    updater: (prev: ActiveSetState) => ActiveSetState,
    syncNow = false
  ) => {
    const nextExercises = session.exercises.map((ex, i) => {
      if (i !== exIndex) return ex;
      const nextSets = ex.sets.map((s, si) => (si === setIndex ? updater(s) : s));
      return { ...ex, sets: nextSets };
    });
    onUpdateSession({ ...session, exercises: nextExercises }, syncNow);
  };

  const parseMaxTargetRep = (targetReps: string): number | null => {
    // e.g. "8-10" -> 10, "6-8" -> 8, "12-15" -> 15, "8-10/jambe" -> 10
    const m = targetReps.match(/(\d+)\s*-\s*(\d+)/);
    if (m) return parseInt(m[2], 10);
    const single = targetReps.match(/^(\d+)$/);
    if (single) return parseInt(single[1], 10);
    return null;
  };

  const handleAddBonusSet = () => {
    if (!currentEx) return;
    const lastSet = currentEx.sets[currentEx.sets.length - 1];
    const newSetNumber = currentEx.sets.length + 1;
    const bonusSet: ActiveSetState = {
      setNumber: newSetNumber,
      weightKg: lastSet ? lastSet.weightKg : 20,
      reps: lastSet ? lastSet.reps : 10,
      targetReps: currentEx.targetReps,
      rir: currentEx.rir,
      feeling: 'Difficile',
      completed: false,
      notes: '',
    };
    const nextExercises = session.exercises.map((ex, i) =>
      i === activeExIdx ? { ...ex, sets: [...ex.sets, bonusSet] } : ex
    );
    onUpdateSession({ ...session, exercises: nextExercises }, false);
  };

  const handleToggleCompleteSet = (
    exIndex: number,
    setIndex: number,
    confirmedExtreme = false
  ) => {
    unlockAudioContext();
    const ex = session.exercises[exIndex];
    const targetSet = ex.sets[setIndex];
    const willComplete = !targetSet.completed;
    const setKey = `${exIndex}-${setIndex}`;

    if (willComplete && !ex.isCardio) {
      const isTimed = isDurationExercise(ex.exerciseName, ex.targetReps);
      const w = targetSet.weightKg || 0;
      const r = targetSet.reps || 0;

      if (isTimed) {
        if (r < MIN_DURATION_SEC || r > MAX_DURATION_SEC) {
          setSetErrors((prev) => ({
            ...prev,
            [setKey]: `Saisis une durée entre ${MIN_DURATION_SEC} et ${MAX_DURATION_SEC} secondes.`,
          }));
          return;
        }
        if (w < 0 || w > MAX_WEIGHT_KG) {
          setSetErrors((prev) => ({
            ...prev,
            [setKey]: `Le lest doit être compris entre 0 et ${MAX_WEIGHT_KG} kg.`,
          }));
          return;
        }
      } else {
        if (r < 1) {
          setSetErrors((prev) => ({
            ...prev,
            [setKey]: 'Saisis au moins 1 répétition pour valider cette série.',
          }));
          return;
        }
        if (r > MAX_REPS || w < 0 || w > MAX_WEIGHT_KG) {
          setSetErrors((prev) => ({
            ...prev,
            [setKey]: `Valeurs autorisées : 0–${MAX_WEIGHT_KG} kg et 1–${MAX_REPS} reps.`,
          }));
          return;
        }
      }

      if (!confirmedExtreme && (w > EXTREME_WEIGHT_KG || (!isTimed && r > EXTREME_REPS))) {
        clearSetError(setKey);
        setExtremeConfirmKey(setKey);
        return;
      }
    }

    clearSetError(setKey);
    if (extremeConfirmKey === setKey) {
      setExtremeConfirmKey(null);
    }

    const updatedSets = ex.sets.map((s, si) =>
      si === setIndex
        ? {
            ...s,
            feeling: s.feeling || ('Modéré' as Feeling),
            completed: willComplete,
          }
        : s
    );

    const allCompletedNow = updatedSets.every((s) => s.completed);
    const maxTargetRep = parseMaxTargetRep(ex.targetReps);
    const autoValidatePalier = shouldAutoValidatePalier(
      updatedSets,
      maxTargetRep,
      ex.rir
    );

    const nextLevelValidated = autoValidatePalier ? true : ex.levelValidated;

    const nextExercises = session.exercises.map((item, i) =>
      i === exIndex
        ? {
            ...item,
            levelValidated: nextLevelValidated,
            sets: updatedSets,
          }
        : item
    );

    onUpdateSession(
      { ...session, exercises: nextExercises },
      session.isPreCreatedInSheet
    );

    if (!willComplete) return;

    // Micro celebration if all sets of exercise are done
    const allOtherCompleted = allCompletedNow;
    if (autoValidatePalier && !ex.levelValidated) {
      try {
        confetti({
          particleCount: 85,
          spread: 75,
          origin: { y: 0.7 },
          colors: ['#10b981', '#34d399', '#fbbf24'],
        });
      } catch {
        // Ignore
      }
    }

    // Superset automatic rotation logic (e.g. 5A -> 5B -> 5A or 6A -> 6B -> 6C)
    if (ex.supersetGroup && supersetPartnerIndices.length > 1) {
      const posInGroup = supersetPartnerIndices.indexOf(exIndex);
      const nextPartnerIdx =
        supersetPartnerIndices[(posInGroup + 1) % supersetPartnerIndices.length];
      const nextPartnerEx = session.exercises[nextPartnerIdx];
      // Find if partner still has uncompleted set at same setIndex or any uncompleted set
      const partnerHasPending = nextPartnerEx.sets.some((s, si) =>
        si === setIndex ? !s.completed : !s.completed
      );

      if (partnerHasPending && nextPartnerIdx !== exIndex) {
        startRestTimer(
          ex.restSeconds || 45,
          `Enchaînement Superset → ${nextPartnerEx.codePrefix}. ${nextPartnerEx.exerciseName}`
        );
        window.setTimeout(() => {
          setActiveExIdx(nextPartnerIdx);
          setShowWarmups(false);
        }, 350);
        return;
      }
    }

    if (allOtherCompleted) {
      try {
        confetti({ particleCount: 40, spread: 60, origin: { y: 0.75 } });
      } catch {
        // Ignore
      }
      if (exIndex < session.exercises.length - 1) {
        const nextEx = session.exercises[exIndex + 1];
        startRestTimer(
          ex.restSeconds || 90,
          `Exercice terminé ! Prochain : ${nextEx.exerciseName}`
        );
      }
    } else {
      startRestTimer(
        ex.restSeconds || 90,
        `Repos avant Série ${setIndex + 2} (${ex.restLabel})`
      );
    }
  };

  const handleSwapExerciseName = (newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    const nextExercises = session.exercises.map((ex, i) =>
      i === activeExIdx ? { ...ex, exerciseName: clean } : ex
    );
    onUpdateSession({ ...session, exercises: nextExercises }, false);
    setShowSwapPicker(false);
    setCustomSwapName('');
  };

  const handleAddCustomExercise = (presetName?: string) => {
    const clean = (presetName ?? newExName).trim();
    if (!clean) return;
    const parsedSets = parseInt(newExSetsRaw, 10);
    const setsCount = Number.isFinite(parsedSets) ? Math.max(1, Math.min(10, parsedSets)) : 3;
    const isCardio =
      clean.toLowerCase().includes('cardio') ||
      (!presetName && newExTargetReps.toLowerCase().includes('min'));
    const isTimed =
      !isCardio && isDurationExercise(clean, presetName ? undefined : newExTargetReps);
    const targetReps = isCardio
      ? presetName
        ? '20-25 min'
        : newExTargetReps.trim() || '20-25 min'
      : isTimed
      ? !presetName && newExTargetReps.trim() && newExTargetReps.trim() !== '10-12'
        ? newExTargetReps.trim()
        : '45-60s'
      : newExTargetReps.trim() || '10-12';
    const defaultTimedSec = parseDurationSecondsTarget(targetReps);

    const sets: ActiveSetState[] = Array.from({ length: isCardio ? 1 : setsCount }, (_, idx) => ({
      setNumber: idx + 1,
      weightKg: isCardio || isTimed ? 0 : 20,
      reps: isCardio
        ? 1
        : isTimed
        ? defaultTimedSec
        : parseInt(targetReps.split('-')[0], 10) || 10,
      targetReps,
      rir: isCardio || isTimed ? '-' : '1-2',
      feeling: 'Modéré',
      completed: false,
      notes: '',
    }));

    const newExercise: ActiveExerciseState = {
      exerciseName: clean,
      codePrefix: `+${session.exercises.length + 1}`,
      supersetGroup: null,
      targetReps,
      rir: isCardio || isTimed ? '-' : '1-2',
      restSeconds: isTimed ? 60 : 90,
      restLabel: isTimed ? "1'00" : "1'30",
      instructions: 'Exercice hors-programme ajouté à la séance',
      isCardio,
      levelValidated: false,
      exerciseNotes: '',
      sets,
    };

    const nextExercises = [...session.exercises, newExercise];
    onUpdateSession({ ...session, exercises: nextExercises }, false);
    setActiveExIdx(nextExercises.length - 1);
    setShowAddExerciseModal(false);
    setNewExName('');
    setNewExSetsRaw('3');
    setNewExTargetReps('10-12');
  };

  const handleApplyRepriseDeload = () => {
    const origMap: Record<string, number> = {};
    const nextExercises = session.exercises.map((ex, exIdx) => {
      const timed = isDurationExercise(ex.exerciseName, ex.targetReps);
      if (ex.isCardio || timed) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s, sIdx) => {
          if (s.completed || !s.weightKg || s.weightKg <= 0) return s;
          origMap[`${exIdx}_${sIdx}`] = s.weightKg;
          return {
            ...s,
            weightKg: roundDeloadWeight(s.weightKg, 0.1),
          };
        }),
      };
    });
    if (Object.keys(origMap).length === 0) {
      setRepriseDismissed(true);
      return;
    }
    setRepriseOriginalWeights(origMap);
    setWeightDrafts({});
    onUpdateSession({ ...session, exercises: nextExercises }, false);
  };

  const handleRevertRepriseDeload = () => {
    if (!repriseOriginalWeights) return;
    const nextExercises = session.exercises.map((ex, exIdx) => ({
      ...ex,
      sets: ex.sets.map((s, sIdx) => {
        const key = `${exIdx}_${sIdx}`;
        if (s.completed || !(key in repriseOriginalWeights)) return s;
        return { ...s, weightKg: repriseOriginalWeights[key] };
      }),
    }));
    setRepriseOriginalWeights(null);
    setWeightDrafts({});
    onUpdateSession({ ...session, exercises: nextExercises }, false);
  };

  const handleTogglePalier = () => {
    if (!currentEx) return;
    const willValidate = !currentEx.levelValidated;
    if (willValidate) {
      try {
        confetti({
          particleCount: 75,
          spread: 70,
          origin: { y: 0.7 },
          colors: ['#10b981', '#34d399', '#fbbf24'],
        });
      } catch {
        // Ignore
      }
    }
    const nextExercises = session.exercises.map((ex, i) =>
      i === activeExIdx ? { ...ex, levelValidated: willValidate } : ex
    );
    onUpdateSession({ ...session, exercises: nextExercises }, true);
  };

  const handleExerciseNotesChange = (notes: string, syncNow = false) => {
    const nextExercises = session.exercises.map((ex, i) => {
      if (i !== activeExIdx) return ex;
      const nextSets = ex.sets.map((s, si) => (si === 0 ? { ...s, notes } : s));
      return { ...ex, exerciseNotes: notes, sets: nextSets };
    });
    onUpdateSession({ ...session, exercises: nextExercises }, syncNow);
  };

  const openFinishConfirm = () => {
    let defaultDuration: number | null = null;
    if (session.isEditingHistory) {
      defaultDuration = session.manualDurationMinutes ?? session.originalDurationMinutes ?? null;
    } else {
      const liveElapsed = Math.max(
        1,
        Math.round((Date.now() - (session.startedAt || Date.now())) / 60000)
      );
      defaultDuration = session.originalDurationMinutes
        ? Math.max(session.originalDurationMinutes, liveElapsed)
        : liveElapsed;
    }
    setFinishDurationInput(
      defaultDuration !== null && defaultDuration > 0 ? String(Math.round(defaultDuration)) : ''
    );
    setShowFinishConfirm(true);
  };

  const applyCardioPreset = () => {
    if (!currentEx) return;
    const isCourse = currentEx.exerciseName.toLowerCase().includes('course');
    const summary = isCourse
      ? `${cardioDuration} min course rythmée à ${cardioSpeed} km/h`
      : `Effectué ${cardioDuration} min à ${cardioSpeed} km/h à ${cardioIncline}% pente`;

    const nextExercises = session.exercises.map((ex, i) => {
      if (i !== activeExIdx) return ex;
      const nextSets = ex.sets.map((s, si) =>
        si === 0
          ? {
              ...s,
              notes: summary,
              feeling: s.feeling || 'Modéré',
              completed: true,
            }
          : s
      );
      return { ...ex, exerciseNotes: summary, sets: nextSets };
    });
    onUpdateSession({ ...session, exercises: nextExercises }, true);
    try {
      confetti({ particleCount: 60, spread: 65, origin: { y: 0.7 } });
    } catch {
      // Ignore
    }
  };

  return (
    <div className="workout-screen">
      {/* Top sticky header */}
      <header className="workout-header">
        <div className="workout-header-top">
          <button
            type="button"
            className="icon-ghost-btn"
            onClick={onExitWithoutFinishing}
            aria-label="Retour à l'accueil"
          >
            <ArrowLeft size={20} />
          </button>

          <div className="workout-title-block">
            <div className="workout-session-pill">
              <span>{formatDateFr(session.date)}</span>
              {session.isPreCreatedInSheet && (
                <span className="sheet-linked-tag">Lignes Sheet liées</span>
              )}
            </div>
            <h1>{session.sessionName}</h1>
          </div>

          <button
            type="button"
            className={`sync-pill-btn ${!isOnline ? 'offline' : ''}`}
            onClick={() => {
              if (isCloudMode && isOnline) {
                onUpdateSession(session, true);
              }
            }}
            disabled={isSyncing || !isCloudMode || !isOnline}
            title={
              !isOnline
                ? 'Appareil hors-ligne — sauvegarde locale active'
                : isCloudMode
                ? 'Synchroniser maintenant avec Google Sheets'
                : 'Mode Local : sauvegarde automatique sur cet appareil'
            }
          >
            <CloudUpload size={16} className={isSyncing ? 'spin' : ''} />
            <span>
              {!isOnline
                ? 'Hors-ligne'
                : !isCloudMode
                ? 'Mode Local'
                : isSyncing
                ? 'Synchro...'
                : syncStatusText}
            </span>
          </button>
        </div>

        {/* Utility & Progress Strip: Wake Lock + Sound + Live Tonnage */}
        <div className="workout-utility-pills">
          {wakeLockSupported && (
            <button
              type="button"
              className={`utility-pill ${wakeLockEnabled ? 'active' : ''}`}
              aria-pressed={wakeLockEnabled}
              onClick={() => setWakeLockEnabled((prev) => !prev)}
            >
              {wakeLockEnabled ? <Sun size={13} /> : <Moon size={13} />}
              <span>
                {wakeLockEnabled
                  ? wakeLockActive
                    ? 'Écran allumé'
                    : 'Écran actif'
                  : 'Veille auto'}
              </span>
            </button>
          )}
          <button
            type="button"
            className={`utility-pill ${soundEnabled ? 'active' : ''}`}
            aria-pressed={soundEnabled}
            onClick={handleToggleSound}
          >
            {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
            <span>{soundEnabled ? 'Bip chrono ON' : 'Son coupé'}</span>
          </button>
        </div>

        <div className="workout-metrics-strip">
          <div className="metric-box">
            <span className="metric-label">Séries</span>
            <span className="metric-val">
              {stats.completedSets}/{stats.totalSets} ({stats.progressPct}%)
            </span>
          </div>
          <div className="metric-box metric-box-eta">
            <span className="metric-sub-eta">
              {remainingMinutes === 0
                ? '✨ Terminée'
                : `⏱️ ~${formatWorkoutDuration(remainingMinutes)} rest.`}
            </span>
          </div>
          <div className="metric-box highlight" title="Tonnage total">
            <Flame size={14} />
            <span className="metric-val">{stats.totalTonnage.toLocaleString('fr-FR')} kg</span>
          </div>
        </div>
        <div className="workout-progress-track">
          <div className="workout-progress-fill" style={{ width: `${stats.progressPct}%` }} />
        </div>

        {/* Horizontal Exercise Pills */}
        <nav className="exercise-rail" aria-label="Exercices de la séance">
          {session.exercises.map((ex, idx) => {
            const doneCount = ex.sets.filter((s) => s.completed).length;
            const isAllDone = doneCount === ex.sets.length;
            const isActive = idx === activeExIdx;
            const isSuperset = Boolean(ex.supersetGroup);

            return (
              <button
                key={`${ex.exerciseName}_${idx}`}
                type="button"
                className={`ex-rail-pill ${isActive ? 'active' : ''} ${
                  isAllDone ? 'done' : ''
                } ${isSuperset ? 'superset' : ''}`}
                onClick={() => {
                  setActiveExIdx(idx);
                  setShowWarmups(false);
                }}
              >
                <span className="ex-rail-code">{ex.codePrefix}</span>
                <span className="ex-rail-name">
                  {ex.exerciseName.split('(')[0].trim()}
                </span>
                <span className="ex-rail-count">
                  {isAllDone ? <Check size={13} /> : `${doneCount}/${ex.sets.length}`}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className="ex-rail-pill"
            style={{
              borderColor: 'rgba(6, 182, 212, 0.45)',
              color: '#67e8f9',
              fontWeight: 700,
            }}
            onClick={() => setShowAddExerciseModal(true)}
          >
            <Plus size={14} />
            <span>Ajouter un exo</span>
          </button>
        </nav>
      </header>

      {/* Main Exercise Card */}
      <main className="workout-main">
        {!session.isEditingHistory &&
          daysSinceLastWorkout !== null &&
          daysSinceLastWorkout !== undefined &&
          daysSinceLastWorkout > 14 &&
          !repriseDismissed &&
          session.exercises.length > 0 && (
            <section className="reprise-banner" role="region" aria-label="Reprise après pause">
              <div className="reprise-banner-text">
                <strong>⏸️ Reprise après {daysSinceLastWorkout} jours de pause</strong>
                <span>
                  {repriseOriginalWeights !== null
                    ? 'Charges allégées de ~10 % (arrondies à 2,5 kg) pour cette séance.'
                    : 'Optionnel : alléger tes charges de ~10 % pour repartir progressivement.'}
                </span>
              </div>
              <div className="reprise-banner-actions">
                {repriseOriginalWeights === null ? (
                  <button
                    type="button"
                    className="reprise-action-btn"
                    onClick={handleApplyRepriseDeload}
                  >
                    Alléger les charges (−10 %)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="reprise-action-btn revert"
                    onClick={handleRevertRepriseDeload}
                  >
                    Rétablir les charges
                  </button>
                )}
                <button
                  type="button"
                  className="reprise-dismiss-btn"
                  onClick={() => setRepriseDismissed(true)}
                >
                  {repriseOriginalWeights !== null ? 'OK' : 'Ignorer'}
                </button>
              </div>
            </section>
          )}
        {!currentEx ? (
          <section className="exercise-hero-card" style={{ textAlign: 'center', padding: '1.4rem 1rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.4rem' }}>⚡</div>
            <h2 style={{ margin: '0 0 0.35rem' }}>Séance libre prête !</h2>
            <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Construis ta séance au fur et à mesure en ajoutant tes exercices ci-dessous.
            </p>
            <div className="field-group" style={{ textAlign: 'left', marginBottom: '0.9rem' }}>
              <label htmlFor="free-session-name-input">Nom de la séance dans ton journal</label>
              <input
                id="free-session-name-input"
                type="text"
                value={session.sessionName}
                onChange={(e) =>
                  onUpdateSession(
                    { ...session, sessionName: e.target.value, fullTitle: e.target.value },
                    false
                  )
                }
              />
            </div>
            <button
              type="button"
              className="primary-validate-btn"
              style={{ marginTop: 0 }}
              onClick={() => setShowAddExerciseModal(true)}
            >
              <Plus size={18} />
              <span>Ajouter mon premier exercice</span>
            </button>
          </section>
        ) : (
          <>
            {currentEx.supersetGroup && supersetPartnerIndices.length > 1 && (
              <div className="superset-banner">
                <div className="superset-banner-left">
                  <Repeat size={16} />
                  <span>
                    <strong>SUPERSET {currentEx.supersetGroup}</strong> — Alternance automatique
                  </span>
                </div>
                <div className="superset-switch-btns">
                  {supersetPartnerIndices.map((pIdx) => {
                    const partner = session.exercises[pIdx];
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        className={`superset-mini-tab ${pIdx === activeExIdx ? 'active' : ''}`}
                        onClick={() => {
                          setActiveExIdx(pIdx);
                          setShowWarmups(false);
                        }}
                      >
                        {partner.codePrefix}. {partner.exerciseName.split(' ')[0]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <section className="exercise-hero-card">
              <div className="exercise-hero-top">
                <div>
                  <span className="exercise-step-badge">
                    Exercice {activeExIdx + 1} sur {session.exercises.length}
                  </span>
                  <h2>{currentEx.exerciseName}</h2>
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {!currentEx.isCardio && (currentEx.sets[0]?.weightKg || 0) >= 20 && (
                    <button
                      type="button"
                      className={`manual-timer-trigger ${showWarmups ? 'warmup-active' : ''}`}
                      onClick={() => setShowWarmups((prev) => !prev)}
                      aria-expanded={showWarmups}
                      title="Calculer tes séries d'échauffement progressives"
                    >
                      <Flame size={15} color="#fb923c" />
                      <span>Échauff.</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="manual-timer-trigger"
                    onClick={() => setShowSwapPicker((prev) => !prev)}
                    title="Changer d'exercice si la machine est prise"
                  >
                    <Repeat size={15} />
                    <span>Variante</span>
                  </button>
                  <button
                    type="button"
                    className="manual-timer-trigger"
                    onClick={() =>
                      startRestTimer(
                        currentEx.restSeconds || 90,
                        `Repos manuel (${currentEx.restLabel})`
                      )
                    }
                  >
                    <Timer size={16} />
                    <span>{currentEx.restLabel}</span>
                  </button>
                </div>
              </div>

              {showWarmups && !currentEx.isCardio && (
                <div className="warmup-box">
                  <div className="warmup-box-header">
                    <span>
                      🔥 <strong>Gammes d&apos;échauffement</strong> (sur base de{' '}
                      {currentEx.sets[0]?.weightKg || 0} kg — non envoyées au Sheet)
                    </span>
                  </div>
                  <div className="warmup-sets-list">
                    {buildWarmupSets(currentEx.exerciseName, currentEx.sets[0]?.weightKg || 0).map(
                      (wu, wIdx) => {
                        const wuKey = `${activeExIdx}_${wIdx}`;
                        const isDone = Boolean(completedWarmups[wuKey]);
                        return (
                          <button
                            key={wIdx}
                            type="button"
                            className={`warmup-set-row ${isDone ? 'done' : ''}`}
                            onClick={() => {
                              unlockAudioContext();
                              const nextVal = !isDone;
                              setCompletedWarmups((prev) => ({ ...prev, [wuKey]: nextVal }));
                              if (nextVal) {
                                startRestTimer(45, 'Repos échauffement (45s)');
                              }
                            }}
                          >
                            <span className="warmup-pct">{wu.label}</span>
                            <span className="warmup-main">
                              <strong>{wu.weightKg} kg</strong> × {wu.reps} reps
                            </span>
                            {wu.breakdown && <span className="warmup-hint">{wu.breakdown}</span>}
                            <span className="warmup-check">{isDone ? <Check size={14} /> : '✓'}</span>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

          {showSwapPicker && (
            <div className="swap-picker-box">
              <div className="swap-picker-title">
                Machine occupée ? Remplacer par une variante :
              </div>
              <div className="swap-picker-chips">
                {getAlternativesForExercise(currentEx.exerciseName)
                  .filter((alt) => alt !== currentEx.exerciseName)
                  .map((alt) => (
                    <button
                      key={alt}
                      type="button"
                      className="swap-chip-btn"
                      onClick={() => handleSwapExerciseName(alt)}
                    >
                      🔄 {alt}
                    </button>
                  ))}
              </div>
              <div className="swap-custom-row">
                <input
                  type="text"
                  placeholder="Ou tape un autre exercice..."
                  value={customSwapName}
                  onChange={(e) => setCustomSwapName(e.target.value)}
                />
                <button
                  type="button"
                  className="primary-btn-sm"
                  onClick={() => handleSwapExerciseName(customSwapName)}
                >
                  OK
                </button>
              </div>
            </div>
          )}

          <div className="exercise-targets-row">
            <div className="target-chip">
              <span className="target-chip-label">Objectif</span>
              <strong>
                {currentEx.sets.length} × {currentEx.targetReps}
              </strong>
            </div>
            <div className="target-chip">
              <span className="target-chip-label">RIR Cible</span>
              <strong>{currentEx.rir || '-'}</strong>
            </div>
            <div className="target-chip">
              <span className="target-chip-label">Repos</span>
              <strong>{currentEx.restLabel}</strong>
            </div>
          </div>

          {currentEx.instructions && (
            <div className="exercise-instructions">
              <Info size={15} />
              <span>{currentEx.instructions}</span>
            </div>
          )}

          {/* Previous session memory, autoregulation (#1) & plateau signal (#5) */}
          {currentEx.lastSessionSummary && (
            <div className="last-perf-banner">
              <div className="last-perf-header">
                <span className="last-perf-title">
                  <History size={14} /> Dernière séance ({formatDateFr(currentEx.lastSessionSummary.date)})
                </span>
                {currentEx.lastSessionSummary.autoregulation ? (
                  <span
                    className={`overload-badge ${
                      currentEx.lastSessionSummary.autoregulation.action === 'consolidate'
                        ? 'consolidate'
                        : ''
                    }`}
                  >
                    <Sparkles size={13} />{' '}
                    {currentEx.lastSessionSummary.autoregulation.action === 'increase'
                      ? `+${formatWeightFr(currentEx.lastSessionSummary.autoregulation.deltaKg)} kg suggéré`
                      : 'Consolider la charge'}
                  </span>
                ) : (
                  currentEx.lastSessionSummary.levelWasValidated && (
                    <span className="overload-badge">
                      <Sparkles size={13} /> Palier validé : +2,5 kg suggéré !
                    </span>
                  )
                )}
              </div>
              <div className="last-perf-sets">{currentEx.lastSessionSummary.setsText}</div>
              {currentEx.lastSessionSummary.autoregulation?.reason && (
                <div className="autoreg-reason">
                  {currentEx.lastSessionSummary.autoregulation.action === 'increase' ? '📈 ' : '🛡️ '}
                  {currentEx.lastSessionSummary.autoregulation.reason}
                </div>
              )}
              {(currentEx.lastSessionSummary.plateauSessionsCount || 0) >= 3 &&
                currentEx.lastSessionSummary.autoregulation?.action !== 'increase' && (
                  <button
                    type="button"
                    className="plateau-chip-btn"
                    onClick={() => setShowSwapPicker(true)}
                  >
                    💡 Plateau détecté ({currentEx.lastSessionSummary.plateauSessionsCount} séances) — essayer une variante ?
                  </button>
                )}
              {currentEx.lastSessionSummary.lastNotes && (
                <div className="last-perf-note">
                  💡 Note précédente : « {currentEx.lastSessionSummary.lastNotes} »
                </div>
              )}
            </div>
          )}
        </section>

        {/* Cardio Dedicated Finisher UI OR Strength Sets List */}
        {currentEx.isCardio ? (
          <section className="cardio-card">
            <h3>🏃 Finisher Cardio Tapis</h3>
            <p className="cardio-sub">
              Cible du programme : <strong>{currentEx.targetReps}</strong>{' '}
              {currentEx.instructions ? `(${currentEx.instructions})` : ''}
            </p>

            <div className="cardio-grid">
              <div className="field-group">
                <label htmlFor="cardio-duration">Durée (min)</label>
                <input
                  id="cardio-duration"
                  name="cardioDuration"
                  type="text"
                  inputMode="decimal"
                  value={cardioDuration}
                  onChange={(e) => setCardioDuration(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="cardio-speed">Vitesse (km/h)</label>
                <input
                  id="cardio-speed"
                  name="cardioSpeed"
                  type="text"
                  inputMode="decimal"
                  value={cardioSpeed}
                  onChange={(e) => setCardioSpeed(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="cardio-incline">Pente (%)</label>
                <input
                  id="cardio-incline"
                  name="cardioIncline"
                  type="text"
                  inputMode="decimal"
                  value={cardioIncline}
                  onChange={(e) => setCardioIncline(e.target.value)}
                />
              </div>
            </div>

            <fieldset className="feeling-fieldset">
              <legend>Ressenti Cardio</legend>
              <div className="feeling-radios">
                {FEELING_OPTIONS.map((opt) => {
                  const currentFeel = currentEx.sets[0]?.feeling || 'Modéré';
                  const radioId = `cardio-feel-${opt.value}`;
                  return (
                    <label
                      key={opt.value}
                      htmlFor={radioId}
                      className={`feeling-pill ${opt.colorClass} ${
                        currentFeel === opt.value ? 'selected' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        id={radioId}
                        name="cardio-feeling"
                        className="visually-hidden"
                        checked={currentFeel === opt.value}
                        onChange={() =>
                          updateSet(activeExIdx, 0, (s) => ({ ...s, feeling: opt.value }), true)
                        }
                      />
                      <span>{opt.emoji}</span>
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="field-group" style={{ marginTop: '0.75rem' }}>
              <label htmlFor="cardio-custom-note">
                {isCloudMode
                  ? 'Remarque enregistrée dans le Google Sheet (Col M)'
                  : 'Remarque enregistrée sur le cardio (optionnel)'}
              </label>
              <input
                id="cardio-custom-note"
                name="cardioCustomNote"
                type="text"
                value={currentEx.exerciseNotes}
                placeholder="Ex : 25 min à 5,3 km/h à 10 %"
                onChange={(e) => handleExerciseNotesChange(e.target.value)}
                onBlur={(e) => handleExerciseNotesChange(e.target.value, true)}
              />
            </div>

            <button
              type="button"
              className={`primary-validate-btn ${currentEx.sets[0]?.completed ? 'done' : ''}`}
              onClick={applyCardioPreset}
            >
              <CheckCircle2 size={20} />
              <span>
                {currentEx.sets[0]?.completed
                  ? 'Cardio validé dans la séance ! (Mettre à jour)'
                  : 'Valider le Finisher Cardio'}
              </span>
            </button>
          </section>
        ) : (
          <section className="sets-list">
            {currentEx.sets.map((s, setIdx) => {
              const isTimed = isDurationExercise(
                currentEx.exerciseName,
                s.targetReps || currentEx.targetReps
              );
              const setTonnage = Math.round((s.weightKg || 0) * (s.reps || 0) * 10) / 10;
              const setKey = `${activeExIdx}-${setIdx}`;
              const weightInputId = `weight-${activeExIdx}-${setIdx}`;
              const repsInputId = `reps-${activeExIdx}-${setIdx}`;
              const feelGroupName = `feeling-${activeExIdx}-${setIdx}`;
              const displayedWeight =
                weightDrafts[setKey] !== undefined
                  ? weightDrafts[setKey]
                  : formatWeightFr(s.weightKg);
              const displayedReps =
                repsDrafts[setKey] !== undefined ? repsDrafts[setKey] : String(s.reps ?? 0);
              const setError = setErrors[setKey];
              const isAskingExtreme = extremeConfirmKey === setKey;

              return (
                <div
                  key={s.setNumber}
                  className={`set-card ${s.completed ? 'set-card-completed' : ''}`}
                >
                  <div className="set-card-header">
                    <div className="set-badge-wrap">
                      <span className="set-number-badge">Série {s.setNumber}</span>
                      <span className="set-target-mini">
                        {isTimed
                          ? `Cible : ${s.targetReps}`
                          : `Cible : ${s.targetReps} reps · RIR ${s.rir}`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      {getWeightBreakdownHint(currentEx.exerciseName, s.weightKg) && (
                        <span className="dumbbell-hint-pill">
                          {getWeightBreakdownHint(currentEx.exerciseName, s.weightKg)}
                        </span>
                      )}
                      <span className="set-tonnage-pill">
                        {isTimed && (s.weightKg || 0) === 0
                          ? `Durée : ${s.reps} s`
                          : `Volume : ${formatTonnageFr(setTonnage)} kg`}
                      </span>
                    </div>
                  </div>

                  <div className="set-controls-grid">
                    {/* Weight Control */}
                    <div className="stepper-box weight-box">
                      <label htmlFor={weightInputId} className="stepper-label weight-label">
                        <span className="stepper-label-main">
                          <Dumbbell size={13} className="stepper-label-icon" />{' '}
                          {isTimed ? 'Lest (PDC)' : 'Charge'}
                        </span>
                        <span className="stepper-unit-badge weight-badge">kg</span>
                      </label>
                      <div className="stepper-row">
                        <button
                          type="button"
                          className="step-btn weight-step-btn"
                          onClick={() => {
                            clearWeightDraftsFrom(activeExIdx, setIdx);
                            clearSetError(setKey);
                            setExtremeConfirmKey(null);
                            updateSetWeightWithCascade(
                              activeExIdx,
                              setIdx,
                              Math.max(0, s.weightKg - 2.5)
                            );
                          }}
                          aria-label="Diminuer la charge de 2,5 kg"
                        >
                          −2,5
                        </button>
                        <input
                          id={weightInputId}
                          name={weightInputId}
                          type="text"
                          inputMode="decimal"
                          className="stepper-input weight-input"
                          value={displayedWeight}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9.,]/g, '');
                            setWeightDrafts((prev) => ({ ...prev, [setKey]: cleaned }));
                            setExtremeConfirmKey(null);
                            if (cleaned === '') {
                              clearSetError(setKey);
                              updateSetWeightWithCascade(activeExIdx, setIdx, 0);
                              return;
                            }
                            const num = parseFrenchDecimal(cleaned);
                            if (num === null) return;
                            if (num > MAX_WEIGHT_KG) {
                              setWeightDrafts((prev) => ({
                                ...prev,
                                [setKey]: formatWeightFr(MAX_WEIGHT_KG),
                              }));
                              setSetErrors((prev) => ({
                                ...prev,
                                [setKey]: `Charge plafonnée à ${MAX_WEIGHT_KG} kg max.`,
                              }));
                              updateSetWeightWithCascade(activeExIdx, setIdx, MAX_WEIGHT_KG);
                            } else {
                              clearSetError(setKey);
                              updateSetWeightWithCascade(activeExIdx, setIdx, num);
                            }
                          }}
                          onBlur={() => {
                            setWeightDrafts((prev) => {
                              if (!(setKey in prev)) return prev;
                              const next = { ...prev };
                              delete next[setKey];
                              return next;
                            });
                          }}
                        />
                        <button
                          type="button"
                          className="step-btn weight-step-btn"
                          onClick={() => {
                            clearWeightDraftsFrom(activeExIdx, setIdx);
                            clearSetError(setKey);
                            setExtremeConfirmKey(null);
                            updateSetWeightWithCascade(
                              activeExIdx,
                              setIdx,
                              Math.min(MAX_WEIGHT_KG, s.weightKg + 2.5)
                            );
                          }}
                          aria-label="Augmenter la charge de 2,5 kg"
                        >
                          +2,5
                        </button>
                      </div>
                    </div>

                    {/* Reps or Duration Control */}
                    <div className="stepper-box reps-box">
                      <label htmlFor={repsInputId} className="stepper-label reps-label">
                        <span className="stepper-label-main">
                          <Repeat size={13} className="stepper-label-icon" />{' '}
                          {isTimed ? 'Durée' : 'Répétitions'}
                        </span>
                        <span className="stepper-unit-badge reps-badge">
                          {isTimed ? 'sec' : 'reps'}
                        </span>
                      </label>
                      <div className="stepper-row">
                        <button
                          type="button"
                          className="step-btn reps-step-btn"
                          onClick={() => {
                            setRepsDrafts((prev) => {
                              if (!(setKey in prev)) return prev;
                              const next = { ...prev };
                              delete next[setKey];
                              return next;
                            });
                            clearSetError(setKey);
                            setExtremeConfirmKey(null);
                            const step = isTimed ? 5 : 1;
                            const minAllowed = isTimed ? MIN_DURATION_SEC : 1;
                            updateSet(activeExIdx, setIdx, (prev) => ({
                              ...prev,
                              reps:
                                prev.reps <= minAllowed
                                  ? minAllowed
                                  : Math.max(minAllowed, prev.reps - step),
                            }));
                          }}
                          aria-label={
                            isTimed ? 'Diminuer la durée de 5 secondes' : 'Diminuer les répétitions de 1'
                          }
                        >
                          {isTimed ? '−5s' : '−1'}
                        </button>
                        <input
                          id={repsInputId}
                          name={repsInputId}
                          type="text"
                          inputMode="numeric"
                          className="stepper-input reps-input"
                          value={displayedReps}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, '');
                            setRepsDrafts((prev) => ({ ...prev, [setKey]: digits }));
                            setExtremeConfirmKey(null);
                            if (digits === '') {
                              clearSetError(setKey);
                              updateSet(activeExIdx, setIdx, (prev) => ({ ...prev, reps: 0 }));
                              return;
                            }
                            const num = parseInt(digits, 10);
                            if (!Number.isFinite(num)) return;
                            const maxLimit = isTimed ? MAX_DURATION_SEC : MAX_REPS;
                            if (num > maxLimit) {
                              setRepsDrafts((prev) => ({ ...prev, [setKey]: String(maxLimit) }));
                              setSetErrors((prev) => ({
                                ...prev,
                                [setKey]: isTimed
                                  ? `Durée plafonnée à ${MAX_DURATION_SEC} s max.`
                                  : `Maximum ${MAX_REPS} répétitions.`,
                              }));
                              updateSet(activeExIdx, setIdx, (prev) => ({
                                ...prev,
                                reps: maxLimit,
                              }));
                            } else {
                              clearSetError(setKey);
                              updateSet(activeExIdx, setIdx, (prev) => ({ ...prev, reps: num }));
                            }
                          }}
                          onBlur={() => {
                            setRepsDrafts((prev) => {
                              if (!(setKey in prev)) return prev;
                              const next = { ...prev };
                              delete next[setKey];
                              return next;
                            });
                          }}
                        />
                        <button
                          type="button"
                          className="step-btn reps-step-btn"
                          onClick={() => {
                            setRepsDrafts((prev) => {
                              if (!(setKey in prev)) return prev;
                              const next = { ...prev };
                              delete next[setKey];
                              return next;
                            });
                            clearSetError(setKey);
                            setExtremeConfirmKey(null);
                            const step = isTimed ? 5 : 1;
                            const maxLimit = isTimed ? MAX_DURATION_SEC : MAX_REPS;
                            updateSet(activeExIdx, setIdx, (prev) => ({
                              ...prev,
                              reps: Math.min(maxLimit, prev.reps + step),
                            }));
                          }}
                          aria-label={
                            isTimed ? 'Augmenter la durée de 5 secondes' : 'Augmenter les répétitions de 1'
                          }
                        >
                          {isTimed ? '+5s' : '+1'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {setError && (
                    <div className="set-inline-error" role="alert">
                      ⚠️ {setError}
                    </div>
                  )}

                  {isAskingExtreme && (
                    <div className="set-extreme-confirm" role="alert">
                      <span>
                        ⚠️ Valeur élevée ({formatWeightFr(s.weightKg)} kg × {s.reps}). Confirmer ?
                      </span>
                      <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          className="confirm-extreme-btn"
                          onClick={() => handleToggleCompleteSet(activeExIdx, setIdx, true)}
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          className="cancel-del-btn"
                          onClick={() => setExtremeConfirmKey(null)}
                        >
                          Corriger
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Feeling selector + Validate Set button */}
                  <div className="set-bottom-row">
                    <fieldset className="feeling-fieldset compact">
                      <legend className="visually-hidden">Ressenti Série {s.setNumber}</legend>
                      <div className="feeling-radios">
                        {FEELING_OPTIONS.map((opt) => {
                          const radioId = `${feelGroupName}-${opt.value}`;
                          return (
                            <label
                              key={opt.value}
                              htmlFor={radioId}
                              className={`feeling-pill ${opt.colorClass} ${
                                s.feeling === opt.value ? 'selected' : ''
                              }`}
                            >
                              <input
                                type="radio"
                                id={radioId}
                                name={feelGroupName}
                                className="visually-hidden"
                                checked={s.feeling === opt.value}
                                onChange={() =>
                                  updateSet(
                                    activeExIdx,
                                    setIdx,
                                    (prev) => ({ ...prev, feeling: opt.value }),
                                    s.completed
                                  )
                                }
                              />
                              <span>{opt.emoji}</span>
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>

                    <button
                      type="button"
                      className={`validate-set-btn ${s.completed ? 'completed' : ''}`}
                      onClick={() => handleToggleCompleteSet(activeExIdx, setIdx)}
                    >
                      <Check size={18} />
                      <span>{s.completed ? 'Validée' : 'Valider'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="add-bonus-set-btn"
              onClick={handleAddBonusSet}
            >
              <Plus size={16} />
              <span>Ajouter une série bonus (Série {currentEx.sets.length + 1})</span>
            </button>
          </section>
        )}

        {/* Palier Validation & Notes Footer Card */}
        {!currentEx.isCardio && (
          <section className="exercise-footer-card">
            <div className="palier-row">
              <div>
                <div className="palier-title">
                  <Trophy size={16} /> Validation Palier
                </div>
                <div className="palier-desc">
                  Active si toutes les séries cibles sont validées pour augmenter la charge (+2,5 kg) à la prochaine séance
                </div>
              </div>
              <button
                type="button"
                className={`palier-toggle-btn ${currentEx.levelValidated ? 'active' : ''}`}
                onClick={handleTogglePalier}
                aria-pressed={currentEx.levelValidated}
              >
                {currentEx.levelValidated ? '🏆 Oui !' : 'Non'}
              </button>
            </div>

            <div className="field-group" style={{ marginTop: '0.85rem' }}>
              <label htmlFor={`ex-notes-${activeExIdx}`}>
                Remarques sur l&apos;exercice (ex : haltères 15 kg, réglage siège...)
              </label>
              <input
                id={`ex-notes-${activeExIdx}`}
                name={`exNotes_${activeExIdx}`}
                type="text"
                placeholder="Ajouter une remarque..."
                value={currentEx.exerciseNotes}
                onChange={(e) => handleExerciseNotesChange(e.target.value, false)}
                onBlur={(e) => handleExerciseNotesChange(e.target.value, true)}
              />
            </div>
          </section>
        )}

        {/* Prev / Next Exercise Navigation */}
        <div className="exercise-nav-footer">
          <button
            type="button"
            className="secondary-nav-btn"
            disabled={activeExIdx === 0}
            onClick={() => {
              setActiveExIdx((i) => Math.max(0, i - 1));
              setShowWarmups(false);
            }}
          >
            <ChevronLeft size={18} /> Précédent
          </button>

          {activeExIdx < session.exercises.length - 1 && (
            <button
              type="button"
              className="primary-nav-btn"
              onClick={() => {
                setActiveExIdx((i) => Math.min(session.exercises.length - 1, i + 1));
                setShowWarmups(false);
              }}
            >
              Exercice suivant <ChevronRight size={18} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="finish-workout-btn"
          style={{
            width: '100%',
            marginTop: '0.25rem',
          }}
          disabled={stats.completedSets === 0}
          onClick={openFinishConfirm}
        >
          <Dumbbell size={18} />{' '}
          {stats.completedSets === 0
            ? 'Valide au moins 1 série pour enregistrer'
            : session.isEditingHistory
            ? `Enregistrer les modifications (${pluralize(stats.completedSets, 'série')})`
            : isCloudMode
            ? `Terminer & Synchroniser (${pluralize(stats.completedSets, 'série')})`
            : `Terminer la séance (${pluralize(stats.completedSets, 'série')})`}
        </button>
          </>
        )}
      </main>

      {/* Finish Workout Confirmation Modal */}
      {showFinishConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="finish-confirm-title"
          onClick={() => setShowFinishConfirm(false)}
        >
          <div className="modal-sheet confirm-dialog-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="finish-confirm-title">
                {session.isEditingHistory
                  ? '✏️ Enregistrer les modifications ?'
                  : '🏁 Clôturer la séance ?'}
              </h2>
              <button
                type="button"
                className="icon-ghost-btn"
                onClick={() => setShowFinishConfirm(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div className="confirm-summary-rows">
              <div className="confirm-summary-row">
                <span>Séries validées</span>
                <strong>
                  {stats.completedSets} / {stats.totalSets}
                </strong>
              </div>
              <div className="confirm-summary-row">
                <span>Volume total</span>
                <strong>{formatTonnageFr(stats.totalTonnage)} kg</strong>
              </div>
              <div className="confirm-summary-row">
                <label htmlFor="confirm-duration-input">Durée d&apos;effort (min)</label>
                <div className="confirm-duration-wrap">
                  <input
                    id="confirm-duration-input"
                    type="number"
                    min={1}
                    max={360}
                    inputMode="numeric"
                    placeholder="Ex : 75"
                    className="confirm-duration-input"
                    value={finishDurationInput}
                    onChange={(e) => setFinishDurationInput(e.target.value)}
                  />
                  {(() => {
                    const parsed = parseInt(finishDurationInput, 10);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      return (
                        <span className="confirm-duration-formatted">
                          {formatWorkoutDuration(Math.min(360, parsed))}
                        </span>
                      );
                    }
                    return null;
                  })()}
                </div>
              </div>
              {session.isEditingHistory && session.originalDurationMinutes && (
                <div className="confirm-duration-note">
                  Durée d&apos;origine conservée : {formatWorkoutDuration(session.originalDurationMinutes)} (modifiable)
                </div>
              )}
              <div className="confirm-summary-row">
                <span>Destination</span>
                <strong>
                  {isCloudMode
                    ? isOnline
                      ? 'Google Sheet (+ cache local)'
                      : 'Cache local (envoi au retour réseau)'
                    : 'Mémoire locale de cet appareil'}
                </strong>
              </div>
            </div>

            {stats.completedSets < stats.totalSets && (
              <div className="local-backup-warn" style={{ marginTop: '0.75rem' }}>
                ⚠️ {pluralize(stats.totalSets - stats.completedSets, 'série non validée', 'séries non validées')} ne
                seront pas enregistrées.
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.55rem', marginTop: '1rem' }}>
              <button
                type="button"
                className="secondary-btn"
                style={{ flex: 1, justifyContent: 'center', minHeight: '48px' }}
                onClick={() => setShowFinishConfirm(false)}
              >
                Continuer la séance
              </button>
              <button
                type="button"
                className="primary-validate-btn"
                style={{ flex: 1, marginTop: 0 }}
                onClick={() => {
                  const trimmed = finishDurationInput.trim();
                  const parsed = parseInt(trimmed, 10);
                  let resolvedDuration: number | null | undefined;
                  if (trimmed !== '' && Number.isFinite(parsed) && parsed > 0) {
                    resolvedDuration = Math.min(360, Math.max(1, parsed));
                  } else if (session.isEditingHistory) {
                    resolvedDuration = session.originalDurationMinutes ?? null;
                  } else {
                    resolvedDuration = undefined;
                  }
                  setShowFinishConfirm(false);
                  try {
                    confetti({ particleCount: 120, spread: 90, origin: { y: 0.6 } });
                  } catch {
                    // Ignore
                  }
                  onFinishWorkout(resolvedDuration);
                }}
              >
                <CheckCircle2 size={18} />
                <span>Confirmer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Auto Rest Timer */}
      <RestTimer
        endTimeMs={timerEndMs}
        totalDurationSec={timerTotalSec}
        nextHint={timerHint}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onAdjustSeconds={adjustRestTimer}
        onDismiss={() => setTimerEndMs(null)}
      />

      {/* Add Custom Exercise Modal */}
      {showAddExerciseModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAddExerciseModal(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>➕ Ajouter un exercice hors-programme</h2>
              <button
                type="button"
                className="icon-ghost-btn"
                onClick={() => setShowAddExerciseModal(false)}
              >
                ✕
              </button>
            </div>

            <div className="swap-picker-title" style={{ marginBottom: '0.45rem' }}>
              Ajout rapide en 1 tap :
            </div>
            <div className="swap-picker-chips" style={{ marginBottom: '0.9rem' }}>
              {[
                'Leg Extension Machine',
                'Hip Thrust Machine',
                'Dips Assistés / Poids du corps',
                'Tractions Assistées',
                'Shrugs Haltères (Trapèzes)',
                'Abducteurs / Adducteurs Machine',
                'Gainage Planche',
                'Curl Pupitre (Larry Scott)',
              ].map((sug) => (
                <button
                  key={sug}
                  type="button"
                  className="swap-chip-btn"
                  onClick={() => handleAddCustomExercise(sug)}
                >
                  + {sug}
                </button>
              ))}
            </div>

            <div className="field-group" style={{ marginBottom: '0.75rem' }}>
              <label htmlFor="custom-ex-name">Ou saisis un exercice personnalisé</label>
              <input
                id="custom-ex-name"
                type="text"
                placeholder="Ex : Leg Extension, Hip Thrust..."
                value={newExName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewExName(val);
                  if (isDurationExercise(val) && newExTargetReps === '10-12') {
                    setNewExTargetReps('45-60s');
                  }
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginBottom: '1rem' }}>
              <div className="field-group">
                <label htmlFor="custom-ex-sets">Nombre de séries (1–10)</label>
                <input
                  id="custom-ex-sets"
                  type="number"
                  min={1}
                  max={10}
                  value={newExSetsRaw}
                  onChange={(e) => setNewExSetsRaw(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="custom-ex-reps">
                  {isDurationExercise(newExName, newExTargetReps) ? 'Cible durée' : 'Cible Reps'}
                </label>
                <input
                  id="custom-ex-reps"
                  type="text"
                  placeholder={isDurationExercise(newExName) ? '45-60s' : '10-12'}
                  value={newExTargetReps}
                  onChange={(e) => setNewExTargetReps(e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              className="primary-validate-btn"
              style={{ marginTop: 0 }}
              disabled={!newExName.trim()}
              onClick={() => handleAddCustomExercise()}
            >
              <Plus size={18} />
              <span>Ajouter à ma séance</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
