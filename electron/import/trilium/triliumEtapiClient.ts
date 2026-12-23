const DEFAULT_TIMEOUT_MS = 10_000;

export type TriliumEtapiErrorKind =
  | 'http'
  | 'invalid_response'
  | 'timeout'
  | 'unauthorized'
  | 'unreachable';

export class TriliumEtapiError extends Error {
  readonly kind: TriliumEtapiErrorKind;
  readonly status: number | null;

  constructor(kind: TriliumEtapiErrorKind, message: string, status: number | null = null) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export interface TriliumEtapiNote {
  attributes: unknown[];
  childNoteIds: string[];
  dateCreated: string;
  dateModified: string;
  isProtected: boolean;
  mime: string;
  noteId: string;
  parentNoteIds: string[];
  title: string;
  type: string;
  utcDateCreated: string;
  utcDateModified: string;
}

export interface TriliumAppInfo {
  appName: string;
  appVersion: string;
}

export interface TriliumBinaryContent {
  bytes: Uint8Array;
  mimeType: string;
}

interface EtapiClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface TriliumEtapiClient {
  fetchAppInfo: () => Promise<TriliumAppInfo>;
  fetchAttachmentContent: (attachmentId: string) => Promise<TriliumBinaryContent>;
  fetchImageNoteContent: (noteId: string) => Promise<TriliumBinaryContent>;
  fetchNoteContent: (noteId: string) => Promise<string>;
  listNotes: () => Promise<TriliumEtapiNote[]>;
}

function resolveEtapiUrl(serverUrl: string, path: string) {
  const base = serverUrl.trim().replace(/\/+$/, '');
  return `${base}/etapi${path}`;
}

function normalizeNote(value: unknown): TriliumEtapiNote | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const payload = value as Record<string, unknown>;
  if (typeof payload.noteId !== 'string' || typeof payload.title !== 'string') {
    return null;
  }
  return {
    attributes: Array.isArray(payload.attributes) ? payload.attributes : [],
    childNoteIds: readStringArray(payload.childNoteIds),
    dateCreated: readString(payload.dateCreated),
    dateModified: readString(payload.dateModified),
    isProtected: payload.isProtected === true,
    mime: readString(payload.mime),
    noteId: payload.noteId,
    parentNoteIds: readStringArray(payload.parentNoteIds),
    title: payload.title,
    type: readString(payload.type),
    utcDateCreated: readString(payload.utcDateCreated),
    utcDateModified: readString(payload.utcDateModified)
  };
}

function readStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function readJson(response: Response) {
  return response.json().catch(() => {
    throw new TriliumEtapiError('invalid_response', 'Trilium ETAPI returned a non-JSON response.', response.status);
  });
}

async function readBinaryContent(response: Response): Promise<TriliumBinaryContent> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const mimeType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return { bytes, mimeType };
}

interface EtapiRequester {
  readBinary: (path: string) => Promise<TriliumBinaryContent>;
  readListPayload: (path: string) => Promise<Record<string, unknown>>;
  request: (path: string, accept: string, options?: { tolerateBadRequest?: boolean }) => Promise<Response>;
}

function createEtapiRequester(input: {
  fetchImpl: typeof fetch;
  serverUrl: string;
  timeoutMs: number;
  token: string;
}): EtapiRequester {
  async function request(path: string, accept: string, options: { tolerateBadRequest?: boolean } = {}) {
    let response: Response;
    try {
      response = await input.fetchImpl(resolveEtapiUrl(input.serverUrl, path), {
        headers: { Accept: accept, Authorization: input.token },
        signal: AbortSignal.timeout(input.timeoutMs)
      });
    } catch (error) {
      throw mapFetchError(error);
    }
    if (response.status === 401 || response.status === 403) {
      throw new TriliumEtapiError('unauthorized', 'Trilium ETAPI rejected the token.', response.status);
    }
    if (!response.ok && !(options.tolerateBadRequest && response.status === 400)) {
      throw new TriliumEtapiError('http', `Trilium ETAPI returned HTTP ${response.status}.`, response.status);
    }
    return response;
  }

  async function readListPayload(path: string) {
    const response = await request(path, 'application/json', { tolerateBadRequest: true });
    return (await readJson(response)) as Record<string, unknown>;
  }

  async function readBinary(path: string) {
    const response = await request(path, 'image/*');
    return readBinaryContent(response);
  }

  return { readBinary, readListPayload, request };
}

export function createTriliumEtapiClient(
  serverUrl: string,
  token: string,
  options: EtapiClientOptions = {}
): TriliumEtapiClient {
  const requester = createEtapiRequester({
    fetchImpl: options.fetchImpl ?? globalThis.fetch.bind(globalThis),
    serverUrl,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    token
  });

  return {
    async fetchAppInfo() {
      const response = await requester.request('/app-info', 'application/json');
      const payload = (await readJson(response)) as Record<string, unknown>;
      if (typeof payload.appVersion !== 'string') {
        throw new TriliumEtapiError('invalid_response', 'Trilium app-info response is missing fields.');
      }
      return {
        appName: typeof payload.appName === 'string' ? payload.appName : 'Trilium Notes',
        appVersion: payload.appVersion
      };
    },
    async fetchNoteContent(noteId: string) {
      const response = await requester.request(`/notes/${encodeURIComponent(noteId)}/content`, 'text/html, text/plain');
      return response.text();
    },
    async fetchImageNoteContent(noteId: string) {
      return requester.readBinary(`/notes/${encodeURIComponent(noteId)}/content`);
    },
    async fetchAttachmentContent(attachmentId: string) {
      return requester.readBinary(`/attachments/${encodeURIComponent(attachmentId)}/content`);
    },
    async listNotes() {
      const initial = await requester.readListPayload('/notes');
      const payload = requiresSearchQuery(initial)
        ? await requester.readListPayload('/notes?search=note.type:text')
        : initial;
      const entries = Array.isArray(payload.notes)
        ? payload.notes
        : Array.isArray(payload.results)
          ? payload.results
          : [];
      return entries
        .map(normalizeNote)
        .filter((note): note is TriliumEtapiNote => note !== null);
    }
  };
}

function requiresSearchQuery(payload: Record<string, unknown>) {
  return payload.code === 'SEARCH_QUERY_PARAM_MANDATORY';
}

function mapFetchError(error: unknown): TriliumEtapiError {
  if (error instanceof TriliumEtapiError) {
    return error;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new TriliumEtapiError('timeout', 'Trilium ETAPI did not respond in time.');
  }
  return new TriliumEtapiError('unreachable', 'Trilium server is unreachable.');
}
