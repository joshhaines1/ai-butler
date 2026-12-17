import { useEffect, useState, type SetStateAction } from 'react';
import { z } from 'zod';
import { contextSchema, outfitSchema, placeSchema, weatherSchema } from '@butler/domain/schemas';
import { OCCASIONS } from '@butler/domain/vocab';

const resultSchema = z.object({
  context: contextSchema,
  timeZone: z.string(),
  /** Whether it was asked for "now", whatever the picker says later. */
  isNow: z.boolean(),
  latitude: z.number().nullable(),
  outfits: z.array(outfitSchema.extend({ wearId: z.string().optional() })),
  missing: z.array(z.string()),
  /** Combinations already shown, so "show me others" doesn't repeat them. */
  shown: z.array(z.array(z.string())),
});
export type Result = z.infer<typeof resultSchema>;
export type ShownOutfit = Result['outfits'][number];

const stateSchema = z.object({
  occasion: z.enum(OCCASIONS),
  /** null means now, so a tab left open overnight isn't planning for yesterday. */
  when: z.string().nullable(),
  note: z.string(),
  /** null means home. */
  place: placeSchema.nullable(),
  manualWeather: weatherSchema.nullable(),
  result: resultSchema.nullable(),
});
type TodayState = z.infer<typeof stateSchema>;

const initial: TodayState = { occasion: 'everyday', when: null, note: '', place: null, manualWeather: null, result: null };

/** Survives switching tabs and reloading, and is cleared on sign-out. */
export function useTodayState(userId: string) {
  const key = `butler.today.${userId}`;
  const [state, setState] = useState<TodayState>(() => {
    try {
      return stateSchema.parse(JSON.parse(sessionStorage.getItem(key) ?? ''));
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(state));
  }, [key, state]);

  const update = (patch: Partial<TodayState>) => setState((current) => ({ ...current, ...patch }));
  const updateResult = (change: SetStateAction<Result | null>) =>
    setState((current) => ({ ...current, result: typeof change === 'function' ? change(current.result) : change }));

  return { state, update, updateResult };
}

export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
