import { useTranslation } from '../../shared/localization/LocalizationProvider';

import type { TriliumCheckedState, TriliumNoteRow } from './triliumNoteTree';

export interface TriliumScopeNoteListProps {
  checkedStates: Map<string, TriliumCheckedState>;
  collapsedIds: ReadonlySet<string>;
  onToggleBranch: (noteId: string) => void;
  onToggleCollapse: (noteId: string) => void;
  rows: TriliumNoteRow[];
  searchActive: boolean;
}

function resolveVisibleRows(rows: TriliumNoteRow[], collapsedIds: ReadonlySet<string>, searchActive: boolean) {
  const visible: TriliumNoteRow[] = [];
  const hidden = new Set<string>();
  for (const row of rows) {
    const parentHidden = row.parentNoteId
      ? hidden.has(row.parentNoteId) || collapsedIds.has(row.parentNoteId)
      : false;
    if (!searchActive && parentHidden) {
      hidden.add(row.noteId);
      continue;
    }
    visible.push(row);
  }
  return visible;
}

export function TriliumScopeNoteList(props: TriliumScopeNoteListProps) {
  const t = useTranslation();
  const visibleRows = resolveVisibleRows(props.rows, props.collapsedIds, props.searchActive);
  return (
    <ul aria-label={t('desktop.trilium.scope.title')}>
      {visibleRows.map((row) => {
        const state = props.checkedStates.get(row.noteId) ?? 'unchecked';
        const indent = { paddingLeft: `${16 + row.depth * 16}px` };
        const label = row.title || row.noteId;
        return (
          <li key={row.noteId}>
            <div
              className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-foreground/5"
              style={indent}
            >
              {row.hasChildren ? (
                <button
                  aria-expanded={!props.collapsedIds.has(row.noteId)}
                  aria-label={
                    props.collapsedIds.has(row.noteId)
                      ? t('desktop.trilium.scope.expandBranch')
                      : t('desktop.trilium.scope.collapseBranch')
                  }
                  className="shrink-0 px-1 text-foreground/50"
                  onClick={() => props.onToggleCollapse(row.noteId)}
                  type="button"
                >
                  {props.collapsedIds.has(row.noteId) ? '▸' : '▾'}
                </button>
              ) : (
                <span className="w-[18px] shrink-0" />
              )}
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  checked={state === 'checked'}
                  disabled={!row.importable}
                  onChange={() => props.onToggleBranch(row.noteId)}
                  ref={(element) => {
                    if (element) {
                      element.indeterminate = state === 'indeterminate';
                    }
                  }}
                  type="checkbox"
                />
                <span className="min-w-0 truncate text-foreground">{label}</span>
              </label>
              {!row.importable ? (
                <span className="shrink-0 text-xs text-foreground/50">
                  {t('desktop.trilium.scope.notImportable')}
                </span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
