import { describe, expect, it } from 'vitest';

import {
  createDefaultTriliumSettings,
  isTriliumServerUrlAllowed,
  isTriliumSettingsReady,
  normalizeTriliumSettings
} from './triliumSettings.js';

describe('createDefaultTriliumSettings', () => {
  it('creates a disabled configuration with the default server URL', () => {
    expect(createDefaultTriliumSettings()).toEqual({
      enabled: false,
      serverUrl: 'http://localhost:37840',
      importSubtreeNoteId: '',
      selectedNoteIds: [],
      validatedAt: '',
      lastSyncAt: '',
      updatedAt: '1970-01-01T00:00:00.000Z'
    });
  });
});

describe('normalizeTriliumSettings', () => {
  it('returns defaults for invalid or missing payloads', () => {
    expect(normalizeTriliumSettings(null)).toEqual(createDefaultTriliumSettings());
    expect(normalizeTriliumSettings([])).toEqual(createDefaultTriliumSettings());
    expect(normalizeTriliumSettings('nope')).toEqual(createDefaultTriliumSettings());
  });

  it('keeps valid fields and normalizes strings', () => {
    const payload = {
      enabled: true,
      importSubtreeNoteId: 'abc123',
      selectedNoteIds: ['note-1', 'note-2'],
      serverUrl: 'http://localhost:37840',
      lastSyncAt: '2026-01-01T00:00:00.000Z',
      validatedAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z'
    };
    expect(normalizeTriliumSettings(payload)).toMatchObject(payload);
  });

  it('ignores unknown fields such as a token', () => {
    const result = normalizeTriliumSettings({ token: 'secret', enabled: true });
    expect(result.enabled).toBe(true);
    expect(result).not.toHaveProperty('token');
  });

  it('cleans selected note ids to a deduplicated string array', () => {
    const result = normalizeTriliumSettings({
      selectedNoteIds: ['a', 42, 'b', 'a', null, 'c']
    });
    expect(result.selectedNoteIds).toEqual(['a', 'b', 'c']);
  });

  it('defaults selected note ids to an empty array when missing', () => {
    expect(normalizeTriliumSettings({ enabled: true }).selectedNoteIds).toEqual([]);
    expect(normalizeTriliumSettings('nope').selectedNoteIds).toEqual([]);
  });
});

describe('isTriliumSettingsReady', () => {
  it('requires enabled, a server URL, and a validated timestamp', () => {
    const ready = { enabled: true, serverUrl: 'http://localhost:37840', validatedAt: '2026-01-01T00:00:00.000Z' };
    expect(isTriliumSettingsReady(ready)).toBe(true);
    expect(isTriliumSettingsReady({ ...ready, enabled: false })).toBe(false);
    expect(isTriliumSettingsReady({ ...ready, serverUrl: ' ' })).toBe(false);
    expect(isTriliumSettingsReady({ ...ready, validatedAt: '' })).toBe(false);
  });
});

describe('isTriliumServerUrlAllowed', () => {
  it('accepts http localhost and 127.0.0.1 URLs', () => {
    expect(isTriliumServerUrlAllowed('http://localhost:37840')).toBe(true);
    expect(isTriliumServerUrlAllowed('http://127.0.0.1:8080/')).toBe(true);
    expect(isTriliumServerUrlAllowed('http://[::1]:37840')).toBe(true);
  });

  it('accepts https URLs on any host', () => {
    expect(isTriliumServerUrlAllowed('https://trilium.example.com')).toBe(true);
  });

  it('rejects plain http hosts and malformed values', () => {
    expect(isTriliumServerUrlAllowed('http://example.com')).toBe(false);
    expect(isTriliumServerUrlAllowed('ftp://localhost')).toBe(false);
    expect(isTriliumServerUrlAllowed('not-a-url')).toBe(false);
    expect(isTriliumServerUrlAllowed('')).toBe(false);
  });
});
