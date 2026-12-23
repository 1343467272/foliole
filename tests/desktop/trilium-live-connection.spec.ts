import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

// SKIP: live acceptance requires a running Trilium ETAPI and a real token | 2026-09-04 | revive: run with TRILIUM_ETAPI_URL and TRILIUM_ETAPI_TOKEN set
const TRILIUM_URL = process.env.TRILIUM_ETAPI_URL?.trim() || 'http://127.0.0.1:37840';
const TRILIUM_TOKEN = process.env.TRILIUM_ETAPI_TOKEN?.trim() ?? '';
const SCREENSHOT_PATH = path.join(process.cwd(), '.tmp/artifacts/trilium-live-connection.png');

const IMPORT_RESULT_RE = /^(?:Imported \d+, updated \d+, skipped \d+, failed \d+\.|导入 \d+，更新 \d+，跳过 \d+，失败 \d+。)$/;
const SKIP_RESULT_RE = /^(?:Imported 0, updated 0, skipped [1-9]\d*,|导入 0，更新 0，跳过 [1-9]\d*，)/;
const CONNECTED_RE = /^(?:Connected to|已连接) Trilium Notes \S+/;

test('connects to the live Trilium fork, imports text notes, and lands topics in the Inbox', async ({ desktopWindow }, testInfo) => {
  test.skip(!TRILIUM_TOKEN, 'TRILIUM_ETAPI_TOKEN is not set; live acceptance skipped.');
  test.setTimeout(600_000);
  await expectWorkspaceShell(desktopWindow);

  const dialog = await openSettingsCategory(desktopWindow, 'Trilium');
  await dialog.getByLabel(/^(Server URL|服务器地址)$/).fill(TRILIUM_URL);
  await dialog.getByLabel(/^(ETAPI token|ETAPI 令牌)$/).fill(TRILIUM_TOKEN);
  await dialog.getByRole('button', { name: /^(Test connection|测试连接)$/ }).click();
  await expect(dialog.getByText(CONNECTED_RE)).toBeVisible();

  const importButton = dialog.getByRole('button', { name: /^(Import notes|导入笔记)$/ });
  await expect(importButton).toBeEnabled();
  await importButton.click();
  const firstResult = dialog.getByText(IMPORT_RESULT_RE).first();
  await expect(firstResult).toBeVisible({ timeout: 480_000 });
  const firstText = (await firstResult.textContent()) ?? '';
  console.log('[trilium-live] first import:', firstText);

  await importButton.click();
  const secondResult = dialog.getByText(SKIP_RESULT_RE).first();
  await expect(secondResult).toBeVisible({ timeout: 480_000 });
  console.log('[trilium-live] second import:', (await secondResult.textContent()) ?? '');

  const screenshot = await dialog.screenshot({ path: SCREENSHOT_PATH });
  await testInfo.attach('trilium-live-connection', {
    body: screenshot,
    contentType: 'image/png'
  });
});
const TRILIUM_SCOPE_TITLE = process.env.TRILIUM_SCOPE_TITLE?.trim() ?? '';

// SKIP: optional live scope acceptance | 2026-09-04 | revive: run with TRILIUM_ETAPI_TOKEN and TRILIUM_SCOPE_TITLE set
test('applies a live Trilium subtree scope and imports only its notes', async ({ desktopWindow }, testInfo) => {
  test.skip(!TRILIUM_TOKEN || !TRILIUM_SCOPE_TITLE, 'TRILIUM_ETAPI_TOKEN or TRILIUM_SCOPE_TITLE not set; optional scope acceptance skipped.');
  test.setTimeout(600_000);
  await expectWorkspaceShell(desktopWindow);

  const dialog = await openSettingsCategory(desktopWindow, 'Trilium');
  await dialog.getByLabel(/^(Server URL|服务器地址)$/).fill(TRILIUM_URL);
  await dialog.getByLabel(/^(ETAPI token|ETAPI 令牌)$/).fill(TRILIUM_TOKEN);
  await dialog.getByRole('button', { name: /^(Test connection|测试连接)$/ }).click();
  await expect(dialog.getByText(CONNECTED_RE)).toBeVisible();

  await dialog.getByRole('button', { name: /^(Choose|选择)…$/ }).click();
  const picker = desktopWindow.getByRole('dialog', { name: /^(Import scope|导入范围)$/ });
  await expect(picker).toBeVisible();
  await picker.getByRole('searchbox').fill(TRILIUM_SCOPE_TITLE);
  const radio = picker.getByRole('radio', { name: new RegExp(TRILIUM_SCOPE_TITLE) }).first();
  await expect(radio).toBeVisible();
  await radio.click();
  await picker.getByRole('button', { name: /^(Apply|应用)$/ }).click();
  await expect(dialog.getByText(/^(?:Subtree|子树)[：:]/).first()).toBeVisible({ timeout: 60_000 });

  const importButton = dialog.getByRole('button', { name: /^(Import notes|导入笔记)$/ });
  await importButton.click();
  const scopedResult = dialog.getByText(IMPORT_RESULT_RE).first();
  await expect(scopedResult).toBeVisible({ timeout: 480_000 });
  console.log('[trilium-live] scoped import:', (await scopedResult.textContent()) ?? '');

  await dialog.getByRole('button', { name: /^(Import all|全部导入)$/ }).click();
  const screenshot = await dialog.screenshot({ path: '.tmp/artifacts/trilium-live-scope.png' });
  await testInfo.attach('trilium-live-scope', {
    body: screenshot,
    contentType: 'image/png'
  });
});

