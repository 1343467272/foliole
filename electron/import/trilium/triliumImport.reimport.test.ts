// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  runTriliumImport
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

beforeEach(() => {
  vi.clearAllMocks();
  settings.loadTriliumSettings.mockReturnValue(READY_SETTINGS);
  settings.readTriliumToken.mockReturnValue('secret-token');
  connection.openDatabaseConnection.mockReturnValue({ driver: { queryOne: vi.fn().mockReturnValue(null) } });
});

describe('previewTriliumImport deleted node handling', () => {
  it('labels a previously imported note whose node was deleted as new', async () => {
    client.listNotes.mockResolvedValue([textNote('note-1', 'First')]);
    client.fetchNoteContent.mockResolvedValue('<p>One</p>');

    const result = await previewTriliumImport();

    expect(result.newCount).toBe(1);
    expect(result.unchangedCount).toBe(0);
    expect(result.notes[0]?.status).toBe('new');
  });
});

describe('runTriliumImport deleted node handling', () => {
  it('re-imports a note whose previously imported node was deleted', async () => {
    client.listNotes.mockResolvedValue([textNote('note-1', 'First')]);
    client.fetchNoteContent.mockResolvedValue('<p>One</p>');
    pipeline.runPreparedImport.mockReturnValue({
      duplicateSemantic: 'new',
      importId: 'import-reimported',
      nodeId: 'node-reimported',
      resultStatus: 'imported'
    });

    const result = await runTriliumImport();

    expect(result.skippedCount).toBe(0);
    expect(result.importedCount).toBe(1);
    expect(pipeline.runPreparedImport).toHaveBeenCalledTimes(1);
  });
});
