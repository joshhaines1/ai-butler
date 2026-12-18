import { Trash2, WashingMachine } from 'lucide-react';
import { useState } from 'react';
import { useAction } from '@/app/data';
import { useToast } from '@/components/toast';
import { Button, Confirm, MultiField, OptionalField, Sheet } from '@/components/ui';
import { preferenceOf, type PreferenceLevel } from '@butler/domain/preference';
import type { Garment, GarmentPatch } from '@butler/domain/schemas';
import type { Occasion, SEASONS, STATUSES } from '@butler/domain/vocab';
import { plural } from '@/lib/format';
import { occasionOptions, preferenceOptions, seasonOptions, statusOptions } from '@/lib/options';

export function BulkBar({ items, onDone }: { items: Garment[]; onDone(): void }) {
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const ids = items.map((g) => g.id);
  const remove = useAction((api) => api.closet.remove(ids));
  const update = useAction(async (api, changes: { ids: string[]; status: Garment['status'] }[]) => {
    for (const { ids, status } of changes) await api.closet.update(ids, { status });
  });
  const washable = items.filter((g) => g.status !== 'laundry');

  function launder() {
    // Undo puts each piece back the way it was, not just "available".
    const previous = [...new Set(washable.map((g) => g.status))].map((status) => ({
      status,
      ids: washable.filter((g) => g.status === status).map((g) => g.id),
    }));
    update.mutate([{ ids: washable.map((g) => g.id), status: 'laundry' }], {
      onSuccess: () => {
        toast(`${plural(washable.length, 'piece')} moved to laundry.`, { action: { label: 'Undo', run: () => update.mutate(previous) } });
        onDone();
      },
    });
  }

  return (
    <div role="region" aria-label="Bulk changes" className="sticky bottom-[calc(var(--tabbar)+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-bg px-4 py-3 md:bottom-0 md:mx-0 md:px-0 md:pb-[calc(12px+env(safe-area-inset-bottom))]">
      <p aria-live="polite" className="mr-auto w-full text-sm font-medium min-[480px]:w-auto">{items.length} selected</p>
      <Confirm
        trigger={<Button variant="danger" aria-label="Delete selected" disabled={!items.length}><Trash2 size={17} /></Button>}
        title={`Delete ${plural(items.length, 'piece')}?`}
        description="The photos and details are permanently deleted from this browser."
        action="Delete"
        onConfirm={() => remove.mutate(undefined, {
          onSuccess: () => {
            toast(`${plural(ids.length, 'piece')} deleted.`);
            onDone();
          },
        })}
      />
      <Button className="px-4" disabled={!washable.length || update.isPending} onClick={launder}>
        <WashingMachine size={17} />
        To laundry
      </Button>
      <Button variant="primary" disabled={!items.length} onClick={() => setEditing(true)}>Change…</Button>
      {editing && <BulkSheet items={items} onClose={() => setEditing(false)} onDone={onDone} />}
    </div>
  );
}

function BulkSheet({ items, onClose, onDone }: { items: Garment[]; onClose(): void; onDone(): void }) {
  const toast = useToast();
  const [level, setLevel] = useState<PreferenceLevel | null>(null);
  const [status, setStatus] = useState<(typeof STATUSES)[number] | null>(null);
  const [pin, setPin] = useState<'pin' | 'unpin' | null>(null);
  const [seasons, setSeasons] = useState<(typeof SEASONS)[number][]>([]);
  const [occasions, setOccasions] = useState<Occasion[]>([]);

  const apply = useAction(async (api) => {
    const shared: GarmentPatch = {};
    if (level) shared.preference = preferenceOf(level);
    if (status) shared.status = status;
    if (pin) shared.pinned = pin === 'pin';
    if (seasons.length) {
      shared.seasons = seasons;
      shared.fieldSource = { seasons: 'user' };
    }
    if (occasions.length) {
      shared.occasions = occasions;
      shared.fieldSource = { ...shared.fieldSource, occasions: 'user' };
    }
    await api.closet.update(items.map((g) => g.id), shared);
  });

  const changed = level || status || pin || seasons.length || occasions.length;

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Change ${plural(items.length, 'piece')}`}
      description="Only what you choose here changes."
      footer={
        <Button
          variant="primary"
          disabled={!changed || apply.isPending}
          onClick={() => apply.mutate(undefined, {
            onSuccess: () => {
              toast(`${plural(items.length, 'piece')} updated.`);
              onClose();
              onDone();
            },
          })}
        >
          Apply changes
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <OptionalField label="Preference" empty="No change" options={preferenceOptions} value={level} onChange={setLevel} />
        <OptionalField label="Status" empty="No change" options={statusOptions} value={status} onChange={setStatus} />
        <OptionalField label="Pin" empty="No change" options={[{ value: 'pin', label: 'Pin' }, { value: 'unpin', label: 'Unpin' }]} value={pin} onChange={setPin} />
        <MultiField label="Set seasons" empty="No change" options={seasonOptions} value={seasons} onChange={setSeasons} />
        <MultiField label="Set occasions" empty="No change" options={occasionOptions} value={occasions} onChange={setOccasions} />
      </div>
    </Sheet>
  );
}
