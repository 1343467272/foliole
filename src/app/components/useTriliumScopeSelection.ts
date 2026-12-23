import { useEffect, useMemo, useRef, useState } from 'react';

import {
  collectImportableDescendantIds,
  resolveCheckedStates,
  toggleCheckedBranch,
  type TriliumCheckedState,
  type TriliumNoteRow
} from './triliumNoteTree';

export interface TriliumScopeSelection {
  checkedSet: Set<string>;
  collapsedIds: Set<string>;
  query: string;
  setQuery: (query: string) => void;
  toggleBranch: (noteId: string) => void;
  toggleCollapse: (noteId: string) => void;
}

export function useTriliumScopeSelection(input: {
  importSubtreeNoteId: string;
  open: boolean;
  rows: TriliumNoteRow[];
  selectedNoteIds: string[];
}): TriliumScopeSelection {
  const [query, setQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [checkedSet, setCheckedSet] = useState<Set<string>>(new Set());
  const seededRef = useRef(false);

  useEffect(() => {
    if (!input.open) {
      return;
    }
    setQuery('');
    setCollapsedIds(new Set());
    seededRef.current = false;
    setCheckedSet(new Set(input.selectedNoteIds));
  }, [input.open, input.selectedNoteIds]);

  useEffect(() => {
    if (!input.open || seededRef.current || input.rows.length === 0) {
      return;
    }
    if (input.selectedNoteIds.length > 0 || !input.importSubtreeNoteId) {
      return;
    }
    seededRef.current = true;
    const byId = new Map(input.rows.map((row) => [row.noteId, row]));
    const seeds = [input.importSubtreeNoteId, ...collectImportableDescendantIds(input.rows, input.importSubtreeNoteId)]
      .filter((noteId) => byId.get(noteId)?.importable === true);
    setCheckedSet(new Set(seeds));
  }, [input.importSubtreeNoteId, input.open, input.rows, input.selectedNoteIds.length]);

  const toggleBranch = (noteId: string) => {
    setCheckedSet((current) => toggleCheckedBranch(input.rows, current, noteId));
  };
  const toggleCollapse = (noteId: string) => {
    setCollapsedIds((current) => {
      const next = new Set(current);
      if (next.has(noteId)) {
        next.delete(noteId);
      } else {
        next.add(noteId);
      }
      return next;
    });
  };

  return { checkedSet, collapsedIds, query, setQuery, toggleBranch, toggleCollapse };
}

export function useTriliumCheckedStates(rows: TriliumNoteRow[], checkedSet: ReadonlySet<string>) {
  return useMemo<Map<string, TriliumCheckedState>>(() => resolveCheckedStates(rows, checkedSet), [
    checkedSet,
    rows
  ]);
}
