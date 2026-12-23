import { useEffect, useMemo, useState } from 'react';

import type { NativeTriliumNoteSummary } from '../../../lib/platform/nativeTriliumContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { listTriliumNotesInRuntime } from '../../shared/platform/triliumRuntimeRepository';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle
} from '../../shared/ui';

import { buildTriliumNoteRows, type TriliumCheckedState, type TriliumNoteRow } from './triliumNoteTree';
import { TriliumScopeNoteList } from './triliumScopeNoteList';
import { useTriliumCheckedStates, useTriliumScopeSelection } from './useTriliumScopeSelection';
import type { TriliumImportScope } from './useTriliumSetupState';

function useTriliumNoteFetch(open: boolean) {
  const t = useTranslation();
  const [notes, setNotes] = useState<NativeTriliumNoteSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      return () => undefined;
    }
    let cancelled = false;
    setLoadError(null);
    setNotes(null);
    setIsLoading(true);
    void listTriliumNotesInRuntime()
      .then((result) => {
        if (cancelled || !result) {
          if (!cancelled) {
            setLoadError(t('desktop.trilium.errors.unsupported'));
          }
          return;
        }
        if (!result.ok) {
          setNotes([]);
          setLoadError(result.error ?? '');
        } else {
          setNotes(result.notes);
        }
        setIsLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(t('desktop.trilium.errors.unsupported'));
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, t]);

  return { isLoading, loadError, notes };
}

function TriliumScopeToolbar(props: { onQueryChange: (query: string) => void; query: string }) {
  const t = useTranslation();
  return (
    <div className="mt-3 flex items-center gap-2">
      <input
        aria-label={t('desktop.trilium.scope.search.placeholder')}
        className="h-8 flex-1 rounded-md border border-foreground/15 bg-transparent px-2 text-sm"
        onChange={(event) => props.onQueryChange(event.target.value)}
        placeholder={t('desktop.trilium.scope.search.placeholder')}
        type="search"
        value={props.query}
      />
    </div>
  );
}

function TriliumScopePickerBody(props: {
  applyDisabled: boolean;
  busy: boolean;
  checkedStates: Map<string, TriliumCheckedState>;
  collapsedIds: ReadonlySet<string>;
  error: string | null;
  onApply: () => void;
  onClose: () => void;
  onQueryChange: (query: string) => void;
  onToggleBranch: (noteId: string) => void;
  onToggleCollapse: (noteId: string) => void;
  query: string;
  rows: TriliumNoteRow[];
  searchActive: boolean;
  selectionCountText: string;
}) {
  const t = useTranslation();
  const list =
    props.busy ? (
      <p className="px-2 py-2 text-sm text-foreground/70">{t('desktop.trilium.scope.loading')}</p>
    ) : props.error ? (
      <p className="px-2 py-2 text-sm text-red-700">
        {t('desktop.trilium.scope.error', { error: props.error })}
      </p>
    ) : props.rows.length === 0 ? (
      <p className="px-2 py-2 text-sm text-foreground/70">{t('desktop.trilium.scope.empty')}</p>
    ) : (
      <TriliumScopeNoteList
        checkedStates={props.checkedStates}
        collapsedIds={props.collapsedIds}
        onToggleBranch={props.onToggleBranch}
        onToggleCollapse={props.onToggleCollapse}
        rows={props.rows}
        searchActive={props.searchActive}
      />
    );
  return (
    <>
      <AppDialogTitle>{t('desktop.trilium.scope.title')}</AppDialogTitle>
      <AppDialogDescription>{t('desktop.trilium.scope.description')}</AppDialogDescription>
      <TriliumScopeToolbar onQueryChange={props.onQueryChange} query={props.query} />
      <AppDialogBody className="mt-2 max-h-[45vh] overflow-y-auto py-1">{list}</AppDialogBody>
      <AppDialogActions className="mt-3">
        <span aria-live="polite" className="mr-auto text-sm text-foreground/70">
          {props.selectionCountText}
        </span>
        <AppButton onClick={props.onClose} size="sm" variant="subtle">
          {t('desktop.trilium.scope.cancel')}
        </AppButton>
        <AppButton disabled={props.applyDisabled} onClick={props.onApply} size="sm" variant="default">
          {t('desktop.trilium.scope.apply')}
        </AppButton>
      </AppDialogActions>
    </>
  );
}

export interface TriliumScopePickerDialogProps {
  importSubtreeNoteId: string;
  onApply: (scope: TriliumImportScope) => void;
  onClose: () => void;
  open: boolean;
  selectedNoteIds: string[];
}

export function TriliumScopePickerDialog(props: TriliumScopePickerDialogProps) {
  const t = useTranslation();
  const fetch = useTriliumNoteFetch(props.open);
  const rows = useMemo(() => (fetch.notes ? buildTriliumNoteRows(fetch.notes) : []), [fetch.notes]);
  const selection = useTriliumScopeSelection({
    importSubtreeNoteId: props.importSubtreeNoteId,
    open: props.open,
    rows,
    selectedNoteIds: props.selectedNoteIds
  });
  const filteredRows = useMemo(() => {
    const normalizedQuery = selection.query.trim().toLocaleLowerCase();
    if (!normalizedQuery) {
      return rows;
    }
    return rows.filter((row) => row.title.toLocaleLowerCase().includes(normalizedQuery));
  }, [rows, selection.query]);
  const checkedStates = useTriliumCheckedStates(rows, selection.checkedSet);
  const applyDisabled = selection.checkedSet.size === 0;
  const selectionCountText = t('desktop.trilium.scope.count', { count: selection.checkedSet.size });

  const applyScope = () => {
    props.onApply({
      importSubtreeNoteId: '',
      selectedNoteIds: [...selection.checkedSet]
    });
    props.onClose();
  };

  return (
    <AppDialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className="w-[min(560px,calc(100vw-32px))] p-5">
          <TriliumScopePickerBody
            applyDisabled={applyDisabled}
            busy={fetch.isLoading}
            checkedStates={checkedStates}
            collapsedIds={selection.collapsedIds}
            error={fetch.loadError && fetch.notes?.length === 0 ? fetch.loadError : null}
            onApply={applyScope}
            onClose={props.onClose}
            onQueryChange={selection.setQuery}
            onToggleBranch={selection.toggleBranch}
            onToggleCollapse={selection.toggleCollapse}
            query={selection.query}
            rows={filteredRows}
            searchActive={selection.query.trim().length > 0}
            selectionCountText={selectionCountText}
          />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
