import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

const SCREENSHOT_PATH = path.join(process.cwd(), '.tmp/artifacts/settings-trilium-desktop.png');

test('shows the Trilium source with connection fields and disabled import until connected', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  const dialog = await openSettingsCategory(desktopWindow, 'Trilium');

  await expect(dialog.getByLabel(/^(Server URL|服务器地址)$/)).toBeVisible();
  await expect(dialog.getByLabel(/^(ETAPI token|ETAPI 令牌)$/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^(Test connection|测试连接)$/ })).toBeVisible();
  const importButton = dialog.getByRole('button', { name: /^(Import notes|导入笔记)$/ });
  await expect(importButton).toBeVisible();
  await expect(importButton).toBeDisabled();

  await expect(dialog.getByText(/^(All notes|全部笔记)$/)).toBeVisible();
  const chooseButton = dialog.getByRole('button', { name: /^(Choose|选择)…$/ });
  await expect(chooseButton).toBeVisible();
  await expect(chooseButton).toBeDisabled();

  const screenshot = await dialog.screenshot({ path: SCREENSHOT_PATH });
  await testInfo.attach('settings-trilium-desktop', {
    body: screenshot,
    contentType: 'image/png'
  });
});
