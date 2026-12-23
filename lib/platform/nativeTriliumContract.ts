export interface NativeTriliumSettings {
  enabled: boolean;
  serverUrl: string;
  importSubtreeNoteId: string;
  selectedNoteIds: string[];
  validatedAt: string;
  lastSyncAt: string;
  hasToken: boolean;
  updatedAt: string;
}

export interface NativeTriliumSaveSettingsInput {
  enabled?: boolean;
  importSubtreeNoteId?: string;
  selectedNoteIds?: string[];
  serverUrl: string;
  token: string;
}

export interface NativeTriliumConnectionResult {
  appName: string;
  appVersion: string;
  error: string | null;
  ok: boolean;
}

export type NativeTriliumPreviewNoteStatus = 'changed' | 'new' | 'unchanged';

export interface NativeTriliumImportPreviewNote {
  noteId: string;
  status: NativeTriliumPreviewNoteStatus;
  title: string;
  type: string;
}

export interface NativeTriliumImportPreviewResult {
  changedCount: number;
  newCount: number;
  noteCount: number;
  notes: NativeTriliumImportPreviewNote[];
  previewFailed: boolean;
  previewedAt: string;
  textNoteCount: number;
  unchangedCount: number;
}

export interface NativeTriliumImportFailedNote {
  noteId: string;
  reason: string;
  title: string;
}

export interface NativeTriliumNoteSummary {
  childNoteIds: string[];
  isProtected: boolean;
  noteId: string;
  parentNoteIds: string[];
  title: string;
  type: string;
}

export interface NativeTriliumListNotesResult {
  error: string | null;
  notes: NativeTriliumNoteSummary[];
  ok: boolean;
}

export interface NativeTriliumImportResult {
  failedCount: number;
  failedNotes: NativeTriliumImportFailedNote[];
  importedCount: number;
  noteCount: number;
  skippedCount: number;
  status: 'completed' | 'failed';
  syncedAt: string;
  updatedCount: number;
}
