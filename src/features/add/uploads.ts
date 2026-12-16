import { createContext, useContext } from 'react';

export interface Uploads {
  progress: { done: number; total: number } | null;
  failures: { name: string; message: string }[];
  add(files: File[]): void;
  clearFailures(): void;
}

export const UploadContext = createContext<Uploads | null>(null);
export function useUploads() {
  const value = useContext(UploadContext);
  if (!value) throw new Error('useUploads needs an UploadProvider');
  return value;
}
