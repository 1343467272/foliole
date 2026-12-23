// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PersistedImportRecord } from '../../../lib/core/import/contract.js';
import type { NativeImportLocalImageAttachmentResult } from '../../../lib/platform/nativeStorageContract.js';
import { importImageAttachmentBytes } from '../../attachments/importImageAttachmentBytes.js';

import { importTriliumNoteImages } from './triliumImportImages.js';

const { openDatabaseConnection } = vi.hoisted(() => ({
  openDatabaseConnection: vi.fn()
}));

vi.mock('../../database/connection.js', () => ({ openDatabaseConnection }));
vi.mock('../../attachments/importImageAttachmentBytes.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../attachments/importImageAttachmentBytes.js')>();
  return { ...actual, importImageAttachmentBytes: vi.fn() };
});

const SERVER_URL = 'http://localhost:37840';

beforeEach(() => {
  vi.clearAllMocks();
});
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function imageNote(noteId: string, title: string) {
  return {
    attributes: [],
    childNoteIds: [],
    dateCreated: '',
    dateModified: '',
    isProtected: false,
    mime: 'image/png',
    noteId,
    parentNoteIds: ['note-1'],
    title,
    type: 'image',
    utcDateCreated: '',
    utcDateModified: ''
  };
}

function mockDriver(markdown: string) {
  const execute = vi.fn();
  const prepare = vi.fn(() => ({ all: vi.fn(() => []), get: vi.fn(), run: vi.fn(() => ({ changes: 0 })) }));
  const queryAll = vi.fn(() => []);
  const queryOne = vi.fn((sql: string) => (sql.includes('FROM nodes n')
    ? { body_blob_data: null, body_blob_hash: null, content: markdown, id: 'node-1', title: 'Pics' }
    : null));
  openDatabaseConnection.mockReturnValue({ driver: { execute, prepare, queryAll, queryOne } });
  return { execute, prepare, queryAll, queryOne };
}

function recordFor(markdown: string) {
  return {
    client: {
      fetchAttachmentContent: vi.fn(),
      fetchImageNoteContent: vi.fn()
    } as never,
    importedAt: '2026-01-01T00:00:00.000Z',
    markdown,
    notesById: new Map([['img-1', imageNote('img-1', 'cover.png')]]),
    record: {
      degradedReason: null,
      duplicateSemantic: 'new',
      importId: 'import-1',
      nodeId: 'node-1',
      resultStatus: 'imported'
    } as PersistedImportRecord,
    serverUrl: SERVER_URL,
    title: 'Pics'
  };
}

describe('importTriliumNoteImages happy path', () => {
  it('rewrites image references to asset urls and persists node content', async () => {
    const markdown = 'Hello ![Cover](api/images/img-1) end.';
    const input = recordFor(markdown);
    (input.client as { fetchImageNoteContent: ReturnType<typeof vi.fn> }).fetchImageNoteContent.mockResolvedValue({
      bytes: PNG_BYTES,
      mimeType: 'image/png'
    });
    const mockedImport = vi.mocked(importImageAttachmentBytes);
    mockedImport.mockResolvedValue({
      attachment_id: 'hash-1',
      attachment_record: 'created',
      created_at: '2026-01-01T00:00:00.000Z',
      hash: 'hash-1',
      mime_type: 'image/png',
      original_name: 'cover.png',
      size_bytes: 8,
      status: 'imported',
      stored_file: 'created'
    } as NativeImportLocalImageAttachmentResult);
    const driver = mockDriver(markdown);

    const record = await importTriliumNoteImages(input);

    expect(mockedImport).toHaveBeenCalledWith(expect.objectContaining({
      bytes: PNG_BYTES,
      mimeType: 'image/png',
      nodeId: 'node-1',
      originalName: 'cover.png'
    }));
    const contentUpdate = driver.execute.mock.calls.find(
      (call) => /UPDATE nodes\s+SET content = \?/i.test(String(call[0]))
    ) as [string, unknown[]];
    expect(contentUpdate).toBeDefined();
    expect(contentUpdate[1]?.[0]).toContain('![Cover](asset://hash-1.png)');
    expect(contentUpdate[1]?.[0]).not.toContain('api/images');
    expect(record.resultStatus).toBe('imported');
    expect(record.degradedReason).toBeNull();
  });
});

describe('importTriliumNoteImages degraded images', () => {
  it('marks the import run degraded when an image fetch fails', async () => {
    const markdown = 'Hello ![Cover](api/images/img-1).';
    const input = recordFor(markdown);
    (input.client as { fetchImageNoteContent: ReturnType<typeof vi.fn> }).fetchImageNoteContent.mockRejectedValue(
      new Error('boom')
    );
    const driver = mockDriver(markdown);

    const record = await importTriliumNoteImages(input);

    expect(vi.mocked(importImageAttachmentBytes)).not.toHaveBeenCalled();
    expect(driver.execute).toHaveBeenCalledWith(
      'UPDATE import_runs SET result_status = ?, degraded_reason = ? WHERE id = ?',
      ['degraded', 'Trilium image import degraded: boom', 'import-1']
    );
    expect(record.resultStatus).toBe('degraded');
    expect(record.degradedReason).toContain('Trilium image import degraded');
  });
});

describe('importTriliumNoteImages no image work', () => {
  it('returns the record unchanged when the note has no image references', async () => {
    const markdown = 'Just text.';
    const input = recordFor(markdown);
    mockDriver(markdown);

    const record = await importTriliumNoteImages(input);

    expect(record).toMatchObject({ importId: 'import-1', nodeId: 'node-1', resultStatus: 'imported' });
    expect((input.client as { fetchImageNoteContent: ReturnType<typeof vi.fn> }).fetchImageNoteContent).not.toHaveBeenCalled();
    expect(vi.mocked(importImageAttachmentBytes)).not.toHaveBeenCalled();
  });

  it('returns the record unchanged when there is no node id', async () => {
    const input = recordFor('Intro ![Cover](api/images/img-1).');
    input.record = { ...input.record, nodeId: null };
    openDatabaseConnection.mockClear();

    const record = await importTriliumNoteImages(input);

    expect(record.nodeId).toBeNull();
    expect(openDatabaseConnection).not.toHaveBeenCalled();
    expect(vi.mocked(importImageAttachmentBytes)).not.toHaveBeenCalled();
  });
});
