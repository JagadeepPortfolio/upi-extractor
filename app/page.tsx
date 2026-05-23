'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUpload } from '@/components/file-upload';
import { ProcessingStatus, ExtractionStats } from '@/components/processing-status';
import { TransactionTable } from '@/components/transaction-table';
import { RawTextModal } from '@/components/raw-text-modal';
import { ExportActions } from '@/components/export-actions';
import {
  findDuplicateUTRs,
  validateTransaction,
  type TransactionData,
  type ValidationStatus,
} from '@/lib/extraction';
import {
  checkGeminiHealth,
  extractTransactionWithGemini,
  getStoredPassword,
  setStoredPassword,
} from '@/lib/gemini-extraction';
import { Download, FileImage, RefreshCcw, Scan, ShieldCheck, Sparkles, Table2, Zap } from 'lucide-react';

const DEFAULT_CONCURRENCY = 2;

interface ProcessingFile {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'completed' | 'error';
  progress: number;
  error?: string;
}

interface QueueItem {
  id: string;
  file: File;
}

type AppState = 'idle' | 'processing' | 'complete';

export default function TransactionExtractor() {
  const [appState, setAppState] = useState<AppState>('idle');
  const [processingFiles, setProcessingFiles] = useState<ProcessingFile[]>([]);
  const [transactions, setTransactions] = useState<TransactionData[]>([]);
  const [duplicateUTRs, setDuplicateUTRs] = useState<Set<string>>(new Set());
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionData | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [geminiModel, setGeminiModel] = useState<string>('');
  const [passwordRequired, setPasswordRequired] = useState<boolean>(false);
  const [hasPassword, setHasPassword] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const fileStoreRef = useRef<Map<string, File>>(new Map());

  useEffect(() => {
    let cancelled = false;
    checkGeminiHealth().then(health => {
      if (cancelled) return;
      setGeminiConfigured(health.configured);
      setGeminiModel(health.model);
      setPasswordRequired(health.passwordRequired);
      setHasPassword(Boolean(getStoredPassword()));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSavePassword = useCallback(() => {
    setStoredPassword(passwordInput.trim());
    setHasPassword(Boolean(passwordInput.trim()));
    setPasswordInput('');
  }, [passwordInput]);

  const handleClearPassword = useCallback(() => {
    setStoredPassword('');
    setHasPassword(false);
  }, []);

  const runExtractionQueue = useCallback(async (queue: QueueItem[]) => {
    setAppState('processing');
    setProcessingFiles(
      queue.map(({ id, file }) => ({
        id,
        file,
        status: 'pending',
        progress: 0,
      }))
    );

    const results: TransactionData[] = new Array(queue.length);
    let cursor = 0;

    const runWorker = async () => {
      while (true) {
        const index = cursor++;
        if (index >= queue.length) return;
        const item = queue[index];

        setProcessingFiles(prev =>
          prev.map(fileItem =>
            fileItem.id === item.id ? { ...fileItem, status: 'processing', progress: 10, error: undefined } : fileItem
          )
        );

        try {
          const extracted = await extractTransactionWithGemini(item.file, item.id);
          results[index] = extracted;
          setProcessingFiles(prev =>
            prev.map(fileItem =>
              fileItem.id === item.id ? { ...fileItem, status: 'completed', progress: 100 } : fileItem
            )
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown extraction error';
          results[index] = createFailedTransaction(item.file, item.id, message);
          setProcessingFiles(prev =>
            prev.map(fileItem =>
              fileItem.id === item.id ? { ...fileItem, status: 'error', progress: 100, error: message } : fileItem
            )
          );
        }
      }
    };

    const concurrency = Math.max(1, Math.min(DEFAULT_CONCURRENCY, queue.length));
    await Promise.all(Array.from({ length: concurrency }, () => runWorker()));

    return results;
  }, []);

  const processImages = useCallback(
    async (files: File[]) => {
      const timestamp = Date.now();
      const queue = files.map((file, index) => ({
        id: `txn_${timestamp}_${index}`,
        file,
      }));

      queue.forEach(item => fileStoreRef.current.set(item.id, item.file));

      const results = await runExtractionQueue(queue);
      const finalized = markDuplicateIdentifiers(results);
      setTransactions(finalized);
      setDuplicateUTRs(findDuplicateUTRs(finalized));
      setAppState('complete');
    },
    [runExtractionQueue]
  );

  const retryProblematicTransactions = useCallback(async () => {
    const queue = transactions
      .filter(transaction => transaction.needsReview)
      .map(transaction => {
        const file = fileStoreRef.current.get(transaction.id);
        return file ? { id: transaction.id, file } : null;
      })
      .filter((item): item is QueueItem => Boolean(item));

    if (!queue.length) return;

    const retryResults = await runExtractionQueue(queue);
    const retryMap = new Map(retryResults.map(transaction => [transaction.id, transaction]));

    setTransactions(prev => {
      const merged = prev.map(transaction => {
        const retry = retryMap.get(transaction.id);
        return retry || transaction;
      });
      const finalized = markDuplicateIdentifiers(merged);
      setDuplicateUTRs(findDuplicateUTRs(finalized));
      return finalized;
    });
    setAppState('complete');
  }, [runExtractionQueue, transactions]);

  const handleUpdateTransaction = useCallback((id: string, updates: Partial<TransactionData>) => {
    setTransactions(prev => {
      const updated = prev.map(transaction =>
        transaction.id === id
          ? validateTransaction({
              ...transaction,
              ...updates,
              confidence: 100,
              issues: [],
              needsReview: false,
            })
          : transaction
      );
      const finalized = markDuplicateIdentifiers(updated);
      setDuplicateUTRs(findDuplicateUTRs(finalized));
      return finalized;
    });
  }, []);

  const handleReset = useCallback(() => {
    setAppState('idle');
    setProcessingFiles([]);
    setTransactions([]);
    setDuplicateUTRs(new Set());
    setSelectedTransaction(null);
    fileStoreRef.current.clear();
  }, []);

  const stats = {
    total: transactions.length,
    extracted: transactions.filter(transaction => transaction.extractionStatus === 'Extracted').length,
    partial: transactions.filter(transaction => transaction.extractionStatus === 'Partial Extraction').length,
    failed: transactions.filter(transaction => transaction.extractionStatus === 'Extraction Failed').length,
    verified: transactions.filter(transaction => transaction.validationStatus === 'Verified').length,
    needsReview: transactions.filter(transaction => transaction.needsReview).length,
  };

  const completedFiles = processingFiles.filter(file => file.status === 'completed' || file.status === 'error').length;
  const retryableCount = transactions.filter(transaction => transaction.needsReview && fileStoreRef.current.has(transaction.id)).length;

  return (
    <main className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Scan className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">UPI Bulk Extractor</h1>
              <p className="text-xs text-muted-foreground">Receipt parsing to Excel</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 text-sm sm:flex">
            {geminiConfigured === null && (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Sparkles className="h-4 w-4" />
                Checking Gemini…
              </span>
            )}
            {geminiConfigured === true && (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Sparkles className="h-4 w-4 text-success" />
                {geminiModel || 'Gemini'} ready
              </span>
            )}
            {geminiConfigured === false && (
              <span className="flex items-center gap-2 text-destructive">
                <ShieldCheck className="h-4 w-4" />
                Set GEMINI_API_KEY in .env.local
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {appState === 'idle' && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-5">
              <div>
                <div className="mb-3 inline-flex items-center gap-2 rounded-md bg-primary/10 px-2.5 py-1 text-sm font-medium text-primary">
                  <Zap className="h-4 w-4" />
                  Gemini-powered UPI receipt parser
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Upload a batch of payment screenshots
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Each image is sent to {geminiModel || 'Gemini'} which extracts recipient, amount, date, time, UTR, transaction ID, and status. Only uncertain rows get flagged for review.
                </p>
              </div>
              {geminiConfigured === false && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                  <p className="font-medium">GEMINI_API_KEY is not set.</p>
                  <p className="mt-1">
                    Open <code className="rounded bg-destructive/10 px-1.5 py-0.5">.env.local</code>, paste your key from{' '}
                    <a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
                      aistudio.google.com/apikey
                    </a>
                    , then restart <code className="rounded bg-destructive/10 px-1.5 py-0.5">pnpm dev</code>.
                  </p>
                </div>
              )}

              {passwordRequired && !hasPassword && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
                  <p className="font-medium text-amber-700 dark:text-amber-300">Enter the app password to continue.</p>
                  <p className="mt-1 text-muted-foreground">
                    This deployment is protected. The password is shared by whoever set up the app.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={e => setPasswordInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSavePassword();
                      }}
                      placeholder="App password"
                      className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
                    />
                    <button
                      onClick={handleSavePassword}
                      disabled={!passwordInput.trim()}
                      className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              {passwordRequired && hasPassword && (
                <p className="text-xs text-muted-foreground">
                  Password saved on this device.{' '}
                  <button type="button" onClick={handleClearPassword} className="underline hover:text-foreground">
                    Clear
                  </button>
                </p>
              )}

              <p className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                Images are sent to Google&apos;s {geminiModel || 'Gemini'} API for extraction. Nothing is stored on this server. Don&apos;t upload screenshots you don&apos;t want to send to Google.
              </p>

              <FileUpload
                onFilesSelected={processImages}
                isProcessing={false}
                disabled={geminiConfigured !== true || (passwordRequired && !hasPassword)}
              />
            </section>

            <aside className="space-y-3">
              {[
                { icon: FileImage, label: 'Bulk images', value: 'JPG, PNG, WEBP' },
                { icon: Table2, label: 'Preview', value: 'Editable review table' },
                { icon: Download, label: 'Export', value: 'Excel and CSV' },
                { icon: RefreshCcw, label: 'Retry', value: 'Only weak records' },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      <p className="text-sm text-muted-foreground">{value}</p>
                    </div>
                  </div>
                </div>
              ))}
            </aside>
          </div>
        )}

        {appState === 'processing' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-semibold text-foreground">Extracting transactions</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {geminiModel || 'Gemini'} is reading {DEFAULT_CONCURRENCY} receipts in parallel. Each image typically takes 2–6 seconds. Rate-limited responses are retried automatically.
              </p>
            </div>
            <ProcessingStatus files={processingFiles} totalFiles={processingFiles.length} completedFiles={completedFiles} />
          </div>
        )}

        {appState === 'complete' && (
          <div className="space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-2xl font-semibold text-foreground">Extraction Results</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Verified rows are ready to export. Problem rows stay editable in the review filter.
                </p>
              </div>
            </div>

            <ExtractionStats {...stats} />

            <ExportActions
              transactions={transactions}
              onReset={handleReset}
              onRetryProblematic={retryProblematicTransactions}
              retryableCount={retryableCount}
            />

            <TransactionTable
              transactions={transactions}
              duplicateUTRs={duplicateUTRs}
              onUpdateTransaction={handleUpdateTransaction}
              onViewRawText={setSelectedTransaction}
            />
          </div>
        )}
      </div>

      <RawTextModal transaction={selectedTransaction} onClose={() => setSelectedTransaction(null)} />
    </main>
  );
}

function createFailedTransaction(file: File, id: string, message: string): TransactionData {
  return {
    id,
    fileName: file.name,
    recipientName: '',
    amount: null,
    date: '',
    time: '',
    utr: '',
    transactionId: '',
    status: 'Unknown',
    extractionStatus: 'Extraction Failed',
    validationStatus: 'Failed',
    confidence: 0,
    rawText: '',
    issues: [`OCR processing failed: ${message}`],
    needsReview: true,
    appName: 'Unknown',
    ocrMode: 'failed',
  };
}

function markDuplicateIdentifiers(transactions: TransactionData[]) {
  const duplicates = findDuplicateUTRs(transactions);

  return transactions.map(transaction => {
    const isDuplicate =
      (transaction.utr && duplicates.has(transaction.utr)) ||
      (transaction.transactionId && duplicates.has(transaction.transactionId));
    const issues = transaction.issues.filter(issue => issue !== 'Duplicate UTR / transaction ID');

    if (!isDuplicate) return { ...transaction, issues };

    const nextValidation: ValidationStatus = transaction.validationStatus === 'Failed' ? 'Failed' : 'Needs Review';
    return {
      ...transaction,
      issues: [...issues, 'Duplicate UTR / transaction ID'],
      validationStatus: nextValidation,
      needsReview: true,
    };
  });
}
