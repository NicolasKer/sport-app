import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Cloud,
  Dumbbell,
  Edit3,
  Flame,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  addBodyWeightEntry,
  buildBatchOperationsForSession,
  buildDeleteSessionOperations,
  buildFreeWorkoutSession,
  buildWorkoutSession,
  clearOfflineQueue,
  deleteBodyWeightEntry,
  fetchSheetData,
  getAppsScriptUrl,
  getBodyWeightEntries,
  getOfflineQueue,
  getProfileName,
  getSessionDuration,
  isBodyWeightPendingSync,
  loadActiveSessionDraft,
  ParsedSheetData,
  processMagicPairingLink,
  saveActiveSessionDraft,
  saveProgramTemplates,
  saveSessionDuration,
  syncBatchOperations,
  syncPendingBodyWeightNow,
} from './services/sheetsApi';
import {
  ActiveWorkoutSession,
  BodyWeightEntry,
  JournalRow,
  ProgramTemplate,
} from './types/workout';
import { WorkoutSessionView } from './components/WorkoutSessionView';
import { HistoryAndStatsView } from './components/HistoryAndStatsView';
import { SettingsModal } from './components/SettingsModal';
import {
  formatWorkoutDuration,
  WorkoutSummaryData,
  WorkoutSummaryModal,
} from './components/WorkoutSummaryModal';
import { ProgramEditorModal } from './components/ProgramEditorModal';
import { ShareAppModal } from './components/ShareAppModal';
import { normalizeExerciseKey } from './services/sheetsApi';
import { formatDateFr, formatWeightFr, isDurationExercise, pluralize } from './utils/formatters';
import { computeDaysSinceLastWorkout } from './utils/autoregulation';
import { estimateTemplateDurationMinutes } from './utils/workoutEstimator';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

