import type { PreparedImportRecord } from '../../../lib/core/import/contract.js';
import { IMPORT_PROVIDER_TRILIUM_ETAPI } from '../../../lib/core/import/contract.js';
import type { NativeTriliumImportFailedNote } from '../../../lib/platform/nativeTriliumContract.js';
import { runPreparedImport } from '../../database/importPipeline.js';

import type { TriliumEtapiClient, TriliumEtapiNote } from './triliumEtapiClient.js';
import { importTriliumNoteImages } from './triliumImportImages.js';
import { describeEtapiError, type ScannedTriliumNote } from './triliumNoteScan.js';

export interface TriliumNoteImportOutcome {
  failedNotes: NativeTriliumImportFailedNote[];
  imported: number;
  skipped: number;
  updated: number;
}

function buildTriliumPreparedRecord(
  note: ScannedTriliumNote,
  importedAt: string,
  options: { targetParentNodeId: string | null }
): PreparedImportRecord {
  return {
    content: note.markdown,
    contentFingerprint: note.contentFingerprint,
    degradedReason: null,
    hideTitleHeading: note.container,
    importedAt,
    nodeTitle: note.title,
    provider: IMPORT_PROVIDER_TRILIUM_ETAPI,
    sourceFingerprint: note.sourceFingerprint,
    sourceKind: 'text',
    sourceLocator: `trilium://${note.noteId}`,
    sourceName: note.title,
    targetParentNodeId: options.targetParentNodeId
  };
}

export async function importScannedTriliumNote(input: {
  client: TriliumEtapiClient;
  existing: Map<string, string>;
  importedAt: string;
  liveNodeIds: Map<string, string>;
  nodeIdsByNoteId: Map<string, string>;
  note: ScannedTriliumNote;
  notesById: Map<string, TriliumEtapiNote>;
  serverUrl: string;
}): Promise<TriliumNoteImportOutcome> {
  const { importedAt, liveNodeIds, nodeIdsByNoteId, note } = input;
  if (input.existing.get(note.sourceFingerprint) === note.contentFingerprint) {
    const existingNodeId = liveNodeIds.get(note.sourceFingerprint);
    if (existingNodeId) {
      nodeIdsByNoteId.set(note.noteId, existingNodeId);
    }
    return { failedNotes: [], imported: 0, skipped: 1, updated: 0 };
  }
  try {
    const targetParentNodeId = note.parentNoteId ? (nodeIdsByNoteId.get(note.parentNoteId) ?? null) : null;
    const record = runPreparedImport(buildTriliumPreparedRecord(note, importedAt, { targetParentNodeId }));
    const outcome: TriliumNoteImportOutcome = { failedNotes: [], imported: 0, skipped: 0, updated: 0 };
    if (record.resultStatus === 'failed') {
      outcome.failedNotes.push({ noteId: note.noteId, reason: record.failureReason ?? 'Import failed.', title: note.title });
    } else if (record.duplicateSemantic === 'new') {
      outcome.imported = 1;
    } else if (record.duplicateSemantic === 'updated') {
      outcome.updated = 1;
    } else {
      outcome.skipped = 1;
    }
    if (record.nodeId && record.resultStatus !== 'failed' && record.duplicateSemantic !== 'duplicate') {
      nodeIdsByNoteId.set(note.noteId, record.nodeId);
      if (!note.container) {
        await importTriliumNoteImages({
          client: input.client,
          importedAt,
          markdown: note.markdown,
          notesById: input.notesById,
          record,
          serverUrl: input.serverUrl,
          title: note.title
        });
      }
    }
    return outcome;
  } catch (error) {
    return {
      failedNotes: [{ noteId: note.noteId, reason: describeEtapiError(error), title: note.title }],
      imported: 0,
      skipped: 0,
      updated: 0
    };
  }
}
