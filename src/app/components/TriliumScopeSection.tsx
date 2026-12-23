import { useEffect, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { listTriliumNotesInRuntime } from '../../shared/platform/triliumRuntimeRepository';
import { AppButton, SettingsControlSlot, SettingsRow, SettingsSection } from '../../shared/ui';

import { TriliumScopePickerDialog } from './TriliumScopePickerDialog';
import type { TriliumImportScope } from './useTriliumSetupState';

function useTriliumScopeTitle(importSubtreeNoteId: string) {
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!importSubtreeNoteId) {
      setTitle(null);
      return () => undefined;
    }
    let cancelled = false;
    void listTriliumNotesInRuntime().then((result) => {
      if (cancelled || !result || !result.ok) {
        return;
      }
      const match = result.notes.find((note) => note.noteId === importSubtreeNoteId);
      if (!cancelled) {
        setTitle(match ? match.title : importSubtreeNoteId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [importSubtreeNoteId]);

  return title;
}

export interface TriliumScopeSectionProps {
  connected: boolean;
  importSubtreeNoteId: string;
  onScopeChange: (scope: TriliumImportScope) => void;
  selectedNoteIds: string[];
}

export function TriliumScopeSection(props: TriliumScopeSectionProps) {
  const t = useTranslation();
  const [isPickerOpen, setPickerOpen] = useState(false);
  const subtreeTitle = useTriliumScopeTitle(props.importSubtreeNoteId);
  const hasScope = Boolean(props.importSubtreeNoteId) || props.selectedNoteIds.length > 0;
  const summary = props.importSubtreeNoteId
    ? t('desktop.trilium.scope.subtree', { title: subtreeTitle || props.importSubtreeNoteId })
    : props.selectedNoteIds.length > 0
      ? t('desktop.trilium.scope.selected', { count: props.selectedNoteIds.length })
      : t('desktop.trilium.scope.all');

  return (
    <SettingsSection
      ariaLabel={t('desktop.trilium.scope.section.title')}
      description={t('desktop.trilium.scope.description')}
      title={t('desktop.trilium.scope.section.title')}
    >
      <SettingsRow description={summary} title={t('desktop.trilium.scope.title')}>
        <SettingsControlSlot className="flex items-center gap-2">
          <AppButton disabled={!props.connected} onClick={() => setPickerOpen(true)} size="sm" variant="default">
            {t('desktop.trilium.scope.choose')}
          </AppButton>
          {hasScope ? (
            <AppButton
              onClick={() => props.onScopeChange({ importSubtreeNoteId: '', selectedNoteIds: [] })}
              size="sm"
              variant="subtle"
            >
              {t('desktop.trilium.scope.clear')}
            </AppButton>
          ) : null}
        </SettingsControlSlot>
      </SettingsRow>
      <TriliumScopePickerDialog
        importSubtreeNoteId={props.importSubtreeNoteId}
        onApply={(scope) => {
          setPickerOpen(false);
          props.onScopeChange(scope);
        }}
        onClose={() => setPickerOpen(false)}
        open={isPickerOpen}
        selectedNoteIds={props.selectedNoteIds}
      />
    </SettingsSection>
  );
}
