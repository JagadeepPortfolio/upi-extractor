export type PaymentStatus = 'Successful' | 'Failed' | 'Pending' | 'Unknown';
export type ExtractionStatus = 'Extracted' | 'Partial Extraction' | 'Extraction Failed';
export type ValidationStatus = 'Verified' | 'Partial Extraction' | 'Needs Review' | 'Failed';

export interface TransactionData {
  id: string;
  fileName: string;
  recipientName: string;
  amount: number | null;
  date: string;
  time: string;
  utr: string;
  transactionId: string;
  status: PaymentStatus;
  extractionStatus: ExtractionStatus;
  validationStatus: ValidationStatus;
  confidence: number;
  rawText: string;
  issues: string[];
  needsReview: boolean;
  appName: string;
  ocrMode: string;
}

export function validateTransaction(data: TransactionData): TransactionData {
  const extractionStatus = deriveExtractionStatus(data);
  const issues = buildIssues(data);
  const validationStatus = getValidationStatus(extractionStatus, data.confidence, issues);

  return {
    ...data,
    extractionStatus,
    issues,
    validationStatus,
    needsReview: validationStatus !== 'Verified',
  };
}

export function findDuplicateUTRs(transactions: TransactionData[]): Set<string> {
  const seen = new Map<string, number>();
  const duplicates = new Set<string>();

  for (const txn of transactions) {
    const keys = [txn.utr, txn.transactionId].filter(Boolean);
    for (const key of keys) {
      const count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      if (count > 1) duplicates.add(key);
    }
  }

  return duplicates;
}

function deriveExtractionStatus(data: TransactionData): ExtractionStatus {
  const hasRecipient = Boolean(data.recipientName.trim());
  const hasAmount = data.amount !== null && data.amount > 0;
  const hasDate = Boolean(data.date);
  const hasIdentifier = Boolean(data.utr || data.transactionId);
  const hasKnownStatus = data.status !== 'Unknown';
  const fieldCount = [hasRecipient, hasAmount, hasDate, hasIdentifier, hasKnownStatus].filter(Boolean).length;

  if (fieldCount === 0) return 'Extraction Failed';
  if (hasRecipient && hasAmount && hasDate && hasIdentifier && hasKnownStatus) return 'Extracted';
  return 'Partial Extraction';
}

function buildIssues(data: TransactionData): string[] {
  const issues: string[] = [];

  if (!data.recipientName.trim()) issues.push('Recipient name missing');
  if (data.amount === null) {
    issues.push('Amount not detected');
  } else if (data.amount <= 0 || data.amount > 10_000_000) {
    issues.push('Amount looks unreasonable');
  }
  if (!data.date) issues.push('Date not detected');
  if (data.date && !isValidDate(data.date)) issues.push('Invalid date format');
  if (data.date && isFutureDate(data.date)) issues.push('Date is in the future');
  if (!data.utr && !data.transactionId) issues.push('UTR / transaction ID not detected');
  if (data.utr && !/^\d{10,15}$/.test(data.utr)) issues.push('Invalid UTR format');
  if (data.transactionId && !/^[A-Z0-9]{8,30}$/.test(data.transactionId)) issues.push('Invalid transaction ID format');
  if (data.status === 'Unknown') issues.push('Payment status not detected');

  return [...new Set(issues)];
}

function getValidationStatus(
  extractionStatus: ExtractionStatus,
  confidence: number,
  issues: string[]
): ValidationStatus {
  if (extractionStatus === 'Extraction Failed') return 'Failed';
  if (issues.some(issue => issue.startsWith('Invalid') || issue === 'Date is in the future')) return 'Failed';
  if (extractionStatus === 'Partial Extraction') return 'Partial Extraction';
  if (issues.length > 0 || confidence < 60) return 'Needs Review';
  return 'Verified';
}

function isValidDate(value: string): boolean {
  const match = value.match(/^([0-3]\d)\/([01]\d)\/(20\d{2})$/);
  if (!match) return false;
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return (
    date.getFullYear() === Number(year) &&
    date.getMonth() === Number(month) - 1 &&
    date.getDate() === Number(day)
  );
}

function isFutureDate(value: string): boolean {
  if (!isValidDate(value)) return false;
  const [day, month, year] = value.split('/').map(Number);
  const date = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return date.getTime() > today.getTime();
}
