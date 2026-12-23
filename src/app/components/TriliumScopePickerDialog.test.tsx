import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { listTriliumNotesInRuntime } from '../../shared/platform/triliumRuntimeRepository';

import { TriliumScopePickerDialog } from './TriliumScopePickerDialog';

vi.mock('../../shared/platform/triliumRuntimeRepository', () => ({
  listTriliumNotesInRuntime: vi.fn()
}));

const NOTES = [
  {
    childNoteIds: ['note-1', 'note-2'],
    isProtected: false,
    noteId: 'root',
    parentNoteIds: [],
    title: 'root',
    type: 'text'
  },
  {
    childNoteIds: [],
    isProtected: false,
    noteId: 'note-1',
    parentNoteIds: ['root'],
    title: 'Reading',
    type: 'text'
  },
  {
    childNoteIds: [],
    isProtected: false,
    noteId: 'note-2',
    parentNoteIds: ['root'],
    title: 'Image',
    type: 'image'
  }
];

function renderPicker(overrides: Partial<Parameters<typeof TriliumScopePickerDialog>[0]> = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  renderWithLocalization(
    <TriliumScopePickerDialog
      importSubtreeNoteId=""
      onApply={onApply}
      onClose={onClose}
      open
      selectedNoteIds={[]}
      {...overrides}
    />
  );
  return { onApply, onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listTriliumNotesInRuntime).mockResolvedValue({ error: null, notes: NOTES, ok: true });
});

async function waitForNotes() {
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Reading' })).toBeInTheDocument());
}

describe('TriliumScopePickerDialog branch selection', () => {
  it('checks a single note and applies the checked set', async () => {
    const { onApply } = renderPicker();
    await waitForNotes();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reading' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: ['note-1'] });
  });

  it('checking a branch selects its importable descendants', async () => {
    const { onApply } = renderPicker();
    await waitForNotes();
    fireEvent.click(screen.getByRole('checkbox', { name: 'root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: ['root', 'note-1'] });
  });

  it('unchecking a child prunes it from the applied set', async () => {
    const { onApply } = renderPicker({ importSubtreeNoteId: 'root' });
    await waitForNotes();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reading' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: ['root'] });
  });
});

describe('TriliumScopePickerDialog selection states', () => {
  it('keeps apply disabled until a selection is made', async () => {
    renderPicker();
    await waitForNotes();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reading' }));
    expect(screen.getByRole('button', { name: 'Apply' })).not.toBeDisabled();
  });

  it('disables non-importable notes', async () => {
    renderPicker();
    await waitForNotes();
    expect(screen.getByRole('checkbox', { name: 'Image' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Reading' })).toBeEnabled();
  });

  it('legacy subtree settings seed the checked set across the subtree', async () => {
    const { onApply } = renderPicker({ importSubtreeNoteId: 'root' });
    await waitForNotes();
    expect(screen.getByRole('checkbox', { name: 'root' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Reading' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: ['root', 'note-1'] });
  });
});

describe('TriliumScopePickerDialog tree interactions', () => {
  it('collapses and expands branches with the chevron', async () => {
    renderPicker();
    await waitForNotes();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse branch' }));
    expect(screen.queryByRole('checkbox', { name: 'Reading' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand branch' }));
    expect(screen.getByRole('checkbox', { name: 'Reading' })).toBeInTheDocument();
  });

  it('filters the note list by the search query', async () => {
    const { onApply } = renderPicker();
    await waitForNotes();
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'Reading' } });
    expect(screen.getByRole('checkbox', { name: 'Reading' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Image' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reading' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: ['note-1'] });
  });
});
