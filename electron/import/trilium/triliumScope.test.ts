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

import { listTriliumNotes, previewTriliumImport } from './triliumImport.js';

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

describe('previewTriliumImport scope filtering', () => {
  it('restricts import to the selected subtree root and its descendants', async () => {
    const subRoot = { ...textNote('sub-root', 'Sub'), parentNoteIds: ['root'] };
    const child = { ...textNote('note-2', 'Child'), parentNoteIds: ['sub-root'] };
    const other = { ...textNote('note-3', 'Other'), parentNoteIds: ['root'] };
    client.listNotes.mockResolvedValue([subRoot, child, other]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, importSubtreeNoteId: 'sub-root' });

    const result = await previewTriliumImport();
    expect(result.notes.map((note) => note.noteId).sort()).toEqual(['note-2', 'sub-root']);
  });

  it('restricts import to the individual selected note ids', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'One'),
      { ...textNote('note-2', 'File'), type: 'file' },
      textNote('note-3', 'Three'),
      textNote('note-4', 'Four')
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    settings.loadTriliumSettings.mockReturnValue({
      ...READY_SETTINGS,
      selectedNoteIds: ['note-1', 'note-2', 'note-4']
    });

    const result = await previewTriliumImport();
    expect(result.notes.map((note) => note.noteId).sort()).toEqual(['note-1', 'note-4']);
  });

  it('includes folder notes when the subtree root is a book note', async () => {
    client.listNotes.mockResolvedValue([
      { ...textNote('folder-root', 'Folder'), childNoteIds: ['note-1'], parentNoteIds: ['root'], type: 'book' },
      { ...textNote('note-1', 'Child'), childNoteIds: [], parentNoteIds: ['folder-root'] }
    ]);
    client.fetchNoteContent.mockResolvedValue('<p>X</p>');
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, importSubtreeNoteId: 'folder-root' });

    const result = await previewTriliumImport();

    expect(result.notes.map((note) => note.noteId).sort()).toEqual(['folder-root', 'note-1']);
    expect(result.notes.find((note) => note.noteId === 'folder-root')?.type).toBe('book');
    expect(result.notes.find((note) => note.noteId === 'note-1')?.type).toBe('text');
    expect(result.textNoteCount).toBe(1);
  });
});

describe('listTriliumNotes', () => {
  it('returns a slim note list through the ready client', async () => {
    client.listNotes.mockResolvedValue([
      textNote('note-1', 'First'),
      { ...textNote('note-2', 'Folder'), type: 'book', parentNoteIds: [], childNoteIds: ['note-3'] }
    ]);

    const result = await listTriliumNotes();
    expect(result.ok).toBe(true);
    expect(result.error).toBeNull();
    expect(result.notes).toEqual([
      {
        childNoteIds: [],
        isProtected: false,
        noteId: 'note-1',
        parentNoteIds: ['root'],
        title: 'First',
        type: 'text'
      },
      {
        childNoteIds: ['note-3'],
        isProtected: false,
        noteId: 'note-2',
        parentNoteIds: [],
        title: 'Folder',
        type: 'book'
      }
    ]);
  });

  it('returns an error result when the client is not connected', async () => {
    settings.loadTriliumSettings.mockReturnValue({ ...READY_SETTINGS, validatedAt: '' });
    const result = await listTriliumNotes();
    expect(result.ok).toBe(false);
    expect(result.notes).toEqual([]);
    expect(result.error).toContain('connect');
  });

  it('returns an error result when listing notes fails', async () => {
    client.listNotes.mockRejectedValue(new MockTriliumEtapiError('unreachable', 'unreachable'));
    const result = await listTriliumNotes();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('unreachable');
    expect(result.notes).toEqual([]);
  });
});
