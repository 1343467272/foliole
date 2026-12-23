import type {
  NativeTriliumImportResult
} from '../../../lib/platform/nativeTriliumContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  settingsFieldClassName,
  SettingsControlSlot,
  SettingsRow,
  SettingsSection
} from '../../shared/ui';

import { TriliumScopeSection } from './TriliumScopeSection';
import type { TriliumImportScope, TriliumSetupStatus } from './useTriliumSetupState';

function TriliumStatusMessage(props: { status: TriliumSetupStatus | null }) {
  if (!props.status) {
    return null;
  }
  const toneClassName =
    props.status.tone === 'error'
      ? 'text-red-700'
      : props.status.tone === 'success'
        ? 'text-emerald-700'
        : 'text-foreground/70';
  return (
    <span aria-live="polite" className={`mt-1 block ${toneClassName}`} role="status">
      {props.status.message}
    </span>
  );
}

function TriliumUrlRow(props: { onUrlChange: (value: string) => void; serverUrl: string }) {
  const t = useTranslation();
  return (
    <SettingsRow
      description={t('desktop.trilium.serverUrl.placeholder')}
      title={t('desktop.trilium.serverUrl.label')}
    >
      <SettingsControlSlot>
        <input
          aria-label={t('desktop.trilium.serverUrl.label')}
          className={settingsFieldClassName('h-9 w-72')}
          onChange={(event) => props.onUrlChange(event.target.value)}
          placeholder={t('desktop.trilium.serverUrl.placeholder')}
          spellCheck={false}
          type="text"
          value={props.serverUrl}
        />
      </SettingsControlSlot>
    </SettingsRow>
  );
}

function TriliumTokenRow(props: {
  hasStoredToken: boolean;
  isBusy: boolean;
  isTesting: boolean;
  onTest: () => void;
  onTokenChange: (value: string) => void;
  token: string;
}) {
  const t = useTranslation();
  return (
    <SettingsRow
      description={
        props.hasStoredToken && !props.token
          ? t('desktop.trilium.token.saved')
          : t('desktop.trilium.token.placeholder')
      }
      title={t('desktop.trilium.token.label')}
    >
      <SettingsControlSlot className="flex min-w-0 items-center gap-2">
        <input
          aria-label={t('desktop.trilium.token.label')}
          className={settingsFieldClassName('h-9 w-72')}
          onChange={(event) => props.onTokenChange(event.target.value)}
          placeholder={t('desktop.trilium.token.placeholder')}
          spellCheck={false}
          type="password"
          value={props.token}
        />
        <AppButton
          disabled={props.isBusy}
          loading={props.isTesting}
          loadingLabel={t('desktop.trilium.test.running')}
          onClick={props.onTest}
          size="sm"
          variant="default"
        >
          {t('desktop.trilium.test.action')}
        </AppButton>
      </SettingsControlSlot>
    </SettingsRow>
  );
}

function TriliumConnectionSection(props: {
  hasStoredToken: boolean;
  isBusy: boolean;
  isTesting: boolean;
  onTest: () => void;
  onTokenChange: (value: string) => void;
  onUrlChange: (value: string) => void;
  serverUrl: string;
  status: TriliumSetupStatus | null;
  token: string;
}) {
  const t = useTranslation();
  return (
    <SettingsSection
      ariaLabel={t('desktop.trilium.section.connection.title')}
      description={t('desktop.trilium.connection.description')}
      title={t('desktop.trilium.section.connection.title')}
    >
      <TriliumUrlRow onUrlChange={props.onUrlChange} serverUrl={props.serverUrl} />
      <TriliumTokenRow
        hasStoredToken={props.hasStoredToken}
        isBusy={props.isBusy}
        isTesting={props.isTesting}
        onTest={props.onTest}
        onTokenChange={props.onTokenChange}
        token={props.token}
      />
      <TriliumStatusMessage status={props.status} />
    </SettingsSection>
  );
}

function TriliumImportSection(props: {
  connected: boolean;
  isBusy: boolean;
  isImporting: boolean;
  lastImport: NativeTriliumImportResult | null;
  lastSyncAt: string | null;
  onImport: () => void;
}) {
  const t = useTranslation();
  return (
    <SettingsSection
      ariaLabel={t('desktop.trilium.section.import.title')}
      description={t('desktop.trilium.import.description')}
      title={t('desktop.trilium.section.import.title')}
    >
      <SettingsRow
        description={t('desktop.trilium.import.notesOnly')}
        title={t('desktop.trilium.import.title')}
      >
        <SettingsControlSlot>
          <AppButton
            disabled={!props.connected || props.isBusy}
            loading={props.isImporting}
            loadingLabel={t('desktop.trilium.import.running')}
            onClick={props.onImport}
            size="sm"
            variant="default"
          >
            {t('desktop.trilium.import.action')}
          </AppButton>
        </SettingsControlSlot>
      </SettingsRow>
      {props.lastSyncAt ? (
        <p className="mt-2 text-sm text-foreground/70">
          {t('desktop.trilium.import.lastSync', { at: props.lastSyncAt })}
        </p>
      ) : null}
      {props.lastImport ? <TriliumLastImportSummary lastImport={props.lastImport} /> : null}
    </SettingsSection>
  );
}

function TriliumLastImportSummary(props: { lastImport: NativeTriliumImportResult }) {
  const t = useTranslation();
  return (
    <span className="mt-1 block text-foreground/70">
      {t('desktop.trilium.import.result', {
        failed: props.lastImport.failedCount,
        imported: props.lastImport.importedCount,
        skipped: props.lastImport.skippedCount,
        updated: props.lastImport.updatedCount
      })}
    </span>
  );
}

export interface SettingsTriliumContentProps {
  hasStoredToken: boolean;
  importSubtreeNoteId: string;
  isImporting: boolean;
  isTesting: boolean;
  lastImport: NativeTriliumImportResult | null;
  lastSyncAt: string | null;
  onImport: () => void;
  onScopeChange: (scope: TriliumImportScope) => void;
  onTest: () => void;
  onTokenChange: (value: string) => void;
  onUrlChange: (value: string) => void;
  selectedNoteIds: string[];
  serverUrl: string;
  status: TriliumSetupStatus | null;
  token: string;
  validatedAt?: string | null;
}

export function SettingsTriliumContent(props: SettingsTriliumContentProps) {
  const busy = props.isImporting || props.isTesting;
  const connected = Boolean(props.validatedAt) && props.hasStoredToken;
  return (
    <>
      <TriliumConnectionSection
        hasStoredToken={props.hasStoredToken}
        isBusy={busy}
        isTesting={props.isTesting}
        onTest={props.onTest}
        onTokenChange={props.onTokenChange}
        onUrlChange={props.onUrlChange}
        serverUrl={props.serverUrl}
        status={props.status}
        token={props.token}
      />
      <TriliumImportSection
        connected={connected}
        isBusy={busy}
        isImporting={props.isImporting}
        lastImport={props.lastImport}
        lastSyncAt={props.lastSyncAt}
        onImport={props.onImport}
      />
      <TriliumScopeSection
        connected={connected}
        importSubtreeNoteId={props.importSubtreeNoteId}
        onScopeChange={props.onScopeChange}
        selectedNoteIds={props.selectedNoteIds}
      />
    </>
  );
}
