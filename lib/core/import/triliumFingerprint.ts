import { createHash } from 'node:crypto';

import { IMPORT_PROVIDER_TRILIUM_ETAPI } from './contract.js';

function hashFingerprint(...parts: string[]) {
  return createHash('sha256').update(parts.join('\u001F'), 'utf8').digest('hex');
}

export function createTriliumSourceFingerprint(noteId: string) {
  return hashFingerprint('source', IMPORT_PROVIDER_TRILIUM_ETAPI, noteId);
}

export function createTriliumContentFingerprint(markdown: string) {
  return createHash('sha256').update(markdown, 'utf8').digest('hex');
}
