import { Cloud, CloudFog, CloudLightning, CloudRain, MapPin, Snowflake, Sun } from 'lucide-react';
import { useState } from 'react';
import { CitySearch } from '@/components/CitySearch';
import { Button, Choice, Sheet, TextField, cx } from '@/components/ui';
import type { Place, Profile, Weather } from '@/domain/schemas';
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

const link = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline decoration-control underline-offset-4';

export function WeatherPanel({ weather, status, place, units, manual, onPlace, onManual, onRetry }: Props) {
  const [open, setOpen] = useState<'place' | 'manual' | null>(null);
  const Icon = weather ? ICON[weather.condition] : Cloud;

  const detail = weather && [
    weather.source === 'manual' ? 'Entered by you' : `Feels like ${temperature(weather.feelsLikeC, units)}`,
    weather.precipitationChance !== null && `${weather.precipitationChance}% chance of rain or snow`,
  ].filter(Boolean).join(' · ');

  return (
    <section aria-label="Weather" className="bg-board px-4 pt-3 md:px-5 md:pt-4">
      <div className="flex items-center gap-3.5" aria-live="polite">
        <Icon aria-hidden size={30} className="shrink-0" />
        {weather ? (
          <div className="min-w-0">
            <p className="text-[22px] leading-7 font-semibold tracking-[-0.015em] tabular-nums">
              {temperature(weather.temperatureC, units)}, {CONDITION_LABEL[weather.condition].toLowerCase()}
            </p>
            <p className="text-[13px] text-muted">{detail}</p>
          </div>
        ) : (
          <p className="text-[15px]">{MESSAGE[status === 'ready' ? 'loading' : status]}</p>
        )}
      </div>

      <div className="flex items-center gap-x-4">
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
      </div>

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
