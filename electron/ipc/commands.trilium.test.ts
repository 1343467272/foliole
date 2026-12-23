// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

import { handleInvokeRequest } from './commands.js';

const {
  listTriliumNotes,
  loadTriliumSettings,
  mockWindow,
  patchTriliumSettingsState,
  previewTriliumImport,
  runTriliumImport,
  saveTriliumSettings,
  testTriliumConnection,
  readTriliumToken
} = vi.hoisted(() => ({
  listTriliumNotes: vi.fn(),
  loadTriliumSettings: vi.fn(),
  mockWindow: {
    close: vi.fn(),
    isDestroyed: vi.fn(() => false),
    isMaximized: vi.fn(() => false),
    maximize: vi.fn(),
    minimize: vi.fn(),
    unmaximize: vi.fn(),
    webContents: { send: vi.fn(), toggleDevTools: vi.fn() }
  },
  patchTriliumSettingsState: vi.fn(),
  previewTriliumImport: vi.fn(),
  runTriliumImport: vi.fn(),
  saveTriliumSettings: vi.fn(),
  testTriliumConnection: vi.fn(),
  readTriliumToken: vi.fn()
}));

vi.mock('electron', () => ({
  BrowserWindow: {
    fromWebContents: vi.fn(() => mockWindow),
    getAllWindows: vi.fn(() => [mockWindow]),
    getFocusedWindow: vi.fn(() => mockWindow)
  },
  app: { exit: vi.fn(), getVersion: () => '1.0.0', relaunch: vi.fn() },
  dialog: { showOpenDialog: vi.fn() },
  shell: { openExternal: vi.fn(), openPath: vi.fn() }
}));
vi.mock('../import/trilium/triliumImport.js', () => ({
  listTriliumNotes,
  previewTriliumImport,
  runTriliumImport,
  testTriliumConnection
}));
vi.mock('../import/trilium/triliumSettings.js', () => ({
  loadTriliumSettings,
  patchTriliumSettingsState,
  readTriliumToken,
  saveTriliumSettings
}));
vi.mock('./menu.js', () => ({ syncAppMenuState: vi.fn() }));
vi.mock('./paths.js', () => ({
  resolveAppPaths: vi.fn().mockReturnValue({
    app_cache_dir: '/cache',
    app_config_dir: '/config',
    app_data_dir: '/data',
    app_log_dir: '/log'
  })
}));
vi.mock('./storage.js', () => ({
  loadAppSettingsState: vi.fn().mockResolvedValue({}),
  saveAppSettingsState: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../reviewSchedulerSettings.js', () => ({
  loadReviewSchedulerSettings: vi.fn().mockReturnValue({}),
  saveReviewSchedulerSettings: vi.fn().mockReturnValue({})
}));
vi.mock('./boot.js', () => ({ bootReport: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./review.js', () => ({
  reviewGrade: vi.fn().mockReturnValue({ reviewed_at: '2026-03-04T00:00:00.000Z', card: {} }),
  reviewPreview: vi.fn().mockReturnValue(null)
}));
vi.mock('./storageCommands.js', () => ({
  handleStorageCommand: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../import/keepImportService.js', () => ({ previewKeepImportRule: vi.fn() }));
vi.mock('./importTextFile.js', () => ({
  runTextFileImport: vi.fn(),
  selectImportTextFile: vi.fn()
}));
vi.mock('./importClipboard.js', () => ({ runClipboardImport: vi.fn() }));
vi.mock('./importDirectory.js', () => ({ runDirectoryImport: vi.fn() }));
vi.mock('./fonts.js', () => ({ listSystemFonts: vi.fn() }));
vi.mock('./readwiseReaderSetup.js', () => ({ inspectReadwiseReaderSetup: vi.fn() }));
vi.mock('../import/readwiseReaderImportRun.js', () => ({
  cancelReadwiseReaderImport: vi.fn(),
  runReadwiseReaderImport: vi.fn()
}));
vi.mock('../import/readwiseSyncPreview.js', () => ({ previewReadwiseReaderImport: vi.fn() }));
vi.mock('../import/readwiseImportCleanup.js', () => ({
  previewReadwiseImportCleanup: vi.fn(),
  runReadwiseImportCleanup: vi.fn()
}));
vi.mock('../import/readwiseBookManualActions.js', () => ({
  loadReadwiseBookEpub: vi.fn(),
  openReadwiseBookDownload: vi.fn()
}));
vi.mock('../import/readwiseBookImportReset.js', () => ({ resetReadwiseBookImport: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  testTriliumConnection.mockResolvedValue({
    appName: 'Trilium Notes',
    appVersion: '0.92.2',
    error: null,
    ok: true
  });
  previewTriliumImport.mockResolvedValue({
    changedCount: 0,
    newCount: 0,
    noteCount: 0,
    notes: [],
    previewFailed: false,
    previewedAt: '2026-05-11T00:00:00.000Z',
    textNoteCount: 0,
    unchangedCount: 0
  });
  runTriliumImport.mockResolvedValue({
    failedCount: 0,
    failedNotes: [],
    importedCount: 1,
    noteCount: 1,
    skippedCount: 0,
    status: 'completed',
    syncedAt: '2026-05-11T00:00:00.000Z',
    updatedCount: 0
  });
  listTriliumNotes.mockResolvedValue({
    error: null,
    notes: [
      {
        childNoteIds: [],
        isProtected: false,
        noteId: 'note-1',
        parentNoteIds: ['root'],
        title: 'First',
        type: 'text'
      }
    ],
    ok: true
  });
  loadTriliumSettings.mockReturnValue({
    enabled: true,
    hasToken: true,
    importSubtreeNoteId: '',
    selectedNoteIds: [],
    lastSyncAt: '',
    serverUrl: 'http://localhost:37840',
    updatedAt: '2026-05-11T00:00:00.000Z',
    validatedAt: '2026-05-11T00:00:00.000Z'
  });
  saveTriliumSettings.mockReturnValue(loadTriliumSettings());
});

it('routes Trilium connection test through native invoke', async () => {
  await expect(
    handleInvokeRequest({
      command: 'test_trilium_connection',
      args: { settings: { serverUrl: 'http://localhost:37840', token: 'secret' } }
    })
  ).resolves.toMatchObject({ ok: true, appName: 'Trilium Notes' });
  expect(testTriliumConnection).toHaveBeenCalledWith({
    settings: { serverUrl: 'http://localhost:37840', token: 'secret' }
  });
});

it('routes Trilium preview and run through native invoke and notifies workspace changes', async () => {
  await expect(handleInvokeRequest({ command: 'preview_trilium_import', args: {} }))
    .resolves.toMatchObject({ noteCount: 0 });
  expect(previewTriliumImport).toHaveBeenCalledTimes(1);

  await expect(handleInvokeRequest({ command: 'run_trilium_import', args: {} }))
    .resolves.toMatchObject({ importedCount: 1, status: 'completed' });
  expect(runTriliumImport).toHaveBeenCalledTimes(1);
  expect(mockWindow.webContents.send).toHaveBeenCalledWith('foliole:workspace-content-changed', {
    scope: 'workspace'
  });
});

it('routes the Trilium note list through native invoke', async () => {
  await expect(handleInvokeRequest({ command: 'list_trilium_notes', args: {} }))
    .resolves.toMatchObject({ ok: true, error: null });
  expect(listTriliumNotes).toHaveBeenCalledTimes(1);
});

// NOTE: load/save Trilium settings are storage-route commands. They are not
// exercised here because the IPC harness mocks the storage dispatcher, matching
// the Readwise IPC test precedent; their persistence semantics are covered by
// electron/import/trilium/triliumSettings.test.ts and their registry routing by
// the command route contract.
