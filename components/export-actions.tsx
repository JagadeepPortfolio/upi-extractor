'use client';

import { FileSpreadsheet, FileText, RefreshCcw, RotateCcw } from 'lucide-react';
import type { TransactionData } from '@/lib/extraction';
import { generateCSVReport, generateExcelReport, downloadCSV, downloadFile } from '@/lib/excel';
import { cn } from '@/lib/utils';

interface ExportActionsProps {
  transactions: TransactionData[];
  onReset: () => void;
  onRetryProblematic: () => void;
  retryableCount: number;
}

export function ExportActions({ transactions, onReset, onRetryProblematic, retryableCount }: ExportActionsProps) {
  const handleExportExcel = () => {
    const blob = generateExcelReport(transactions);
    downloadFile(blob, buildExportFilename(transactions.length, 'xlsx'));
  };

  const handleExportCSV = () => {
    const csv = generateCSVReport(transactions);
    downloadCSV(csv, buildExportFilename(transactions.length, 'csv'));
  };

  const totalAmount = transactions
    .filter(transaction => transaction.amount !== null && transaction.status === 'Successful')
    .reduce((sum, transaction) => sum + (transaction.amount || 0), 0);

  const successfulCount = transactions.filter(transaction => transaction.status === 'Successful').length;
  const verifiedCount = transactions.filter(transaction => transaction.validationStatus === 'Verified').length;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h3 className="font-semibold text-foreground">Batch report</h3>
          <p className="text-sm text-muted-foreground">
            {transactions.length} rows. {verifiedCount} verified. Total: {'\u20b9'}
            {totalAmount.toLocaleString('en-IN')} ({successfulCount} successful)
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          {retryableCount > 0 && (
            <button
              onClick={onRetryProblematic}
              className={cn(
                'flex items-center justify-center gap-2 rounded-lg border border-border bg-secondary px-4 py-2 font-medium text-secondary-foreground transition-all hover:bg-secondary/80'
              )}
            >
              <RefreshCcw className="h-4 w-4" />
              Retry {retryableCount}
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className={cn(
              'flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground transition-all hover:bg-primary/90'
            )}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel
          </button>

          <button
            onClick={handleExportCSV}
            className={cn(
              'flex items-center justify-center gap-2 rounded-lg border border-border bg-secondary px-4 py-2 font-medium text-secondary-foreground transition-all hover:bg-secondary/80'
            )}
          >
            <FileText className="h-4 w-4" />
            Export CSV
          </button>

          <button
            onClick={onReset}
            className={cn(
              'flex items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2 font-medium text-muted-foreground transition-all hover:bg-muted/80 hover:text-foreground'
            )}
          >
            <RotateCcw className="h-4 w-4" />
            New Batch
          </button>
        </div>
      </div>
    </div>
  );
}

function buildExportFilename(count: number, ext: 'xlsx' | 'csv'): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `upi-transactions-${yyyy}${mm}${dd}-${hh}${min}-${count}rows.${ext}`;
}