function getTodayIso(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const App: React.FC = () => {
  const [sheetData, setSheetData] = useState<ParsedSheetData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'home' | 'history'>('home');
  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(() =>
    loadActiveSessionDraft()
  );
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso());
  const [syncStatusText, setSyncStatusText] = useState<string>('Connecté');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [confirmDiscardDraft, setConfirmDiscardDraft] = useState<boolean>(false);
  const [workoutSummary, setWorkoutSummary] = useState<WorkoutSummaryData | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<ProgramTemplate | 'new' | null>(null);
  const [isSavingProgram, setIsSavingProgram] = useState<boolean>(false);
  const [bodyWeightEntries, setBodyWeightEntries] = useState<BodyWeightEntry[]>(() =>
    getBodyWeightEntries()
  );
  const [bodyWeightNeedsScriptUpdate, setBodyWeightNeedsScriptUpdate] = useState<boolean>(false);
  const [bodyWeightPendingSync, setBodyWeightPendingSync] = useState<boolean>(() =>
    isBodyWeightPendingSync()
  );
  const deferredInstallPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [canInstallApp, setCanInstallApp] = useState<boolean>(false);
  const [isInstallingApp, setIsInstallingApp] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone));

  const showToast = (
    message: string,
    undo?: { label: string; onUndo: () => void },
    durationMs?: number
  ) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, undoLabel: undo?.label, onUndo: undo?.onUndo });
    const delay = durationMs ?? (undo ? 6000 : 3200);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, delay);
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const supportsWebInstall = typeof (Navigator.prototype as unknown as { install?: unknown }).install === 'function';
    if (supportsWebInstall) {
      setCanInstallApp(true);
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredInstallPromptRef.current = e as BeforeInstallPromptEvent;
      setCanInstallApp(true);
    };
    const onInstalled = () => {
      deferredInstallPromptRef.current = null;
      setCanInstallApp(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (isInstallingApp) return;
    setIsInstallingApp(true);
    try {
      const nav = navigator as unknown as { install?: () => Promise<void> };
      if (typeof nav.install === 'function') {
        await nav.install();
        showToast('📲 Application installée !');
        setCanInstallApp(false);
      } else if (deferredInstallPromptRef.current) {
        const promptEvent = deferredInstallPromptRef.current;
        deferredInstallPromptRef.current = null;
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          showToast('📲 Application installée sur l’écran d’accueil !');
          setCanInstallApp(false);
        } else {
          setCanInstallApp(Boolean(deferredInstallPromptRef.current));
        }
      }
    } catch (err: unknown) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        showToast("Utilise le menu de ton navigateur (« Ajouter à l'écran d'accueil »).");
      }
    } finally {
      setIsInstallingApp(false);
    }
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchSheetData();
      setSheetData(data);
      setBodyWeightEntries(getBodyWeightEntries());
      setBodyWeightNeedsScriptUpdate(Boolean(data.bodyWeightNeedsScriptUpdate));
      setBodyWeightPendingSync(
        Boolean(data.bodyWeightPendingSync ?? isBodyWeightPendingSync())
      );
      setSyncStatusText(
        data.source === 'gsheets-plugin'
          ? 'Sheet Live'
          : data.source === 'apps-script'
          ? 'Cloud Sécurisé'
          : data.source === 'local-guest'
          ? 'Mode Local'
          : 'Hors-ligne'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const pairResult = processMagicPairingLink();
    if (pairResult.paired) {
      showToast(`🔐 Espace sécurisé connecté (${pairResult.profileName || 'Cloud'}) !`);
    } else if (pairResult.error) {
      showToast(pairResult.error);
    }
    loadData();
  }, [loadData]);

  const handleStartPreCreated = (pre: {
    date: string;
    sessionName: string;
    rows: JournalRow[];
  }) => {
    if (!sheetData) return;
    const base = buildWorkoutSession(sheetData, pre.sessionName, pre.date, pre.rows);
    const session: ActiveWorkoutSession = {
      ...base,
      originalDurationMinutes: getSessionDuration(pre.date, pre.sessionName),
    };
    setActiveSession(session);
    saveActiveSessionDraft(session);
  };

  const handleStartTemplate = (sessionId: string) => {
    if (!sheetData) return;
    // Check if there is already a pre-created session for this date + sessionId
    const matchingPre = sheetData.preCreatedSessions.find(
      (p) => p.date === selectedDate && p.sessionName === sessionId
    );
    const base = buildWorkoutSession(
      sheetData,
      sessionId,
      selectedDate,
      matchingPre?.rows
    );
    const session: ActiveWorkoutSession = {
      ...base,
      originalDurationMinutes: getSessionDuration(selectedDate, sessionId),
    };
    setActiveSession(session);
    saveActiveSessionDraft(session);
  };

  const handleStartFreeSession = () => {
    const session = buildFreeWorkoutSession(selectedDate, 'Séance Libre');
    setActiveSession(session);
    saveActiveSessionDraft(session);
  };

  const handleSaveTemplateEdit = async (updated: ProgramTemplate, previousId?: string) => {
    if (!sheetData) return;
    setIsSavingProgram(true);
    const existing = sheetData.templates;
    let nextTemplates: ProgramTemplate[];
    if (previousId) {
      nextTemplates = existing.map((t) => (t.id === previousId ? updated : t));
    } else {
      const duplicateIdx = existing.findIndex(
        (t) => t.id.toLowerCase() === updated.id.toLowerCase()
      );
      if (duplicateIdx >= 0) {
        nextTemplates = existing.map((t, i) => (i === duplicateIdx ? updated : t));
      } else {
        nextTemplates = [...existing, updated];
      }
    }

    const res = await saveProgramTemplates(nextTemplates);
    setIsSavingProgram(false);
    setEditingTemplate(null);
    if (res.syncedToSheet) {
      showToast(`✨ Séance « ${updated.id} » enregistrée dans ton Google Sheet !`);
    } else if (res.needsScriptUpdate) {
      showToast(
        `✅ Séance « ${updated.id} » prête ! (Mets à jour Code.gs dans Paramètres pour la sauvegarder aussi dans l'onglet Programme du Sheet)`
      );
    } else {
      showToast(`✅ Séance « ${updated.id} » enregistrée !`);
    }
    await loadData();
  };

  const handleDeleteTemplate = async (templateId: string) => {
    if (!sheetData) return;
    setIsSavingProgram(true);
    const nextTemplates = sheetData.templates.filter((t) => t.id !== templateId);
    const res = await saveProgramTemplates(nextTemplates);
    setIsSavingProgram(false);
    setEditingTemplate(null);
    if (res.syncedToSheet) {
      showToast(`🗑️ Séance « ${templateId} » supprimée du Sheet.`);
    } else {
      showToast(`🗑️ Séance « ${templateId} » supprimée.`);
    }
    await loadData();
  };

  const handleAddBodyWeight = async (entry: BodyWeightEntry) => {
    const res = await addBodyWeightEntry(entry);
    setBodyWeightEntries(res.entries);
    setBodyWeightNeedsScriptUpdate(Boolean(res.needsScriptUpdate));
    setBodyWeightPendingSync(Boolean(getAppsScriptUrl()) && !res.syncedToSheet);
    if (res.needsScriptUpdate) {
      showToast('⚠️ Pesée sauvée localement — mets à jour Code.gs dans Paramètres pour la synchro Cloud.');
    } else {
      showToast(
        res.syncedToSheet
          ? `⚖️ Pesée (${formatWeightFr(entry.weightKg)} kg) synchronisée dans ton Sheet !`
          : `⚖️ Pesée (${formatWeightFr(entry.weightKg)} kg) enregistrée !`
      );
    }
  };

  const handleDeleteBodyWeight = async (date: string) => {
    const res = await deleteBodyWeightEntry(date);
    setBodyWeightEntries(res.entries);
    setBodyWeightNeedsScriptUpdate(Boolean(res.needsScriptUpdate));
    setBodyWeightPendingSync(Boolean(getAppsScriptUrl()) && !res.syncedToSheet);
    showToast(`Pesée du ${formatDateFr(date)} supprimée.`);
  };

  const handleRetryBodyWeightSync = async () => {
    const res = await syncPendingBodyWeightNow();
    setBodyWeightNeedsScriptUpdate(Boolean(res.needsScriptUpdate));
    setBodyWeightPendingSync(isBodyWeightPendingSync());
    if (res.ok) {
      showToast('☁️ Tes pesées sont maintenant synchronisées avec ton Google Sheet !');
      await loadData();
    } else if (res.needsScriptUpdate) {
      showToast('⚠️ Mets à jour Code.gs dans Paramètres pour activer la synchro Poids.');
    } else {
      showToast('Impossible de synchroniser les pesées pour le moment.');
    }
  };

  const getLastSheetRowNumber = () => {
    if (!sheetData || sheetData.journalRows.length === 0) return 4;
    return Math.max(...sheetData.journalRows.map((r) => r.sheetRowNumber || 4));
  };

  const handleUpdateActiveSession = async (
    updated: ActiveWorkoutSession,
    triggerSync = false
  ) => {
    setActiveSession(updated);
    saveActiveSessionDraft(updated);

    // Only auto-sync mid-workout for existing pre-created rows ('write' with sheetRowNumber), NEVER 'append'.
    // New rows without sheetRowNumber are appended once when clicking 'Terminer & Synchroniser la séance'!
    if (triggerSync && updated.isPreCreatedInSheet) {
      const ops = buildBatchOperationsForSession(updated, getLastSheetRowNumber(), false);
      if (ops.length > 0) {
        setIsSyncing(true);
        const res = await syncBatchOperations(ops);
        setIsSyncing(false);
        if (res.ok) {
          setSyncStatusText('Synchronisé ✓');
        } else {
          setSyncStatusText('Sauvé localement');
        }
      }
    } else {
      setSyncStatusText('Prêt (envoi fin de séance)');
    }
  };

  const handleFinishWorkout = async (overrideDurationMinutes?: number | null) => {
    if (!activeSession) return;
    const anyExplicitlyCompleted = activeSession.exercises.some((ex) =>
      ex.sets.some((s) => s.completed)
    );
    if (!anyExplicitlyCompleted) {
      showToast('Valide au moins une série (bouton ✓ Valider) avant de terminer la séance !');
      return;
    }

    // Resolve workout duration BEFORE building batch operations so Col N is synced alongside sets
    const existingDuration =
      activeSession.originalDurationMinutes ??
      getSessionDuration(activeSession.date, activeSession.sessionName);
    let durationMinutes: number | null;
    if (
      typeof overrideDurationMinutes === 'number' &&
      Number.isFinite(overrideDurationMinutes) &&
      overrideDurationMinutes > 0
    ) {
      durationMinutes = Math.min(360, Math.max(1, Math.round(overrideDurationMinutes)));
    } else if (overrideDurationMinutes === null) {
      durationMinutes = null;
    } else if (activeSession.isEditingHistory) {
      durationMinutes = existingDuration ?? null;
    } else {
      const liveElapsed = Math.max(
        1,
        Math.round((Date.now() - (activeSession.startedAt || Date.now())) / 60000)
      );
      durationMinutes = existingDuration ? Math.max(existingDuration, liveElapsed) : liveElapsed;
    }

    setIsSyncing(true);
    const sessionToSync: ActiveWorkoutSession = activeSession;
    const ops = buildBatchOperationsForSession(
      sessionToSync,
      getLastSheetRowNumber(),
      true,
      durationMinutes
    );
    const res = await syncBatchOperations(ops);
    setIsSyncing(false);
    let totalSets = 0;
    let totalTonnage = 0;
    const validatedPaliers: string[] = [];
    const newRecords: { exercise: string; weightKg: number; reps: number }[] = [];

    for (const ex of sessionToSync.exercises) {
      if (ex.levelValidated) validatedPaliers.push(ex.exerciseName);
      const isTimedEx = isDurationExercise(ex.exerciseName, ex.targetReps);
      let exBestWeight = 0;
      let exBestReps = 0;
      for (const s of ex.sets) {
        if (!s.completed) continue;
        totalSets++;
        if (!ex.isCardio) {
          totalTonnage += (s.weightKg || 0) * (s.reps || 0);
          if (!isTimedEx && (s.reps || 0) > 0 && (s.weightKg || 0) > exBestWeight) {
            exBestWeight = s.weightKg || 0;
            exBestReps = s.reps || 0;
          }
        }
      }

      if (!ex.isCardio && !isTimedEx && exBestWeight > 0 && exBestReps > 0 && sheetData) {
        const normKey = normalizeExerciseKey(ex.exerciseName);
        const prevMax = sheetData.journalRows
          .filter(
            (r) =>
              r.date !== activeSession.date &&
              normalizeExerciseKey(r.exercise) === normKey &&
              (r.weightKg || 0) > 0 &&
              (r.reps || 0) > 0
          )
          .reduce((max, r) => Math.max(max, r.weightKg || 0), 0);

        if (prevMax > 0 && exBestWeight > prevMax) {
          newRecords.push({
            exercise: ex.exerciseName,
            weightKg: exBestWeight,
            reps: exBestReps,
          });
        }
      }
    }

    // Previous session of same type tonnage
    let previousSessionTonnage: number | null = null;
    if (sheetData) {
      const sameTypeRows = sheetData.journalRows.filter(
        (r) =>
          r.sessionName === activeSession.sessionName &&
          r.date !== activeSession.date &&
          ((r.weightKg || 0) > 0 || (r.reps || 0) > 0)
      );
      const prevDates = Array.from(new Set(sameTypeRows.map((r) => r.date))).sort();
      if (prevDates.length > 0) {
        const latestPrevDate = prevDates[prevDates.length - 1];
        previousSessionTonnage = sameTypeRows
          .filter((r) => r.date === latestPrevDate)
          .reduce((sum, r) => sum + (r.weightKg || 0) * (r.reps || 0), 0);
      }
    }

    saveActiveSessionDraft(null);
    setActiveSession(null);
    if (durationMinutes !== null && durationMinutes > 0) {
      saveSessionDuration(activeSession.date, activeSession.sessionName, durationMinutes);
    }
    const exercisesCount = sessionToSync.exercises.filter((ex) =>
      ex.sets.some((s) => s.completed)
    ).length;

    setWorkoutSummary({
      sessionName: activeSession.sessionName,
      date: activeSession.date,
      durationMinutes,
      exercisesCount,
      totalSets,
      totalTonnage: Math.round(totalTonnage * 10) / 10,
      previousSessionTonnage:
        previousSessionTonnage !== null ? Math.round(previousSessionTonnage * 10) / 10 : null,
      validatedPaliers,
      newRecords,
      syncedOk: res.ok,
      syncModeLabel:
        res.via === 'Mémoire locale du téléphone'
          ? '💾 Enregistrée en Mode Local sur cet appareil'
          : res.ok
          ? '✅ Enregistrée en direct dans ton Google Sheet'
          : '💾 Sauvegardée hors-ligne (prête à synchroniser)',
    });

    await loadData();
  };

  const handleEditHistorySession = (date: string, sessionName: string, rows: JournalRow[]) => {
    if (!sheetData) return;
    const base = buildWorkoutSession(sheetData, sessionName, date, rows);
    const cloudDur = rows.find((r) => r.durationMinutes && r.durationMinutes > 0)?.durationMinutes;
    const existingDuration = cloudDur ?? getSessionDuration(date, sessionName);
    const session: ActiveWorkoutSession = {
      ...base,
      isEditingHistory: true,
      originalDurationMinutes: existingDuration,
      manualDurationMinutes: existingDuration,
    };
    setActiveSession(session);
    saveActiveSessionDraft(session);
  };

  const handleDeleteHistorySession = async (
    date: string,
    sessionName: string,
    rows: JournalRow[]
  ) => {
    const ops = buildDeleteSessionOperations(rows);
    if (ops.length === 0) return;
    setIsSyncing(true);
    const res = await syncBatchOperations(ops);
    setIsSyncing(false);
    if (res.ok) {
      const targetMsg = Boolean(getAppsScriptUrl())
        ? 'du Google Sheet'
        : 'de ton historique local';
      showToast(`Séance ${sessionName} (${formatDateFr(date)}) supprimée ${targetMsg} !`);
      await loadData();
    } else {
      showToast('Suppression mise en file d’attente');
      await loadData();
    }
  };

  const handleFlushOfflineQueue = async () => {
    const q = getOfflineQueue();
    if (q.length === 0) return;
    setIsSyncing(true);
    const res = await syncBatchOperations(q);
    setIsSyncing(false);
    if (res.ok) {
      clearOfflineQueue();
      showToast('Toutes les modifications en attente ont été envoyées au Sheet !');
      await loadData();
    } else {
      showToast(res.error || 'Impossible de synchroniser pour le moment');
    }
  };

  // Compute rotation recommendation and recent 7-day sessions (must be above early return!)
  const rotationInfo = React.useMemo(() => {
    if (!sheetData) {
      return {
        nextRecommendedId: 'Upper',
        lastSession: null,
        recentSessionsCount: 0,
        daysSinceLastWorkout: null as number | null,
      };
    }
    const filledRows = sheetData.journalRows.filter(
      (r) => (r.weightKg && r.weightKg > 0) || (r.reps && r.reps > 0) || r.notes !== ''
    );
    const uniqueSessions: { date: string; sessionName: string }[] = [];
    const seen = new Set<string>();
    for (const r of filledRows) {
      const k = `${r.date}__${r.sessionName}`;
      if (!seen.has(k)) {
        seen.add(k);
        uniqueSessions.push({ date: r.date, sessionName: r.sessionName });
      }
    }
    uniqueSessions.sort((a, b) => a.date.localeCompare(b.date));
    const lastSession = uniqueSessions.length > 0 ? uniqueSessions[uniqueSessions.length - 1] : null;

    const cycle =
      sheetData.templates.length > 0
        ? sheetData.templates.map((t) => t.id)
        : ['Upper', 'Lower + Cardio', 'Full Body'];
    let nextRecommendedId = cycle[0];
    if (lastSession) {
      const idx = cycle.findIndex((c) => c.toLowerCase() === lastSession.sessionName.toLowerCase());
      if (idx >= 0) {
        nextRecommendedId = cycle[(idx + 1) % cycle.length];
      }
    }

    // Sessions in the last 7 days relative to latest date or today
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 7);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    const recentSessionsCount = uniqueSessions.filter((s) => s.date >= cutoffIso).length;
    const daysSinceLastWorkout = computeDaysSinceLastWorkout(
      lastSession?.date ?? null,
      selectedDate
    );

    return { nextRecommendedId, lastSession, recentSessionsCount, daysSinceLastWorkout };
  }, [sheetData, selectedDate]);

  const hasCloudConfigured = Boolean(getAppsScriptUrl());
  const isCloudMode = hasCloudConfigured;
  const offlineCount = hasCloudConfigured ? getOfflineQueue().length : 0;
  const savedDraft = loadActiveSessionDraft();
  const profileName = getProfileName();

  if (activeSession) {
    return (
      <>
        <WorkoutSessionView
          session={activeSession}
          syncStatusText={syncStatusText}
          isSyncing={isSyncing}
          isCloudMode={isCloudMode}
          isOnline={isOnline}
          daysSinceLastWorkout={rotationInfo.daysSinceLastWorkout}
          onUpdateSession={handleUpdateActiveSession}
          onFinishWorkout={handleFinishWorkout}
          onExitWithoutFinishing={() => {
            setConfirmDiscardDraft(false);
            setActiveSession(null);
            showToast('💾 Séance mise en pause (brouillon conservé)');
          }}
        />
        {toast && (
          <div className="toast-banner" role="status">
            <div className="toast-content">
              <CheckCircle2 size={18} />
              <span>{toast.message}</span>
            </div>
            {toast.undoLabel && toast.onUndo && (
              <button
                type="button"
                className="toast-undo-btn"
                onClick={() => {
                  const fn = toast.onUndo;
                  setToast(null);
                  fn?.();
                }}
              >
                {toast.undoLabel}
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Top App Bar */}
      <header className="app-topbar">
        <div className="brand-block">
          <div className="brand-logo">
            <Dumbbell size={20} />
          </div>
          <div>
            <div className="brand-name">IronPulse</div>
            <div className="brand-sub">
              {profileName
                ? profileName
                : isCloudMode
                ? 'Synchro Cloud'
                : 'Mode Local'}
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className={`conn-badge ${
              !isOnline
                ? 'offline'
                : sheetData?.source === 'gsheets-plugin' || sheetData?.source === 'apps-script'
                ? 'live'
                : ''
            }`}
            onClick={() => setIsSettingsOpen(true)}
            title="État de synchronisation & paramètres"
          >
            <Cloud size={14} />
            <span>
              {!isOnline
                ? 'Hors-ligne'
                : isCloudMode
                ? offlineCount > 0
                  ? `${offlineCount} en att.`
                  : 'Cloud OK'
                : sheetData?.source === 'gsheets-plugin'
                ? 'Sheet'
                : 'Local'}
            </span>
          </button>
          <button
            type="button"
            className="icon-ghost-btn"
            onClick={() => setIsShareModalOpen(true)}
            aria-label="Partager l'application par QR Code"
            title="Partager l'appli à un ami (QR Code public)"
          >
            <QrCode size={18} />
          </button>
          <button
            type="button"
            className="icon-ghost-btn"
            onClick={loadData}
            aria-label="Rafraîchir les données"
          >
            <RefreshCw size={18} className={isLoading ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="icon-ghost-btn"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="Paramètres de synchronisation"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      <main className="app-content">
        {!isOnline && (
          <div className="offline-banner-pill" role="status">
            ✈️ Hors-ligne — tes séances et modifications restent sauvegardées en mémoire locale.
          </div>
        )}

        {sheetData?.authError && (
          <section
            className="resume-banner"
            style={{
              marginBottom: '1rem',
              borderColor: 'rgba(244, 63, 94, 0.5)',
              background: 'rgba(244, 63, 94, 0.12)',
            }}
          >
            <div>
              <span className="resume-tag" style={{ color: '#fda4af' }}>
                Accès Cloud bloqué
              </span>
              <h3>Clé secrète API invalide ou manquante</h3>
              <p>{sheetData.authError}</p>
            </div>
            <div className="resume-actions">
              <button
                type="button"
                className="primary-play-btn"
                onClick={() => setIsSettingsOpen(true)}
              >
                <Settings size={15} /> Configurer
              </button>
            </div>
          </section>
        )}

        {offlineCount > 0 && (
          <section className="resume-banner" style={{ marginBottom: '1rem' }}>
            <div>
              <span className="resume-tag">Enregistré sur ce téléphone</span>
              <h3>{offlineCount} série(s) prête(s) à envoyer au Sheet</h3>
              <p>Tes séries sont bien gardées dans l'Historique de l'appli !</p>
            </div>
            <div className="resume-actions">
              <button
                type="button"
                className="primary-play-btn"
                onClick={handleFlushOfflineQueue}
                disabled={isSyncing}
              >
                <Cloud size={15} /> {isSyncing ? 'Envoi...' : 'Synchro Sheet'}
              </button>
              <button
                type="button"
                className="discard-draft-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(getOfflineQueue()));
                    showToast('Données copiées ! Tu peux les coller dans le chat Antigravity.');
                  } catch {
                    // Ignore
                  }
                }}
              >
                Copier données
              </button>
            </div>
          </section>
        )}

        {activeTab === 'home' ? (
          <div className="home-view">
            {/* Resume unfinished draft if present */}
            {savedDraft && (
              <section className="resume-banner">
                <div>
                  <span className="resume-tag">Séance en cours</span>
                  <h3>{`${savedDraft.sessionName} (${formatDateFr(savedDraft.date)})`}</h3>
                  <p>
                    {`${pluralize(
                      savedDraft.exercises.reduce(
                        (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
                        0
                      ),
                      'série validée',
                      'séries validées'
                    )}`}
                  </p>
                </div>
                <div className="resume-actions">
                  {confirmDiscardDraft ? (
                    <>
                      <button
                        type="button"
                        className="confirm-del-btn"
                        style={{ minHeight: '42px', padding: '0 0.7rem' }}
                        onClick={() => {
                          const snapshot = savedDraft;
                          setConfirmDiscardDraft(false);
                          saveActiveSessionDraft(null);
                          setSheetData((prev) => (prev ? { ...prev } : null));
                          showToast(
                            'Séance en cours fermée.',
                            {
                              label: 'Annuler',
                              onUndo: () => {
                                saveActiveSessionDraft(snapshot);
                                setSheetData((prev) => (prev ? { ...prev } : null));
                              },
                            },
                            6000
                          );
                        }}
                      >
                        Abandonner
                      </button>
                      <button
                        type="button"
                        className="cancel-del-btn"
                        style={{ minHeight: '42px', padding: '0 0.7rem' }}
                        onClick={() => setConfirmDiscardDraft(false)}
                      >
                        Annuler
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="primary-play-btn"
                        onClick={() => setActiveSession(savedDraft)}
                      >
                        <Play size={16} /> Reprendre
                      </button>
                      <button
                        type="button"
                        className="discard-draft-btn"
                        onClick={() => setConfirmDiscardDraft(true)}
                      >
                        Fermer
                      </button>
                    </>
                  )}
                </div>
              </section>
            )}

            {/* Pre-created sessions detected directly in Google Sheet (e.g. rows 101-125) */}
            {sheetData && sheetData.preCreatedSessions.length > 0 && (
              <section className="precreated-section">
                <div className="section-heading">
                  <Sparkles size={18} className="accent-icon" />
                  <h2>Séance prête dans ton Google Sheet</h2>
                </div>
                {sheetData.preCreatedSessions.map((pre) => {
                  const uniqueExCount = new Set(pre.rows.map((r) => r.exercise)).size;
                  return (
                    <div key={`${pre.date}_${pre.sessionName}`} className="precreated-card">
                      <div className="precreated-top">
                        <div>
                          <span className="precreated-badge">
                            Prête à remplir · Lignes {pre.rows[0]?.sheetRowNumber}–
                            {pre.rows[pre.rows.length - 1]?.sheetRowNumber}
                          </span>
                          <h3>{pre.sessionName}</h3>
                          <p className="precreated-meta">
                            {`📅 ${formatDateFr(pre.date)} · ${pluralize(
                              uniqueExCount,
                              'exercice'
                            )} (${pluralize(pre.rows.length, 'série')})`}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="start-precreated-btn"
                          onClick={() => handleStartPreCreated(pre)}
                        >
                          <Play size={18} />
                          <span>Go !</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* Date Picker + Start New Workout from Référence Programme */}
            <section className="templates-section">
              {rotationInfo.lastSession && (
                <div className="rotation-status-card">
                  <div className="rotation-status-top">
                    <div>
                      <span className="rotation-eyebrow">Rythme &amp; Rotation</span>
                      <div className="rotation-next-title">
                        ⭐ Prochaine séance : <strong>{rotationInfo.nextRecommendedId}</strong>
                      </div>
                      <div className="rotation-last-sub">
                        {`Dernière validée : ${rotationInfo.lastSession.sessionName} (${formatDateFr(
                          rotationInfo.lastSession.date
                        )})`}
                      </div>
                    </div>
                    <div className="weekly-ring-badge">
                      <strong>{Math.min(3, rotationInfo.recentSessionsCount)}/3</strong>
                      <span>7 derniers j.</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="templates-header-row">
                <div className="section-heading">
                  <Zap size={18} />
                  <h2>
                    {`Ton Programme (${pluralize(sheetData?.templates.length || 0, 'séance')})`}
                  </h2>
                </div>
                <div className="date-picker-inline">
                  <label htmlFor="workout-date-picker">
                    <Calendar size={14} /> Date :
                  </label>
                  <input
                    id="workout-date-picker"
                    name="workoutDate"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="home-program-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setEditingTemplate('new')}
                >
                  <Plus size={15} /> Nouvelle séance
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    borderColor: 'rgba(6, 182, 212, 0.35)',
                    color: '#67e8f9',
                  }}
                  onClick={handleStartFreeSession}
                >
                  <Zap size={15} /> Séance libre
                </button>
              </div>

              <div className="templates-grid">
                {sheetData?.templates.map((tpl) => {
                  const supersetCount = new Set(
                    tpl.exercises.map((e) => e.supersetGroup).filter(Boolean)
                  ).size;
                  const totalSets = tpl.exercises.reduce((s, e) => s + e.setsCount, 0);
                  const estMins = estimateTemplateDurationMinutes(tpl.exercises);
                  const isRecommended = tpl.id === rotationInfo.nextRecommendedId;

                  return (
                    <article
                      key={tpl.id}
                      className={`template-card ${isRecommended ? 'recommended-tpl-card' : ''}`}
                    >
                      <div className="template-badges-row">
                        <span className="day-pill">{tpl.dayBadge}</span>
                        {isRecommended && (
                          <span className="recommended-pill">⭐ Prochaine séance</span>
                        )}
                      </div>
                      <div className="template-card-top">
                        <div>
                          <h3>{tpl.id}</h3>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                          <button
                            type="button"
                            className="history-action-btn"
                            title="Modifier cette séance"
                            aria-label={`Modifier la séance ${tpl.id}`}
                            onClick={() => setEditingTemplate(tpl)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="launch-tpl-btn"
                            onClick={() => handleStartTemplate(tpl.id)}
                          >
                            <Play size={16} /> Démarrer
                          </button>
                        </div>
                      </div>

                      <div className="template-chips">
                        <span>{pluralize(tpl.exercises.length, 'exercice')}</span>
                        <span>·</span>
                        <span>{pluralize(totalSets, 'série')}</span>
                        {estMins > 0 && (
                          <>
                            <span>·</span>
                            <span className="est-duration-tag">⏱️ ~{formatWorkoutDuration(estMins)}</span>
                          </>
                        )}
                        {supersetCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="superset-tag">Superset inclus</span>
                          </>
                        )}
                      </div>

                      <ul className="template-ex-preview">
                        {tpl.exercises.map((ex) => (
                          <li key={`${ex.codePrefix}_${ex.name}`}>
                            <span className="tpl-ex-code">{ex.codePrefix}</span>
                            <span className="tpl-ex-name">{ex.name}</span>
                            <span className="tpl-ex-sets">
                              {ex.setsCount > 1
                                ? `${ex.setsCount}×${ex.targetReps}`
                                : ex.targetReps}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          sheetData && (
            <HistoryAndStatsView
              journalRows={sheetData.journalRows}
              templates={sheetData.templates}
              bodyWeightEntries={bodyWeightEntries}
              profileName={profileName}
              isCloudMode={isCloudMode}
              bodyWeightNeedsScriptUpdate={bodyWeightNeedsScriptUpdate}
              bodyWeightPendingSync={bodyWeightPendingSync}
              onEditSession={handleEditHistorySession}
              onDeleteSession={handleDeleteHistorySession}
              onAddBodyWeight={handleAddBodyWeight}
              onDeleteBodyWeight={handleDeleteBodyWeight}
              onRetryBodyWeightSync={handleRetryBodyWeightSync}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onNotify={(msg) => showToast(msg)}
            />
          )
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="bottom-tabbar" aria-label="Navigation principale">
        <button
          type="button"
          className={`tabbar-item ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => setActiveTab('home')}
        >
          <Flame size={20} />
          <span>Entraînement</span>
        </button>
        <button
          type="button"
          className={`tabbar-item ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <BarChart3 size={20} />
          <span>Historique &amp; PR</span>
        </button>
      </nav>

      <SettingsModal
        isOpen={isSettingsOpen}
        dataSource={sheetData?.source || 'local-guest'}
        offlineQueueCount={offlineCount}
        journalRows={sheetData?.journalRows || []}
        bodyWeightCount={bodyWeightEntries.length}
        canInstallApp={canInstallApp}
        isInstallingApp={isInstallingApp}
        isOnline={isOnline}
        isStandalone={isStandalone}
        onInstallApp={handleInstallApp}
        onOpenPublicShare={() => {
          setIsSettingsOpen(false);
          setIsShareModalOpen(true);
        }}
        onClose={() => setIsSettingsOpen(false)}
        onRefreshSheet={loadData}
        onFlushOfflineQueue={handleFlushOfflineQueue}
        onDisconnected={() => {
          showToast('Appareil déconnecté — retour en Mode Local privé.');
          loadData();
        }}
      />

      <ProgramEditorModal
        isOpen={editingTemplate !== null}
        mode={editingTemplate === 'new' ? 'create' : 'edit'}
        initialTemplate={editingTemplate === 'new' ? null : editingTemplate}
        existingTemplateCount={sheetData?.templates.length || 0}
        isSaving={isSavingProgram}
        onClose={() => setEditingTemplate(null)}
        onSaveTemplate={handleSaveTemplateEdit}
        onDeleteTemplate={handleDeleteTemplate}
      />

      <WorkoutSummaryModal
        summary={workoutSummary}
        profileName={profileName}
        onClose={() => setWorkoutSummary(null)}
      />

      <ShareAppModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
      />

      {toast && (
        <div className="toast-banner" role="status">
          <div className="toast-content">
            <CheckCircle2 size={18} />
            <span>{toast.message}</span>
          </div>
          {toast.undoLabel && toast.onUndo && (
            <button
              type="button"
              className="toast-undo-btn"
              onClick={() => {
                const fn = toast.onUndo;
                setToast(null);
                fn?.();
              }}
            >
              {toast.undoLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
