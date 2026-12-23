import { isTriliumSettingsReady } from '../../../lib/core/import/triliumSettings.js';
import type {
  NativeTriliumConnectionResult,
  NativeTriliumImportPreviewResult,
  NativeTriliumImportResult,
  NativeTriliumListNotesResult,
  NativeTriliumNoteSummary,
  NativeTriliumSaveSettingsInput
} from '../../../lib/platform/nativeTriliumContract.js';

import {
  createTriliumEtapiClient,
  type TriliumEtapiClient,
  type TriliumEtapiNote
} from './triliumEtapiClient.js';
import { importScannedTriliumNote } from './triliumImportNotes.js';
import {
  describeEtapiError,
  loadExistingContentFingerprints,
  loadLiveImportNodeIds,
  scanTriliumTextNotes
} from './triliumNoteScan.js';
import {
  loadTriliumSettings,
  patchTriliumSettingsState,
  readTriliumToken,
  saveTriliumSettings
} from './triliumSettings.js';

export async function testTriliumConnection(input?: {
  settings?: NativeTriliumSaveSettingsInput;
}): Promise<NativeTriliumConnectionResult> {
  if (input?.settings) {
    saveTriliumSettings(input.settings);
  }
  const settings = loadTriliumSettings();
  const token = readTriliumToken().trim();
  if (!settings.serverUrl) {
    return failureResult('Enter a Trilium server URL.');
  }
  if (!token) {
    return failureResult('Paste the Trilium ETAPI token.');
  }
  const client = createTriliumEtapiClient(settings.serverUrl, token);
  try {
    const info = await client.fetchAppInfo();
    patchTriliumSettingsState({ enabled: true, validatedAt: new Date().toISOString() });
    return { appName: info.appName, appVersion: info.appVersion, error: null, ok: true };
  } catch (error) {
    patchTriliumSettingsState({ enabled: false, validatedAt: '' });
    return failureResult(describeEtapiError(error));
  }
}

function failureResult(error: string): NativeTriliumConnectionResult {
  return { appName: '', appVersion: '', error, ok: false };
}

export async function listTriliumNotes(): Promise<NativeTriliumListNotesResult> {
  try {
    const run = requireReadyTriliumClient();
    const notes = await run.client.listNotes();
    return { error: null, notes: notes.map(toNoteSummary), ok: true };
  } catch (error) {
    return { error: describeEtapiError(error), notes: [], ok: false };
  }
}

function toNoteSummary(note: TriliumEtapiNote): NativeTriliumNoteSummary {
  return {
    childNoteIds: note.childNoteIds,
    isProtected: note.isProtected,
    noteId: note.noteId,
    parentNoteIds: note.parentNoteIds,
    title: note.title,
    type: note.type
  };
}

export async function previewTriliumImport(): Promise<NativeTriliumImportPreviewResult> {
  const run = requireReadyTriliumClient();
  const scanned = await scanTriliumTextNotes(run.client);
  const existing = loadExistingContentFingerprints(scanned.notes.map((note) => note.sourceFingerprint));
  const notes = scanned.notes.map((note) => ({
    noteId: note.noteId,
    status: resolvePreviewStatus(existing, note.sourceFingerprint, note.contentFingerprint),
    title: note.title,
    type: note.triliumType
  }));
  return {
    changedCount: notes.filter((note) => note.status === 'changed').length,
    newCount: notes.filter((note) => note.status === 'new').length,
    noteCount: notes.length,
    notes,
    previewFailed: false,
    previewedAt: new Date().toISOString(),
    textNoteCount: scanned.notes.filter((note) => !note.container).length,
    unchangedCount: notes.filter((note) => note.status === 'unchanged').length
  };
}

function resolvePreviewStatus(
  existing: Map<string, string>,
  sourceFingerprint: string,
  contentFingerprint: string
): 'changed' | 'new' | 'unchanged' {
  const previous = existing.get(sourceFingerprint);
  if (previous === undefined) {
    return 'new';
  }
  return previous === contentFingerprint ? 'unchanged' : 'changed';
}

export async function runTriliumImport(): Promise<NativeTriliumImportResult> {
  const run = requireReadyTriliumClient();
  const scanned = await scanTriliumTextNotes(run.client);
  const sourceFingerprints = scanned.notes.map((note) => note.sourceFingerprint);
  const existing = loadExistingContentFingerprints(sourceFingerprints);
  const liveNodeIds = loadLiveImportNodeIds(sourceFingerprints);
  const importedAt = new Date().toISOString();
  const failedNotes = [...scanned.failures];
  const nodeIdsByNoteId = new Map<string, string>();
  let failedCount = failedNotes.length;
  let importedCount = 0;
  let skippedCount = 0;
  let updatedCount = 0;

  for (const note of scanned.notes) {
    const outcome = await importScannedTriliumNote({
      client: run.client,
      existing,
      importedAt,
      liveNodeIds,
      nodeIdsByNoteId,
      note,
      notesById: scanned.notesById,
      serverUrl: run.serverUrl
    });
    importedCount += outcome.imported;
    skippedCount += outcome.skipped;
    updatedCount += outcome.updated;
    failedCount += outcome.failedNotes.length;
    failedNotes.push(...outcome.failedNotes);
  }

  patchTriliumSettingsState({ lastSyncAt: importedAt });
  return {
    failedCount,
    failedNotes,
    importedCount,
    noteCount: scanned.notes.length,
    skippedCount,
    status: 'completed',
    syncedAt: importedAt,
    updatedCount
  };
}

function requireReadyTriliumClient(): { client: TriliumEtapiClient; serverUrl: string } {
  const settings = loadTriliumSettings();
  const token = readTriliumToken().trim();
  if (!isTriliumSettingsReady(settings)) {
    throw new Error('Trilium is not connected. Test the connection first.');
  }
  if (!token) {
    throw new Error('Trilium ETAPI token is missing.');
  }
  return { client: createTriliumEtapiClient(settings.serverUrl, token), serverUrl: settings.serverUrl };
}
