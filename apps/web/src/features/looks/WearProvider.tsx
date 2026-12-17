import { useMemo, useState, type ReactNode } from 'react';
import { useAction, useGarmentMap } from '@/app/data';
import { useToast } from '@/components/toast';
import { Button, Sheet } from '@/components/ui';
import { displayName } from '@butler/domain/garments';
import type { OutfitContext, WearEvent } from '@butler/domain/schemas';
import { shortDate } from '@/lib/format';
import { WearContext, type Wearing } from './wearing';

/** "Wear this" works the same everywhere: record it, offer the laundry, allow undo. */
export function WearProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const garments = useGarmentMap();
  const [asking, setAsking] = useState<WearEvent | null>(null);
  const record = useAction((api, input: { garmentIds: string[]; wornAt: string; context: OutfitContext | null }) =>
    api.wears.record(input));
  const launder = useAction((api, id: string) => api.wears.sendToLaundry(id));
  const undo = useAction((api, id: string) => api.wears.undo(id));
  const { mutateAsync: recordWear, isPending } = record;
  const { mutate: undoWear } = undo;

  const value = useMemo<Wearing>(() => ({
    busy: isPending,
    async wear({ garmentIds, wornAt, context }) {
      try {
        const event = await recordWear({ garmentIds, wornAt: wornAt.toISOString(), context });
        // Nothing needs washing before it has been worn.
        if (wornAt.getTime() > Date.now() + 60_000) {
          toast(`Planned for ${shortDate(wornAt)}.`, { action: { label: 'Undo', run: () => undoWear(event.id) } });
        } else {
          setAsking(event);
        }
        return event;
      } catch {
        return null; // useAction has already shown the error.
      }
    },
  }), [isPending, recordWear, undoWear, toast]);

  const washable = (asking?.garmentIds ?? [])
    .flatMap((id) => garments.get(id) ?? [])
    .filter((g) => g.status === 'available' && ['top', 'bottom', 'one_piece'].includes(g.category));

  function finish(wash: boolean) {
    if (!asking) return;
    const { id } = asking;
    setAsking(null);
    const done = () =>
      toast(wash ? 'Logged, and moved to laundry.' : 'Logged. Enjoy your day.', { action: { label: 'Undo', run: () => undoWear(id) } });
    if (wash) launder.mutate(id, { onSuccess: done });
    else done();
  }

  return (
    <WearContext value={value}>
      {children}
      <Sheet
        open={!!asking}
        onOpenChange={(open) => !open && finish(false)}
        title="You’re all set"
        description={washable.length ? 'Should any of it go in the wash now?' : 'I’ve added it to your history.'}
        footer={washable.length ? (
          <>
            <Button onClick={() => finish(false)}>Keep in closet</Button>
            <Button variant="primary" onClick={() => finish(true)}>Move to laundry</Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => finish(false)}>Done</Button>
        )}
      >
        {washable.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {washable.map((g) => <li key={g.id}>{displayName(g)}</li>)}
          </ul>
        )}
      </Sheet>
    </WearContext>
  );
}
