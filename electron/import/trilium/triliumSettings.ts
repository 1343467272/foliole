import {
  isTriliumServerUrlAllowed,
  normalizeTriliumSettings,
  type TriliumSettings
} from '../../../lib/core/import/triliumSettings.js';
import type {
  NativeTriliumSaveSettingsInput,
  NativeTriliumSettings
} from '../../../lib/platform/nativeTriliumContract.js';
import { loadJsonSetting, saveJsonSetting } from '../../database/settingsStore.js';
import {
  hasPublishDeviceSecret,
  readPublishDeviceSecret,
  writePublishDeviceSecret
} from '../../security/publishDeviceSecretStore.js';

const SETTINGS_KEY = 'trilium_settings';
const SECRET_FILE = 'trilium-etapi-secret.bin';
const SECRET_LABEL = 'Trilium ETAPI';

interface TriliumSettingsStatePatch {
  enabled?: boolean;
  lastSyncAt?: string;
  validatedAt?: string;
}

function hasStoredToken() {
  return hasPublishDeviceSecret(SECRET_FILE);
}

export function readTriliumToken() {
  return readPublishDeviceSecret(SECRET_FILE, SECRET_LABEL);
}

function toNativeSettings(settings: TriliumSettings): NativeTriliumSettings {
  return {
    enabled: settings.enabled,
    hasToken: hasStoredToken(),
    importSubtreeNoteId: settings.importSubtreeNoteId,
    selectedNoteIds: settings.selectedNoteIds,
    lastSyncAt: settings.lastSyncAt,
    serverUrl: settings.serverUrl,
    updatedAt: settings.updatedAt,
    validatedAt: settings.validatedAt
  };
}

export function loadTriliumSettings(): NativeTriliumSettings {
  return toNativeSettings(normalizeTriliumSettings(loadJsonSetting(SETTINGS_KEY)));
}

export function saveTriliumSettings(input: NativeTriliumSaveSettingsInput): NativeTriliumSettings {
  const serverUrl = input.serverUrl.trim().replace(/\/+$/, '');
  if (!isTriliumServerUrlAllowed(serverUrl)) {
    throw new Error('Trilium server URL must be http://localhost, http://127.0.0.1, or https.');
  }
  const current = loadTriliumSettings();
  const updatedAt = new Date().toISOString();
  const token = input.token.trim();
  if (token) {
    writePublishDeviceSecret(SECRET_FILE, SECRET_LABEL, token);
  }
  const next = normalizeTriliumSettings({
    enabled: input.enabled ?? current.enabled,
    importSubtreeNoteId: input.importSubtreeNoteId ?? current.importSubtreeNoteId,
    selectedNoteIds: input.selectedNoteIds ?? current.selectedNoteIds,
    serverUrl,
    updatedAt,
    ...(current.validatedAt ? { validatedAt: current.validatedAt } : {})
  });
  saveJsonSetting(SETTINGS_KEY, next, updatedAt);
  return toNativeSettings(next);
}

export function patchTriliumSettingsState(patch: TriliumSettingsStatePatch) {
  const current = normalizeTriliumSettings(loadJsonSetting(SETTINGS_KEY));
  const updatedAt = new Date().toISOString();
  const next = normalizeTriliumSettings({
    ...current,
    ...patch,
    updatedAt
  });
  saveJsonSetting(SETTINGS_KEY, next, updatedAt);
  return toNativeSettings(next);
}
