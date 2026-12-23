import { expect, test, type Page } from '@playwright/test';

async function installMockDesktopRuntime(page: Page) {
  await page.addInitScript(() => {
    const notes = [
      { childNoteIds: ['note-1'], isProtected: false, noteId: 'root', parentNoteIds: [], title: 'root', type: 'text' },
      { childNoteIds: ['note-2'], isProtected: false, noteId: 'note-1', parentNoteIds: ['root'], title: 'Reading', type: 'text' },
      { childNoteIds: [], isProtected: false, noteId: 'note-2', parentNoteIds: ['note-1'], title: 'Highlight', type: 'text' },
      { childNoteIds: [], isProtected: false, noteId: 'note-3', parentNoteIds: ['root'], title: 'Image', type: 'image' }
    ];
    let settings = {
      enabled: true,
      hasToken: true,
      importSubtreeNoteId: '',
      lastSyncAt: '2026-01-02T00:00:00.000Z',
      selectedNoteIds: [],
      serverUrl: 'http://localhost:37840',
      updatedAt: '2026-01-01T00:00:00.000Z',
      validatedAt: '2026-01-01T00:00:00.000Z'
    };
    const invoke = (command, args) => {
      switch (command) {
        case 'window_is_maximized': return false;
        case 'load_app_settings_state': return {};
        case 'save_app_settings_state': return null;
        case 'load_workspace_snapshot': return { activeNodeId: null, nodeOrder: [], nodesById: {}, trashedNodeIds: [] };
        case 'load_reading_progress':
        case 'boot_report':
        case 'load_import_manager_settings':
        case 'load_library_path_settings':
        case 'load_external_search_folders': return null;
        case 'load_trilium_settings': return settings;
        case 'save_trilium_settings': settings = { ...settings, ...(args?.settings ?? {}) }; return settings;
        case 'test_trilium_connection': return { appName: 'Trilium Notes', appVersion: '0.92.2', error: null, ok: true };
        case 'list_trilium_notes': return { error: null, notes, ok: true };
        case 'run_trilium_import': return { failedCount: 1, failedNotes: [{ noteId: 'note-4', reason: 'empty content', title: 'Draft' }], importedCount: 3, noteCount: 4, skippedCount: 0, status: 'completed', syncedAt: '2026-01-02T00:00:00.000Z', updatedCount: 0 };
        default: return {};
      }
    };
    window.electronAPI = { invoke, onNativeMenuCommand: () => () => undefined, onWindowResized: () => () => undefined };
  });
}

async function openTriliumSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Trilium' }).click();
  return page.getByRole('dialog', { name: 'Trilium' });
}

test('Trilium source shows connection fields, imports notes, and applies an import scope', async ({ page }) => {
  await installMockDesktopRuntime(page);
  await page.goto('/');

  const dialog = await openTriliumSettings(page);
  await expect(dialog.getByRole('heading', { name: 'Trilium', exact: true, level: 2 })).toBeVisible();
  const serverUrlInput = dialog.getByLabel('Server URL');
  await expect(serverUrlInput).toHaveValue('http://localhost:37840');
  await expect(dialog.getByLabel('ETAPI token')).toBeVisible();

  const importButton = dialog.getByRole('button', { name: 'Import notes' });
  await expect(importButton).toBeEnabled();
  await importButton.click();
  await expect(dialog.getByText('Imported 3, updated 0, skipped 0, failed 1.').first()).toBeVisible();

  const tokenInput = dialog.getByLabel('ETAPI token');
  await tokenInput.fill('test-secret-token');
  await dialog.getByRole('button', { name: 'Test connection' }).click();
  await expect(dialog.getByText('Connected to Trilium Notes 0.92.2.')).toBeVisible();

  const chooseButton = dialog.getByRole('button', { name: 'Choose…' });
  await expect(chooseButton).toBeEnabled();
  await chooseButton.click();
  const picker = page.getByRole('dialog', { name: 'Import scope' });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('radio', { name: 'Reading' })).toBeVisible();
  await picker.getByRole('radio', { name: 'Reading' }).click();
  await picker.screenshot({ path: '.tmp/artifacts/settings-trilium-scope-web.png' });
  await picker.getByRole('button', { name: 'Apply' }).click();
  await expect(picker).not.toBeVisible();
  await expect(dialog.getByText('Subtree: Reading')).toBeVisible();

  await chooseButton.click();
  const reopened = page.getByRole('dialog', { name: 'Import scope' });
  await expect(reopened).toBeVisible();
  await reopened.getByRole('button', { name: 'Specific notes' }).click();
  await expect(reopened.getByRole('checkbox', { name: 'Highlight' })).toBeVisible();
  await expect(reopened.getByRole('checkbox', { name: 'Image' })).toBeDisabled();
  await reopened.getByRole('checkbox', { name: 'Highlight' }).click();
  await reopened.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog.getByText('1 notes selected')).toBeVisible();

  await dialog.getByRole('button', { name: 'Import all' }).click();
  await expect(dialog.getByText('All notes')).toBeVisible();

  const screenshot = await dialog.screenshot({
    path: '.tmp/artifacts/settings-trilium-web.png'
  });
  await test.info().attach('settings-trilium-web', {
    body: screenshot,
    contentType: 'image/png'
  });
});
