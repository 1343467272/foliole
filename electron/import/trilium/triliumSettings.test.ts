// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { loadJsonSetting, saveJsonSetting } = vi.hoisted(() => ({
  loadJsonSetting: vi.fn().mockReturnValue(null),
  saveJsonSetting: vi.fn()
}));
const { deletePublishDeviceSecret, hasPublishDeviceSecret, readPublishDeviceSecret, writePublishDeviceSecret } = vi.hoisted(() => ({
  deletePublishDeviceSecret: vi.fn().mockReturnValue(true),
  hasPublishDeviceSecret: vi.fn().mockReturnValue(false),
  readPublishDeviceSecret: vi.fn().mockReturnValue(''),
  writePublishDeviceSecret: vi.fn()
}));

vi.mock('../../database/settingsStore.js', () => ({ loadJsonSetting, saveJsonSetting }));
vi.mock('../../security/publishDeviceSecretStore.js', () => ({
  deletePublishDeviceSecret,
  hasPublishDeviceSecret,
  readPublishDeviceSecret,
  writePublishDeviceSecret
}));

import {
  loadTriliumSettings,
  patchTriliumSettingsState,
  readTriliumToken,
  saveTriliumSettings
} from './triliumSettings.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadTriliumSettings', () => {
  it('returns defaults when nothing is stored', () => {
    loadJsonSetting.mockReturnValue(null);
    hasPublishDeviceSecret.mockReturnValue(false);
    expect(loadTriliumSettings()).toMatchObject({
      enabled: false,
      hasToken: false,
      serverUrl: 'http://localhost:37840'
    });
  });

  it('exposes the stored import scope', () => {
    loadJsonSetting.mockReturnValue({
      enabled: true,
      importSubtreeNoteId: 'sub-root',
      selectedNoteIds: ['note-a'],
      serverUrl: 'http://localhost:37840'
    });
    expect(loadTriliumSettings()).toMatchObject({
      importSubtreeNoteId: 'sub-root',
      selectedNoteIds: ['note-a']
    });
  });

  it('exposes hasToken from the secret store without reading it', () => {
    loadJsonSetting.mockReturnValue({ enabled: true, serverUrl: 'http://localhost:37840' });
    hasPublishDeviceSecret.mockReturnValue(true);
    const settings = loadTriliumSettings();
    expect(settings.hasToken).toBe(true);
    expect(readPublishDeviceSecret).not.toHaveBeenCalled();
  });
});

describe('saveTriliumSettings', () => {
  it('persists the server URL and stores a non-empty token separately', () => {
    loadJsonSetting.mockReturnValue(null);
    saveTriliumSettings({ serverUrl: 'http://localhost:37840/', token: 'secret-token' });
    expect(writePublishDeviceSecret).toHaveBeenCalledWith('trilium-etapi-secret.bin', 'Trilium ETAPI', 'secret-token');
    const [key, payload] = saveJsonSetting.mock.calls[0] as [string, Record<string, unknown>];
    expect(key).toBe('trilium_settings');
    expect(payload).toMatchObject({ enabled: false, serverUrl: 'http://localhost:37840' });
    expect(payload).not.toHaveProperty('token');
  });

  it('persists the import scope (subtree root and selected note ids)', () => {
    loadJsonSetting.mockReturnValue(null);
    saveTriliumSettings({
      importSubtreeNoteId: 'sub-root',
      selectedNoteIds: ['note-a', 'note-b'],
      serverUrl: 'http://localhost:37840',
      token: ''
    });
    const payload = saveJsonSetting.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload).toMatchObject({ importSubtreeNoteId: 'sub-root', selectedNoteIds: ['note-a', 'note-b'] });
  });

  it('keeps the stored token when the input token is empty', () => {
    loadJsonSetting.mockReturnValue(null);
    saveTriliumSettings({ serverUrl: 'http://localhost:37840', token: '  ' });
    expect(writePublishDeviceSecret).not.toHaveBeenCalled();
  });

  it('rejects server URLs that are not local http or https', () => {
    expect(() => saveTriliumSettings({ serverUrl: 'http://example.com', token: '' })).toThrow(/server URL/i);
  });
});

describe('patchTriliumSettingsState', () => {
  it('merges state fields without touching the token', () => {
    loadJsonSetting.mockReturnValue({ enabled: false, serverUrl: 'http://localhost:37840' });
    patchTriliumSettingsState({ enabled: true, validatedAt: '2026-01-01T00:00:00.000Z', lastSyncAt: '2026-01-02T00:00:00.000Z' });
    const payload = saveJsonSetting.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload).toMatchObject({
      enabled: true,
      lastSyncAt: '2026-01-02T00:00:00.000Z',
      validatedAt: '2026-01-01T00:00:00.000Z'
    });
    expect(writePublishDeviceSecret).not.toHaveBeenCalled();
  });
});

describe('readTriliumToken', () => {
  it('decrypts the stored secret', () => {
    readPublishDeviceSecret.mockReturnValue('the-token');
    expect(readTriliumToken()).toBe('the-token');
    expect(readPublishDeviceSecret).toHaveBeenCalledWith('trilium-etapi-secret.bin', 'Trilium ETAPI');
  });
});
