import { Cloud, CloudFog, CloudLightning, CloudRain, MapPin, Snowflake, Sun } from 'lucide-react';
import { useState } from 'react';
import { CitySearch } from '@/components/CitySearch';
import { Button, Choice, Sheet, TextField, cx } from '@/components/ui';
import type { Place, Profile, Weather } from '@butler/domain/schemas';
import { CONDITION_LABEL, fromUnit, temperature, toUnit } from '@/lib/format';
import { conditionOptions } from '@/lib/options';

const ICON = { clear: Sun, cloudy: Cloud, fog: CloudFog, rain: CloudRain, snow: Snowflake, storm: CloudLightning };

interface Props {
  weather: Weather | null;
  status: 'no-place' | 'loading' | 'error' | 'out-of-range' | 'ready';
  place: Place | null;
  units: Profile['units'];
  manual: boolean;
  onPlace(place: Place): void;
  onManual(weather: Weather | null): void;
  onRetry(): void;
}

const MESSAGE = {
  'no-place': 'Add a location for the forecast, or enter it yourself.',
  loading: 'Checking the weather…',
  error: 'I can’t reach the forecast. Try again, or enter the weather yourself.',
  'out-of-range': 'That time is outside the forecast. You can enter the weather yourself.',
};
/** Short enough to share a line with the buttons on a phone. The full message goes to screen readers. */
const SHORT = {
  'no-place': null,
  loading: 'Checking…',
  error: 'Forecast unavailable',
  'out-of-range': 'Outside the forecast',
};

const link = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline decoration-control underline-offset-4';

export function WeatherPanel({ weather, status, place, units, manual, onPlace, onManual, onRetry }: Props) {
  const [open, setOpen] = useState<'place' | 'manual' | null>(null);
  const Icon = weather ? ICON[weather.condition] : Cloud;
  const pending = status === 'ready' ? 'loading' : status;

  const detail = weather && [
    weather.source === 'manual' ? 'Entered by you' : `Feels like ${temperature(weather.feelsLikeC, units)}`,
    weather.precipitationChance !== null && `${weather.precipitationChance}% chance of rain or snow`,
  ].filter(Boolean).join(' · ');

  const actions = (
    <>
      <button type="button" className={cx(link, 'min-w-11')} onClick={() => setOpen('place')}>
        <MapPin aria-hidden size={15} className="shrink-0" />
        <span className="truncate">{place?.name ?? 'Add location'}</span>
      </button>
      {manual ? (
        <button type="button" className={cx(link, 'shrink-0')} onClick={() => onManual(null)}>Use the forecast</button>
      ) : (
        <button type="button" className={cx(link, 'shrink-0')} onClick={() => setOpen('manual')}>Enter weather</button>
      )}
      {status === 'error' && !manual && <button type="button" className={cx(link, 'min-w-11 shrink-0')} onClick={onRetry}>Retry</button>}
    </>
  );

  return (
    <section aria-label="Weather" className={cx('bg-board px-4 md:px-5', weather ? 'pt-3 md:pt-4' : 'py-0.5 md:py-1')}>
      {weather ? (
        <>
          <div className="flex items-center gap-3" aria-live="polite">
            <Icon aria-hidden size={26} strokeWidth={1.75} className="shrink-0" />
            <div className="min-w-0">
              <p className="text-[19px] leading-6 font-semibold tracking-[-0.01em] tabular-nums">
                {temperature(weather.temperatureC, units)}, {CONDITION_LABEL[weather.condition].toLowerCase()}
              </p>
              <p className="text-[13px] text-muted">{detail}</p>
            </div>
          </div>
          <div className="flex items-center gap-x-4">{actions}</div>
        </>
      ) : (
        // One row: the buttons say what to do, so the full sentence is only for screen readers.
        <div className="flex flex-wrap items-center gap-x-4">
          <p aria-live="polite" className={cx('min-w-0 items-center gap-2 text-sm text-muted', SHORT[pending] ? 'flex min-h-11' : 'sr-only')}>
            <span className="sr-only">{MESSAGE[pending]}</span>
            {SHORT[pending] && (
              <>
                <Cloud aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-ink" />
                <span aria-hidden>{SHORT[pending]}</span>
              </>
            )}
          </p>
          {actions}
        </div>
      )}

      <Sheet
        open={open === 'place'}
        onOpenChange={(next) => !next && setOpen(null)}
        title="Where will you be?"
        description="Only a typed city or a rounded location is sent to the weather service."
      >
        <CitySearch
          onPick={(next) => {
            onPlace(next);
            setOpen(null);
          }}
        />
      </Sheet>

      {open === 'manual' && (
        <ManualWeather
          units={units}
          current={weather}
          onClose={() => setOpen(null)}
          onSave={(next) => {
            onManual(next);
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

function ManualWeather({ units, current, onClose, onSave }: {
  units: Profile['units'];
  current: Weather | null;
  onClose(): void;
  onSave(weather: Weather): void;
}) {
  const [degrees, setDegrees] = useState(current ? String(toUnit(current.temperatureC, units)) : '');
  const [condition, setCondition] = useState<Weather['condition']>(current?.condition ?? 'clear');
  const celsius = fromUnit(Number(degrees), units);
  const valid = degrees.trim() !== '' && celsius >= -90 && celsius <= 65;

  const save = () =>
    onSave({ temperatureC: celsius, feelsLikeC: celsius, condition, precipitationChance: null, windKph: null, source: 'manual' });

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Enter the weather"
      footer={<Button variant="primary" disabled={!valid} onClick={save}>Use this weather</Button>}
    >
      <div className="space-y-5">
        {/* Not inputMode="decimal": that keypad has no minus sign on iOS. */}
        <TextField label={`Temperature (°${units})`} type="number" value={degrees} onValue={setDegrees} />
        <Choice label="Conditions" options={conditionOptions} value={condition} onChange={setCondition} />
      </div>
    </Sheet>
  );
}
