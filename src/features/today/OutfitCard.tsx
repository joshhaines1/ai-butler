import { Bookmark, Check, Repeat2, ThumbsDown } from 'lucide-react';
import { useState } from 'react';
import { useAction, useGarmentMap, useLooks, useWears } from '@/app/data';
import { Photo } from '@/components/Photo';
import { useToast } from '@/components/toast';
import { Button, cx } from '@/components/ui';
import { combinationKey, displayName, isEligible } from '@/domain/garments';
import type { Garment } from '@/domain/schemas';
import { humanize } from '@/domain/vocab';
import { zonedToDate } from '@/lib/format';
import { useWearing } from '../looks/wearing';
import type { Result, ShownOutfit } from './state';
import { SwapSheet } from './SwapSheet';
import { useButler } from './useButler';

interface Props {
  outfit: ShownOutfit;
  result: Result;
  onChange(next: ShownOutfit): void;
  onReject(): void;
  onRestore(): void;
}

export function OutfitCard({ outfit, result, onChange, onReject, onRestore }: Props) {
  const garments = useGarmentMap();
  const { data: looks = [] } = useLooks();
  const { data: wears = [] } = useWears();
  const { wear, busy } = useWearing();
  const toast = useToast();
  const butler = useButler();
  const [swapping, setSwapping] = useState<Garment | null>(null);

  const ids = outfit.items.map((item) => item.garmentId);
  const key = combinationKey(ids);
  const saved = looks.find((look) => combinationKey(look.garmentIds) === key);
  const worn = wears.some((event) => event.id === outfit.wearId);
  const changed = !worn && ids.some((id) => {
    const garment = garments.get(id);
    return !garment || !isEligible(garment);
  });

  const save = useAction(async (api) => {
    if (saved) await api.looks.remove(saved.id);
    else {
      // Name a look by what's in it: "Work: Navy polo and Beige chinos".
      const main = ids.slice(0, 2).flatMap((id) => garments.get(id) ?? []).map(displayName).join(' and ');
      await api.looks.save({ garmentIds: ids, name: `${humanize(result.context.occasion)}: ${main}`.slice(0, 120) });
    }
  });
  const unreject = useAction((api, id: string) => api.feedback.remove(id));
  const reject = useAction((api) =>
    api.feedback.add({ garmentIds: ids, verdict: 'rejected', reason: '', context: result.context }));

  async function wearThis() {
    const wornAt = result.isNow ? new Date() : zonedToDate(result.context.localDateTime, result.timeZone);
    const event = await wear({ garmentIds: ids, wornAt, context: result.context });
    if (event) onChange({ ...outfit, wearId: event.id });
  }

  function rejectThis() {
    reject.mutate(undefined, {
      onSuccess: (row) => {
        onReject();
        toast('Noted. I won’t suggest that combination again.', {
          action: {
            label: 'Undo',
            run: () => {
              unreject.mutate(row.id);
              onRestore();
            },
          },
        });
      },
    });
  }

  function replace(out: Garment, next: Garment) {
    onChange({
      ...outfit,
      wearId: undefined,
      reason: `You swapped in ${displayName(next)}.`,
      items: outfit.items.map((item) => (item.garmentId === out.id ? { garmentId: next.id, slot: next.category } : item)),
    });
    setSwapping(null);
  }

  function autoSwap(out: Garment) {
    butler.mutate({
      context: result.context,
      timeZone: result.timeZone,
      latitude: result.latitude,
      exclude: [...result.shown, ids],
      locked: ids.filter((id) => id !== out.id),
      swap: out.id,
    }, {
      onSuccess: ({ outfits }) => {
        const next = outfits[0];
        if (next) {
          onChange({ ...outfit, items: next.items, reason: next.reason, wearId: undefined });
          setSwapping(null);
        } else {
          toast('I couldn’t find a good replacement. Try choosing one yourself.');
        }
      },
    });
  }

  return (
    <article aria-label={outfit.title} className={cx('flex flex-col gap-4 rounded-3xl border p-4', worn ? 'border-ink' : 'border-line')}>
      <div>
        <h3 className="text-lg font-semibold">{outfit.title}</h3>
        <p className="mt-0.5 text-sm text-muted">{outfit.reason}</p>
      </div>

      <ul className="grid grid-cols-3 gap-2">
        {outfit.items.map(({ garmentId }) => {
          const garment = garments.get(garmentId);
          return (
            <li key={garmentId} className="min-w-0">
              {garment ? (
                <button
                  type="button"
                  disabled={worn}
                  aria-label={`Swap ${displayName(garment)}`}
                  onClick={() => setSwapping(garment)}
                  className="w-full rounded-xl text-left"
                >
                  <span className="relative block">
                    <Photo id={garment.imageId} className="aspect-[3/4] rounded-xl border border-line" />
                    {!worn && (
                      <span aria-hidden className="absolute right-1 bottom-1 flex size-7 items-center justify-center rounded-full bg-mist text-graphite">
                        <Repeat2 size={15} />
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block truncate text-xs">{displayName(garment)}</span>
                </button>
              ) : (
                <span className="text-xs text-muted">Removed</span>
              )}
            </li>
          );
        })}
      </ul>

      {changed && <p role="status" className="text-sm font-medium text-danger">Part of this is no longer available. Swap it or ask again.</p>}

      <div className="mt-auto flex flex-wrap gap-2">
        <Button variant="primary" className="w-full" disabled={busy || worn || changed} onClick={() => void wearThis()}>
          {worn && <Check size={17} />}
          {worn ? 'Logged' : 'Wear this'}
        </Button>
        <Button className="flex-1" aria-pressed={!!saved} disabled={save.isPending} onClick={() => save.mutate()}>
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
          {saved ? 'Saved' : 'Save'}
        </Button>
        {!worn && (
          <Button variant="ghost" className="flex-1 whitespace-nowrap" disabled={reject.isPending} onClick={rejectThis}>
            <ThumbsDown size={16} />
            Not for me
          </Button>
        )}
      </div>

      {swapping && (
        <SwapSheet
          garment={swapping}
          inOutfit={ids}
          busy={butler.isPending}
          onAuto={() => autoSwap(swapping)}
          onPick={(next) => replace(swapping, next)}
          onClose={() => setSwapping(null)}
        />
      )}
    </article>
  );
}
