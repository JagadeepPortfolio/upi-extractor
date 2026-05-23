'use client';

import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { TransactionData } from '@/lib/extraction';
import { cn } from '@/lib/utils';

interface RawTextModalProps {
  transaction: TransactionData | null;
  onClose: () => void;
}

export function RawTextModal({ transaction, onClose }: RawTextModalProps) {
  const [copied, setCopied] = useState(false);

  if (!transaction) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(transaction.rawText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-foreground/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative flex max-h-[82vh] w-full max-w-2xl flex-col rounded-lg border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h3 className="font-semibold text-foreground">OCR extracted text</h3>
            <p className="text-sm text-muted-foreground">{transaction.fileName}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                copied ? 'bg-success/10 text-success' : 'bg-muted text-foreground hover:bg-muted/80'
              )}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-4 rounded-lg bg-muted/50 p-3">
            <h4 className="mb-2 text-sm font-medium text-foreground">Extracted values</h4>
            <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <SummaryValue label="Recipient" value={transaction.recipientName || '-'} />
              <SummaryValue
                label="Amount"
                value={transaction.amount !== null ? `\u20b9${transaction.amount.toLocaleString('en-IN')}` : '-'}
              />
              <SummaryValue label="Date" value={transaction.date || '-'} />
              <SummaryValue label="Time" value={transaction.time || '-'} />
              <SummaryValue label="UTR" value={transaction.utr || '-'} mono />
              <SummaryValue label="Transaction ID" value={transaction.transactionId || '-'} mono />
              <SummaryValue label="Status" value={transaction.status} />
              <SummaryValue label="App" value={transaction.appName} />
              <SummaryValue label="OCR Pass" value={transaction.ocrMode} />
              <SummaryValue label="Validation" value={transaction.validationStatus} />
            </div>

            {transaction.issues.length > 0 && (
              <div className="mt-3 border-t border-border pt-3">
                <span className="text-sm text-muted-foreground">Issues:</span>
                <ul className="mt-1 list-inside list-disc text-sm text-warning">
                  {transaction.issues.map((issue, index) => (
                    <li key={`${issue}-${index}`}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-2 text-sm font-medium text-foreground">Raw OCR output</h4>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-4 font-mono text-sm text-foreground">
              {transaction.rawText || 'No text extracted'}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <div className="text-sm text-muted-foreground">
            Confidence:{' '}
            <span
              className={cn(
                'font-medium',
                transaction.confidence >= 80 && 'text-success',
                transaction.confidence >= 60 && transaction.confidence < 80 && 'text-warning',
                transaction.confidence < 60 && 'text-destructive'
              )}
            >
              {transaction.confidence}%
            </span>
          </div>
          <button
            onClick={onClose}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function SummaryValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <span className="text-muted-foreground">{label}:</span>{' '}
      <span className={cn('font-medium', mono && 'font-mono')}>{value}</span>
    </div>
  );
}
