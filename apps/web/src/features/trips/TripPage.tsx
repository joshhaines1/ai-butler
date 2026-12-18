import { Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAction, useGarmentMap, useGarments, useProfile, useTrips } from '@/app/data';
import { useUser } from '@/app/session';
import { OutfitBoard } from '@/components/OutfitBoard';
import { Photo } from '@/components/Photo';
import { useToast } from '@/components/toast';
import { Button, Confirm, Empty, Loading, Notice, PageHeader, Select, buttonClass } from '@/components/ui';
import { useWearing } from '@/features/looks/wearing';
import { displayName, isEligible } from '@butler/domain/garments';
import type { Garment, Trip, TripDay } from '@butler/domain/schemas';
import { maxWears, usableForTrip, wearCounts } from '@butler/domain/trip';
import { CATEGORIES, CATEGORY_LABEL, FORMALITY_LABEL } from '@butler/domain/vocab';
import { friendlyError } from '@/lib/errors';
import { CONDITION_LABEL, longDate, plural, shortDate, temperature, toLocalInput } from '@/lib/format';
import { PieceSheet } from './PieceSheet';
import { atNoon, forecastFor, useEditableTrip, useTripPlanner } from './trips';

export function TripPage() {
  const { id } = useParams();
  const { data: trips } = useTrips();
  const { data: garments } = useGarments();
  if (!trips || !garments) return <Loading />;
  const trip = trips.find((t) => t.id === id);
  if (!trip) {
    return (
      <>
        <PageHeader title="Trip not found" />
        <Empty title="That trip is gone" actions={<Link to="/looks?view=trips" className={buttonClass()}>Back to trips</Link>} />
      </>
    );
  }
  return <TripView key={trip.id} stored={trip} garments={garments} />;
}

type Choosing = { date: string; replacing: Garment | null };

