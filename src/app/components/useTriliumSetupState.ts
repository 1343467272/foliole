import { useCallback, useEffect, useState } from 'react';

import { isTriliumServerUrlAllowed } from '../../../lib/core/import/triliumSettings';
import type {
  NativeTriliumImportResult,
  NativeTriliumSaveSettingsInput,
  NativeTriliumSettings
} from '../../../lib/platform/nativeTriliumContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  loadTriliumSettingsFromRuntime,
  runTriliumImportInRuntime,
  saveTriliumSettingsToRuntime,
  testTriliumConnectionInRuntime
} from '../../shared/platform/triliumRuntimeRepository';

type TranslateFn = ReturnType<typeof useTranslation>;

export interface TriliumSetupStatus {
  message: string;
  tone: 'error' | 'info' | 'success';
}
export interface TriliumImportScope {
  importSubtreeNoteId: string;
  selectedNoteIds: string[];
}

interface TriliumActionRelay {
  reloadSettings: () => Promise<void>;
  setLastImport?: (result: NativeTriliumImportResult | null) => void;
  setSettings: (settings: NativeTriliumSettings | null) => void;
  setStatus: (status: TriliumSetupStatus | null) => void;
}

function useTriliumSettingsLoader() {
  const [settings, setSettings] = useState<NativeTriliumSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadTriliumSettingsFromRuntime();
      if (!cancelled) {
        if (loaded) {
          setSettings(loaded);
        }
        setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const reloadSettings = useCallback(async () => {
    const loaded = await loadTriliumSettingsFromRuntime();
    if (loaded) {
      setSettings(loaded);
    }
  }, []);

  return { isLoading, reloadSettings, setSettings, settings };
}

function useTriliumDraft(settings: NativeTriliumSettings | null) {
  const [serverUrl, setServerUrl] = useState('');
  const [token, setToken] = useState('');

  useEffect(() => {
    if (settings) {
      setServerUrl(settings.serverUrl);
    }
  }, [settings]);

  const changeServerUrl = useCallback((value: string) => setServerUrl(value), []);
  const changeToken = useCallback((value: string) => setToken(value), []);

  return {
    changeServerUrl,
    changeToken,
    hasStoredToken: Boolean(settings?.hasToken),
    serverUrl,
    token
  };
}

async function performTriliumConnectionTest(input: {
  relay: TriliumActionRelay;
  serverUrl: string;
  t: TranslateFn;
  token: string;
}) {
  const { relay, t } = input;
  const trimmedUrl = input.serverUrl.trim();
  if (!trimmedUrl) {
    relay.setStatus({ message: t('desktop.trilium.errors.missingUrl'), tone: 'error' });
    return;
  }
  if (!isTriliumServerUrlAllowed(trimmedUrl)) {
    relay.setStatus({ message: t('desktop.trilium.errors.invalidUrl'), tone: 'error' });
    return;
  }
  if (!input.token.trim()) {
    relay.setStatus({ message: t('desktop.trilium.errors.missingToken'), tone: 'error' });
    return;
  }
  const saveInput: NativeTriliumSaveSettingsInput = { serverUrl: trimmedUrl, token: input.token.trim() };
  try {
    const saved = await saveTriliumSettingsToRuntime(saveInput);
    if (saved) {
      relay.setSettings(saved);
    }
    const result = await testTriliumConnectionInRuntime(saveInput);
    if (!result) {
      relay.setStatus({ message: t('desktop.trilium.errors.unsupported'), tone: 'error' });
      return;
    }
    if (result.ok) {
      await relay.reloadSettings();
      relay.setStatus({
        message: t('desktop.trilium.test.success', { appName: result.appName, appVersion: result.appVersion }),
        tone: 'success'
      });
    } else {
      relay.setStatus({ message: result.error ?? t('desktop.trilium.errors.unsupported'), tone: 'error' });
    }
  } catch (error) {
    relay.setStatus({
      message: error instanceof Error ? error.message : t('desktop.trilium.errors.unsupported'),
      tone: 'error'
    });
  }
}

async function performTriliumImport(input: { relay: TriliumActionRelay; t: TranslateFn }) {
  const { relay, t } = input;
  const result = await runTriliumImportInRuntime();
  if (!result) {
    relay.setStatus({ message: t('desktop.trilium.errors.unsupported'), tone: 'error' });
    return;
  }
  relay.setLastImport?.(result);
  await relay.reloadSettings();
  relay.setStatus({
    message: t('desktop.trilium.import.result', {
      failed: result.failedCount,
      imported: result.importedCount,
      skipped: result.skippedCount,
      updated: result.updatedCount
    }),
    tone: 'info'
  });
}

async function performTriliumScopeChange(input: {
  relay: TriliumActionRelay;
  scope: TriliumImportScope;
  serverUrl: string;
  t: TranslateFn;
  token: string;
}) {
  const { relay, scope, serverUrl, t, token } = input;
  try {
    const saved = await saveTriliumSettingsToRuntime({
      importSubtreeNoteId: scope.importSubtreeNoteId,
      selectedNoteIds: scope.selectedNoteIds,
      serverUrl,
      token
    });
    if (!saved) {
      relay.setStatus({ message: t('desktop.trilium.errors.unsupported'), tone: 'error' });
      return;
    }
    relay.setSettings(saved);
    await relay.reloadSettings();
    relay.setStatus({ message: t('desktop.trilium.scope.saved'), tone: 'info' });
  } catch (error) {
    relay.setStatus({
      message: error instanceof Error ? error.message : t('desktop.trilium.errors.unsupported'),
      tone: 'error'
    });
  }
}

function useTriliumActions(input: {
  draft: ReturnType<typeof useTriliumDraft>;
  loader: ReturnType<typeof useTriliumSettingsLoader>;
  t: TranslateFn;
}) {
  const { draft, loader, t } = input;
  const [isTesting, setIsTesting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [status, setStatus] = useState<TriliumSetupStatus | null>(null);
  const [lastImport, setLastImport] = useState<NativeTriliumImportResult | null>(null);

  const testConnection = useCallback(() => {
    setIsTesting(true);
    setStatus(null);
    void performTriliumConnectionTest({
      relay: { reloadSettings: loader.reloadSettings, setSettings: loader.setSettings, setStatus },
      serverUrl: draft.serverUrl,
      t,
      token: draft.token
    }).finally(() => setIsTesting(false));
  }, [draft.serverUrl, draft.token, loader.reloadSettings, loader.setSettings, t]);

  const runImport = useCallback(() => {
    setIsImporting(true);
    setStatus(null);
    void performTriliumImport({
      relay: {
        reloadSettings: loader.reloadSettings,
        setLastImport,
        setSettings: loader.setSettings,
        setStatus
      },
      t
    }).finally(() => setIsImporting(false));
  }, [loader.reloadSettings, loader.setSettings, t]);

  const changeScope = useCallback(
    (scope: TriliumImportScope) => {
      setStatus(null);
      void performTriliumScopeChange({
        relay: { reloadSettings: loader.reloadSettings, setSettings: loader.setSettings, setStatus },
        scope,
        serverUrl: draft.serverUrl,
        t,
        token: draft.token
      });
    },
    [draft.serverUrl, draft.token, loader.reloadSettings, loader.setSettings, t]
  );

  return { changeScope, isImporting, isTesting, lastImport, runImport, status, testConnection };
}

export function useTriliumSetupState() {
  const t = useTranslation();
  const loader = useTriliumSettingsLoader();
  const draft = useTriliumDraft(loader.settings);
  const actions = useTriliumActions({ draft, loader, t });
  return {
    changeScope: actions.changeScope,
    changeServerUrl: draft.changeServerUrl,
    changeToken: draft.changeToken,
    hasStoredToken: draft.hasStoredToken,
    importSubtreeNoteId: loader.settings?.importSubtreeNoteId ?? '',
    isImporting: actions.isImporting,
    isLoading: loader.isLoading,
    isTesting: actions.isTesting,
    lastImport: actions.lastImport,
    runImport: actions.runImport,
    selectedNoteIds: loader.settings?.selectedNoteIds ?? [],
    serverUrl: draft.serverUrl,
    settings: loader.settings,
    status: actions.status,
    testConnection: actions.testConnection,
    token: draft.token
  };
}
