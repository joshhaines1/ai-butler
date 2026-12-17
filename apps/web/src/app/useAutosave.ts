import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/toast';
import { applyEdit, combineEdits, type Edit, type Editable } from '@butler/domain/garments';
import { friendlyError } from '@/lib/errors';
import { useRefresh } from './data';

interface Merge<T> {
  apply(current: T, edit: Partial<T>): T;
  combine(earlier: Partial<T>, later: Partial<T>): Partial<T>;
}

const shallow: Merge<object> = {
  apply: (current, edit) => ({ ...current, ...edit }),
  combine: (earlier, later) => ({ ...earlier, ...later }),
};

/** For garments and drafts, which the AI may be writing to at the same time. */
export const garmentMerge = <T extends Editable>(): Merge<T> => ({
  apply: (current, edit) => applyEdit(current, edit as Edit<T>),
  combine: (earlier, later) => combineEdits(earlier as Edit<T>, later as Edit<T>),
});

/**
 * Edits show immediately and save shortly after. Pending edits are also saved when the
 * component unmounts or the page is hidden, and before anything that calls flush().
 *
 * `latest` is live: this keeps only what was edited here and lays it over the newest saved record,
 * so changes from elsewhere (the AI) appear while the user's own edits win. Only edits are saved.
 */
export function useAutosave<T extends object>(
  latest: T,
  save: (patch: Partial<T>) => Promise<unknown>,
  merge: Merge<T> = shallow as Merge<T>,
) {
  const [edits, setEdits] = useState<Partial<T>>({});
  const [{ apply, combine }] = useState(merge);
  const value = useMemo(() => (Object.keys(edits).length ? apply(latest, edits) : latest), [apply, latest, edits]);

  const pending = useRef<Partial<T> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveRef = useRef(save);
  const refresh = useRefresh();
  const toast = useToast();

  useEffect(() => {
    saveRef.current = save;
  });

  /** Resolves to false when the save failed. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const patch = pending.current;
      if (!patch) return true;
      pending.current = null;
      try {
        await saveRef.current(patch);
        await refresh();
        return true;
      } catch (error) {
        const since = pending.current as Partial<T> | null;
        pending.current = since ? combine(patch, since) : patch;
        toast(friendlyError(error), { tone: 'error' });
        return false;
      }
    });
    return queue.current;
  }, [combine, refresh, toast]);

  const change = useCallback((patch: Partial<T>) => {
    setEdits((current) => combine(current, patch));
    pending.current = combine(pending.current ?? {}, patch);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 350);
  }, [combine, flush]);

  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [flush]);

  return { value, change, flush };
}
