const DEFAULT_SERVER_URL = 'http://localhost:37840';
const DEFAULT_VALIDATED_AT = '';
const DEFAULT_UPDATED_AT = '1970-01-01T00:00:00.000Z';

export interface TriliumSettings {
  enabled: boolean;
  serverUrl: string;
  importSubtreeNoteId: string;
  selectedNoteIds: string[];
  validatedAt: string;
  lastSyncAt: string;
  updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter((item): item is string => typeof item === 'string'))];
}

export function createDefaultTriliumSettings(): TriliumSettings {
  return {
    enabled: false,
    serverUrl: DEFAULT_SERVER_URL,
    importSubtreeNoteId: '',
    selectedNoteIds: [],
    validatedAt: DEFAULT_VALIDATED_AT,
    lastSyncAt: '',
    updatedAt: DEFAULT_UPDATED_AT
  };
}

export function normalizeTriliumSettings(value: unknown): TriliumSettings {
  const defaults = createDefaultTriliumSettings();
  if (!isRecord(value)) {
    return defaults;
  }
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : defaults.enabled,
    serverUrl: normalizeString(value.serverUrl, defaults.serverUrl),
    importSubtreeNoteId: normalizeString(value.importSubtreeNoteId, defaults.importSubtreeNoteId),
    selectedNoteIds: normalizeStringArray(value.selectedNoteIds),
    validatedAt: normalizeString(value.validatedAt, defaults.validatedAt),
    lastSyncAt: normalizeString(value.lastSyncAt, defaults.lastSyncAt),
    updatedAt: normalizeString(value.updatedAt, defaults.updatedAt)
  };
}

export function isTriliumSettingsReady(
  settings: Pick<TriliumSettings, 'enabled' | 'serverUrl' | 'validatedAt'>
) {
  return (
    settings.enabled &&
    settings.serverUrl.trim().length > 0 &&
    settings.validatedAt.trim().length > 0
  );
}

export function isTriliumServerUrlAllowed(serverUrl: string) {
  let url: URL;
  try {
    url = new URL(serverUrl.trim());
  } catch {
    return false;
  }
  if (url.protocol === 'https:') {
    return Boolean(url.hostname);
  }
  if (url.protocol !== 'http:') {
    return false;
  }
  const localHosts = ['localhost', '127.0.0.1', '[::1]'];
  return localHosts.includes(url.hostname);
}
