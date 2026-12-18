import { RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAction, useGarmentMap, useGarments, useLooks, useWears } from '@/app/data';
import { OutfitPhotos } from '@/components/OutfitPhotos';
import { PhotoRow } from '@/components/PhotoRow';
import { useToast } from '@/components/toast';
import { Button, Choice, Confirm, Empty, Loading, PageHeader, buttonClass } from '@/components/ui';
import { isEligible } from '@butler/domain/garments';
import type { WearEvent } from '@butler/domain/schemas';
import { humanize } from '@butler/domain/vocab';
import blueSneaker from '@/images/blue-sneaker.webp';
import creamFringePoncho from '@/images/cream-fringe-poncho.webp';
import crochetCardigan from '@/images/crochet-cardigan.webp';
import denimJacket from '@/images/denim-jacket.webp';
import greyLinenShirt from '@/images/grey-linen-shirt.webp';
import redBlazer from '@/images/red-blazer.webp';
import { longDate, shortTime } from '@/lib/format';
import { TripsList } from '@/features/trips/TripsList';
import { useWearing } from './wearing';

const SAVED_PHOTOS = [redBlazer, greyLinenShirt, blueSneaker];
const HISTORY_PHOTOS = [denimJacket, creamFringePoncho, crochetCardigan];

export function LooksPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const view = asked === 'history' || asked === 'trips' ? asked : 'saved';
  return (
    <>
      <PageHeader title="Looks" />
      <div className="mb-6">
        <Choice
          segmented
          hideLabel
          label="Show"
          options={[{ value: 'saved', label: 'Saved' }, { value: 'history', label: 'History' }, { value: 'trips', label: 'Trips' }]}
          value={view}
          onChange={(next) => setParams(next === 'saved' ? {} : { view: next }, { replace: true })}
        />
      </div>
      {view === 'saved' ? <Saved /> : view === 'history' ? <WearHistory /> : <TripsList />}
    </>
  );
}

function WearAgain({ ids }: { ids: string[] }) {
  const garments = useGarmentMap();
  const { wear, busy } = useWearing();
  const ready = ids.every((id) => {
    const garment = garments.get(id);
    return garment && isEligible(garment);
  });
  if (!ready) return <p className="py-3 text-xs text-muted">Not all of this is available right now.</p>;
  return (
    <Button className="px-4 whitespace-nowrap" disabled={busy} onClick={() => void wear({ garmentIds: ids, wornAt: new Date(), context: null })}>
      <RotateCcw size={16} />
      Wear again
    </Button>
  );
}

function Saved() {
  const { data: looks } = useLooks();
  const { data: closet } = useGarments();
  const garments = useGarmentMap();
  const toast = useToast();
  const remove = useAction((api, id: string) => api.looks.remove(id));

  if (!looks || !closet) return <Loading />;
  if (!looks.length) {
    return (
      <Empty art={<PhotoRow photos={SAVED_PHOTOS} className="h-full" />} title="No saved looks yet" actions={<Link to="/" className={buttonClass()}>Get outfit ideas</Link>}>
        Tap Save on an outfit you like and it’ll wait for you here.
      </Empty>
    );
  }
  return (
    <ul aria-label="Saved looks" className="grid gap-3 lg:grid-cols-2">
      {looks.map((look) => (
        <li key={look.id} className="card grid grid-cols-[minmax(0,45%)_minmax(0,1fr)] items-center gap-4 p-3">
          <OutfitPhotos ids={look.garmentIds} garments={garments} />
          <div className="flex min-w-0 flex-col items-start gap-2 py-1">
            <h2 className="display max-w-full text-lg leading-snug break-words">{look.name}</h2>
            <WearAgain ids={look.garmentIds} />
            <Confirm
              trigger={<Button variant="ghost"><Trash2 size={16} />Remove</Button>}
              title="Remove this saved look?"
              description="The clothes stay in your closet."
              action="Remove"
              onConfirm={() => remove.mutate(look.id, { onSuccess: () => toast('Look removed.') })}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function WearHistory() {
  const { data: events } = useWears();
  const { data: closet } = useGarments();
  const garments = useGarmentMap();
  const toast = useToast();
  const undo = useAction((api, id: string) => api.wears.undo(id));

  const days = useMemo(() => {
    const byDay = new Map<string, WearEvent[]>();
    for (const event of events ?? []) {
      const day = new Date(event.wornAt).toDateString();
      byDay.set(day, [...(byDay.get(day) ?? []), event]);
    }
    return [...byDay.values()];
  }, [events]);

  if (!events || !closet) return <Loading />;
  if (!events.length) {
    return (
      <Empty art={<PhotoRow photos={HISTORY_PHOTOS} className="h-full" />} title="No history yet" actions={<Link to="/" className={buttonClass()}>Get dressed</Link>}>
        What you wear is logged here, so your butler can avoid repeats.
      </Empty>
    );
  }
  const now = new Date().toISOString();
  return (
    <div className="space-y-7">
      {days.map((list) => {
        const date = new Date(list[0]!.wornAt);
        return (
          <section key={date.toDateString()}>
            <h2 className="display mb-3 text-xl">{longDate(date)}</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {list.map((event) => (
                <li key={event.id} className="card grid grid-cols-[minmax(0,45%)_minmax(0,1fr)] items-center gap-4 p-3">
                  <OutfitPhotos ids={event.garmentIds} garments={garments} />
                  <div className="flex min-w-0 flex-col items-start gap-2 py-1">
                    <p className="text-sm text-muted">
                      {event.wornAt > now && <strong className="text-ink">Planned · </strong>}
                      {shortTime(new Date(event.wornAt))}
                      {event.context && ` · ${humanize(event.context.occasion)}`}
                    </p>
                    <WearAgain ids={event.garmentIds} />
                    <Button variant="ghost" disabled={undo.isPending} onClick={() => undo.mutate(event.id, { onSuccess: () => toast('Undone.') })}>
                      <Undo2 size={16} />
                      Undo
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
