import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRefresh } from '@/app/data';
import { useUser } from '@/app/session';
import { measureColors } from '@butler/domain/color';
import type { Color } from '@butler/domain/schemas';
import { friendlyError } from '@/lib/errors';
import { prepareImage, readPixels } from '@/lib/image';
import { UploadContext, type Uploads } from './uploads';
import { useAnalysisRunner } from './useAnalysisRunner';

/** Lives above the routes, so a big batch keeps going while you browse. */
export function UploadProvider({ children }: { children: ReactNode }) {
  const { api } = useUser();
  const refresh = useRefresh();
  const [progress, setProgress] = useState<Uploads['progress']>(null);
  const [failures, setFailures] = useState<Uploads['failures']>([]);
  useAnalysisRunner();
  const queue = useRef<File[]>([]);
  const running = useRef(false);
  const count = useRef({ done: 0, total: 0 });

  const add = useCallback(async (files: File[]) => {
    if (!files.length) return;
    queue.current.push(...files);
    count.current.total += files.length;
    setProgress({ ...count.current });
    if (running.current) return;
    running.current = true;

    // Ask the browser not to evict the closet. Not available over plain HTTP.
    void navigator.storage?.persist?.().catch(() => {});

    // One at a time: phones run out of memory decoding a whole closet at once.
    for (let file = queue.current.shift(); file; file = queue.current.shift()) {
      try {
        const image = await prepareImage(file);
        let colors: Color[] = [];
        try {
          colors = measureColors(await readPixels(image.full));
        } catch (error) {
          console.warn('Color could not be measured; the photo is kept.', error);
        }
        await api.drafts.create(image, { colors, analyze: api.tagger.available });
        // On screen straight away. Analysis follows on its own.
        await refresh();
      } catch (error) {
        const message = friendlyError(error);
        const name = file.name;
        setFailures((list) => [...list, { name, message }]);
      }
      count.current.done++;
      setProgress({ ...count.current });
    }

    running.current = false;
    count.current = { done: 0, total: 0 };
    setProgress(null);
  }, [api, refresh]);

  const busy = progress !== null;
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  const value = useMemo<Uploads>(() => ({
    progress,
    failures,
    add: (files) => void add(files),
    clearFailures: () => setFailures([]),
  }), [progress, failures, add]);

  return <UploadContext value={value}>{children}</UploadContext>;
}
