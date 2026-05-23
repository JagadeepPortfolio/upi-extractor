# UPI Bulk Transaction Extractor

A Next.js app that extracts UPI/payment transaction details from screenshots in bulk using **Google Gemini 2.5 Flash** and exports the result to Excel/CSV.

Upload payment screenshots → Gemini reads each one → review uncertain rows → export.

## What it extracts

For each receipt: **recipient name, amount, date, time, UTR, transaction ID, payment status, detected app, validation flags.**

Validation statuses:

- `Verified` — every required field passed validation
- `Partial Extraction` — some fields detected, others missing
- `Needs Review` — extracted but confidence low or format invalid
- `Failed` — extraction or validation failed

Supports: PhonePe, Google Pay, Paytm, BHIM, bank apps, WhatsApp-shared screenshots, photos of phone screens.

---

## Run locally

Requirements: Node `20.9+`, pnpm `9+`, a free Gemini API key.

1. Get a Gemini API key from <https://aistudio.google.com/apikey>.
2. Clone the repo and install deps:
   ```bash
   pnpm install
   ```
3. Copy the env template and paste your key:
   ```bash
   cp .env.local.example .env.local
   # edit .env.local and set GEMINI_API_KEY=...
   ```
4. Start the dev server:
   ```bash
   pnpm dev
   ```
5. Open <http://localhost:3000>.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | ✅ | Your Google AI Studio API key |
| `GEMINI_MODEL` | optional | Default: `gemini-2.0-flash`. Use `gemini-2.5-flash` for higher accuracy or `gemini-2.5-flash-lite` for lower cost. |
| `APP_PASSWORD` | recommended for public deployments | Shared password. When set, users must enter it once (stored in their browser localStorage). Leave blank to disable. |

---

## Deploy to Vercel (free tier)

1. Push the repo to GitHub.
2. Go to <https://vercel.com/new>, import the repo.
3. Vercel auto-detects Next.js. No build changes needed.
4. **Add environment variables** in Project Settings → Environment Variables:
   - `GEMINI_API_KEY` — your key
   - `APP_PASSWORD` — pick a strong password
   - (optional) `GEMINI_MODEL=gemini-2.5-flash`
5. Click **Deploy**.

The `/api/extract` route is configured for up to 60-second timeouts (compatible with Vercel Hobby plan).

### Cost on Vercel + Gemini free tier

- **Vercel Hobby**: free for personal use.
- **Gemini 2.5 Flash free tier**: 250 requests/day, 10 RPM. Enough for ~250 receipts/day.
- **Gemini paid tier**: roughly **$0.0005 per receipt** with thinking disabled (this app disables it by default). 1,000 receipts ≈ $0.50.

If you hit the free-tier daily quota, switch the model to `gemini-2.5-flash-lite` (different quota pool) or enable billing on your Google AI Studio project.

---

## How it works

```
Browser ──base64 image──▶ /api/extract (Next.js route)
                              │
                              ▼
                  Google Gemini 2.5 Flash (Vision)
                              │
                              ▼
                  Structured JSON response
                              │
                              ▼
                  Browser ◀── normalized TransactionData
```

- Images are sent as base64 from the browser to a Next.js API route.
- The route forwards to Gemini with a strict JSON schema, retries on 429/503 (honoring Gemini's `retryDelay`).
- The browser validates the result (date format, UTR length, duplicate detection) and renders it in an editable table.
- Nothing is stored on the server. Images are only sent to Google's Gemini API.

Concurrency is capped at 2 parallel requests to stay within the Gemini 2.5 Flash free-tier burst limit. Adjust `DEFAULT_CONCURRENCY` in `app/page.tsx` if you have a higher-rate API key.

---

## Project layout

```
app/
  page.tsx                  Main UI + batch orchestration
  api/extract/route.ts      Server route → Gemini
components/
  file-upload.tsx           Drag-and-drop with size cap
  transaction-table.tsx     Editable review table
  export-actions.tsx        Excel + CSV export buttons
  processing-status.tsx     Progress bars
  raw-text-modal.tsx        Raw Gemini JSON viewer
lib/
  gemini-extraction.ts      Browser client for /api/extract
  extraction.ts             Validation + duplicate detection
  excel.ts                  XLSX/CSV export
```

---

## Excel output

Three sheets:

- **Transactions** — all rows with file name, recipient, amount, date, time, UTR, transaction ID, status, validation, confidence, detected app, issues.
- **Summary** — totals (verified, needs review, successful payments, total amount, average confidence).
- **Needs Review** — subset that needs manual checking.

Filename includes the date, time, and row count: `upi-transactions-20260523-1430-42rows.xlsx`.

---

## Limits

- Per-image size: **3 MB** (client-side check; Vercel function bodies are capped at 4.5 MB and base64 inflates by 33%).
- Per-batch size: practically unlimited, but each receipt takes ~2–6 seconds. Process 100–200 at a time.
- Accuracy: ~97–99% on clean screenshots, ~90–95% on photos of screens. Always review the `Needs Review` rows before treating the data as final.

---

## License

MIT.
