import { X } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ToastContext, type ToastOptions } from './toast';

interface Toast extends ToastOptions {
  key: number;
  message: string;
}
let nextKey = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [held, setHeld] = useState(false);

  const show = useCallback((message: string, options?: ToastOptions) => {
    setHeld(false);
    setToast({ ...options, message, key: ++nextKey });
  }, []);

  useEffect(() => {
    if (!toast || held) return;
    // Clear only this toast: a new one can arrive after the timer fires but before React re-renders.
    const timer = setTimeout(
      () => setToast((current) => (current?.key === toast.key ? null : current)),
      toast.action || toast.tone === 'error' ? 8000 : 3500,
    );
    return () => clearTimeout(timer);
  }, [toast, held]);

  return (
    <ToastContext value={show}>
      {children}
      <div
        aria-live={toast?.tone === 'error' ? 'assertive' : 'polite'}
        className="pointer-events-none fixed inset-x-0 top-[calc(8px+env(safe-area-inset-top))] z-40 flex justify-center px-4 md:top-[calc(20px+env(safe-area-inset-top))] md:pl-(--rail)"
      >
        {toast && (
          <div
            key={toast.key}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            className="toast pointer-events-auto flex w-full max-w-md items-center gap-1 rounded-xl bg-primary py-1.5 pr-1.5 pl-4 text-sm text-on-primary shadow-float"
          >
            <p className="flex-1 py-2">{toast.message}</p>
            {toast.action && (
              <button
                type="button"
                className="min-h-11 rounded-full px-3 font-semibold underline underline-offset-4"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss message" className="flex size-11 items-center justify-center" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </ToastContext>
  );
}
