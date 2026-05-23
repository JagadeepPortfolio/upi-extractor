'use client';

import { CheckCircle, Clock, Loader2, XCircle } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

interface ProcessingFile {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'completed' | 'error';
  progress: number;
  error?: string;
}

interface ProcessingStatusProps {
  files: ProcessingFile[];
  totalFiles: number;
  completedFiles: number;
}

export function ProcessingStatus({ files, totalFiles, completedFiles }: ProcessingStatusProps) {
  const progressPercentage = totalFiles > 0 ? Math.round((completedFiles / totalFiles) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-medium text-foreground">Batch progress</h3>
          <span className="text-sm text-muted-foreground">
            {completedFiles} / {totalFiles} completed
          </span>
        </div>
        <Progress value={progressPercentage} />
        <p className="mt-2 text-xs text-muted-foreground">
          {progressPercentage}% complete. OCR, parsing, validation, and retry checks run automatically.
        </p>
      </div>

      <div className="max-h-[360px] overflow-y-auto rounded-lg border border-border bg-card">
        {files.map(item => (
          <div key={item.id} className="flex items-center gap-3 border-b border-border p-3 last:border-b-0">
            <div className="shrink-0">
              {item.status === 'pending' && <Clock className="h-5 w-5 text-muted-foreground" />}
              {item.status === 'processing' && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
              {item.status === 'completed' && <CheckCircle className="h-5 w-5 text-success" />}
              {item.status === 'error' && <XCircle className="h-5 w-5 text-destructive" />}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{item.file.name}</p>
              <p className="text-xs text-muted-foreground">
                {item.status === 'pending' && 'Queued'}
                {item.status === 'processing' && 'Extracting and parsing'}
                {item.status === 'completed' && 'Parsed'}
                {item.status === 'error' && (item.error || 'Processing failed')}
              </p>
            </div>

            {item.status === 'processing' && (
              <div className="w-20">
                <Progress value={item.progress} className="h-1.5" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface ExtractionStatsProps {
  total: number;
  extracted: number;
  partial: number;
  failed: number;
  verified: number;
  needsReview: number;
}

export function ExtractionStats({ total, extracted, partial, failed, verified, needsReview }: ExtractionStatsProps) {
  const stats = [
    { label: 'Total', value: total, color: 'bg-primary/10 text-primary' },
    { label: 'Extracted', value: extracted, color: 'bg-success/10 text-success' },
    { label: 'Partial', value: partial, color: 'bg-warning/10 text-warning' },
    { label: 'Failed', value: failed, color: 'bg-destructive/10 text-destructive' },
    { label: 'Verified', value: verified, color: 'bg-success/10 text-success' },
    { label: 'Needs Review', value: needsReview, color: 'bg-warning/10 text-warning' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
      {stats.map(stat => (
        <div key={stat.label} className={cn('rounded-lg p-3 text-center', stat.color)}>
          <p className="text-2xl font-bold">{stat.value}</p>
          <p className="text-xs font-medium opacity-80">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}
