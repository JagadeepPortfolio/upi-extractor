'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { Upload, FileImage, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FileUploadProps {
  onFilesSelected: (files: File[]) => void;
  isProcessing: boolean;
  disabled?: boolean;
}

const MAX_FILE_BYTES = 3 * 1024 * 1024;

export function FileUpload({ onFilesSelected, isProcessing, disabled = false }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const previewUrls = useMemo(
    () => selectedFiles.map(file => ({ file, url: URL.createObjectURL(file) })),
    [selectedFiles]
  );

  useEffect(() => {
    return () => {
      previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
    };
  }, [previewUrls]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const { accepted, rejectedNames } = filterImageFiles(Array.from(e.dataTransfer.files));
    if (accepted.length > 0) setSelectedFiles(prev => [...prev, ...accepted]);
    setRejected(rejectedNames);
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const { accepted, rejectedNames } = filterImageFiles(Array.from(e.target.files || []));
    if (accepted.length > 0) setSelectedFiles(prev => [...prev, ...accepted]);
    setRejected(rejectedNames);
    e.target.value = '';
  }, []);

  const removeFile = useCallback((index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  }, []);

  const clearAllFiles = useCallback(() => {
    setSelectedFiles([]);
  }, []);

  const handleProcess = useCallback(() => {
    if (selectedFiles.length > 0) {
      onFilesSelected(selectedFiles);
      setSelectedFiles([]);
    }
  }, [selectedFiles, onFilesSelected]);

  return (
    <div className="space-y-4">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'relative flex min-h-[230px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-all duration-200',
          isDragging
            ? 'scale-[1.01] border-primary bg-primary/5'
            : 'border-border hover:border-primary/50 hover:bg-muted/50',
          (isProcessing || disabled) && 'pointer-events-none opacity-50'
        )}
      >
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileSelect}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          disabled={isProcessing || disabled}
        />

        <div className="pointer-events-none flex flex-col items-center gap-4 text-center">
          <div
            className={cn(
              'flex h-16 w-16 items-center justify-center rounded-full transition-colors',
              isDragging ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
            )}
          >
            <Upload className="h-8 w-8" />
          </div>

          <div>
            <p className="text-lg font-medium text-foreground">
              {isDragging ? 'Drop files here' : 'Drop payment screenshots'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Click to browse. PhonePe, Google Pay, Paytm, BHIM, bank app, and shared screenshots are supported.
            </p>
          </div>

          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {['JPG', 'PNG', 'JPEG', 'WEBP'].map(format => (
              <span key={format} className="rounded-md bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                {format}
              </span>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Max 3 MB per file.</p>
        </div>
      </div>

      {rejected.length > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
          <p className="font-medium">Skipped {rejected.length} file{rejected.length !== 1 ? 's' : ''}:</p>
          <ul className="mt-1 list-disc pl-5">
            {rejected.slice(0, 6).map(name => (
              <li key={name}>{name}</li>
            ))}
            {rejected.length > 6 && <li>… and {rejected.length - 6} more</li>}
          </ul>
        </div>
      )}

      {selectedFiles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-foreground">
              {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''} selected
            </p>
            <button
              onClick={clearAllFiles}
              className="text-sm text-muted-foreground transition-colors hover:text-destructive"
            >
              Clear all
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {previewUrls.map((preview, index) => (
              <div key={`${preview.file.name}-${index}`} className="group relative overflow-hidden rounded-lg border border-border bg-card">
                <div className="relative aspect-square">
                  <img src={preview.url} alt={preview.file.name} className="h-full w-full object-cover" />
                  <button
                    onClick={() => removeFile(index)}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-destructive text-destructive-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    aria-label={`Remove ${preview.file.name}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-2">
                  <p className="truncate text-xs text-muted-foreground">{preview.file.name}</p>
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={handleProcess}
            disabled={isProcessing || disabled}
            className={cn(
              'flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground transition-all hover:bg-primary/90',
              (isProcessing || disabled) && 'cursor-not-allowed opacity-50'
            )}
          >
            <FileImage className="h-5 w-5" />
            Start extraction for {selectedFiles.length} image{selectedFiles.length !== 1 ? 's' : ''}
          </button>
        </div>
      )}
    </div>
  );
}

function filterImageFiles(files: File[]) {
  const accepted: File[] = [];
  const rejectedNames: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      rejectedNames.push(`${file.name} (not an image)`);
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      rejectedNames.push(`${file.name} (over 3 MB)`);
      continue;
    }
    accepted.push(file);
  }
  return { accepted, rejectedNames };
}
