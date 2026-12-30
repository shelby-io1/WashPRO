import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getServices } from './container';
import { AppError } from '../utils/errors';

const BACKUPS_DIR = `${FileSystem.documentDirectory ?? ''}washpro_backups/`;

async function ensureBackupsDir(): Promise<void> {
  if (!FileSystem.documentDirectory) {
    throw new AppError('BACKUP_ERROR', 'Local file storage is unavailable on this device.');
  }
  const info = await FileSystem.getInfoAsync(BACKUPS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(BACKUPS_DIR, { intermediates: true });
  }
}

/**
 * Exports a versioned backup JSON file, validates the written file on disk,
 * logs it in backup_history, and opens Android's share sheet.
 */
export async function exportAndShareBackupFile(): Promise<{
  fileName: string;
  fileUri: string;
  sizeBytes: number;
}> {
  const { backupService } = getServices();
  await ensureBackupsDir();

  const pkg = await backupService.createBackupPackage();
  const serialized = JSON.stringify(pkg);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const fileName = `WashPRO_Backup_${stamp}.json`;
  const fileUri = `${BACKUPS_DIR}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, serialized, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  // Re-read & validate written file before reporting success
  const readBack = await FileSystem.readAsStringAsync(fileUri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  backupService.validateBackupJson(readBack);

  const info = await FileSystem.getInfoAsync(fileUri);
  const sizeBytes = info.exists && 'size' in info ? info.size : serialized.length;

  await backupService.recordExportHistory({
    fileName,
    fileUri,
    fileSizeBytes: sizeBytes,
    checksum: pkg.checksum,
    status: 'completed',
    notes: 'Exported & checksum-verified',
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/json',
      dialogTitle: 'Export WashPRO Backup',
    });
  }

  return { fileName, fileUri, sizeBytes };
}

/**
 * Lets the owner pick a backup file and validates it BEFORE showing destructive confirmation.
 */
export async function pickAndValidateBackupFile(): Promise<{
  fileName: string;
  rawJson: string;
  createdAt: string;
} | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets || res.assets.length === 0) {
    return null;
  }

  const asset = res.assets[0];
  const rawJson = await FileSystem.readAsStringAsync(asset.uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const pkg = getServices().backupService.validateBackupJson(rawJson);
  return {
    fileName: asset.name || 'backup.json',
    rawJson,
    createdAt: pkg.createdAt,
  };
}

/**
 * Creates a local pre-restore safety backup and then atomically restores the chosen package.
 */
export async function performSafeRestore(rawJson: string, fileName: string): Promise<void> {
  const { backupService } = getServices();
  try {
    await ensureBackupsDir();
    const safetyPkg = await backupService.createBackupPackage();
    const safetyUri = `${BACKUPS_DIR}WashPRO_PreRestore_Safety_${Date.now()}.json`;
    await FileSystem.writeAsStringAsync(safetyUri, JSON.stringify(safetyPkg), {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    // Proceed only if restore package itself is valid; safety backup is best-effort
  }

  await backupService.restoreFromJson(rawJson, fileName);
}
