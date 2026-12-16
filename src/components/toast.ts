import { createContext, useContext } from 'react';

export interface ToastOptions {
  tone?: 'info' | 'error';
  action?: { label: string; run(): void };
}

export const ToastContext = createContext<(message: string, options?: ToastOptions) => void>(() => {});
export const useToast = () => useContext(ToastContext);
