import React, { useMemo, useState } from 'react';
import { Award, Calendar, Clock, Edit3, Flame, LineChart, Share2, Trash2, TrendingUp, Trophy, X } from 'lucide-react';
import { BodyWeightEntry, JournalRow, ProgramTemplate } from '../types/workout';
import { getSessionDuration, normalizeExerciseKey } from '../services/sheetsApi';
import { ConsistencyCalendar } from './ConsistencyCalendar';
import { BodyWeightTracker } from './BodyWeightTracker';
import { formatWorkoutDuration } from './WorkoutSummaryModal';
import {
  formatDateFr,
  formatDateShortFr,
  formatTonnageFr,
  formatWeightFr,
  isDurationExercise,
  pluralize,
} from '../utils/formatters';
import { shareOrDownloadRecapCard } from '../utils/shareCardGenerator';

interface HistoryAndStatsViewProps {
  journalRows: JournalRow[];
  templates: ProgramTemplate[];
  bodyWeightEntries: BodyWeightEntry[];
  profileName?: string;
  isCloudMode: boolean;
  bodyWeightNeedsScriptUpdate?: boolean;
  bodyWeightPendingSync?: boolean;
  onEditSession: (date: string, sessionName: string, rows: JournalRow[]) => void;
  onDeleteSession: (date: string, sessionName: string, rows: JournalRow[]) => void;
  onAddBodyWeight: (entry: BodyWeightEntry) => void;
  onDeleteBodyWeight: (date: string) => void;
  onRetryBodyWeightSync?: () => void;
  onOpenSettings?: () => void;
  onNotify?: (msg: string) => void;
}

