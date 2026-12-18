import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useGarments, useProfile } from '@/app/data';
import { useUser } from '@/app/session';
import { CitySearch } from '@/components/CitySearch';
import { useToast } from '@/components/toast';
import { Button, Field, Loading, PageHeader, Select, TextArea, TextField, buttonClass } from '@/components/ui';
import { TRIP_MAX_DAYS, type Place, type Weather } from '@butler/domain/schemas';
import { FORMALITY_LABEL } from '@butler/domain/vocab';
import { friendlyError } from '@/lib/errors';
import { fromUnit, longDate } from '@/lib/format';
import { conditionOptions } from '@/lib/options';
import { atNoon, datesBetween, forecastFor, useTripPlanner } from './trips';

export function NewTripPage() {
  const { api } = useUser();
  const { data: profile } = useProfile();
  const { data: garments } = useGarments();
  const plan = useTripPlanner();
  const navigate = useNavigate();
  const toast = useToast();

  const [name, setName] = useState('');
  const [destination, setDestination] = useState<Place | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [formality, setFormality] = useState<Record<string, number>>({});
  const [maxShoes, setMaxShoes] = useState(2);
  const [maxOuterwear, setMaxOuterwear] = useState(2);
  const [includeLaundry, setIncludeLaundry] = useState(false);
  const [degrees, setDegrees] = useState('');
  const [condition, setCondition] = useState<Weather['condition']>('clear');
  const [busy, setBusy] = useState(false);
  const [horizon] = useState(() => new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10));

  if (!profile || !garments) return <Loading />;

  const dates = datesBetween(start, end);
  const lastAllowed = start ? new Date(Date.parse(`${start}T12:00Z`) + (TRIP_MAX_DAYS - 1) * 86_400_000).toISOString().slice(0, 10) : undefined;
  // The forecast reaches 16 days. Past that, or with no destination, the user says what to expect.
  const needsGuess = !destination || dates.some((date) => date > horizon);

  async function create() {
    setBusy(true);
    try {
      let forecast: (Weather | null)[] = [];
      if (destination) {
        try {
          forecast = await forecastFor(destination, dates);
        } catch {
          toast('I couldn’t get the forecast, so I planned without it.');
        }
      }
      const celsius = fromUnit(Number(degrees), profile!.units);
      const guess: Weather | null = needsGuess && degrees.trim() !== '' && celsius >= -90 && celsius <= 65
        ? { temperatureC: celsius, feelsLikeC: celsius, condition, precipitationChance: null, windKph: null, source: 'manual' }
        : null;
      const draft = {
        name: name.trim() || (destination ? `Trip to ${destination.name.split(',')[0]}` : 'My trip'),
        destination, note, maxShoes, maxOuterwear, includeLaundry,
        days: dates.map((date, i) => ({
          date, formality: formality[date] ?? 2, weather: forecast[i] ?? guess, garmentIds: [], note: '',
        })),
      };
      const planned = await plan(draft);
      const trip = await api.trips.save({ ...draft, ...planned, packedIds: [] });
      await navigate(`/looks/trips/${trip.id}`, { replace: true });
    } catch (error) {
      toast(friendlyError(error), { tone: 'error' });
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Plan a trip" />
      <div className="max-w-xl space-y-5">
        <div>
          {destination ? (
            <div className="flex flex-wrap items-center gap-x-3">
              <p className="text-sm">Going to <strong>{destination.name}</strong></p>
              <Button variant="ghost" onClick={() => setDestination(null)}>Change</Button>
            </div>
          ) : (
            <CitySearch label="Destination city" onPick={setDestination} />
          )}
        </div>
        <TextField label="Trip name (optional)" maxLength={120} value={name} onValue={setName} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="First day" type="date" value={start} onValue={(next) => {
            setStart(next);
            if (!end || end < next) setEnd(next);
          }} />
          <TextField label="Last day" type="date" min={start} max={lastAllowed} value={end} onValue={setEnd} />
        </div>

        {dates.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[13px] font-medium text-muted">How dressed up is each day?</legend>
            {dates.map((date) => (
              <label key={date} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-sm">{longDate(atNoon(date))}</span>
                <Select
                  className="w-44 shrink-0"
                  value={formality[date] ?? 2}
                  onChange={(event) => setFormality({ ...formality, [date]: Number(event.target.value) })}
                >
                  {FORMALITY_LABEL.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
                </Select>
              </label>
            ))}
          </fieldset>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Pairs of shoes, at most">
            {(id) => (
              <Select id={id} value={maxShoes} onChange={(event) => setMaxShoes(Number(event.target.value))}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Jackets and coats, at most">
            {(id) => (
              <Select id={id} value={maxOuterwear} onChange={(event) => setMaxOuterwear(Number(event.target.value))}>
                {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            )}
          </Field>
        </div>

        {needsGuess && (
          <div className="grid grid-cols-2 gap-3">
            {/* Not inputMode="decimal": that keypad has no minus sign on iOS. */}
            <TextField label={`Expected temperature (°${profile.units})`} type="number" value={degrees} onValue={setDegrees} />
            <Field label="Expected conditions">
              {(id) => (
                <Select id={id} value={condition} onChange={(event) => setCondition(event.target.value as Weather['condition'])}>
                  {conditionOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              )}
            </Field>
          </div>
        )}

        <TextArea label="Anything I should know? (optional)" placeholder="A wedding on Saturday, lots of walking…" maxLength={500} value={note} onValue={setNote} />

        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 shrink-0 accent-ink" checked={includeLaundry} onChange={(e) => setIncludeLaundry(e.target.checked)} />
          Include clothes that are in the wash now. I’ll have them clean by then.
        </label>

        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!dates.length || busy} onClick={() => void create()}>
            {busy ? 'Planning…' : 'Plan my outfits'}
          </Button>
          <Link to="/looks?view=trips" className={buttonClass('ghost')}>Cancel</Link>
        </div>
      </div>
    </>
  );
}
