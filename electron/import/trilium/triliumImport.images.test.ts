// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-trilium-import-images-tests';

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

import { listNodeAttachments } from '../../database/attachments.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../../database/connection.js';
import { initializeDatabase } from '../../database/migrate.js';

import { runTriliumImport } from './triliumImport.js';

const SERVER_URL = 'http://localhost:37840';

const READY_SETTINGS = {
  enabled: true,
  hasToken: true,
  importSubtreeNoteId: '',
  selectedNoteIds: [],
  lastSyncAt: '',
  serverUrl: SERVER_URL,
  updatedAt: '2026-01-01T00:00:00.000Z',
  validatedAt: '2026-01-01T00:00:00.000Z'
};

function note(noteId: string, title: string, type: string, mime: string) {
  return {
    attributes: [],
    childNoteIds: [],
    dateCreated: '',
    dateModified: '',
    isProtected: false,
    mime,
    noteId,
    parentNoteIds: ['root'],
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
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xdb]);

let tempRoot = '';

beforeEach(async () => {
  vi.clearAllMocks();
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-trilium-import-images-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  settings.loadTriliumSettings.mockReturnValue(READY_SETTINGS);
  settings.readTriliumToken.mockReturnValue('secret-token');
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function importNoteWithContent(html: string) {
  client.listNotes.mockResolvedValue([
    note('note-1', 'Pics', 'text', 'text/html'),
    note('img-a', 'cover.png', 'image', 'image/png')
  ]);
  client.fetchNoteContent.mockResolvedValue(html);
  return runTriliumImport();
}

function readImportedNode() {
  const database = openDatabaseConnection().sqlite;
  const row = database
    .prepare(
      `SELECT n.id, n.content, CAST(cbd.data AS TEXT) AS body_blob_data
       FROM nodes n
       LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash
       WHERE n.title = ? AND n.deleted_at IS NULL
       LIMIT 1`
    )
    .get('Pics') as { body_blob_data: string; content: string; id: string };
  return row;
}

function readImportRun(nodeId: string) {
  return openDatabaseConnection().sqlite
    .prepare('SELECT result_status, degraded_reason FROM import_runs WHERE node_id = ?')
    .get(nodeId) as { degraded_reason: string | null; result_status: string } | undefined;
}

it('imports note images as local attachments and rewrites markdown references', async () => {
  client.fetchImageNoteContent.mockResolvedValue({ bytes: PNG_BYTES, mimeType: 'image/png' });
  client.fetchAttachmentContent.mockResolvedValue({ bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

  const result = await importNoteWithContent(
    '<p>Hello <img src="api/images/img-a" alt="Cover"> and <img src="http://localhost:37840/api/attachments/att-b" alt="File">.</p>'
  );

  expect(result.status).toBe('completed');
  expect(result.importedCount).toBe(1);
  expect(result.failedCount).toBe(0);

  const node = readImportedNode();
  expect(node.content).toContain('Hello');
  expect(node.content).toContain('![Cover](asset://');
  expect(node.content).toContain('![File](asset://');
  expect(node.content).not.toContain('/api/');
  expect(node.body_blob_data).toBe(node.content);

  const attachments = listNodeAttachments(node.id);
  expect(attachments).toHaveLength(2);
  expect(new Set(attachments.map((entry) => entry.attachment.mimeType))).toEqual(new Set(['image/png', 'image/jpeg']));
  expect(attachments.map((entry) => entry.attachment.originalName).sort()).toEqual(['cover.png', 'pasted-image.jpg']);

  const importRun = readImportRun(node.id);
  expect(importRun?.result_status).toBe('imported');
});

it('degrades the import when an image cannot be fetched but keeps the rest of the note', async () => {
  client.fetchImageNoteContent.mockRejectedValue(new MockTriliumEtapiError('http', 'Trilium ETAPI returned HTTP 404.', 404));

  const result = await importNoteWithContent('<p>Hello <img src="api/images/img-a" alt="Cover">.</p>');

  expect(result.status).toBe('completed');
  expect(result.importedCount).toBe(1);

  const node = readImportedNode();
  expect(node.content).toContain('Hello');
  expect(node.content).toContain('[Trilium ETAPI returned HTTP 404.]');
  expect(listNodeAttachments(node.id)).toHaveLength(0);

  const importRun = readImportRun(node.id);
  expect(importRun?.result_status).toBe('degraded');
  expect(importRun?.degraded_reason).toContain('Trilium image import degraded');
});

it('leaves external and data image references untouched', async () => {
  const result = await importNoteWithContent(
    '<p>Ext <img src="https://cdn.example/pic.png" alt="E"> and <img src="data:image/png;base64,AAAA" alt="D">.</p>'
  );

  expect(result.status).toBe('completed');
  const node = readImportedNode();
  expect(node.content).toContain('https://cdn.example/pic.png');
  expect(node.content).toContain('data:image/png;base64,AAAA');
  expect(client.fetchImageNoteContent).not.toHaveBeenCalled();
  expect(client.fetchAttachmentContent).not.toHaveBeenCalled();
  expect(listNodeAttachments(node.id)).toHaveLength(0);
});

it('does not fetch any images for notes without image references', async () => {
  const result = await importNoteWithContent('<p>Just text.</p>');

  expect(result.status).toBe('completed');
  expect(result.importedCount).toBe(1);
  expect(client.fetchImageNoteContent).not.toHaveBeenCalled();
  expect(client.fetchAttachmentContent).not.toHaveBeenCalled();
  expect(readImportedNode().content).toContain('Just text.');
});

it('re-imports a note whose imported node was deleted and relinks its images', async () => {
  client.fetchImageNoteContent.mockResolvedValue({ bytes: PNG_BYTES, mimeType: 'image/png' });
  const html = '<p>Hello <img src="api/images/img-a" alt="Cover">.</p>';

  const firstImport = await importNoteWithContent(html);
  expect(firstImport.importedCount).toBe(1);
  const firstNode = readImportedNode();

  openDatabaseConnection().sqlite
    .prepare('UPDATE nodes SET deleted_at = ? WHERE id = ?')
    .run('2026-01-02T00:00:00.000Z', firstNode.id);

  const secondImport = await importNoteWithContent(html);
  expect(secondImport.skippedCount).toBe(0);
  expect(secondImport.importedCount).toBe(1);

  const secondNode = readImportedNode();
  expect(secondNode.id).not.toBe(firstNode.id);
  expect(secondNode.content).toContain('Hello');
  expect(secondNode.content).toContain('![Cover](asset://');

  const deletedFirstNode = openDatabaseConnection().sqlite
    .prepare('SELECT deleted_at FROM nodes WHERE id = ?')
    .get(firstNode.id) as { deleted_at: string | null };
  expect(deletedFirstNode.deleted_at).not.toBeNull();

  const attachments = listNodeAttachments(secondNode.id);
  expect(attachments).toHaveLength(1);
  expect(attachments[0]?.attachment.mimeType).toBe('image/png');
});
