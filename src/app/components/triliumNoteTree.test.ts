import { describe, expect, it } from 'vitest';

import {
  buildTriliumNoteRows,
  collectDescendantIds,
  collectImportableDescendantIds,
  isImportableTriliumNote,
  resolveCheckedStates,
  toggleCheckedBranch
} from './triliumNoteTree';

const note = (noteId: string, title: string, parentNoteIds: string[], childNoteIds: string[], type = 'text') => ({
  childNoteIds,
  isProtected: false,
  noteId,
  parentNoteIds,
  title,
  type
});

describe('buildTriliumNoteRows', () => {
  it('flattens the tree in depth-first order with depth and parent links', () => {
    const rows = buildTriliumNoteRows([
      note('note-1', 'First', ['root'], ['note-2']),
      note('root', 'root', [], ['note-1']),
      note('note-2', 'Second', ['note-1'], []),
      note('note-3', 'Sibling', ['root'], [])
    ]);
    expect(rows.map((row) => row.noteId)).toEqual(['root', 'note-1', 'note-2', 'note-3']);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 2, 1]);
    expect(rows.find((row) => row.noteId === 'note-2')?.parentNoteId).toBe('note-1');
    expect(rows.find((row) => row.noteId === 'root')?.hasChildren).toBe(true);
    expect(rows.find((row) => row.noteId === 'note-2')?.hasChildren).toBe(false);
  });

  it('treats notes without a known parent as roots and avoids cycles', () => {
    const rows = buildTriliumNoteRows([
      note('a', 'A', ['b'], ['b']),
      note('b', 'B', ['a'], ['a']),
      note('orphan', 'Orphan', [], [])
    ]);
    expect(rows.map((row) => row.noteId).sort()).toEqual(['a', 'b', 'orphan']);
    expect(rows.filter((row) => row.depth === 0).length).toBeGreaterThanOrEqual(2);
  });
});

describe('isImportableTriliumNote', () => {
  it('accepts text and book notes and rejects other types', () => {
    expect(isImportableTriliumNote(note('a', 'A', [], []))).toBe(true);
    expect(isImportableTriliumNote({ ...note('b', 'B', [], []), type: 'book' })).toBe(true);
    expect(isImportableTriliumNote({ ...note('c', 'C', [], []), type: 'file' })).toBe(false);
    expect(isImportableTriliumNote({ ...note('d', 'D', [], []), type: 'image' })).toBe(false);
  });

  it('rejects protected notes', () => {
    expect(isImportableTriliumNote({ ...note('c', 'C', [], []), isProtected: true })).toBe(false);
  });
});

describe('descendant collection', () => {
  const rows = buildTriliumNoteRows([
    note('root', 'root', [], ['a', 'note-1']),
    note('a', 'A', ['root'], ['a-1']),
    note('a-1', 'A1', ['a'], []),
    note('note-1', 'One', ['root'], [])
  ]);

  it('collects all descendants in tree order', () => {
    expect(collectDescendantIds(rows, 'root').sort()).toEqual(['a', 'a-1', 'note-1']);
    expect(collectDescendantIds(rows, 'a')).toEqual(['a-1']);
  });

  it('collects only importable descendants', () => {
    const withFile = buildTriliumNoteRows([
      note('root', 'root', [], ['a', 'note-1']),
      note('a', 'A', ['root'], ['f']),
      note('f', 'F', ['a'], [], 'file'),
      note('note-1', 'One', ['root'], [])
    ]);
    expect(collectImportableDescendantIds(withFile, 'root').sort()).toEqual(['a', 'note-1']);
  });
});

function checkedTree() {
  return buildTriliumNoteRows([
    note('root', 'root', [], ['a', 'b']),
    note('a', 'A', ['root'], []),
    note('b', 'B', ['root'], ['b-1']),
    note('b-1', 'B1', ['b'], [])
  ]);
}

describe('resolveCheckedStates', () => {
  it('marks a fully checked branch as checked and an empty one as unchecked', () => {
    const rows = checkedTree();
    const states = resolveCheckedStates(rows, new Set(['root', 'a', 'b', 'b-1']));
    expect(states.get('root')).toBe('checked');
    expect(states.get('b')).toBe('checked');
  });

  it('marks a checked node with pruned descendants as indeterminate', () => {
    const rows = checkedTree();
    const states = resolveCheckedStates(rows, new Set(['root', 'a', 'b']));
    expect(states.get('root')).toBe('indeterminate');
    expect(states.get('b')).toBe('indeterminate');
    expect(states.get('a')).toBe('checked');
    expect(states.get('b-1')).toBe('unchecked');
  });

  it('marks an unchecked ancestor of a checked node as indeterminate', () => {
    const rows = checkedTree();
    const states = resolveCheckedStates(rows, new Set(['b-1']));
    expect(states.get('b')).toBe('indeterminate');
    expect(states.get('root')).toBe('indeterminate');
    expect(states.get('a')).toBe('unchecked');
  });

  it('respects leaf membership', () => {
    const rows = checkedTree();
    const states = resolveCheckedStates(rows, new Set(['a']));
    expect(states.get('a')).toBe('checked');
    expect(states.get('root')).toBe('indeterminate');
  });
});

describe('toggleCheckedBranch', () => {
  it('selects a node together with its importable descendants', () => {
    const rows = checkedTree();
    const next = toggleCheckedBranch(rows, new Set(), 'b');
    expect([...next].sort()).toEqual(['b', 'b-1']);
  });

  it('removes a whole branch when it is fully selected', () => {
    const rows = checkedTree();
    const next = toggleCheckedBranch(rows, new Set(['root', 'a', 'b', 'b-1']), 'root');
    expect(next.size).toBe(0);
  });

  it('fills the branch when toggling an indeterminate node', () => {
    const rows = checkedTree();
    const next = toggleCheckedBranch(rows, new Set(['b-1']), 'b');
    expect([...next].sort()).toEqual(['b', 'b-1']);
  });

  it('is a no-op for non-importable nodes', () => {
    const rows = buildTriliumNoteRows([note('f', 'F', [], [], 'file')]);
    expect(toggleCheckedBranch(rows, new Set(), 'f').size).toBe(0);
  });
});
