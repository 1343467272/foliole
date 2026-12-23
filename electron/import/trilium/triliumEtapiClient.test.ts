// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';

import {
  createTriliumEtapiClient,
  TriliumEtapiError
} from './triliumEtapiClient.js';

const TOKEN = 'test-etapi-token';

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    status
  });
}

describe('app-info requests', () => {
  it('fetches app-info with ETAPI auth header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ appName: 'Trilium Notes', appVersion: '0.92.2' }));
    const client = createTriliumEtapiClient('http://localhost:37840/', TOKEN, { fetchImpl: fetchMock as never });

    await expect(client.fetchAppInfo()).resolves.toEqual({ appName: 'Trilium Notes', appVersion: '0.92.2' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:37840/etapi/app-info');
    expect((init.headers as Record<string, string>).Authorization).toBe(TOKEN);
  });

  it('rejects bad JSON responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('<html>oops</html>', { status: 200 }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).rejects.toMatchObject({ kind: 'invalid_response' });
  });
});

describe('error mapping', () => {
  it('maps HTTP 401 to unauthorized', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 401 }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).rejects.toMatchObject({ kind: 'unauthorized' });
  });

  it('maps other non-2xx responses to http errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 500 }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).rejects.toMatchObject({ kind: 'http', status: 500 });
  });

  it('maps fetch network failures to unreachable', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('maps abort timeouts to timeout errors', async () => {
    const abortError = new Error('timed out');
    abortError.name = 'TimeoutError';
    const fetchMock = vi.fn().mockRejectedValue(abortError);
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).rejects.toMatchObject({ kind: 'timeout' });
  });
});

describe('notes and content requests', () => {
  it('lists notes and normalizes entries', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      notes: [
        { noteId: 'note-1', title: 'First', type: 'text', isProtected: false, parentNoteIds: ['root'], childNoteIds: [] }
      ]
    }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });

    const notes = await client.listNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]!).toMatchObject({ noteId: 'note-1', title: 'First', type: 'text', isProtected: false });
    expect(notes[0]!.parentNoteIds).toEqual(['root']);
  });

  it('drops malformed note entries', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ notes: [{ noteId: 42 }, {}] }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.listNotes()).resolves.toEqual([]);
  });

  it('normalizes array values defensively', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      notes: [{ noteId: 'x', title: 'X', childNoteIds: [1, 'ok'], parentNoteIds: 'nope' }]
    }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    const notes = await client.listNotes();
    expect(notes[0]).toMatchObject({ childNoteIds: ['ok'], parentNoteIds: [] });
  });

  it('fetches note content as text with auth header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('<h1>Hello</h1>', { status: 200 }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchNoteContent('note-1')).resolves.toBe('<h1>Hello</h1>');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:37840/etapi/notes/note-1/content');
    expect((init.headers as Record<string, string>).Authorization).toBe(TOKEN);
  });
});
describe('fork compatibility', () => {
  it('defaults appName when app-info omits it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ appVersion: '0.105.0' }));
    const client = createTriliumEtapiClient('http://127.0.0.1:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchAppInfo()).resolves.toEqual({ appName: 'Trilium Notes', appVersion: '0.105.0' });
  });

  it('retries note listing with a required search query and reads the results field', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 'SEARCH_QUERY_PARAM_MANDATORY', message: "search", status: 400 }, 400))
      .mockResolvedValueOnce(jsonResponse({
        results: [{ noteId: 'note-9', title: 'Plan', type: 'text', isProtected: false, parentNoteIds: ['root'], childNoteIds: [] }]
      }));
    const client = createTriliumEtapiClient('http://127.0.0.1:37840', TOKEN, { fetchImpl: fetchMock as never });

    const notes = await client.listNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]!).toMatchObject({ noteId: 'note-9', title: 'Plan', type: 'text' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [secondUrl] = fetchMock.mock.calls[1] as [string];
    expect(secondUrl).toBe('http://127.0.0.1:37840/etapi/notes?search=note.type:text');
  });
});

describe('binary content requests', () => {
  it('fetches image note content as bytes with an image accept header', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fetchMock = vi.fn().mockResolvedValue(new Response(bytes, {
      headers: { 'content-type': 'image/png' },
      status: 200
    }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });

    await expect(client.fetchImageNoteContent('img-1')).resolves.toEqual({
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimeType: 'image/png'
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:37840/etapi/notes/img-1/content');
    expect((init.headers as Record<string, string>).Accept).toBe('image/*');
    expect((init.headers as Record<string, string>).Authorization).toBe(TOKEN);
  });

  it('fetches attachment content as bytes and strips content-type parameters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]), {
      headers: { 'content-type': 'image/jpeg; charset=binary' },
      status: 200
    }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });

    await expect(client.fetchAttachmentContent('att-2')).resolves.toMatchObject({ mimeType: 'image/jpeg' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:37840/etapi/attachments/att-2/content');
    expect((init.headers as Record<string, string>).Accept).toBe('image/*');
  });

  it('rejects binary requests with unauthorized responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 401 }));
    const client = createTriliumEtapiClient('http://localhost:37840', TOKEN, { fetchImpl: fetchMock as never });
    await expect(client.fetchImageNoteContent('img-1')).rejects.toMatchObject({ kind: 'unauthorized' });
  });
});

it('TriliumEtapiError carries kind and status', () => {
  const error = new TriliumEtapiError('http', 'boom', 500);
  expect(error.kind).toBe('http');
  expect(error.status).toBe(500);
  expect(error.message).toBe('boom');
});