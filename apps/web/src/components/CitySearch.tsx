import { LocateFixed, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '@butler/domain/schemas';
import { services } from '@/services';
import { Button, TextField } from './ui';

type State =
  | { kind: 'idle' }
  | { kind: 'busy'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'results'; places: Place[] };

export function CitySearch({ label = 'City', onPick }: { label?: string; onPick(place: Place): void }) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  async function search() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: 'busy', message: 'Searching…' });
    try {
      const places = await services.weather.search(query, controller.signal);
      if (controller.signal.aborted) return;
      setState(places.length ? { kind: 'results', places } : { kind: 'error', message: 'No city by that name. Check the spelling.' });
    } catch {
      if (!controller.signal.aborted) setState({ kind: 'error', message: 'City search isn’t reachable right now. Try again shortly.' });
    }
  }

  function locate() {
    request.current?.abort();
    setState({ kind: 'busy', message: 'Finding you…' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const round = (n: number) => Math.round(n * 10) / 10;
        setState({ kind: 'idle' });
        onPick({ name: 'Current location', latitude: round(coords.latitude), longitude: round(coords.longitude) });
      },
      (error) => setState({
        kind: 'error',
        message: error.code === error.PERMISSION_DENIED
          ? 'Location access was declined. Search for your city instead.'
          : 'I couldn’t find your location. Search for your city instead.',
      }),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <div className="space-y-2">
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim().length >= 2) void search();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField label={label} enterKeyHint="search" autoComplete="address-level2" value={query} onValue={setQuery} />
        </div>
        <Button type="submit" aria-label="Search for city" className="px-4"><Search size={18} /></Button>
      </form>

      {window.isSecureContext && 'geolocation' in navigator && (
        <Button variant="ghost" className="-ml-4" onClick={locate}>
          <LocateFixed size={17} />
          Use my location
        </Button>
      )}

      <div aria-live="polite" className="text-sm">
        {(state.kind === 'busy' || state.kind === 'error') && <p>{state.message}</p>}
        {state.kind === 'results' && (
          <ul aria-label="Matching cities" className="divide-y divide-line rounded-xl border border-line bg-surface">
            {state.places.map((place, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="min-h-11 w-full px-3 py-2 text-left hover:bg-soft"
                  onClick={() => {
                    onPick(place);
                    setQuery('');
                    setState({ kind: 'idle' });
                  }}
                >
                  {place.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
