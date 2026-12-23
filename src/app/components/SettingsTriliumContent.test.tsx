import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { SettingsTriliumContent } from './SettingsTriliumContent';

function renderContent(overrides: Partial<Parameters<typeof SettingsTriliumContent>[0]> = {}) {
  return renderWithLocalization(
    <SettingsTriliumContent
      hasStoredToken={false}
      importSubtreeNoteId=""
      isImporting={false}
      isTesting={false}
      lastImport={null}
      lastSyncAt={null}
      onImport={vi.fn()}
      onScopeChange={vi.fn()}
      onTest={vi.fn()}
      onTokenChange={vi.fn()}
      onUrlChange={vi.fn()}
      selectedNoteIds={[]}
      serverUrl=""
      status={null}
      token=""
      {...overrides}
    />
  );
}

const CONNECTED = { hasStoredToken: true, validatedAt: '2026-01-01T00:00:00.000Z' };

describe('SettingsTriliumContent', () => {
  it('renders the connection fields and buttons', () => {
    renderContent();
    expect(screen.getByLabelText('Server URL')).toBeInTheDocument();
    expect(screen.getByLabelText('ETAPI token')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import notes' })).toBeInTheDocument();
  });

  it('disables import when no token is stored but the URL was validated', () => {
    renderContent({ validatedAt: '2026-01-01T00:00:00.000Z', hasStoredToken: false });
    expect(screen.getByRole('button', { name: 'Import notes' })).toBeDisabled();
  });

  it('disables import when the URL is not validated yet', () => {
    renderContent({ hasStoredToken: true });
    expect(screen.getByRole('button', { name: 'Import notes' })).toBeDisabled();
  });

  it('enables import when the connection is validated and a token is stored', () => {
    renderContent({ hasStoredToken: true, validatedAt: '2026-01-01T00:00:00.000Z' });
    expect(screen.getByRole('button', { name: 'Import notes' })).not.toBeDisabled();
  });

  it('shows the latest import summary', () => {
    renderContent({
      lastImport: {
        failedCount: 1,
        failedNotes: [],
        importedCount: 3,
        noteCount: 4,
        skippedCount: 0,
        status: 'completed',
        syncedAt: '2026-01-01T00:00:00.000Z',
        updatedCount: 0
      }
    });
    expect(screen.getByText('Imported 3, updated 0, skipped 0, failed 1.')).toBeInTheDocument();
  });

  it('surfaces connection errors from the status', () => {
    renderContent({ status: { message: 'Trilium rejected the ETAPI token.', tone: 'error' } });
    expect(screen.getByText('Trilium rejected the ETAPI token.')).toBeInTheDocument();
  });
});

describe('SettingsTriliumContent import scope', () => {
  it('shows the default import scope and disables choosing while disconnected', () => {
    renderContent();
    expect(screen.getByText('All notes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose…' })).toBeDisabled();
  });

  it('shows the selected subtree scope and enables choosing while connected', () => {
    renderContent({ ...CONNECTED, importSubtreeNoteId: 'note-1' });
    expect(screen.getByText('Subtree: note-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose…' })).not.toBeDisabled();
  });

  it('shows the selected note count and clears the scope on request', () => {
    const onScopeChange = vi.fn();
    renderContent({ ...CONNECTED, onScopeChange, selectedNoteIds: ['note-a', 'note-b'] });
    expect(screen.getByText('2 notes selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Import all' }));
    expect(onScopeChange).toHaveBeenCalledWith({ importSubtreeNoteId: '', selectedNoteIds: [] });
  });

  it('forwards url and token edits', () => {
    const onUrlChange = vi.fn();
    const onTokenChange = vi.fn();
    renderContent({ onUrlChange, onTokenChange });
    fireEvent.change(screen.getByLabelText('Server URL'), { target: { value: 'http://localhost:37840' } });
    fireEvent.change(screen.getByLabelText('ETAPI token'), { target: { value: 'abc' } });
    expect(onUrlChange).toHaveBeenCalledWith('http://localhost:37840');
    expect(onTokenChange).toHaveBeenCalledWith('abc');
  });
});
