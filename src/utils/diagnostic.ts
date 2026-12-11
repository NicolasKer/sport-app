export interface DiagnosticInput {
  appVersion: string;
  commitHash: string;
  buildDate: string;
  mode: 'Cloud' | 'Local';
  dataSource: 'gsheets-plugin' | 'apps-script' | 'local-guest' | 'local-cache';
  isOnline: boolean;
  isStandalone: boolean;
  hasServiceWorker: boolean;
  viewportWidth: number;
  viewportHeight: number;
  sessionsCount: number;
  journalRowsCount: number;
  bodyWeightCount: number;
  offlineQueueCount: number;
}

const DATA_SOURCE_LABELS: Record<DiagnosticInput['dataSource'], string> = {
  'gsheets-plugin': 'Google Sheets Direct',
  'apps-script': 'Google Apps Script',
  'local-guest': 'Local (localStorage)',
  'local-cache': 'Cache Hors-Ligne',
};

/**
 * Generates an anonymized technical diagnostic block.
 * Intentionally excludes URLs, API keys, emails, sheet names, and profile names.
 */
export function buildAnonymizedDiagnostic(input: DiagnosticInput): string {
  const swLabel = input.hasServiceWorker ? 'Actif' : 'Inactif';
  const pwaLabel = input.isStandalone ? 'Installée (PWA)' : 'Navigateur';
  const netLabel = input.isOnline ? 'En ligne' : 'Hors-ligne';
  const sourceLabel = DATA_SOURCE_LABELS[input.dataSource] || input.dataSource;

  return [
    '=== Diagnostic IronPulse (anonymisé) ===',
    `Version      : v${input.appVersion} (${input.commitHash})`,
    `Build        : ${input.buildDate}`,
    `Mode         : ${input.mode} · ${sourceLabel}`,
    `Réseau       : ${netLabel}`,
    `Affichage    : ${pwaLabel} · Service Worker ${swLabel}`,
    `Écran (CSS)  : ${Math.round(input.viewportWidth)} × ${Math.round(input.viewportHeight)} px`,
    `Données      : ${input.sessionsCount} séance(s) (${input.journalRowsCount} lignes) · ${input.bodyWeightCount} pesée(s)`,
    `File attente : ${input.offlineQueueCount} opération(s)`,
    '========================================',
  ].join('\n');
}
