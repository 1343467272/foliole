import type { TriliumEtapiNote } from './triliumEtapiClient.js';

export interface TriliumSubtreeEntry {
  container: boolean;
  hasInSubtreeChildren: boolean;
  note: TriliumEtapiNote;
  parentNoteId: string | null;
}

const REPRESENTABLE_TYPES = new Set(['book', 'text']);

function isRepresentable(note: TriliumEtapiNote | undefined) {
  return Boolean(note && REPRESENTABLE_TYPES.has(note.type) && !note.isProtected);
}

function resolveInSubtreeNoteIds(notes: TriliumEtapiNote[], subtreeRoot: string) {
  const byId = new Map(notes.map((note) => [note.noteId, note]));
  const inSubtree = new Set<string>();
  const visited = new Set<string>();

  function within(noteId: string): boolean {
    if (noteId === subtreeRoot) {
      return true;
    }
    if (visited.has(noteId)) {
      return false;
    }
    visited.add(noteId);
    const note = byId.get(noteId);
    return Boolean(note && note.parentNoteIds.some(within));
  }

  for (const note of notes) {
    if (within(note.noteId)) {
      inSubtree.add(note.noteId);
    }
  }
  return inSubtree;
}

function resolveCheckedParent(
  note: TriliumEtapiNote,
  byId: Map<string, TriliumEtapiNote>,
  entriesById: ReadonlySet<string>,
  visited: Set<string>
): string | null {
  for (const parentId of note.parentNoteIds) {
    if (visited.has(parentId)) {
      continue;
    }
    visited.add(parentId);
    if (entriesById.has(parentId)) {
      return parentId;
    }
    const parent = byId.get(parentId);
    if (parent) {
      const higher = resolveCheckedParent(parent, byId, entriesById, visited);
      if (higher) {
        return higher;
      }
    }
  }
  return null;
}

function checkedChildren(noteId: string, notes: TriliumEtapiNote[], checkedIds: ReadonlySet<string>) {
  const note = notes.find((candidate) => candidate.noteId === noteId);
  return (note?.childNoteIds ?? []).some((childId) => checkedIds.has(childId));
}

function depthOf(noteId: string, byId: Map<string, TriliumEtapiNote>, memo: Map<string, number>): number {
  const cached = memo.get(noteId);
  if (cached !== undefined) {
    return cached;
  }
  const note = byId.get(noteId);
  const depth = note && note.parentNoteIds.length > 0
    ? 1 + Math.min(...note.parentNoteIds.map((parentId) => depthOf(parentId, byId, memo)))
    : 0;
  memo.set(noteId, depth);
  return depth;
}

export function buildCheckedImportEntries(
  notes: TriliumEtapiNote[],
  checkedIds: ReadonlySet<string>
): TriliumSubtreeEntry[] {
  const byId = new Map(notes.map((note) => [note.noteId, note]));
  const entriesById = new Set(
    [...checkedIds].filter((noteId) => {
      const note = byId.get(noteId);
      return Boolean(note && isRepresentable(note));
    })
  );
  const depthMemo = new Map<string, number>();
  const ordered = [...entriesById]
    .map((noteId) => ({ depth: depthOf(noteId, byId, depthMemo), noteId }))
    .sort((a, b) => a.depth - b.depth)
    .map((entry) => byId.get(entry.noteId)!);

  return ordered.map((note) => ({
    container: note.type !== 'text',
    hasInSubtreeChildren: checkedChildren(note.noteId, notes, entriesById),
    note,
    parentNoteId: resolveCheckedParent(note, byId, entriesById, new Set([note.noteId]))
  }));
}

export function buildSubtreeImportEntries(notes: TriliumEtapiNote[], subtreeRoot: string): TriliumSubtreeEntry[] {
  const byId = new Map(notes.map((note) => [note.noteId, note]));
  const inSubtree = resolveInSubtreeNoteIds(notes, subtreeRoot);
  const representable = new Set(
    [...inSubtree]
      .map((noteId) => byId.get(noteId))
      .filter(isRepresentable)
      .map((note) => note!.noteId)
  );
  return buildCheckedImportEntries(notes, representable);
}
