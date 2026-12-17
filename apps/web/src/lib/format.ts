import type { Profile, Weather } from '@butler/domain/schemas';

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-16T09:05" on this device's clock. */
export const toLocalInput = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** "2026-12-16T09:05" on the clock in another time zone. */
export function wallTimeIn(instant: Date, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
    return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
  } catch {
    return toLocalInput(instant); // A zone this browser doesn't know.
  }
}

/** The instant at which a clock in timeZone shows wallTime. */
export function zonedToDate(wallTime: string, timeZone: string) {
  const target = Date.parse(`${wallTime}:00Z`);
  let instant = target;
  // The second pass settles daylight-saving changes.
  for (let pass = 0; pass < 2; pass++) {
    instant += target - Date.parse(`${wallTimeIn(new Date(instant), timeZone)}:00Z`);
  }
  return new Date(instant);
}

export const toUnit = (celsius: number, units: Profile['units']) =>
  Math.round(units === 'F' ? (celsius * 9) / 5 + 32 : celsius);

export const fromUnit = (value: number, units: Profile['units']) => (units === 'F' ? ((value - 32) * 5) / 9 : value);

export const temperature = (celsius: number, units: Profile['units']) => `${toUnit(celsius, units)}°${units}`;

export const CONDITION_LABEL: Record<Weather['condition'], string> = {
  clear: 'Clear', cloudy: 'Cloudy', fog: 'Foggy', rain: 'Rain', snow: 'Snow', storm: 'Storms',
};

export const longDate = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

export const shortTime = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const shortDate = (date: Date) =>
  date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
