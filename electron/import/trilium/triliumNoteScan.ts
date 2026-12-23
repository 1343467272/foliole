import { convertHtmlToMarkdownCompatible } from '../../../lib/core/import/htmlToMarkdownCompatible.js';
import {
  createTriliumContentFingerprint,
  createTriliumSourceFingerprint
} from '../../../lib/core/import/triliumFingerprint.js';
import { openDatabaseConnection } from '../../database/connection.js';

import {
  TriliumEtapiError,
  type TriliumEtapiClient,
  type TriliumEtapiNote
} from './triliumEtapiClient.js';
import { loadTriliumSettings } from './triliumSettings.js';
import {
  buildCheckedImportEntries,
  buildSubtreeImportEntries,
  type TriliumSubtreeEntry
} from './triliumSubtree.js';

const CONTENT_FETCH_CONCURRENCY = 4;

export interface ScannedTriliumNote {
  container: boolean;
  contentFingerprint: string;
  markdown: string;
  noteId: string;
  parentNoteId: string | null;
  sourceFingerprint: string;
  title: string;
  triliumType: string;
}

export interface TriliumNoteFailure {
  noteId: string;
  reason: string;
  title: string;
}

export interface ScannedTriliumNotes {
  failures: TriliumNoteFailure[];
  notes: ScannedTriliumNote[];
  notesById: Map<string, TriliumEtapiNote>;
}

interface ScannedNoteFetchResult {
  kind: 'container' | 'empty' | 'error' | 'ok';
  container: boolean;
  markdown: string;
  note: TriliumEtapiNote;
  parentNoteId: string | null;
  reason?: string;
}

function buildContainerMarkdown(title: string) {
  return `# ${title.trim() || 'Untitled'}`;
}

export async function scanTriliumTextNotes(client: TriliumEtapiClient): Promise<ScannedTriliumNotes> {
  const settings = loadTriliumSettings();
  const notes = await client.listNotes();
  const included = resolveImportableNotes(notes, {
    importSubtreeNoteId: settings.importSubtreeNoteId,
    selectedNoteIds: settings.selectedNoteIds
  });
  const fetched = await mapWithConcurrency(included, CONTENT_FETCH_CONCURRENCY, async (entry): Promise<ScannedNoteFetchResult> => {
    const { container, hasInSubtreeChildren, note, parentNoteId } = entry;
    if (container) {
      return { container, kind: 'container', markdown: buildContainerMarkdown(note.title), note, parentNoteId };
    }
    try {
      const html = await client.fetchNoteContent(note.noteId);
      const { content } = convertHtmlToMarkdownCompatible(html);
      const markdown = content.trim();
      if (!markdown && hasInSubtreeChildren) {
        return { container: true, kind: 'container', markdown: buildContainerMarkdown(note.title), note, parentNoteId };
      }
      return { container: false, kind: markdown ? 'ok' : 'empty', markdown, note, parentNoteId };
    } catch (error) {
      return { container: false, kind: 'error', markdown: '', note, parentNoteId, reason: describeEtapiError(error) };
    }
  });
  return collectScannedNotes(fetched, notes);
}

function collectScannedNotes(
  fetched: Array<{
    kind: 'container' | 'empty' | 'error' | 'ok';
    container: boolean;
    markdown: string;
    note: TriliumEtapiNote;
    parentNoteId: string | null;
    reason?: string;
  }>,
  allNotes: TriliumEtapiNote[]
): ScannedTriliumNotes {
  const failures: TriliumNoteFailure[] = [];
  const notes: ScannedTriliumNote[] = [];
  for (const entry of fetched) {
    if (entry.kind === 'error') {
      failures.push({ noteId: entry.note.noteId, reason: entry.reason ?? 'Unknown Trilium error.', title: entry.note.title });
      continue;
    }
    if (entry.kind === 'empty' || !entry.markdown) {
      continue;
    }
    notes.push({
      container: entry.container,
      contentFingerprint: createTriliumContentFingerprint(entry.markdown),
      markdown: entry.markdown,
      noteId: entry.note.noteId,
      parentNoteId: entry.parentNoteId,
      sourceFingerprint: createTriliumSourceFingerprint(entry.note.noteId),
      title: entry.note.title,
      triliumType: entry.note.type
    });
  }
  return { failures, notes, notesById: new Map(allNotes.map((note) => [note.noteId, note])) };
}

function resolveImportableNotes(
  notes: TriliumEtapiNote[],
  scope: { importSubtreeNoteId: string; selectedNoteIds: string[] }
): TriliumSubtreeEntry[] {
  if (scope.importSubtreeNoteId && scope.selectedNoteIds.length === 0) {
    return buildSubtreeImportEntries(notes, scope.importSubtreeNoteId);
  }
  if (scope.selectedNoteIds.length > 0) {
    return buildCheckedImportEntries(notes, new Set(scope.selectedNoteIds));
  }
  return notes
    .filter((note) => note.type === 'text' && !note.isProtected)
    .map((note) => ({ container: false, hasInSubtreeChildren: false, note, parentNoteId: null }));
}

export function loadExistingContentFingerprints(sourceFingerprints: string[]) {
  const driver = openDatabaseConnection().driver;
  const existing = new Map<string, string>();
  for (const sourceFingerprint of sourceFingerprints) {
    const row = driver.queryOne<{ last_content_fingerprint: string }>(
      `SELECT s.last_content_fingerprint
       FROM import_sources s
       JOIN nodes n ON n.id = s.latest_node_id AND n.deleted_at IS NULL
       WHERE s.source_fingerprint = ?`,
      [sourceFingerprint]
    );
    if (row) {
      existing.set(sourceFingerprint, row.last_content_fingerprint);
    }
  }
  return existing;
}

export function loadLiveImportNodeIds(sourceFingerprints: string[]) {
  const driver = openDatabaseConnection().driver;
  const nodeIds = new Map<string, string>();
  for (const sourceFingerprint of sourceFingerprints) {
    const row = driver.queryOne<{ node_id: string }>(
      `SELECT n.id AS node_id
       FROM import_sources s
       JOIN nodes n ON n.id = s.latest_node_id AND n.deleted_at IS NULL
       WHERE s.source_fingerprint = ?`,
      [sourceFingerprint]
    );
    if (row?.node_id) {
      nodeIds.set(sourceFingerprint, row.node_id);
    }
  }
  return nodeIds;
}

export async function mapWithConcurrency<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function pump() {
    while (true) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) {
        return;
      }
      results[index] = await worker(item);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => pump()));
  return results;
}

export function describeEtapiError(error: unknown) {
  if (error instanceof TriliumEtapiError) {
    switch (error.kind) {
      case 'unauthorized':
        return 'Trilium rejected the ETAPI token.';
      case 'timeout':
        return 'Trilium did not respond in time.';
      case 'unreachable':
        return 'Trilium server is unreachable.';
      case 'http':
        return `Trilium returned HTTP ${error.status}.`;
      case 'invalid_response':
        return 'Trilium returned an unexpected response.';
    }
  }
  return errorMessage(error);
}

function errorMessage(error: unknown) {
  return error instanceof Error && error.message.trim() ? error.message : 'Unknown Trilium error.';
}
