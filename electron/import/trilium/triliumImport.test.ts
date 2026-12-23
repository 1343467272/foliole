// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { convertHtmlToMarkdownCompatible } from '../../../lib/core/import/htmlToMarkdownCompatible.js';
import {
  createTriliumContentFingerprint,
  createTriliumSourceFingerprint
} from '../../../lib/core/import/triliumFingerprint.js';

const { client, MockTriliumEtapiError } = vi.hoisted(() => ({
  MockTriliumEtapiError: class MockTriliumEtapiError extends Error {
    kind: string;
    status: number | null;
    constructor(kind: string, message: string, status: number | null = null) {
      super(message);
      this.kind = kind;
      this.status = status;
    }
  },
  client: {
    fetchAppInfo: vi.fn(),
    fetchNoteContent: vi.fn(),
    listNotes: vi.fn()
  }
}));
const settings = vi.hoisted(() => ({
  loadTriliumSettings: vi.fn(),
  patchTriliumSettingsState: vi.fn(),
  readTriliumToken: vi.fn(),
  saveTriliumSettings: vi.fn()
}));
const connection = vi.hoisted(() => ({
  openDatabaseConnection: vi.fn().mockReturnValue({ driver: { queryOne: vi.fn().mockReturnValue(null) } })
}));
const pipeline = vi.hoisted(() => ({ runPreparedImport: vi.fn() }));

vi.mock('./triliumEtapiClient.js', () => ({
  createTriliumEtapiClient: () => client,
  TriliumEtapiError: MockTriliumEtapiError
}));
vi.mock('./triliumSettings.js', () => settings);
vi.mock('../../database/connection.js', () => connection);
vi.mock('../../database/importPipeline.js', () => pipeline);

import {
  previewTriliumImport,
  runTriliumImport,
  testTriliumConnection
} from './triliumImport.js';

const READY_SETTINGS = {
  enabled: true,
  hasToken: true,
  importSubtreeNoteId: '',
  selectedNoteIds: [],
  lastSyncAt: '',
  serverUrl: 'http://localhost:37840',
  updatedAt: '2026-01-01T00:00:00.000Z',
  validatedAt: '2026-01-01T00:00:00.000Z'
};

function textNote(noteId: string, title: string) {
  return {
    noteId,
    title,
    type: 'text',
    mime: 'text/html',
    isProtected: false,
    parentNoteIds: ['root'],
    childNoteIds: [],
    attributes: [],
    dateCreated: '',
    dateModified: '',
    utcDateCreated: '',
    utcDateModified: ''
  };
}

function markdownOf(html: string) {
  return convertHtmlToMarkdownCompatible(html).content.trim();
}

const hash = (html: string) => createTriliumContentFingerprint(markdownOf(html));

beforeEach(() => {
  vi.clearAllMocks();
  settings.loadTriliumSettings.mockReturnValue(READY_SETTINGS);
  settings.readTriliumToken.mockReturnValue('secret-token');
  connection.openDatabaseConnection.mockReturnValue({ driver: { queryOne: vi.fn().mockReturnValue(null) } });
});

describe('testTriliumConnection', () => {
  it('saves input settings and reports success with the app version', async () => {
    client.fetchAppInfo.mockResolvedValue({ appName: 'Trilium Notes', appVersion: '0.92.2' });
    const result = await testTriliumConnection({
      settings: { serverUrl: 'http://localhost:37840', token: 'secret-token' }
    });
    expect(settings.saveTriliumSettings).toHaveBeenCalledWith({
      serverUrl: 'http://localhost:37840',
      token: 'secret-token'
    });
    expect(result).toEqual({ appName: 'Trilium Notes', appVersion: '0.92.2', error: null, ok: true });
    expect(settings.patchTriliumSettingsState).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, validatedAt: expect.any(String) })
    );
  });

  it('reports an unauthorized token as a failure', async () => {
    client.fetchAppInfo.mockRejectedValue(new MockTriliumEtapiError('unauthorized', 'unauthorized'));
    const result = await testTriliumConnection();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('token');
    expect(settings.patchTriliumSettingsState).toHaveBeenCalledWith({ enabled: false, validatedAt: '' });
  });

  it('requires a stored token when no input settings are given', async () => {
    settings.readTriliumToken.mockReturnValue('');
    const result = await testTriliumConnection();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('token');
  });
});

