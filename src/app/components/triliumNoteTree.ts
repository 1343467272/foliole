import type { NativeTriliumNoteSummary } from '../../../lib/platform/nativeTriliumContract';

export interface TriliumNoteRow {
  depth: number;
  hasChildren: boolean;
  importable: boolean;
  isProtected: boolean;
  noteId: string;
  parentNoteId: string | null;
  title: string;
  type: string;
}

export type TriliumCheckedState = 'checked' | 'indeterminate' | 'unchecked';

function childrenMapOf(rows: TriliumNoteRow[]) {
  const map = new Map<string, string[]>();
  for (const row of rows) {
    if (row.parentNoteId) {
      const siblings = map.get(row.parentNoteId) ?? [];
      siblings.push(row.noteId);
      map.set(row.parentNoteId, siblings);
    }
  }
  return map;
}

export function isImportableTriliumNote(note: Pick<TriliumNoteRow, 'isProtected' | 'type'>) {
  return (note.type === 'text' || note.type === 'book') && !note.isProtected;
}

export function buildTriliumNoteRows(notes: NativeTriliumNoteSummary[]): TriliumNoteRow[] {
  const byId = new Map(notes.map((note) => [note.noteId, note]));
  const siblingsByParent = new Map<string, string[]>();
  const parentOf = new Map<string, string | null>();
  const roots: string[] = [];
  for (const note of notes) {
    const parent = note.parentNoteIds.find((noteId) => byId.has(noteId));
    parentOf.set(note.noteId, parent ?? null);
    if (parent) {
      const siblings = siblingsByParent.get(parent);
      if (siblings) {
        siblings.push(note.noteId);
      } else {
        siblingsByParent.set(parent, [note.noteId]);
      }
    } else {
      roots.push(note.noteId);
    }
  }

  const rows: TriliumNoteRow[] = [];
  const visited = new Set<string>();

  function orderedChildren(noteId: string) {
    const fromIds = byId.get(noteId)?.childNoteIds ?? [];
    const fromRefs = siblingsByParent.get(noteId) ?? [];
    return [...fromIds, ...fromRefs.filter((childId) => !fromIds.includes(childId))];
  }

  function visit(noteId: string, depth: number) {
    if (visited.has(noteId)) {
      return;
    }
    visited.add(noteId);
    const note = byId.get(noteId);
    if (!note) {
      return;
    }
    rows.push({
      depth,
      hasChildren: orderedChildren(noteId).length > 0,
      importable: isImportableTriliumNote(note),
      isProtected: note.isProtected,
      noteId: note.noteId,
      parentNoteId: parentOf.get(note.noteId) ?? null,
      title: note.title,
      type: note.type
    });
    for (const childId of orderedChildren(noteId)) {
      visit(childId, depth + 1);
    }
  }

  for (const rootId of roots) {
    visit(rootId, 0);
  }
  for (const note of notes) {
    if (!visited.has(note.noteId)) {
      visit(note.noteId, 0);
    }
  }
  return rows;
}

export function collectDescendantIds(rows: TriliumNoteRow[], nodeId: string) {
  const childrenMap = childrenMapOf(rows);
  const ids: string[] = [];
  const stack = [...(childrenMap.get(nodeId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    ids.push(id);
    stack.push(...(childrenMap.get(id) ?? []));
  }
  return ids;
}

export function collectImportableDescendantIds(rows: TriliumNoteRow[], nodeId: string) {
  const byId = new Map(rows.map((row) => [row.noteId, row]));
  return collectDescendantIds(rows, nodeId).filter((id) => byId.get(id)?.importable === true);
}

function countSelected(rows: TriliumNoteRow[], nodeId: string, checkedIds: ReadonlySet<string>) {
  const importableDescendants = collectImportableDescendantIds(rows, nodeId);
  return {
    importableDescendants,
    selectedCount: importableDescendants.filter((id) => checkedIds.has(id)).length
  };
}

export function resolveCheckedStates(
  rows: TriliumNoteRow[],
  checkedIds: ReadonlySet<string>
): Map<string, TriliumCheckedState> {
  const states = new Map<string, TriliumCheckedState>();
  for (const row of rows) {
    const { importableDescendants, selectedCount } = countSelected(rows, row.noteId, checkedIds);
    const selfChecked = checkedIds.has(row.noteId);
    const total = importableDescendants.length;
    let state: TriliumCheckedState;
    if (total === 0) {
      state = selfChecked ? 'checked' : 'unchecked';
    } else if (selectedCount === total) {
      state = selfChecked ? 'checked' : 'indeterminate';
    } else if (selectedCount > 0 || selfChecked) {
      state = 'indeterminate';
    } else {
      state = 'unchecked';
    }
    states.set(row.noteId, state);
  }
  return states;
}

export function toggleCheckedBranch(rows: TriliumNoteRow[], checkedIds: ReadonlySet<string>, nodeId: string) {
  const byId = new Map(rows.map((row) => [row.noteId, row]));
  const node = byId.get(nodeId);
  if (!node || !node.importable) {
    return new Set(checkedIds);
  }
  const { importableDescendants } = countSelected(rows, nodeId, checkedIds);
  const fullySelected = checkedIds.has(nodeId) && importableDescendants.every((id) => checkedIds.has(id));
  const next = new Set(checkedIds);
  if (fullySelected) {
    next.delete(nodeId);
    for (const id of importableDescendants) {
      next.delete(id);
    }
  } else {
    next.add(nodeId);
    for (const id of importableDescendants) {
      next.add(id);
    }
  }
  return next;
}
