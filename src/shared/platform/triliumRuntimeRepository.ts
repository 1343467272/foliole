import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type {
  NativeTriliumConnectionResult,
  NativeTriliumImportPreviewResult,
  NativeTriliumImportResult,
  NativeTriliumListNotesResult,
  NativeTriliumSaveSettingsInput,
  NativeTriliumSettings
} from '../../../lib/platform/nativeTriliumContract';

import { getRuntimeInvoke } from './runtimeInvoke';

export async function loadTriliumSettingsFromRuntime(): Promise<NativeTriliumSettings | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.loadTriliumSettings) as Promise<NativeTriliumSettings | null>;
}

export async function saveTriliumSettingsToRuntime(
  settings: NativeTriliumSaveSettingsInput
): Promise<NativeTriliumSettings | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.saveTriliumSettings, { settings }) as Promise<NativeTriliumSettings | null>;
}

export async function testTriliumConnectionInRuntime(
  settings: NativeTriliumSaveSettingsInput
): Promise<NativeTriliumConnectionResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.testTriliumConnection, { settings }) as Promise<NativeTriliumConnectionResult | null>;
}

export async function listTriliumNotesInRuntime(): Promise<NativeTriliumListNotesResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.listTriliumNotes) as Promise<NativeTriliumListNotesResult | null>;
}

export async function previewTriliumImportInRuntime(): Promise<NativeTriliumImportPreviewResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.previewTriliumImport) as Promise<NativeTriliumImportPreviewResult | null>;
}

export async function runTriliumImportInRuntime(): Promise<NativeTriliumImportResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.runTriliumImport) as Promise<NativeTriliumImportResult | null>;
}
