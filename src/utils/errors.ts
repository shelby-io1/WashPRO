export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'OVERPAYMENT_ERROR'
  | 'INSUFFICIENT_STOCK'
  | 'OVERLAP_REQUIRED'
  | 'DB_ERROR'
  | 'PDF_ERROR'
  | 'BACKUP_ERROR'
  | 'UNKNOWN_ERROR';

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly userMessage: string;
  public readonly details?: unknown;

  constructor(code: AppErrorCode, userMessage: string, details?: unknown) {
    super(userMessage);
    this.name = 'AppError';
    this.code = code;
    this.userMessage = userMessage;
    this.details = details;
  }
}

/**
 * Converts any thrown error into a clean, owner-friendly message.
 * Never leaks raw SQL errors or stack traces to the UI.
 */
export function getUserFriendlyErrorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.userMessage;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('unique constraint')) {
      return 'A record with these details already exists.';
    }
    if (msg.includes('foreign key constraint')) {
      return 'This record is linked to other data and cannot be modified this way.';
    }
    if (msg.includes('check constraint')) {
      return 'One or more values are outside the allowed range.';
    }
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.error('[WashPRO Error]', error);
    }
  }
  return 'Something went wrong while saving your data. Please try again.';
}
