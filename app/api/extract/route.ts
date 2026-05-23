import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const DEFAULT_MODEL = 'gemini-2.0-flash';

const PROMPT = `You are reading an Indian UPI payment receipt screenshot (PhonePe, Google Pay, Paytm, BHIM, or a bank app).
Extract the listed fields exactly as they appear on the receipt.

Rules:
- recipientName: the person or merchant who received the payment. Use the prominent name on the receipt (not the "Banking Name" label, not error messages, not UI labels). Preserve original casing.
- amount: the primary transaction amount as a number (no currency symbol, no commas). If the same amount appears in "Paid to" and "Debited from", they are the same number — return it once.
- date: in DD/MM/YYYY format. If only year-month-day is visible, convert it.
- time: in HH:MM 24-hour format. "11:28 am" -> "11:28". "03:34 pm" -> "15:34".
- utr: the UTR / UPI reference number / bank reference number. Digits only, exactly as shown.
- transactionId: the transaction ID / order ID. Usually starts with "T" on PhonePe.
- status: "Successful" if the receipt explicitly says the payment went through, "Failed" if it says failed/declined/unsuccessful, "Pending" if processing/initiated, "Unknown" if not clear.
- appName: the app shown ("PhonePe", "Google Pay", "Paytm", "BHIM", or the bank name if it's a bank app).

If the image is NOT a UPI payment receipt (e.g. delivery booking, chat screen, advertisement), return all empty strings, null amount, and status "Unknown".
If any single field is unreadable, return "" for that string field or null for amount.`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    recipientName: { type: 'string' },
    amount: { type: 'number', nullable: true },
    date: { type: 'string' },
    time: { type: 'string' },
    utr: { type: 'string' },
    transactionId: { type: 'string' },
    status: { type: 'string', enum: ['Successful', 'Failed', 'Pending', 'Unknown'] },
    appName: { type: 'string' },
  },
  required: ['recipientName', 'amount', 'date', 'time', 'utr', 'transactionId', 'status', 'appName'],
};

export interface GeminiExtractionResult {
  recipientName: string;
  amount: number | null;
  date: string;
  time: string;
  utr: string;
  transactionId: string;
  status: 'Successful' | 'Failed' | 'Pending' | 'Unknown';
  appName: string;
}

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY;
  return NextResponse.json({
    configured: Boolean(apiKey && apiKey.trim()),
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    passwordRequired: Boolean(process.env.APP_PASSWORD && process.env.APP_PASSWORD.trim()),
  });
}

export async function POST(request: Request) {
  const expectedPassword = (process.env.APP_PASSWORD || '').trim();
  if (expectedPassword) {
    const provided = (request.headers.get('x-app-password') || '').trim();
    if (provided !== expectedPassword) {
      return NextResponse.json({ error: 'Invalid or missing app password' }, { status: 401 });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return NextResponse.json({ error: 'GEMINI_API_KEY is not set in .env.local' }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.imageBase64 !== 'string' || !body.imageBase64) {
    return NextResponse.json({ error: 'imageBase64 is required' }, { status: 400 });
  }

  const mimeType: string = typeof body.mimeType === 'string' && body.mimeType ? body.mimeType : 'image/jpeg';
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: PROMPT },
          { inline_data: { mime_type: mimeType, data: body.imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  const maxAttempts = 6;
  let response: Response | null = null;
  let lastError = '';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown network error';
      lastError = message;
      if (attempt === maxAttempts - 1) {
        return NextResponse.json({ error: `Gemini request failed: ${message}` }, { status: 502 });
      }
      await sleep(backoffDelay(attempt));
      continue;
    }

    if (response.ok) break;

    const shouldRetry = response.status === 429 || response.status === 503 || response.status === 500;
    if (!shouldRetry || attempt === maxAttempts - 1) {
      const errorText = await response.text().catch(() => '');
      return NextResponse.json(
        { error: `Gemini returned ${response.status}: ${errorText.slice(0, 500)}` },
        { status: response.status }
      );
    }

    const errorBody = await response.clone().text().catch(() => '');
    const hintMs = parseRetryDelayMs(errorBody) || parseRetryAfterHeader(response.headers.get('retry-after'));
    const delay = hintMs ? Math.min(60_000, hintMs + 250) : backoffDelay(attempt);
    await sleep(delay);
  }

  if (!response) {
    return NextResponse.json({ error: `Gemini request failed: ${lastError || 'no response'}` }, { status: 502 });
  }

  const data: unknown = await response.json().catch(() => null);
  const text = extractTextFromGeminiResponse(data);
  if (!text) {
    return NextResponse.json({ error: 'Gemini returned empty response' }, { status: 502 });
  }

  let parsed: GeminiExtractionResult;
  try {
    parsed = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: `Gemini returned non-JSON: ${text.slice(0, 300)}` }, { status: 502 });
  }

  return NextResponse.json({ data: parsed });
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function backoffDelay(attempt: number): number {
  const base = 2000;
  const jitter = Math.floor(Math.random() * 500);
  return Math.min(45_000, base * Math.pow(2, attempt) + jitter);
}

function parseRetryDelayMs(body: string): number | null {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as {
      error?: { details?: Array<Record<string, unknown>> };
    };
    const details = parsed?.error?.details;
    if (!Array.isArray(details)) return null;
    for (const detail of details) {
      const retryDelay = (detail as { retryDelay?: string }).retryDelay;
      if (typeof retryDelay === 'string') {
        const match = retryDelay.match(/^(\d+(?:\.\d+)?)s$/);
        if (match) return Math.ceil(Number(match[1]) * 1000);
      }
    }
  } catch {
    return null;
  }
  return null;
}

function parseRetryAfterHeader(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.ceil(seconds * 1000);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

function extractTextFromGeminiResponse(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
  if (!Array.isArray(candidates) || !candidates.length) return '';
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map(part => part?.text || '').join('').trim();
}
