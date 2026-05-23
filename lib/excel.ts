import * as XLSX from 'xlsx';
import type { TransactionData } from './extraction';

export function generateExcelReport(transactions: TransactionData[]): Blob {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(createReportRows(transactions));

  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 26 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 18 },
    { wch: 28 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 40 },
  ];
  worksheet['!autofilter'] = { ref: `A1:M${Math.max(1, transactions.length + 1)}` };

  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');
  XLSX.utils.book_append_sheet(workbook, createSummarySheet(transactions), 'Summary');

  const reviewRows = createReportRows(transactions.filter(transaction => transaction.needsReview));
  if (reviewRows.length > 0) {
    const reviewSheet = XLSX.utils.json_to_sheet(reviewRows);
    reviewSheet['!cols'] = worksheet['!cols'];
    reviewSheet['!autofilter'] = { ref: `A1:M${reviewRows.length + 1}` };
    XLSX.utils.book_append_sheet(workbook, reviewSheet, 'Needs Review');
  }

  const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function createReportRows(transactions: TransactionData[]) {
  return transactions.map((transaction, index) => ({
    'S.No': index + 1,
    'File Name': transaction.fileName,
    'Recipient Name': transaction.recipientName || '-',
    Amount: transaction.amount !== null ? transaction.amount : '-',
    Date: transaction.date || '-',
    Time: transaction.time || '-',
    UTR: transaction.utr || '-',
    'Transaction ID': transaction.transactionId || '-',
    Status: transaction.status,
    'Validation Status': transaction.validationStatus,
    Confidence: `${transaction.confidence}%`,
    'Detected App': transaction.appName,
    Issues: transaction.issues.join('; ') || 'None',
  }));
}

function createSummarySheet(transactions: TransactionData[]): XLSX.WorkSheet {
  const totalTransactions = transactions.length;
  const extracted = transactions.filter(transaction => transaction.extractionStatus === 'Extracted').length;
  const partial = transactions.filter(transaction => transaction.extractionStatus === 'Partial Extraction').length;
  const failed = transactions.filter(transaction => transaction.validationStatus === 'Failed').length;
  const verified = transactions.filter(transaction => transaction.validationStatus === 'Verified').length;
  const needsReview = transactions.filter(transaction => transaction.needsReview).length;
  const successfulPayments = transactions.filter(transaction => transaction.status === 'Successful').length;
  const failedPayments = transactions.filter(transaction => transaction.status === 'Failed').length;
  const totalAmount = transactions
    .filter(transaction => transaction.amount !== null && transaction.status === 'Successful')
    .reduce((sum, transaction) => sum + (transaction.amount || 0), 0);
  const averageConfidence = transactions.length
    ? Math.round(transactions.reduce((sum, transaction) => sum + transaction.confidence, 0) / transactions.length)
    : 0;

  const summaryData = [
    { Metric: 'Total Images Processed', Value: totalTransactions },
    { Metric: 'Extracted', Value: extracted },
    { Metric: 'Partial Extraction', Value: partial },
    { Metric: 'Failed', Value: failed },
    { Metric: '', Value: '' },
    { Metric: 'Verified', Value: verified },
    { Metric: 'Needs Review', Value: needsReview },
    { Metric: '', Value: '' },
    { Metric: 'Successful Payments', Value: successfulPayments },
    { Metric: 'Failed Payments', Value: failedPayments },
    { Metric: 'Total Successful Amount', Value: totalAmount },
    { Metric: 'Average Confidence', Value: `${averageConfidence}%` },
  ];

  const worksheet = XLSX.utils.json_to_sheet(summaryData);
  worksheet['!cols'] = [{ wch: 28 }, { wch: 22 }];
  return worksheet;
}

export function generateCSVReport(transactions: TransactionData[]): string {
  const rows = createReportRows(transactions);
  const headers = Object.keys(rows[0] || {
    'S.No': '',
    'File Name': '',
    'Recipient Name': '',
    Amount: '',
    Date: '',
    Time: '',
    UTR: '',
    'Transaction ID': '',
    Status: '',
    'Validation Status': '',
    Confidence: '',
    'Detected App': '',
    Issues: '',
  });

  return [
    headers.join(','),
    ...rows.map(row => headers.map(header => csvEscape(row[header as keyof typeof row])).join(',')),
  ].join('\n');
}

function csvEscape(value: unknown) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadCSV(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  downloadFile(blob, filename);
}
