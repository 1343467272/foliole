import { applyParentContentChange } from '../../../lib/core/database/parentContentMutation.js';
import type {
  PersistedImportRecord,
  PreparedImportEmbeddedImage
} from '../../../lib/core/import/contract.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../../../lib/core/import/markdownImageReferences.js';
import { buildAssetMarkdownUrl } from '../../../lib/platform/assetMarkdownUrl.js';
import { importImageAttachmentBytes } from '../../attachments/importImageAttachmentBytes.js';
import { openDatabaseConnection } from '../../database/connection.js';

import type { TriliumEtapiClient, TriliumEtapiNote } from './triliumEtapiClient.js';
import { fetchTriliumNoteImages } from './triliumImages.js';

async function rewriteTriliumImageReferences(input: {
  failuresByDestination: Map<string, string>;
  imagesByDestination: Map<string, PreparedImportEmbeddedImage>;
  markdown: string;
  nodeId: string;
}) {
  const degradedMessages: string[] = [];
  let rewrittenContent = '';
  let previousEnd = 0;

  for (const reference of collectMarkdownImageReferences(input.markdown)) {
    rewrittenContent += input.markdown.slice(previousEnd, reference.start);
    previousEnd = reference.end;

    const parsedTarget = parseMarkdownImageTarget(reference.rawTarget);
    if (!parsedTarget) {
      rewrittenContent += reference.fullMatch;
      continue;
    }

    const failureMessage = input.failuresByDestination.get(parsedTarget.destination);
    if (failureMessage) {
      degradedMessages.push(failureMessage);
      rewrittenContent += `[${failureMessage}]`;
      continue;
    }

    const image = input.imagesByDestination.get(parsedTarget.destination);
    if (!image) {
      rewrittenContent += reference.fullMatch;
      continue;
    }

    const imported = await importImageAttachmentBytes({
      bytes: image.bytes,
      errorSource: image.destination,
      mimeType: image.mimeType,
      nodeId: input.nodeId,
      originalName: image.originalName
    });
    if (imported.status === 'error') {
      degradedMessages.push(imported.message);
      rewrittenContent += `[${imported.message}]`;
      continue;
    }

    const suffix = parsedTarget.suffix ? ` ${parsedTarget.suffix}` : '';
    rewrittenContent += `![${reference.altText}](${buildAssetMarkdownUrl(imported.attachment_id, imported.original_name)}${suffix})`;
  }

  rewrittenContent += input.markdown.slice(previousEnd);
  return { degradedMessages, rewrittenContent };
}

function mergeDegradedReason(currentReason: string | null, nextReason: string) {
  if (!currentReason) return nextReason;
  return currentReason.includes(nextReason) ? currentReason : `${currentReason}; ${nextReason}`;
}

export async function importTriliumNoteImages(input: {
  client: TriliumEtapiClient;
  importedAt: string;
  markdown: string;
  notesById: ReadonlyMap<string, TriliumEtapiNote>;
  record: PersistedImportRecord;
  serverUrl: string;
  title: string;
}): Promise<PersistedImportRecord> {
  const nodeId = input.record.nodeId;
  if (!nodeId) {
    return input.record;
  }
  const { failuresByDestination, imagesByDestination } = await fetchTriliumNoteImages({
    client: input.client,
    markdown: input.markdown,
    notesById: input.notesById,
    serverUrl: input.serverUrl
  });
  if (failuresByDestination.size === 0 && imagesByDestination.size === 0) {
    return input.record;
  }
  const { degradedMessages, rewrittenContent } = await rewriteTriliumImageReferences({
    failuresByDestination,
    imagesByDestination,
    markdown: input.markdown,
    nodeId
  });
  if (rewrittenContent === input.markdown && degradedMessages.length === 0) {
    return input.record;
  }
  const connection = openDatabaseConnection();
  applyParentContentChange({
    driver: connection.driver,
    nextContent: rewrittenContent,
    nodeId,
    title: input.title,
    updatedAt: input.importedAt
  });
  if (degradedMessages.length === 0) {
    return input.record;
  }
  const degradedReason = mergeDegradedReason(
    input.record.degradedReason,
    `Trilium image import degraded: ${[...new Set(degradedMessages)].join(' | ')}`
  );
  connection.driver.execute('UPDATE import_runs SET result_status = ?, degraded_reason = ? WHERE id = ?', [
    'degraded',
    degradedReason,
    input.record.importId
  ]);
  return { ...input.record, degradedReason, resultStatus: 'degraded' };
}
