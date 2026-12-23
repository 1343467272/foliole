import { NATIVE_COMMANDS } from './nativeCommands.js';
import type {
  NativeTriliumConnectionResult,
  NativeTriliumImportPreviewResult,
  NativeTriliumImportResult,
  NativeTriliumListNotesResult,
  NativeTriliumSaveSettingsInput,
  NativeTriliumSettings
} from './nativeTriliumContract.js';

export type NativeTriliumCommandMap = {
  [NATIVE_COMMANDS.loadTriliumSettings]: {
    args: undefined;
    result: NativeTriliumSettings;
  };
  [NATIVE_COMMANDS.saveTriliumSettings]: {
    args: { settings: NativeTriliumSaveSettingsInput };
    result: NativeTriliumSettings;
  };
  [NATIVE_COMMANDS.testTriliumConnection]: {
    args: { settings?: NativeTriliumSaveSettingsInput } | undefined;
    result: NativeTriliumConnectionResult;
  };
  [NATIVE_COMMANDS.previewTriliumImport]: {
    args: undefined;
    result: NativeTriliumImportPreviewResult;
  };
  [NATIVE_COMMANDS.runTriliumImport]: {
    args: undefined;
    result: NativeTriliumImportResult;
  };
  [NATIVE_COMMANDS.listTriliumNotes]: {
    args: undefined;
    result: NativeTriliumListNotesResult;
  };
};
