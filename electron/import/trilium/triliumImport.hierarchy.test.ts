// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createTriliumContentFingerprint } from '../../../lib/core/import/triliumFingerprint.js';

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

import { runTriliumImport } from './triliumImport.js';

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

describe('runTriliumImport subtree parent-first import', () => {
  it('imports parent-first and nests children under the imported folder node', async () => {
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, importSubtreeNoteId: 'folder-root' });
    client.listNotes.mockResolvedValue([
      { ...textNote('folder-root', 'Folder'), childNoteIds: ['note-1'], parentNoteIds: ['root'], type: 'book' },
      { ...textNote('note-1', 'Child'), childNoteIds: [], parentNoteIds: ['folder-root'] }
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>Child content</p>');
    const preparedRecords: Array<{ content: string; hideTitleHeading: boolean; targetParentNodeId: string | null }> = [];
    pipeline.runPreparedImport.mockImplementation((record: { content: string; hideTitleHeading: boolean; targetParentNodeId: string | null }) => {
      preparedRecords.push(record);
      return {
        duplicateSemantic: 'new',
        importId: `import-${preparedRecords.length}`,
        nodeId: `node-${preparedRecords.length}`,
        resultStatus: 'imported'
      };
    });

    const result = await runTriliumImport();

    expect(result.importedCount).toBe(2);
    expect(result.skippedCount).toBe(0);
    expect(preparedRecords).toHaveLength(2);
    expect(preparedRecords[0]).toMatchObject({
      content: '# Folder',
      hideTitleHeading: true,
      targetParentNodeId: null
    });
    expect(preparedRecords[1]).toMatchObject({
      hideTitleHeading: false,
      targetParentNodeId: 'node-1'
    });
    expect(client.fetchNoteContent).toHaveBeenCalledTimes(1);
  });
});

describe('runTriliumImport subtree skipped parent', () => {
  it('attaches a new child under an unchanged (skipped) parent node', async () => {
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, importSubtreeNoteId: 'folder-root' });
    client.listNotes.mockResolvedValue([
      { ...textNote('folder-root', 'Folder'), childNoteIds: ['note-1'], parentNoteIds: ['root'], type: 'book' },
      { ...textNote('note-1', 'Child'), childNoteIds: [], parentNoteIds: ['folder-root'] }
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>Child content</p>');
    const folderFingerprint = createTriliumContentFingerprint('# Folder');
    const driver = {
      queryOne: vi.fn((sql: string) =>
        sql.includes('AS node_id')
          ? { node_id: 'node-folder-live' }
          : { last_content_fingerprint: folderFingerprint }
      )
    };
    connection.openDatabaseConnection.mockReturnValue({ driver });
    const captured: Array<{ targetParentNodeId: string | null }> = [];
    pipeline.runPreparedImport.mockImplementation((record: { targetParentNodeId: string | null }) => {
      captured.push(record);
      return { duplicateSemantic: 'new', importId: 'import-child', nodeId: 'node-child', resultStatus: 'imported' };
    });

    const result = await runTriliumImport();

    expect(result.skippedCount).toBe(1);
    expect(result.importedCount).toBe(1);
    expect(captured).toHaveLength(1);
    expect(captured[0]?.targetParentNodeId).toBe('node-folder-live');
  });
});

describe('runTriliumImport non-subtree imports', () => {
  it('keeps non-subtree imports flat as before', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'First'),
      textNote('note-2', 'Second')
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    const captured: Array<{ targetParentNodeId: string | null }> = [];
    pipeline.runPreparedImport.mockImplementation((record: { targetParentNodeId: string | null }) => {
      captured.push(record);
      return { duplicateSemantic: 'new', importId: 'import-x', nodeId: 'node-x', resultStatus: 'imported' };
    });

    const result = await runTriliumImport();

    expect(result.importedCount).toBe(2);
    expect(captured.every((record) => record.targetParentNodeId === null)).toBe(true);
  });
});
