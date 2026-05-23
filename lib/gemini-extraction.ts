'use client';

import { validateTransaction, type PaymentStatus, type TransactionData } from './extraction';

const VALID_STATUSES: ReadonlyArray<PaymentStatus> = ['Successful', 'Failed', 'Pending', 'Unknown'];

interface GeminiResult {
  recipientName: string;
  amount: number | null;
  date: string;
  time: string;
  utr: string;
  transactionId: string;
  status: PaymentStatus;
  appName: string;
}

export interface GeminiHealth {
  configured: boolean;
  model: string;
  passwordRequired: boolean;
}

const PASSWORD_STORAGE_KEY = 'upi-extractor:app-password';

export function getStoredPassword(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(PASSWORD_STORAGE_KEY) || '';
}

export function setStoredPassword(value: string): void {
  if (typeof window === 'undefined') return;
  if (value) window.localStorage.setItem(PASSWORD_STORAGE_KEY, value);
  else window.localStorage.removeItem(PASSWORD_STORAGE_KEY);
}

export async function checkGeminiHealth(): Promise<GeminiHealth> {
  try {
    const response = await fetch('/api/extract', { method: 'GET' });
    if (!response.ok) return { configured: false, model: '', passwordRequired: false };
    return (await response.json()) as GeminiHealth;
  } catch {
    return { configured: false, model: '', passwordRequired: false };
  }
}

export async function extractTransactionWithGemini(file: File, id: string): Promise<TransactionData> {
  const imageBase64 = await fileToBase64(file);
  const mimeType = file.type || 'image/jpeg';

  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const password = getStoredPassword();
  if (password) headers['x-app-password'] = password;

  const response = await fetch('/api/extract', {
    method: 'POST',
    headers,
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  if (response.status === 401) {
    setStoredPassword('');
    throw new Error('App password required. Refresh and enter the password.');
  }

  if (!response.ok) {
    const error = await response.text().catch(() => '');
    throw new Error(`Gemini extraction failed (${response.status}): ${error.slice(0, 300)}`);
  }

  const payload = (await response.json()) as { data?: GeminiResult; error?: string };
  if (payload.error || !payload.data) {
    throw new Error(payload.error || 'Gemini returned no data');
  }

  return buildTransactionFromGemini(payload.data, file, id);
}

function buildTransactionFromGemini(result: GeminiResult, file: File, id: string): TransactionData {
  const status = VALID_STATUSES.includes(result.status) ? result.status : 'Unknown';
  const amount = typeof result.amount === 'number' && Number.isFinite(result.amount) ? result.amount : null;

  const baseConfidence = computeBaselineConfidence(result, status);

  const draft: TransactionData = {
    id,
    fileName: file.name,
    recipientName: (result.recipientName || '').trim(),
    amount,
    date: normalizeDate(result.date),
    time: normalizeTime(result.time),
    utr: (result.utr || '').replace(/\D/g, ''),
    transactionId: (result.transactionId || '').trim().toUpperCase(),
    status,
    extractionStatus: 'Extracted',
    validationStatus: 'Verified',
    confidence: baseConfidence,
    rawText: JSON.stringify(result, null, 2),
    issues: [],
    needsReview: false,
    appName: (result.appName || '').trim() || 'Unknown',
    ocrMode: 'gemini',
  };

  return validateTransaction(draft);
}

function computeBaselineConfidence(result: GeminiResult, status: PaymentStatus): number {
  let score = 70;
  if (result.recipientName) score += 6;
  if (typeof result.amount === 'number') score += 6;
  if (result.date) score += 4;
  if (result.time) score += 2;
  if (result.utr) score += 4;
  if (result.transactionId) score += 4;
  if (status !== 'Unknown') score += 4;
  return Math.min(99, score);
}

function normalizeDate(value: string): string {
  if (!value) return '';
  const cleaned = value.trim();
  const ddmmyyyy = cleaned.match(/^([0-3]?\d)[\/\-.]([01]?\d)[\/\-.]((?:20)?\d{2})$/);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    const yyyy = y.length === 2 ? `20${y}` : y;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${yyyy}`;
  }
  const ymd = cleaned.match(/^(20\d{2})[\/\-.]([01]?\d)[\/\-.]([0-3]?\d)$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  return cleaned;
}

function normalizeTime(value: string): string {
  if (!value) return '';
  const cleaned = value.trim();
  const twentyFour = cleaned.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (twentyFour) {
    const [, h, m] = twentyFour;
    return `${h.padStart(2, '0')}:${m}`;
  }
  const twelve = cleaned.match(/^([01]?\d):([0-5]\d)\s*([ap]\.?m\.?)$/i);
  if (twelve) {
    let hour = Number(twelve[1]);
    const meridiem = twelve[3].toLowerCase().replace(/[^apm]/g, '');
    if (meridiem.startsWith('p') && hour < 12) hour += 12;
    if (meridiem.startsWith('a') && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${twelve[2]}`;
  }
  return cleaned;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read file as data URL'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(file);
  });
}