function TripView({ stored, garments }: { stored: Trip; garments: Garment[] }) {
  const { api } = useUser();
  const byId = useGarmentMap();
  const { data: profile } = useProfile();
  const { trip, save } = useEditableTrip(stored);
  const plan = useTripPlanner();
  const toast = useToast();
  const navigate = useNavigate();
  const remove = useAction((services) => services.trips.remove(stored.id));
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  const [busy, setBusy] = useState(false);

  const counts = wearCounts(trip.days);
  const units = profile?.units ?? 'C';
  const today = toLocalInput(new Date()).slice(0, 10);

  const withDay = (date: string, change: Partial<TripDay>): Trip => ({
    ...trip, days: trip.days.map((d) => (d.date === date ? { ...d, ...change } : d)),
  });

  async function replan(next: Trip, dates?: string[]) {
    setBusy(true);
    try {
      save({ ...next, ...(await plan(next, dates)) });
    } catch (error) {
      toast(friendlyError(error), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function refreshForecast() {
    setBusy(true);
    try {
      const forecast = await forecastFor(trip.destination!, trip.days.map((d) => d.date));
      save({ ...trip, days: trip.days.map((d, i) => ({ ...d, weather: forecast[i] ?? d.weather })) });
      toast('Forecast updated.');
    } catch {
      toast('I can’t reach the forecast right now.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const day = choosing && trip.days.find((d) => d.date === choosing.date);
  const options = day
    ? garments.filter((g) => usableForTrip(g, trip.includeLaundry) && !day.garmentIds.includes(g.id)
      && (!choosing.replacing || g.category === choosing.replacing.category))
    : [];

  function choose(next: Garment | null) {
    const old = choosing!.replacing?.id;
    const kept = day!.garmentIds.flatMap((gid) => (gid !== old ? [gid] : next ? [next.id] : []));
    save(withDay(day!.date, { garmentIds: old || !next ? kept : [...kept, next.id], note: '' }));
    setChoosing(null);
  }

  // Each piece once, with the days it's worn.
  const packing = [...counts.keys()]
    .flatMap((gid) => byId.get(gid) ?? [])
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || displayName(a).localeCompare(displayName(b)));
  const packed = packing.filter((g) => trip.packedIds.includes(g.id)).length;

  return (
    <>
      <PageHeader
        title={trip.name}
        sub={`${shortDate(atNoon(trip.days[0]!.date))} to ${shortDate(atNoon(trip.days.at(-1)!.date))}${trip.destination ? ` · ${trip.destination.name}` : ''}`}
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <Confirm
          trigger={<Button disabled={busy}><RefreshCw size={16} />Plan again</Button>}
          title="Plan every day again?"
          description="Changes you made to the outfits will be replaced."
          action="Plan again"
          onConfirm={() => void replan(trip)}
        />
        {trip.destination && <Button disabled={busy} onClick={() => void refreshForecast()}>Refresh forecast</Button>}
        <Confirm
          trigger={<Button variant="ghost"><Trash2 size={16} />Delete</Button>}
          title="Delete this trip?"
          description="The clothes stay in your closet."
          action="Delete"
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => void navigate('/looks?view=trips', { replace: true }) })}
        />
      </div>

      {api.butler.isDemo && <p className="mb-4 text-sm text-muted">Demo butler: outfits are picked by simple rules.</p>}
      {trip.days.some((d) => !d.garmentIds.length) && trip.missing.length > 0 && (
        <Notice className="mb-4"><strong>You’re short:</strong> {trip.missing.join('. ')}.</Notice>
      )}
      <p role="status" className="sr-only">{busy ? 'Planning…' : ''}</p>

      <ol aria-label="Days" className="grid gap-3 lg:grid-cols-2">
        {trip.days.map((d, index) => (
          <DayCard
            key={d.date}
            day={d}
            number={index + 1}
            byId={byId}
            counts={counts}
            units={units}
            busy={busy}
            isToday={d.date === today}
            onFormality={(formality) => {
              const next = withDay(d.date, { formality });
              save(next);
              void replan(next, [d.date]);
            }}
            onReplan={() => void replan(trip, [d.date])}
            onSwap={(replacing) => setChoosing({ date: d.date, replacing })}
          />
        ))}
      </ol>

      {packing.length > 0 && (
        <section aria-label="Packing list" className="mt-8 max-w-xl">
          <h2 className="display text-2xl">Packing list</h2>
          <p className="mb-3 text-sm text-muted">{packed} of {plural(packing.length, 'piece')} packed. Underwear and toiletries are up to you.</p>
          {CATEGORIES.map((category) => {
            const list = packing.filter((g) => g.category === category);
            if (!list.length) return null;
            return (
              <div key={category} className="mb-4">
                <h3 className="mb-2 text-[13px] font-medium text-muted">{CATEGORY_LABEL[category]}</h3>
                <ul className="space-y-2">
                  {list.map((g) => (
                    <li key={g.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line p-2 pr-4 has-checked:bg-surface">
                        <Photo id={g.imageId} className="aspect-[3/4] w-12 shrink-0 rounded-lg" />
                        <span className="min-w-0 flex-1 text-sm break-words">
                          {displayName(g)}
                          <span className="block text-xs text-muted">
                            Day {trip.days.flatMap((d, i) => (d.garmentIds.includes(g.id) ? [i + 1] : [])).join(', ')}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          className="size-5 shrink-0 cursor-pointer accent-ink"
                          checked={trip.packedIds.includes(g.id)}
                          onChange={(event) => save({
                            ...trip,
                            packedIds: event.target.checked ? [...trip.packedIds, g.id] : trip.packedIds.filter((x) => x !== g.id),
                          })}
                        />
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      )}

      {choosing && day && (
        <PieceSheet
          title={choosing.replacing ? `Swap ${displayName(choosing.replacing)}` : 'Add a piece'}
          options={options}
          worn={counts}
          onPick={choose}
          onRemove={choosing.replacing ? () => choose(null) : undefined}
          onClose={() => setChoosing(null)}
        />
      )}
    </>
  );
}

function DayCard({ day, number, byId, counts, units, busy, isToday, onFormality, onReplan, onSwap }: {
  day: TripDay;
  number: number;
  byId: Map<string, Garment>;
  counts: Map<string, number>;
  units: 'F' | 'C';
  busy: boolean;
  isToday: boolean;
  onFormality(formality: number): void;
  onReplan(): void;
  onSwap(replacing: Garment | null): void;
}) {
  const { wear, busy: wearing } = useWearing();
  const pieces = day.garmentIds.flatMap((id) => byId.get(id) ?? []);
  const over = pieces.filter((g) => (counts.get(g.id) ?? 0) > maxWears(g));
  const ready = pieces.length > 0 && pieces.every(isEligible);

  return (
    <li className="card flex flex-col gap-3 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="display text-lg leading-snug">Day {number} · {longDate(atNoon(day.date))}</h2>
          <p className="text-xs text-muted">
            {day.weather ? `${temperature(day.weather.temperatureC, units)}, ${CONDITION_LABEL[day.weather.condition].toLowerCase()}` : 'Weather unknown'}
          </p>
        </div>
        <Select aria-label={`How dressed up day ${number} is`} className="w-36 shrink-0" value={day.formality} disabled={busy} onChange={(e) => onFormality(Number(e.target.value))}>
          {FORMALITY_LABEL.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
        </Select>
      </div>

      {pieces.length ? (
        <OutfitBoard
          ids={pieces.map((g) => g.id)}
          piece={(id) => {
            const g = byId.get(id)!;
            return (
              <button type="button" aria-label={`Swap ${displayName(g)}`} onClick={() => onSwap(g)} className="press block w-full rounded-lg">
                <Photo id={g.imageId} className="aspect-[3/4] rounded-lg" />
              </button>
            );
          }}
        />
      ) : (
        <p className="rounded-[14px] bg-board px-4 py-8 text-center text-sm text-muted">Nothing planned for this day.</p>
      )}

      {day.note && <p className="text-sm">{day.note}</p>}
      {over.map((g) => (
        <p key={g.id} className="text-xs font-medium">
          {displayName(g)}: worn {counts.get(g.id)} times on this trip, usually {maxWears(g)} at most.
        </p>
      ))}

      <div className="mt-auto flex flex-wrap gap-2">
        <Button className="px-4" onClick={() => onSwap(null)}><Plus size={16} />Add</Button>
        <Button className="px-4" disabled={busy} onClick={onReplan}><RotateCcw size={16} />New outfit</Button>
        {isToday && (
          <Button variant="primary" className="px-4" disabled={!ready || wearing} onClick={() => void wear({ garmentIds: day.garmentIds, wornAt: new Date(), context: null })}>
            Wear this
          </Button>
        )}
      </div>
    </li>
  );
}