describe('previewTriliumImport', () => {
  it('labels notes as new or unchanged by content fingerprint', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'First'),
      textNote('note-2', 'Second'),
      textNote('note-3', 'Code')
    ]);
    client.fetchNoteContent.mockImplementation((noteId: string) => {
      const map: Record<string, string> = {
        'note-1': '<p>One</p>',
        'note-2': '<p>Two</p>',
        'note-3': '<p>Three</p>'
      };
      return Promise.resolve(map[noteId]);
    });
    const driver = { queryOne: vi.fn((sql: string, params: unknown[]) =>
      sql.includes('last_content_fingerprint') &&
      params?.[0] === createTriliumSourceFingerprint('note-2')
        ? { last_content_fingerprint: hash('<p>Two</p>') }
        : null
    ) };
    connection.openDatabaseConnection.mockReturnValue({ driver });

    const result = await previewTriliumImport();
    expect(result.newCount).toBe(2);
    expect(result.unchangedCount).toBe(1);
    expect(result.changedCount).toBe(0);
    const note2 = result.notes.find((note) => note.noteId === 'note-2');
    expect(note2?.status).toBe('unchanged');
  });

  it('filters to text notes and skips protected notes', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'Text'),
      { ...textNote('note-2', 'File'), type: 'file' },
      { ...textNote('note-3', 'Protected'), isProtected: true }
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>A</p>');

    const result = await previewTriliumImport();
    expect(result.noteCount).toBe(1);
    expect(result.notes[0]?.noteId).toBe('note-1');
  });
});

describe('runTriliumImport', () => {
  it('imports and updates notes and records the last sync', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'First'),
      textNote('note-2', 'Second')
    ]);
    client.fetchNoteContent.mockImplementation((noteId: string) =>
      Promise.resolve(noteId === 'note-1' ? '<p>One</p>' : '<p>Two</p>')
    );
    pipeline.runPreparedImport
      .mockImplementationOnce(() => ({ duplicateSemantic: 'new', resultStatus: 'imported' }))
      .mockImplementationOnce(() => ({ duplicateSemantic: 'updated', resultStatus: 'imported' }));

    const result = await runTriliumImport();
    expect(result).toMatchObject({
      failedCount: 0,
      importedCount: 1,
      noteCount: 2,
      skippedCount: 0,
      status: 'completed',
      updatedCount: 1
    });
    expect(pipeline.runPreparedImport).toHaveBeenCalledTimes(2);
    expect(settings.patchTriliumSettingsState).toHaveBeenCalledWith({ lastSyncAt: expect.any(String) });
  });

  it('skips unchanged notes without writing', async () => {
    client.listNotes.mockResolvedValue([textNote('note-1', 'First')]);
    client.fetchNoteContent.mockResolvedValue('<p>One</p>');
    connection.openDatabaseConnection.mockReturnValue({
      driver: {
        queryOne: vi.fn(() => ({ last_content_fingerprint: hash('<p>One</p>') }))
      }
    });

    const result = await runTriliumImport();
    expect(result.skippedCount).toBe(1);
    expect(result.importedCount).toBe(0);
    expect(pipeline.runPreparedImport).not.toHaveBeenCalled();
  });

  it('keeps running when a single note fails to fetch', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'First'),
      textNote('note-2', 'Broken')
    ]);
    client.fetchNoteContent.mockImplementation((noteId: string) =>
      noteId === 'note-2'
        ? Promise.reject(Object.assign(new Error('boom'), { kind: 'unreachable' }))
        : Promise.resolve('<p>One</p>')
    );
    pipeline.runPreparedImport.mockReturnValue({ duplicateSemantic: 'new', resultStatus: 'imported' });

    const result = await runTriliumImport();
    expect(result.status).toBe('completed');
    expect(result.failedCount).toBe(1);
    expect(result.failedNotes[0]).toMatchObject({ noteId: 'note-2', title: 'Broken' });
    expect(result.importedCount).toBe(1);
  });
});
