import type { PreparedImportEmbeddedImage } from '../../../lib/core/import/contract.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../../../lib/core/import/markdownImageReferences.js';
import { resolveImageMimeType } from '../../attachments/importImageAttachmentBytes.js';

import type { TriliumEtapiClient, TriliumEtapiNote } from './triliumEtapiClient.js';
import { describeEtapiError, mapWithConcurrency } from './triliumNoteScan.js';

const IMAGE_FETCH_CONCURRENCY = 4;
const IMAGE_FILE_NAME_PATTERN = /\.(gif|jpe?g|png|webp)$/i;

export type TriliumImageTarget =
  | { kind: 'attachment'; id: string }
  | { kind: 'note'; id: string };

const TRILIUM_IMAGE_KINDS = [
  { kind: 'note' as const, pattern: /^api\/images\/([^/]+)$/ },
  { kind: 'attachment' as const, pattern: /^api\/attachments\/([^/]+)$/ }
];

function stripUrlSuffix(value: string) {
  return value.split(/[?#]/, 1)[0] ?? value;
}

function decodeDestination(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveTriliumPath(pathname: string): TriliumImageTarget | null {
  const normalized = pathname.replace(/^\/+/, '');
  for (const entry of TRILIUM_IMAGE_KINDS) {
    const match = entry.pattern.exec(normalized);
    if (match?.[1] && match[1].length <= 80) {
      return { id: match[1], kind: entry.kind };
    }
  }
  return null;
}

export function resolveTriliumImageTarget(destination: string, serverUrl: string): TriliumImageTarget | null {
  const decoded = decodeDestination(stripUrlSuffix(destination)).trim();
  if (!decoded || decoded.startsWith('data:') || decoded.startsWith('asset:')) {
    return null;
  }
  if (decoded.startsWith('/')) {
    return resolveTriliumPath(decoded);
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded) && !decoded.startsWith('//')) {
    return resolveTriliumPath(decoded);
  }
  try {
    const parsedUrl = new URL(decoded);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return null;
    }
    if (parsedUrl.origin !== new URL(serverUrl).origin) {
      return null;
    }
    return resolveTriliumPath(parsedUrl.pathname);
  } catch {
    return null;
  }
}

export function collectTriliumImageDestinations(markdown: string) {
  const destinations: string[] = [];
  const seen = new Set<string>();
  for (const reference of collectMarkdownImageReferences(markdown)) {
    const parsedTarget = parseMarkdownImageTarget(reference.rawTarget);
    if (!parsedTarget || seen.has(parsedTarget.destination)) {
      continue;
    }
    seen.add(parsedTarget.destination);
    destinations.push(parsedTarget.destination);
  }
  return destinations;
}

interface FetchedTriliumImageEntry {
  content: { bytes: Uint8Array; mimeType: string };
  destination: string;
  note: TriliumEtapiNote | undefined;
}

export async function fetchTriliumNoteImages(input: {
  client: TriliumEtapiClient;
  markdown: string;
  notesById: ReadonlyMap<string, TriliumEtapiNote>;
  serverUrl: string;
}): Promise<{
  failuresByDestination: Map<string, string>;
  imagesByDestination: Map<string, PreparedImportEmbeddedImage>;
}> {
  const targets = collectTriliumImageDestinations(input.markdown)
    .map((destination) => ({ destination, target: resolveTriliumImageTarget(destination, input.serverUrl) }))
    .filter((entry): entry is { destination: string; target: TriliumImageTarget } => entry.target !== null);

  const fetched = await mapWithConcurrency(targets, IMAGE_FETCH_CONCURRENCY, async (entry): Promise<
    { content: FetchedTriliumImageEntry['content']; destination: string; note: TriliumEtapiNote | undefined }
    | { destination: string; error: string }
  > => {
    try {
      const content = entry.target.kind === 'note'
        ? await input.client.fetchImageNoteContent(entry.target.id)
        : await input.client.fetchAttachmentContent(entry.target.id);
      return { content, destination: entry.destination, note: input.notesById.get(entry.target.id) };
    } catch (error) {
      return { destination: entry.destination, error: describeEtapiError(error) };
    }
  });

  const failuresByDestination = new Map<string, string>();
  const imagesByDestination = new Map<string, PreparedImportEmbeddedImage>();
  for (const entry of fetched) {
    if ('error' in entry) {
      failuresByDestination.set(entry.destination, entry.error);
      continue;
    }
    const title = entry.note?.title?.trim() ?? '';
    const mimeType = entry.content.mimeType || resolveImageMimeType(title) || '';
    imagesByDestination.set(entry.destination, {
      bytes: entry.content.bytes,
      destination: entry.destination,
      mimeType,
      originalName: IMAGE_FILE_NAME_PATTERN.test(title) ? title : ''
    });
  }
  return { failuresByDestination, imagesByDestination };
}
