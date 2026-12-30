import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { AppError } from '../utils/errors';

const INVOICES_DIR = `${FileSystem.documentDirectory ?? ''}washpro_invoices/`;

async function ensureInvoicesDirectory(): Promise<void> {
  if (!FileSystem.documentDirectory) {
    throw new AppError('PDF_ERROR', 'Local document storage is unavailable on this device.');
  }
  const info = await FileSystem.getInfoAsync(INVOICES_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(INVOICES_DIR, { intermediates: true });
  }
}

/**
 * Generates an offline PDF from HTML and saves it permanently into WashPRO's local invoices folder.
 */
export async function generateAndSavePdf(html: string, safeFileName: string): Promise<string> {
  try {
    await ensureInvoicesDirectory();
    const { uri: tempUri } = await Print.printToFileAsync({ html });
    const sanitized = safeFileName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetUri = `${INVOICES_DIR}${sanitized}.pdf`;

    const existing = await FileSystem.getInfoAsync(targetUri);
    if (existing.exists) {
      await FileSystem.deleteAsync(targetUri, { idempotent: true });
    }
    await FileSystem.moveAsync({ from: tempUri, to: targetUri });
    return targetUri;
  } catch (err) {
    throw new AppError('PDF_ERROR', 'Failed to generate PDF file offline.', err);
  }
}

/**
 * Opens Android's native share sheet for a saved PDF so the owner can choose WhatsApp
 * or another installed app and manually confirm sending.
 */
export async function sharePdfFile(fileUri: string, dialogTitle: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(fileUri);
  if (!info.exists) {
    throw new AppError('PDF_ERROR', 'Invoice PDF file is missing. Please regenerate it first.');
  }
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new AppError('PDF_ERROR', 'Native sharing is not available on this device.');
  }
  await Sharing.shareAsync(fileUri, {
    mimeType: 'application/pdf',
    dialogTitle,
    UTI: 'com.adobe.pdf',
  });
}

/**
 * Opens Android's native print dialog for an HTML invoice or receipt.
 */
export async function printHtmlDocument(html: string): Promise<void> {
  try {
    await Print.printAsync({ html });
  } catch (err) {
    throw new AppError('PDF_ERROR', 'Failed to open print dialog.', err);
  }
}
