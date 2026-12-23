// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';

import {
  collectTriliumImageDestinations,
  fetchTriliumNoteImages,
  resolveTriliumImageTarget
} from './triliumImages.js';

const SERVER_URL = 'http://localhost:37840';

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

describe('resolveTriliumImageTarget', () => {
  it('resolves relative api/images references', () => {
    expect(resolveTriliumImageTarget('api/images/img-1', SERVER_URL)).toEqual({ kind: 'note', id: 'img-1' });
    expect(resolveTriliumImageTarget('/api/images/img-1', SERVER_URL)).toEqual({ kind: 'note', id: 'img-1' });
  });

  it('resolves relative and absolute api/attachments references', () => {
    expect(resolveTriliumImageTarget('api/attachments/att-1', SERVER_URL)).toEqual({ kind: 'attachment', id: 'att-1' });
    expect(resolveTriliumImageTarget('/api/attachments/att-1', SERVER_URL)).toEqual({ kind: 'attachment', id: 'att-1' });
  });

  it('resolves absolute urls only when they share the configured server origin', () => {
    expect(resolveTriliumImageTarget('http://localhost:37840/api/images/img-1', SERVER_URL)).toEqual({ kind: 'note', id: 'img-1' });
    expect(resolveTriliumImageTarget('https://other.example/api/images/img-1', SERVER_URL)).toBeNull();
    expect(resolveTriliumImageTarget('https://localhost:37840/api/images/img-1', SERVER_URL)).toBeNull();
  });

  it('strips query strings and tolerates encoded destinations', () => {
    expect(resolveTriliumImageTarget('api/images/img-1?width=640', SERVER_URL)).toEqual({ kind: 'note', id: 'img-1' });
    expect(resolveTriliumImageTarget('api/images/img%2D1', SERVER_URL)).toEqual({ kind: 'note', id: 'img-1' });
  });

  it('rejects data, asset and non-api destinations', () => {
    expect(resolveTriliumImageTarget('data:image/png;base64,AAAA', SERVER_URL)).toBeNull();
    expect(resolveTriliumImageTarget('asset://abc123.png', SERVER_URL)).toBeNull();
    expect(resolveTriliumImageTarget('images/img-1', SERVER_URL)).toBeNull();
    expect(resolveTriliumImageTarget('/api/other/img-1', SERVER_URL)).toBeNull();
    expect(resolveTriliumImageTarget('//other.example/api/images/img-1', SERVER_URL)).toBeNull();
  });
});

describe('collectTriliumImageDestinations', () => {
  it('returns unique destinations in first-seen order', () => {
    const markdown = [
      '![A](api/images/img-1)',
      'text',
      '![B](api/images/img-1)',
      '![C](https://cdn.example/x.png)'
    ].join(' ');
    expect(collectTriliumImageDestinations(markdown)).toEqual(['api/images/img-1', 'https://cdn.example/x.png']);
  });
});

describe('fetchTriliumNoteImages', () => {
  it('fetches note and attachment images and assembles prepared images', async () => {
    const client = {
      fetchImageNoteContent: vi.fn().mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' }),
      fetchAttachmentContent: vi.fn().mockResolvedValue({ bytes: new Uint8Array([4, 5]), mimeType: 'image/jpeg' })
    };
    const notesById = new Map([['img-1', imageNote('img-1', 'cover.png')]]);

    const result = await fetchTriliumNoteImages({
      client: client as never,
      markdown: '![A](api/images/img-1) ![B](api/attachments/att-9)',
      notesById,
      serverUrl: SERVER_URL
    });

    expect(result.failuresByDestination.size).toBe(0);
    expect(result.imagesByDestination.get('api/images/img-1')).toMatchObject({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/png',
      originalName: 'cover.png'
    });
    expect(result.imagesByDestination.get('api/attachments/att-9')).toMatchObject({
      mimeType: 'image/jpeg',
      originalName: ''
    });
    expect(client.fetchImageNoteContent).toHaveBeenCalledWith('img-1');
    expect(client.fetchAttachmentContent).toHaveBeenCalledWith('att-9');
  });

  it('deduplicates repeated destinations into a single fetch', async () => {
    const client = {
      fetchImageNoteContent: vi.fn().mockResolvedValue({ bytes: new Uint8Array([1]), mimeType: 'image/png' }),
      fetchAttachmentContent: vi.fn()
    };

    await fetchTriliumNoteImages({
      client: client as never,
      markdown: '![A](api/images/img-1) ![B](api/images/img-1)',
      notesById: new Map(),
      serverUrl: SERVER_URL
    });

    expect(client.fetchImageNoteContent).toHaveBeenCalledTimes(1);
  });
});

describe('fetchTriliumNoteImages failure handling', () => {
  it('records fetch failures per destination and skips unresolved references', async () => {
    const client = {
      fetchImageNoteContent: vi.fn().mockRejectedValue(new Error('boom')),
      fetchAttachmentContent: vi.fn()
    };

    const result = await fetchTriliumNoteImages({
      client: client as never,
      markdown: '![A](api/images/img-1) ![B](https://cdn.example/x.png)',
      notesById: new Map(),
      serverUrl: SERVER_URL
    });

    expect(result.imagesByDestination.size).toBe(0);
    expect(result.failuresByDestination.get('api/images/img-1')).toBe('boom');
    expect(client.fetchAttachmentContent).not.toHaveBeenCalled();
  });

  it('falls back to a mime-derived name when the image note title has no extension', async () => {
    const client = {
      fetchImageNoteContent: vi.fn().mockResolvedValue({ bytes: new Uint8Array([9]), mimeType: 'image/png' }),
      fetchAttachmentContent: vi.fn()
    };
    const notesById = new Map([['img-2', imageNote('img-2', 'pastry')]]);

    const result = await fetchTriliumNoteImages({
      client: client as never,
      markdown: '![A](api/images/img-2)',
      notesById,
      serverUrl: SERVER_URL
    });

    expect(result.imagesByDestination.get('api/images/img-2')).toMatchObject({ originalName: '' });
  });
});
