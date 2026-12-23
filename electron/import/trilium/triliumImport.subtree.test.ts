// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-trilium-subtree-tests';

vi.mock('../../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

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
    fetchAttachmentContent: vi.fn(),
    fetchImageNoteContent: vi.fn(),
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

vi.mock('./triliumEtapiClient.js', () => ({
  createTriliumEtapiClient: () => client,
  TriliumEtapiError: MockTriliumEtapiError
}));
vi.mock('./triliumSettings.js', () => settings);

import { closeDatabaseConnection, openDatabaseConnection } from '../../database/connection.js';
import { initializeDatabase } from '../../database/migrate.js';

import { runTriliumImport } from './triliumImport.js';

const SERVER_URL = 'http://localhost:37840';

function settingsWith(overrides: { importSubtreeNoteId?: string; selectedNoteIds?: string[] }) {
  return {
    enabled: true,
    hasToken: true,
    importSubtreeNoteId: overrides.importSubtreeNoteId ?? '',
    selectedNoteIds: overrides.selectedNoteIds ?? [],
    lastSyncAt: '',
    serverUrl: SERVER_URL,
    updatedAt: '2026-01-01T00:00:00.000Z',
    validatedAt: '2026-01-01T00:00:00.000Z'
  };
}

function note(noteId: string, title: string, type: string, parentNoteIds: string[], childNoteIds: string[]) {
  return {
    attributes: [],
    childNoteIds,
    dateCreated: '',
    dateModified: '',
    isProtected: false,
    mime: 'text/html',
    noteId,
    parentNoteIds,
    title,
    type,
    utcDateCreated: '',
    utcDateModified: ''
  };
}

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01
]);

let tempRoot = '';

beforeEach(async () => {
  vi.clearAllMocks();
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-trilium-subtree-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  settings.loadTriliumSettings.mockReturnValue(settingsWith({}));
  settings.readTriliumToken.mockReturnValue('secret-token');
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function readLiveNodeByTitle(title: string) {
  return openDatabaseConnection().sqlite
    .prepare(
      `SELECT id, parent_id, hide_title_heading, content, deleted_at
       FROM nodes
       WHERE title = ? AND deleted_at IS NULL
       LIMIT 1`
    )
    .get(title) as { content: string; deleted_at: string | null; hide_title_heading: number; id: string; parent_id: string | null } | undefined;
}

it('imports a subtree with a book root and nests the text child under it', async () => {
  settings.loadTriliumSettings.mockReturnValue(settingsWith({ importSubtreeNoteId: 'folder-root' }));
  client.listNotes.mockResolvedValue([
    note('folder-root', 'Folder', 'book', ['root'], ['note-1']),
    note('note-1', 'Child', 'text', ['folder-root'], [])
  ]);
  client.fetchNoteContent.mockResolvedValue('<p>Hello <img src="api/images/img-a" alt="Cover">.</p>');
  client.fetchImageNoteContent.mockResolvedValue({ bytes: PNG_BYTES, mimeType: 'image/png' });

  const result = await runTriliumImport();

  expect(result.status).toBe('completed');
  expect(result.importedCount).toBe(2);
  expect(result.skippedCount).toBe(0);

  const folder = readLiveNodeByTitle('Folder');
  expect(folder).toBeDefined();
  expect(folder?.parent_id).toBe('special-inbox');
  expect(folder?.hide_title_heading).toBe(1);
  expect(folder?.content).toBe('# Folder');

  const child = readLiveNodeByTitle('Child');
  expect(child).toBeDefined();
  expect(child?.parent_id).toBe(folder?.id);
  expect(child?.content).toContain('![Cover](asset://');

  expect(client.fetchNoteContent).toHaveBeenCalledTimes(1);
  expect(client.fetchNoteContent).not.toHaveBeenCalledWith(expect.stringContaining('folder-root'));
});

it('keeps non-subtree imports flat under the inbox', async () => {
  client.listNotes.mockResolvedValue([
    note('note-1', 'First', 'text', ['root'], []),
    note('note-2', 'Second', 'text', ['root'], [])
  ]);
  client.fetchNoteContent.mockResolvedValue('<p>X</p>');

  const result = await runTriliumImport();

  expect(result.importedCount).toBe(2);
  const first = readLiveNodeByTitle('First');
  const second = readLiveNodeByTitle('Second');
  expect(first?.parent_id).toBe('special-inbox');
  expect(second?.parent_id).toBe('special-inbox');
});

it('imports only the checked nodes and keeps hierarchy among them', async () => {
  settings.loadTriliumSettings.mockReturnValue(settingsWith({ selectedNoteIds: ['folder-root', 'note-2'] }));
  client.listNotes.mockResolvedValue([
    note('folder-root', 'Folder', 'book', ['root'], ['note-1', 'note-2']),
    note('note-1', 'Skipped', 'text', ['folder-root'], []),
    note('note-2', 'Included', 'text', ['folder-root'], [])
  ]);
  client.fetchNoteContent.mockResolvedValue('<p>X</p>');

  const result = await runTriliumImport();

  expect(result.status).toBe('completed');
  expect(result.importedCount).toBe(2);
  expect(result.skippedCount).toBe(0);
  const folder = readLiveNodeByTitle('Folder');
  expect(folder?.parent_id).toBe('special-inbox');
  const included = readLiveNodeByTitle('Included');
  expect(included?.parent_id).toBe(folder?.id);
  expect(readLiveNodeByTitle('Skipped')).toBeUndefined();
  expect(client.fetchNoteContent).toHaveBeenCalledTimes(1);
});

it('imports a lone checked leaf flat under the inbox', async () => {
  settings.loadTriliumSettings.mockReturnValue(settingsWith({ selectedNoteIds: ['note-1'] }));
  client.listNotes.mockResolvedValue([
    note('folder-root', 'Folder', 'book', ['root'], ['note-1']),
    note('note-1', 'Leaf', 'text', ['folder-root'], [])
  ]);
  client.fetchNoteContent.mockResolvedValue('<p>X</p>');

  const result = await runTriliumImport();

  expect(result.importedCount).toBe(1);
  const leaf = readLiveNodeByTitle('Leaf');
  expect(leaf?.parent_id).toBe('special-inbox');
  expect(readLiveNodeByTitle('Folder')).toBeUndefined();
  expect(client.fetchNoteContent).toHaveBeenCalledTimes(1);
});
