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

import { previewTriliumImport } from './triliumImport.js';
import { buildCheckedImportEntries } from './triliumSubtree.js';

function note(noteId: string, title: string, type: string, parentNoteIds: string[], childNoteIds: string[], isProtected = false) {
  return {
    attributes: [],
    childNoteIds,
    dateCreated: '',
    dateModified: '',
    isProtected,
    mime: 'text/html',
    noteId,
    parentNoteIds,
    title,
    type,
    utcDateCreated: '',
    utcDateModified: ''
  };
}

const TREE = [
  note('a', 'A', 'book', [], ['b', 'c']),
  note('b', 'B', 'text', ['a'], []),
  note('c', 'C', 'book', ['a'], ['d']),
  note('d', 'D', 'text', ['c'], [])
];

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

beforeEach(() => {
  vi.clearAllMocks();
  settings.loadTriliumSettings.mockReturnValue(READY_SETTINGS);
  settings.readTriliumToken.mockReturnValue('secret-token');
  connection.openDatabaseConnection.mockReturnValue({ driver: { queryOne: vi.fn().mockReturnValue(null) } });
});

describe('buildCheckedImportEntries', () => {
  it('builds parent-first entries for the checked set and keeps nearest checked parent', () => {
    const entries = buildCheckedImportEntries(TREE, new Set(['a', 'b', 'c', 'd']));
    expect(entries.map((entry) => entry.note.noteId)).toEqual(['a', 'b', 'c', 'd']);
    expect(entries[0]).toMatchObject({ container: true, parentNoteId: null });
    expect(entries[1]).toMatchObject({ container: false, parentNoteId: 'a' });
    expect(entries[2]).toMatchObject({ container: true, parentNoteId: 'a' });
    expect(entries[3]).toMatchObject({ container: false, parentNoteId: 'c' });
  });

  it('imports a lone checked leaf without a parent', () => {
    const entries = buildCheckedImportEntries(TREE, new Set(['b']));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ container: false, parentNoteId: null, note: expect.objectContaining({ noteId: 'b' }) });
  });

  it('reparents a checked descendant to the nearest checked ancestor', () => {
    const entries = buildCheckedImportEntries(TREE, new Set(['a', 'd']));
    expect(entries.map((entry) => entry.note.noteId)).toEqual(['a', 'd']);
    expect(entries[1]?.parentNoteId).toBe('a');
  });

  it('drops protected and non-representable checked notes but keeps their children', () => {
    const tree = [
      note('a', 'A', 'book', [], ['p', 'f', 'd']),
      note('p', 'P', 'text', ['a'], [], true),
      note('f', 'F', 'file', ['a'], []),
      note('d', 'D', 'text', ['a'], [])
    ];
    const entries = buildCheckedImportEntries(tree, new Set(['a', 'p', 'f', 'd']));
    expect(entries.map((entry) => entry.note.noteId)).toEqual(['a', 'd']);
    expect(entries[1]?.parentNoteId).toBe('a');
  });
});

describe('previewTriliumImport checked-set scope', () => {
  it('imports exactly the selected note ids', async () => {
    client.listNotes.mockResolvedValue([note('note-1', 'One', 'text', ['root'], [])]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, selectedNoteIds: ['note-1'] });

    const result = await previewTriliumImport();
    expect(result.notes.map((item) => item.noteId)).toEqual(['note-1']);
    expect(result.textNoteCount).toBe(1);
  });

  it('imports a selected book folder as a container entry', async () => {
    client.listNotes.mockResolvedValue([
      note('folder', 'Folder', 'book', ['root'], []),
      note('note-1', 'One', 'text', ['root'], [])
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, selectedNoteIds: ['folder'] });

    const result = await previewTriliumImport();
    expect(result.notes.map((item) => item.noteId)).toEqual(['folder']);
    expect(result.notes[0]?.type).toBe('book');
    expect(result.textNoteCount).toBe(0);
  });

  it('returns all text notes flat when no scope is set', async () => {
    client.listNotes.mockResolvedValue([note('note-1', 'One', 'text', ['root'], [])]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');

    const result = await previewTriliumImport();
    expect(result.notes.map((item) => item.noteId)).toEqual(['note-1']);
  });
});
