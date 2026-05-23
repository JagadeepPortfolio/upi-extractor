'use client';

import { useMemo, useState } from 'react';
import type React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  Filter,
  Search,
  XCircle,
} from 'lucide-react';
import type { TransactionData } from '@/lib/extraction';
import { cn } from '@/lib/utils';

interface TransactionTableProps {
  transactions: TransactionData[];
  duplicateUTRs: Set<string>;
  onUpdateTransaction: (id: string, updates: Partial<TransactionData>) => void;
  onViewRawText: (transaction: TransactionData) => void;
}

type SortField = 'fileName' | 'amount' | 'date' | 'time' | 'confidence' | 'validationStatus' | 'utr';
type SortDirection = 'asc' | 'desc';
type FilterStatus = 'all' | 'verified' | 'needs-review' | 'partial' | 'failed';

export function TransactionTable({
  transactions,
  duplicateUTRs,
  onUpdateTransaction,
  onViewRawText,
}: TransactionTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [sortField, setSortField] = useState<SortField>('fileName');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<TransactionData>>({});

  const filteredTransactions = useMemo(() => {
    let result = [...transactions];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        transaction =>
          transaction.fileName.toLowerCase().includes(query) ||
          transaction.recipientName.toLowerCase().includes(query) ||
          transaction.utr.toLowerCase().includes(query) ||
          transaction.transactionId.toLowerCase().includes(query) ||
          transaction.date.toLowerCase().includes(query)
      );
    }

    if (filterStatus !== 'all') {
      result = result.filter(transaction => {
        if (filterStatus === 'verified') return transaction.validationStatus === 'Verified';
        if (filterStatus === 'needs-review') return transaction.needsReview;
        if (filterStatus === 'partial') return transaction.validationStatus === 'Partial Extraction';
        if (filterStatus === 'failed') return transaction.validationStatus === 'Failed';
        return true;
      });
    }

    result.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'fileName':
          comparison = a.fileName.localeCompare(b.fileName);
          break;
        case 'amount':
          comparison = (a.amount || 0) - (b.amount || 0);
          break;
        case 'date':
          comparison = a.date.localeCompare(b.date);
          break;
        case 'time':
          comparison = a.time.localeCompare(b.time);
          break;
        case 'utr':
          comparison = a.utr.localeCompare(b.utr);
          break;
        case 'confidence':
          comparison = a.confidence - b.confidence;
          break;
        case 'validationStatus':
          comparison = a.validationStatus.localeCompare(b.validationStatus);
          break;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [transactions, searchQuery, filterStatus, sortField, sortDirection]);

  const needsReviewCount = transactions.filter(transaction => transaction.needsReview).length;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const startEditing = (transaction: TransactionData) => {
    setEditingId(transaction.id);
    setEditValues({
      recipientName: transaction.recipientName,
      amount: transaction.amount,
      date: transaction.date,
      time: transaction.time,
      utr: transaction.utr,
      transactionId: transaction.transactionId,
      status: transaction.status,
    });
  };

  const saveEditing = () => {
    if (!editingId) return;
    onUpdateTransaction(editingId, editValues);
    setEditingId(null);
    setEditValues({});
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditValues({});
  };

  return (
    <div className="space-y-4">
      {needsReviewCount > 0 && filterStatus !== 'needs-review' && (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-warning" />
            <div>
              <p className="font-medium text-warning">
                {needsReviewCount} record{needsReviewCount !== 1 ? 's' : ''} need review
              </p>
              <p className="text-sm text-muted-foreground">Only uncertain rows are flagged for manual correction.</p>
            </div>
          </div>
          <button
            onClick={() => setFilterStatus('needs-review')}
            className="rounded-md bg-warning px-3 py-1.5 text-sm font-medium text-warning-foreground transition-colors hover:bg-warning/90"
          >
            Review rows
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name, UTR, file name..."
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            className="w-full rounded-lg border border-border bg-input py-2 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <select
            value={filterStatus}
            onChange={event => setFilterStatus(event.target.value as FilterStatus)}
            className="rounded-lg border border-border bg-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">All Records</option>
            <option value="verified">Verified</option>
            <option value="needs-review">Needs Review</option>
            <option value="partial">Partial Extraction</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <p className="text-xs text-muted-foreground md:hidden">
        Tip: swipe the table horizontally to see all columns.
      </p>

      <div className="relative overflow-hidden rounded-lg border border-border bg-card">
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-card to-transparent md:hidden" aria-hidden="true" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px]">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <HeaderCell>S.No</HeaderCell>
                <SortableHeader label="File Name" field="fileName" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <HeaderCell>Recipient</HeaderCell>
                <SortableHeader label="Amount" field="amount" align="right" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <SortableHeader label="Date" field="date" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <SortableHeader label="Time" field="time" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <SortableHeader label="UTR" field="utr" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <HeaderCell>Transaction ID</HeaderCell>
                <HeaderCell align="center">Status</HeaderCell>
                <SortableHeader label="Confidence" field="confidence" align="center" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <SortableHeader label="Validation" field="validationStatus" align="center" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} />
                <HeaderCell align="center">Actions</HeaderCell>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredTransactions.map((transaction, index) => (
                <tr
                  key={transaction.id}
                  className={cn('transition-colors hover:bg-muted/30', transaction.needsReview && 'bg-warning/5')}
                >
                  <td className="px-4 py-3 text-sm text-muted-foreground">{index + 1}</td>
                  <td className="max-w-[170px] truncate px-4 py-3 text-sm font-medium text-foreground" title={transaction.fileName}>
                    {transaction.fileName}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {editingId === transaction.id ? (
                      <input
                        type="text"
                        value={editValues.recipientName || ''}
                        onChange={event => setEditValues(prev => ({ ...prev, recipientName: event.target.value }))}
                        className="w-48 rounded border border-border bg-input px-2 py-1 text-sm"
                      />
                    ) : (
                      <span className={cn(!transaction.recipientName && 'text-muted-foreground italic')}>
                        {transaction.recipientName || '-'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-mono">
                    {editingId === transaction.id ? (
                      <input
                        type="number"
                        value={editValues.amount ?? ''}
                        onChange={event =>
                          setEditValues(prev => ({
                            ...prev,
                            amount: event.target.value ? Number(event.target.value) : null,
                          }))
                        }
                        className="w-28 rounded border border-border bg-input px-2 py-1 text-right text-sm"
                      />
                    ) : (
                      <span className={cn(transaction.amount === null && 'text-muted-foreground italic')}>
                        {transaction.amount !== null ? `\u20b9${transaction.amount.toLocaleString('en-IN')}` : '-'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm font-mono">
                    {editingId === transaction.id ? (
                      <input
                        type="text"
                        value={editValues.date || ''}
                        onChange={event => setEditValues(prev => ({ ...prev, date: event.target.value }))}
                        placeholder="DD/MM/YYYY"
                        className="w-28 rounded border border-border bg-input px-2 py-1 text-sm"
                      />
                    ) : (
                      <span className={cn(!transaction.date && 'text-muted-foreground italic')}>{transaction.date || '-'}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm font-mono">
                    {editingId === transaction.id ? (
                      <input
                        type="text"
                        value={editValues.time || ''}
                        onChange={event => setEditValues(prev => ({ ...prev, time: event.target.value }))}
                        placeholder="HH:mm"
                        className="w-20 rounded border border-border bg-input px-2 py-1 text-sm"
                      />
                    ) : (
                      <span className={cn(!transaction.time && 'text-muted-foreground italic')}>{transaction.time || '-'}</span>
                    )}
                  </td>
                  <td className="max-w-[150px] truncate px-4 py-3 text-sm font-mono">
                    {editingId === transaction.id ? (
                      <input
                        type="text"
                        value={editValues.utr || ''}
                        onChange={event => setEditValues(prev => ({ ...prev, utr: event.target.value }))}
                        className="w-36 rounded border border-border bg-input px-2 py-1 text-sm"
                      />
                    ) : (
                      <span
                        className={cn(
                          !transaction.utr && 'text-muted-foreground italic',
                          transaction.utr && duplicateUTRs.has(transaction.utr) && 'text-destructive'
                        )}
                        title={transaction.utr || undefined}
                      >
                        {transaction.utr || '-'}
                      </span>
                    )}
                  </td>
                  <td className="max-w-[190px] truncate px-4 py-3 text-sm font-mono">
                    {editingId === transaction.id ? (
                      <input
                        type="text"
                        value={editValues.transactionId || ''}
                        onChange={event => setEditValues(prev => ({ ...prev, transactionId: event.target.value }))}
                        className="w-44 rounded border border-border bg-input px-2 py-1 text-sm"
                      />
                    ) : (
                      <span
                        className={cn(
                          !transaction.transactionId && 'text-muted-foreground italic',
                          transaction.transactionId && duplicateUTRs.has(transaction.transactionId) && 'text-destructive'
                        )}
                        title={transaction.transactionId || undefined}
                      >
                        {transaction.transactionId || '-'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {editingId === transaction.id ? (
                      <select
                        value={editValues.status || 'Unknown'}
                        onChange={event =>
                          setEditValues(prev => ({ ...prev, status: event.target.value as TransactionData['status'] }))
                        }
                        className="rounded border border-border bg-input px-2 py-1 text-sm"
                      >
                        <option value="Successful">Successful</option>
                        <option value="Failed">Failed</option>
                        <option value="Pending">Pending</option>
                        <option value="Unknown">Unknown</option>
                      </select>
                    ) : (
                      <StatusPill status={transaction.status} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2 py-1 text-xs font-medium',
                        transaction.confidence >= 80 && 'bg-success/10 text-success',
                        transaction.confidence >= 60 && transaction.confidence < 80 && 'bg-warning/10 text-warning',
                        transaction.confidence < 60 && 'bg-destructive/10 text-destructive'
                      )}
                    >
                      {transaction.confidence}%
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <ValidationBadge transaction={transaction} duplicateUTRs={duplicateUTRs} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1">
                      {editingId === transaction.id ? (
                        <>
                          <button
                            onClick={saveEditing}
                            className="rounded p-1.5 text-success transition-colors hover:bg-success/10"
                            title="Save"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                          <button
                            onClick={cancelEditing}
                            className="rounded p-1.5 text-destructive transition-colors hover:bg-destructive/10"
                            title="Cancel"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => onViewRawText(transaction)}
                            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            title="View OCR text"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => startEditing(transaction)}
                            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            title="Edit row"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredTransactions.length === 0 && (
          <div className="p-8 text-center">
            <p className="text-muted-foreground">No transactions found matching your filters</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Showing {filteredTransactions.length} of {transactions.length} records
        </span>
        {filterStatus !== 'all' && (
          <button onClick={() => setFilterStatus('all')} className="text-primary hover:underline">
            Clear filter
          </button>
        )}
      </div>
    </div>
  );
}

function HeaderCell({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'center' | 'right' }) {
  return (
    <th
      className={cn(
        'px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground',
        align === 'left' && 'text-left',
        align === 'center' && 'text-center',
        align === 'right' && 'text-right'
      )}
    >
      {children}
    </th>
  );
}

function SortableHeader({
  label,
  field,
  align = 'left',
  sortField,
  sortDirection,
  onSort,
}: {
  label: string;
  field: SortField;
  align?: 'left' | 'center' | 'right';
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
}) {
  const SortIcon = sortField === field ? (sortDirection === 'asc' ? ChevronUp : ChevronDown) : null;

  return (
    <th
      className={cn(
        'cursor-pointer px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground',
        align === 'left' && 'text-left',
        align === 'center' && 'text-center',
        align === 'right' && 'text-right'
      )}
      onClick={() => onSort(field)}
    >
      <div
        className={cn(
          'flex items-center gap-1',
          align === 'center' && 'justify-center',
          align === 'right' && 'justify-end'
        )}
      >
        {label}
        {SortIcon && <SortIcon className="h-4 w-4" />}
      </div>
    </th>
  );
}

function StatusPill({ status }: { status: TransactionData['status'] }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-1 text-xs font-medium',
        status === 'Successful' && 'bg-success/10 text-success',
        status === 'Failed' && 'bg-destructive/10 text-destructive',
        status === 'Pending' && 'bg-warning/10 text-warning',
        status === 'Unknown' && 'bg-muted text-muted-foreground'
      )}
    >
      {status}
    </span>
  );
}

function ValidationBadge({
  transaction,
  duplicateUTRs,
}: {
  transaction: TransactionData;
  duplicateUTRs: Set<string>;
}) {
  const isDuplicate = Boolean(
    (transaction.utr && duplicateUTRs.has(transaction.utr)) ||
      (transaction.transactionId && duplicateUTRs.has(transaction.transactionId))
  );

  if (isDuplicate) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">
        <AlertCircle className="h-3 w-3" />
        Duplicate ID
      </span>
    );
  }

  if (transaction.validationStatus === 'Verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-1 text-xs font-medium text-success">
        <CheckCircle className="h-3 w-3" />
        Verified
      </span>
    );
  }

  if (transaction.validationStatus === 'Failed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">
        <XCircle className="h-3 w-3" />
        Failed
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-1 text-xs font-medium text-warning">
      <AlertTriangle className="h-3 w-3" />
      {transaction.validationStatus === 'Partial Extraction' ? 'Partial' : 'Needs Review'}
    </span>
  );
}