export const HistoryAndStatsView: React.FC<HistoryAndStatsViewProps> = ({
  journalRows,
  templates,
  bodyWeightEntries,
  profileName,
  isCloudMode,
  bodyWeightNeedsScriptUpdate,
  bodyWeightPendingSync,
  onEditSession,
  onDeleteSession,
  onAddBodyWeight,
  onDeleteBodyWeight,
  onRetryBodyWeightSync,
  onOpenSettings,
  onNotify,
}) => {
  const [selectedExerciseName, setSelectedExerciseName] = useState<string | null>(null);
  const [chartMode, setChartMode] = useState<'avgWeight' | 'e1rm' | 'tonnage' | 'maxWeight'>('avgWeight');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [selectedSessionType, setSelectedSessionType] = useState<string | null>(null);

  const computeEpley1RM = (weight: number, reps: number): number => {
    if (!weight || weight <= 0 || !reps || reps <= 0) return 0;
    const r = Math.min(20, Math.max(1, reps));
    if (r === 1) return weight;
    return Math.round(weight * (1 + r / 30) * 10) / 10;
  };

  const pastSessions = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        sessionName: string;
        totalTonnage: number;
        totalSets: number;
        durationMinutes: number | null;
        validatedPaliers: string[];
        exercises: Map<string, JournalRow[]>;
        allRows: JournalRow[];
      }
    >();

    for (const r of journalRows) {
      const hasData =
        (r.weightKg !== null && r.weightKg > 0) ||
        (r.reps !== null && r.reps > 0) ||
        r.feeling !== '' ||
        r.notes !== '';
      if (!hasData) continue;

      const key = `${r.date}__${r.sessionName}`;
      if (!groups.has(key)) {
        groups.set(key, {
          date: r.date,
          sessionName: r.sessionName,
          totalTonnage: 0,
          totalSets: 0,
          durationMinutes: null,
          validatedPaliers: [],
          exercises: new Map(),
          allRows: [],
        });
      }
      const g = groups.get(key)!;
      g.allRows.push(r);
      g.totalSets += 1;
      g.totalTonnage += (r.weightKg || 0) * (r.reps || 0);
      if (r.durationMinutes && r.durationMinutes > 0) {
        g.durationMinutes = r.durationMinutes;
      }
      if (r.levelValidated && !g.validatedPaliers.includes(r.exercise)) {
        g.validatedPaliers.push(r.exercise);
      }
      if (!g.exercises.has(r.exercise)) {
        g.exercises.set(r.exercise, []);
      }
      g.exercises.get(r.exercise)!.push(r);
    }

    return Array.from(groups.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [journalRows]);

  const personalRecords = useMemo(() => {
    const prMap = new Map<
      string,
      {
        exercise: string;
        avgWeightLatest: number;
        maxWeight: number;
        reps: number;
        e1rm: number;
        date: string;
        levelValidated: boolean;
      }
    >();

    // Group by exercise + date to compute session averages as well
    for (const r of journalRows) {
      if (!r.weightKg || r.weightKg <= 0 || !r.reps || r.reps <= 0) continue;
      if (isDurationExercise(r.exercise, r.targetReps)) continue;
      const set1rm = computeEpley1RM(r.weightKg, r.reps);
      if (set1rm <= 0) continue;
      const existing = prMap.get(r.exercise);
      if (
        !existing ||
        r.weightKg > existing.maxWeight ||
        (r.weightKg === existing.maxWeight && r.reps > existing.reps)
      ) {
        prMap.set(r.exercise, {
          exercise: r.exercise,
          avgWeightLatest: r.weightKg,
          maxWeight: r.weightKg,
          reps: r.reps,
          e1rm: Math.max(set1rm, existing?.e1rm || 0),
          date: r.date,
          levelValidated: r.levelValidated,
        });
      } else if (existing && set1rm > existing.e1rm) {
        existing.e1rm = set1rm;
      }
    }

    return Array.from(prMap.values()).sort((a, b) => b.maxWeight - a.maxWeight);
  }, [journalRows]);

  const exerciseProgression = useMemo(() => {
    if (!selectedExerciseName) return [];
    const targetKey = normalizeExerciseKey(selectedExerciseName);
    const byDate = new Map<
      string,
      {
        date: string;
        weights: number[];
        avgWeight: number;
        maxWeight: number;
        bestReps: number;
        best1RM: number;
        sessionTonnage: number;
        setsText: string;
      }
    >();

    for (const r of journalRows) {
      if (!r.weightKg || r.weightKg <= 0 || !r.reps || r.reps <= 0) continue;
      if (normalizeExerciseKey(r.exercise) !== targetKey) continue;

      if (!byDate.has(r.date)) {
        byDate.set(r.date, {
          date: r.date,
          weights: [],
          avgWeight: r.weightKg,
          maxWeight: r.weightKg,
          bestReps: r.reps,
          best1RM: computeEpley1RM(r.weightKg, r.reps),
          sessionTonnage: 0,
          setsText: '',
        });
      }
      const entry = byDate.get(r.date)!;
      entry.weights.push(r.weightKg);
      const sumW = entry.weights.reduce((acc, w) => acc + w, 0);
      entry.avgWeight = Math.round((sumW / entry.weights.length) * 10) / 10;

      const current1RM = computeEpley1RM(r.weightKg, r.reps);
      if (current1RM > entry.best1RM) {
        entry.best1RM = current1RM;
      }

      if (r.weightKg >= entry.maxWeight) {
        entry.maxWeight = r.weightKg;
        entry.bestReps = r.reps;
      }
      entry.sessionTonnage += r.weightKg * r.reps;
      const setChip = `${formatWeightFr(r.weightKg)}×${r.reps}`;
      entry.setsText = entry.setsText ? `${entry.setsText} · ${setChip}` : setChip;
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [journalRows, selectedExerciseName]);

  const availableSessionTypes = useMemo(() => {
    const names = new Set<string>();
    templates.forEach((t) => names.add(t.id));
    pastSessions.forEach((s) => {
      if (s.sessionName) names.add(s.sessionName);
    });
    if (names.size === 0) return ['Upper', 'Lower + Cardio', 'Full Body'];
    return Array.from(names);
  }, [templates, pastSessions]);

  const firstSessionWithData = pastSessions.find((s) => s.totalTonnage > 0)?.sessionName;
  const effectiveSessionType =
    selectedSessionType && availableSessionTypes.includes(selectedSessionType)
      ? selectedSessionType
      : firstSessionWithData || availableSessionTypes[0] || 'Upper';

  const sessionTypeProgression = useMemo(() => {
    return pastSessions
      .filter((s) => s.sessionName === effectiveSessionType && s.totalTonnage > 0)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [pastSessions, effectiveSessionType]);

  const handleShareHistoricalSession = async (sess: (typeof pastSessions)[number]) => {
    try {
      const res = await shareOrDownloadRecapCard(
        {
          sessionName: sess.sessionName,
          date: sess.date,
          durationMinutes: sess.durationMinutes ?? getSessionDuration(sess.date, sess.sessionName),
          exercisesCount: sess.exercises.size,
          totalSets: sess.totalSets,
          totalTonnage: Math.round(sess.totalTonnage * 10) / 10,
          previousSessionTonnage: null,
          validatedPaliers: sess.validatedPaliers,
          newRecords: [],
          syncedOk: true,
        },
        profileName
      );
      if (res.method === 'download' && onNotify) {
        onNotify('📸 Image récap téléchargée !');
      } else if (res.method === 'share' && onNotify) {
        onNotify('📸 Carte récap partagée !');
      }
    } catch {
      onNotify?.('Impossible de générer l’image récap.');
    }
  };

  return (
    <div className="history-view">
      <ConsistencyCalendar pastSessions={pastSessions} />

      <BodyWeightTracker
        entries={bodyWeightEntries}
        isCloudMode={isCloudMode}
        needsScriptUpdate={bodyWeightNeedsScriptUpdate}
        pendingSync={bodyWeightPendingSync}
        onAddEntry={onAddBodyWeight}
        onDeleteEntry={onDeleteBodyWeight}
        onRetrySync={onRetryBodyWeightSync}
        onOpenSettings={onOpenSettings}
      />

      <section className="pr-section" style={{ marginBottom: '1.25rem' }}>
        <div className="section-heading">
          <LineChart size={18} />
          <h2>Évolution du Tonnage par Séance</h2>
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '0.65rem', flexWrap: 'wrap' }}>
          {availableSessionTypes.map((type) => (
            <button
              key={type}
              type="button"
              className={`superset-mini-tab ${effectiveSessionType === type ? 'active' : ''}`}
              style={{ flex: '1 1 auto' }}
              onClick={() => setSelectedSessionType(type)}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="chart-container" style={{ marginBottom: 0 }}>
          {sessionTypeProgression.length === 0 ? (
            <div className="chart-caption">{`Aucune séance enregistrée pour ${effectiveSessionType}.`}</div>
          ) : (
            <>
              <div className="chart-caption">
                {'Tonnage total soulevé sur '}
                <strong>{effectiveSessionType}</strong>
                {` (${pluralize(sessionTypeProgression.length, 'séance')})`}
              </div>
              <svg viewBox="0 0 320 135" className="progression-svg">
                {(() => {
                  const values = sessionTypeProgression.map((s) => s.totalTonnage);
                  const minV = Math.min(...values) * 0.9;
                  const maxV = Math.max(...values) * 1.05 || 100;
                  const range = Math.max(50, maxV - minV);

                  const points = sessionTypeProgression.map((s, idx) => {
                    const x =
                      sessionTypeProgression.length === 1
                        ? 160
                        : 38 + (idx / (sessionTypeProgression.length - 1)) * 244;
                    const y = 100 - ((s.totalTonnage - minV) / range) * 70;
                    return { x, y, ...s };
                  });

                  const polylinePoints = points.map((pt) => `${pt.x},${pt.y}`).join(' ');

                  return (
                    <>
                      <line x1="24" y1="105" x2="296" y2="105" stroke="rgba(255,255,255,0.1)" />
                      {points.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#06b6d4"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={polylinePoints}
                        />
                      )}
                      {points.map((pt) => (
                        <g key={pt.date}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="5"
                            fill="#06b6d4"
                            stroke="#090d16"
                            strokeWidth="2"
                          />
                          <text
                            x={pt.x}
                            y={pt.y - 10}
                            textAnchor="middle"
                            fill="#f8fafc"
                            fontSize="9.5"
                            fontWeight="700"
                          >
                            {`${formatTonnageFr(pt.totalTonnage)} kg`}
                          </text>
                          <text
                            x={pt.x}
                            y={122}
                            textAnchor="middle"
                            fill="#94a3b8"
                            fontSize="9"
                          >
                            {formatDateShortFr(pt.date)}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </>
          )}
        </div>
      </section>

      <section className="pr-section">
        <div className="section-heading">
          <Award size={18} />
          <h2>Records &amp; Progression (touche un exo)</h2>
        </div>
        {personalRecords.length === 0 ? (
          <div className="empty-state-card">
            🏆 Aucun record enregistré pour l&apos;instant. Valide ta première séance pour suivre tes PR et ton 1RM estimé.
          </div>
        ) : (
          <div className="pr-grid">
            {personalRecords.slice(0, 10).map((pr) => (
              <button
                key={pr.exercise}
                type="button"
                className="pr-card clickable-pr-card"
                onClick={() => setSelectedExerciseName(pr.exercise)}
              >
                <div className="pr-card-top">
                  <div className="pr-ex-name">{pr.exercise.split('(')[0].trim()}</div>
                  <LineChart size={13} className="pr-chart-hint-icon" aria-hidden="true" />
                </div>
                <div className="pr-main-row">
                  <div className="pr-weight">
                    {formatWeightFr(pr.maxWeight)} <span>kg</span>
                  </div>
                  <div className="pr-reps-tag">× {pr.reps}</div>
                </div>
                <div className="pr-footer-row">
                  <span className="e1rm-pill">{`1RM ≈ ${formatWeightFr(Math.round(pr.e1rm))} kg`}</span>
                  <span className="pr-date-tag">{formatDateFr(pr.date)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="sessions-history-section">
        <div className="section-heading">
          <TrendingUp size={18} />
          <h2>Journal des Séances ({pastSessions.length})</h2>
        </div>

        <div className="session-history-list">
          {pastSessions.length === 0 ? (
            <div className="empty-state-card">
              📋 Aucune séance enregistrée pour le moment. Lance une séance depuis l&apos;onglet Entraînement pour démarrer ton journal.
            </div>
          ) : (
            pastSessions.map((sess) => {
            const sessKey = `${sess.date}_${sess.sessionName}`;
            const isConfirmingDelete = confirmDeleteKey === sessKey;
            const durationMins =
              sess.durationMinutes ?? getSessionDuration(sess.date, sess.sessionName);

            return (
              <article key={sessKey} className="history-session-card">
                <div className="history-session-header">
                  <div>
                    <div className="history-date-row">
                      <span className="history-date">
                        <Calendar size={13} /> {formatDateFr(sess.date)}
                      </span>
                      {durationMins !== null && (
                        <span className="history-duration-pill">
                          <Clock size={12} /> {formatWorkoutDuration(durationMins)}
                        </span>
                      )}
                    </div>
                    <h3>{sess.sessionName}</h3>
                  </div>
                  <div className="history-header-actions">
                    <div className="history-tonnage-badge">
                      <Flame size={14} />
                      <span>{`${formatTonnageFr(sess.totalTonnage)} kg`}</span>
                    </div>
                    <button
                      type="button"
                      className="history-action-btn"
                      title="Partager la carte récap en image"
                      aria-label="Partager la carte récap"
                      onClick={() => handleShareHistoricalSession(sess)}
                    >
                      <Share2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="history-action-btn"
                      title="Modifier cette séance"
                      aria-label="Modifier cette séance"
                      onClick={() => onEditSession(sess.date, sess.sessionName, sess.allRows)}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="history-action-btn danger"
                      title="Supprimer cette séance"
                      onClick={() =>
                        setConfirmDeleteKey(isConfirmingDelete ? null : sessKey)
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {isConfirmingDelete && (
                  <div className="delete-confirm-strip">
                    <span>
                      {isCloudMode
                        ? 'Supprimer cette séance du Google Sheet ?'
                        : 'Supprimer cette séance de ton historique local ?'}
                    </span>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="confirm-del-btn"
                        onClick={() => {
                          setConfirmDeleteKey(null);
                          onDeleteSession(sess.date, sess.sessionName, sess.allRows);
                        }}
                      >
                        Oui, supprimer
                      </button>
                      <button
                        type="button"
                        className="cancel-del-btn"
                        onClick={() => setConfirmDeleteKey(null)}
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

              {sess.validatedPaliers.length > 0 && (
                <div className="history-paliers-strip">
                  <Trophy size={14} />
                  <span>
                    Paliers validés : <strong>{sess.validatedPaliers.join(', ')}</strong>
                  </span>
                </div>
              )}

              <div className="history-ex-rows">
                {Array.from(sess.exercises.entries()).map(([exName, rows]) => {
                  const shortExName = exName.split('(')[0].trim();
                  return (
                    <div
                      key={exName}
                      className="history-ex-line"
                      onClick={() => setSelectedExerciseName(exName)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedExerciseName(exName);
                      }}
                    >
                      <span className="history-ex-title">{shortExName}</span>
                      <div className="history-ex-badges">
                        {rows.map((r, idx) => (
                          <span key={idx} className="history-set-chip">
                            {isDurationExercise(exName, r.targetReps)
                              ? `${r.reps || 0} s${
                                  r.weightKg && r.weightKg > 0
                                    ? ` (+${formatWeightFr(r.weightKg)} kg)`
                                    : ''
                                }`
                              : r.weightKg && r.weightKg > 0
                              ? `${formatWeightFr(r.weightKg)} × ${r.reps || 0}`
                              : r.notes
                              ? r.notes.slice(0, 22)
                              : 'Fait'}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
            );
          })
          )}
        </div>
      </section>

      {/* Exercise Progression Chart Modal */}
      {selectedExerciseName && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chart-modal-title"
          onClick={() => setSelectedExerciseName(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <LineChart size={20} color="#10b981" />
                <h2 id="chart-modal-title" style={{ fontSize: '1.05rem' }}>
                  {selectedExerciseName.split('(')[0].trim()}
                </h2>
              </div>
              <button
                type="button"
                className="icon-ghost-btn"
                onClick={() => setSelectedExerciseName(null)}
                aria-label="Fermer"
              >
                <X size={20} />
              </button>
            </div>

            {exerciseProgression.length === 0 ? (
              <p className="gas-help-text">Pas encore de données de charge pour cet exercice.</p>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    gap: '0.35rem',
                    marginBottom: '0.65rem',
                  }}
                >
                  <button
                    type="button"
                    className={`superset-mini-tab ${chartMode === 'avgWeight' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setChartMode('avgWeight')}
                  >
                    Charge Moy.
                  </button>
                  <button
                    type="button"
                    className={`superset-mini-tab ${chartMode === 'e1rm' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setChartMode('e1rm')}
                  >
                    1RM Est.
                  </button>
                  <button
                    type="button"
                    className={`superset-mini-tab ${chartMode === 'tonnage' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setChartMode('tonnage')}
                  >
                    Tonnage
                  </button>
                  <button
                    type="button"
                    className={`superset-mini-tab ${chartMode === 'maxWeight' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setChartMode('maxWeight')}
                  >
                    Charge Max
                  </button>
                </div>

                <div className="chart-container">
                  <div className="chart-caption">
                    {chartMode === 'avgWeight'
                      ? 'Évolution de la Charge Moyenne des séries (kg)'
                      : chartMode === 'e1rm'
                      ? 'Évolution de la Force — 1RM Théorique Epley (kg)'
                      : chartMode === 'tonnage'
                      ? 'Évolution du Tonnage Total sur cet exercice (kg)'
                      : 'Évolution de la Charge Max (kg)'}
                  </div>
                  <svg viewBox="0 0 320 140" className="progression-svg">
                    {(() => {
                      const values = exerciseProgression.map((p) =>
                        chartMode === 'avgWeight'
                          ? p.avgWeight
                          : chartMode === 'e1rm'
                          ? p.best1RM
                          : chartMode === 'tonnage'
                          ? p.sessionTonnage
                          : p.maxWeight
                      );
                      const minV = Math.min(...values) * 0.9;
                      const maxV = Math.max(...values) * 1.05 || 10;
                      const range = Math.max(2, maxV - minV);

                      const points = exerciseProgression.map((p, idx) => {
                        const val =
                          chartMode === 'avgWeight'
                            ? p.avgWeight
                            : chartMode === 'e1rm'
                            ? p.best1RM
                            : chartMode === 'tonnage'
                            ? p.sessionTonnage
                            : p.maxWeight;
                        const x =
                          exerciseProgression.length === 1
                            ? 160
                            : 34 + (idx / (exerciseProgression.length - 1)) * 252;
                        const y = 105 - ((val - minV) / range) * 75;
                        return { x, y, val, ...p };
                      });

                      const polylinePoints = points.map((pt) => `${pt.x},${pt.y}`).join(' ');

                      return (
                        <>
                          <line x1="24" y1="108" x2="296" y2="108" stroke="rgba(255,255,255,0.1)" />
                          {points.length > 1 && (
                            <polyline
                              fill="none"
                              stroke="#10b981"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={polylinePoints}
                            />
                          )}
                          {points.map((pt) => (
                            <g key={pt.date}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="5"
                                fill="#10b981"
                                stroke="#090d16"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 10}
                                textAnchor="middle"
                                fill="#f8fafc"
                                fontSize="10"
                                fontWeight="700"
                              >
                                {`${chartMode === 'tonnage' ? formatTonnageFr(pt.val) : formatWeightFr(pt.val)} kg`}
                              </text>
                              <text
                                x={pt.x}
                                y={125}
                                textAnchor="middle"
                                fill="#94a3b8"
                                fontSize="9"
                              >
                                {formatDateShortFr(pt.date)}
                              </text>
                            </g>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                </div>

                <div className="history-ex-rows" style={{ maxHeight: '200px', overflowY: 'auto' }}>
                  {exerciseProgression
                    .slice()
                    .reverse()
                    .map((p) => (
                      <div key={p.date} className="history-ex-line">
                        <span className="history-ex-title">
                          {formatDateFr(p.date)}{' '}
                          <small style={{ color: '#10b981' }}>{`(moy. ${formatWeightFr(p.avgWeight)} kg)`}</small>
                        </span>
                        <div className="history-ex-badges">
                          <span className="history-set-chip">{p.setsText}</span>
                          <span
                            className="history-set-chip"
                            style={{ color: '#fbbf24', fontWeight: 700 }}
                          >
                            {`${formatTonnageFr(p.sessionTonnage)} kg`}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
