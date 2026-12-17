import { useEffect, useRef, useState } from 'react';
import { useDrafts, useRefresh } from '@/app/data';
import { useUser } from '@/app/session';
import { ANALYSIS_TIMEOUT_MS, readTagResult } from '@butler/domain/analysis';
import { measureColors } from '@butler/domain/color';
import type { Draft } from '@butler/domain/schemas';
import { readPixels } from '@/lib/image';
import { isOffline, rateLimitedFor, type UserServices } from '@/services';

const CONCURRENCY = 3;
/** How long to wait before asking again when the server couldn't be reached. */
const UNREACHABLE_RETRY_MS = 15_000;

/** Longer than this, a rate limit means the day's allowance is used up, so stop waiting. */
const WORTH_WAITING_S = 120;

/**
 * Resolves to 'unreachable' when the server couldn't be reached at all (offline, or the page
 * reloading mid-request), or asked to slow down for a moment. That isn't the tagger failing, so
 * the draft stays waiting and is tried again.
 */
async function analyze(api: UserServices, id: string, requestId: string): Promise<'unreachable' | void> {
  // Read now, not when queued: the user may have described it, or saved it, since.
  const draft: Draft | undefined = (await api.drafts.list()).find((d) => d.id === id);
  if (draft?.analysis.status !== 'pending' || draft.analysis.requestId !== requestId) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const image = await api.images.get(draft.imageId, 'full');
    if (!image) throw new Error('The photo is missing.');
    // The AI only hears the user's words, never its own earlier guess.
    const hint = draft.fieldSource.description === 'user' ? draft.description.trim() : '';

    const controller = new AbortController();
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('The tagger took too long.'));
      }, ANALYSIS_TIMEOUT_MS);
    });
    const { details, box } = readTagResult(await Promise.race([api.tagger.tag({ image, hint }, controller.signal), timeout]));
    const colors = box ? measureColors(await readPixels(image), box) : null;
    await api.drafts.finishAnalysis(id, requestId, { details, colors, hint });
  } catch (error) {
    const limited = rateLimitedFor(error);
    if (isOffline(error) || (limited !== null && limited <= WORTH_WAITING_S)) return 'unreachable';
    console.warn('Auto-tagging failed; the photo is kept for manual tagging.', error);
    await api.drafts.finishAnalysis(id, requestId, null);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Works through drafts waiting on the AI. "Waiting" is saved on the draft, so a reload picks up
 * where it left off, and the photo is on screen the whole time.
 */
export function useAnalysisRunner() {
  const { api } = useUser();
  const { data: drafts } = useDrafts();
  const refresh = useRefresh();
  const started = useRef(new Set<string>());
  const running = useRef(0);
  const [finished, setFinished] = useState(0);
  const unreachable = useRef(new Set<string>());

  useEffect(() => {
    const retry = () => {
      if (!unreachable.current.size) return;
      for (const key of unreachable.current) started.current.delete(key);
      unreachable.current.clear();
      setFinished((n) => n + 1);
    };
    const timer = setInterval(retry, UNREACHABLE_RETRY_MS);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, []);

  useEffect(() => {
    if (!api.tagger.available || !drafts) return;
    for (const { id, analysis } of drafts) {
      if (running.current >= CONCURRENCY) break;
      const key = `${id}:${analysis.requestId}`;
      if (analysis.status !== 'pending' || started.current.has(key)) continue;
      started.current.add(key);
      running.current++;

      const run = () => analyze(api, id, analysis.requestId);
      // With HTTPS, a lock stops two open tabs from paying for the same photo twice.
      const work = navigator.locks ? navigator.locks.request(`butler.analysis.${key}`, run) : run();
      void Promise.resolve(work)
        .then((outcome) => {
          // Try again once back online, or after a pause if the server itself is down.
          if (outcome === 'unreachable') unreachable.current.add(key);
          return refresh();
        })
        .catch((error: unknown) => console.error('Analysis could not be saved.', error))
        .finally(() => {
          running.current--;
          setFinished((n) => n + 1);
        });
    }
  }, [api, drafts, refresh, finished]);
}
