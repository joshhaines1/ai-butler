import { z } from 'zod';
import type { Weather } from '@butler/domain/schemas';
import type { WeatherService } from '../contracts';

// Free tier is for non-commercial use: https://open-meteo.com/en/terms
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';

const placesSchema = z.object({
  results: z.array(z.object({
    name: z.string(),
    latitude: z.number(),
    longitude: z.number(),
    admin1: z.string().optional(),
    country: z.string().optional(),
  })).optional(),
});

const series = z.array(z.number().nullable());
const forecastSchema = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: series,
    apparent_temperature: series,
    precipitation_probability: series,
    weather_code: series,
    wind_speed_10m: series,
  }),
});

/** About 11 km: enough for weather, too coarse to point at a house. */
export const roundCoordinate = (value: number) => Math.round(value * 10) / 10;

export function conditionFromCode(code: number): Weather['condition'] {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  return code >= 2 ? 'cloudy' : 'clear';
}

async function getJson(url: string, params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const timeout = new AbortController();
  const abort = () => timeout.abort();
  const timer = setTimeout(abort, 10_000);
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
      signal: timeout.signal,
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export const openMeteo: WeatherService = {
  async search(query, signal) {
    // The geocoder matches on city name alone, so "Portland, OR" must be sent as "Portland".
    const city = query.split(',')[0]!.trim();
    if (city.length < 2) return [];
    const raw = await getJson(GEOCODE, { name: city, count: '8', language: 'en', format: 'json' }, signal);
    return (placesSchema.parse(raw).results ?? []).map((place) => ({
      name: [...new Set([place.name, place.admin1, place.country].filter(Boolean))].join(', '),
      latitude: roundCoordinate(place.latitude),
      longitude: roundCoordinate(place.longitude),
    }));
  },

  async forecast(place, signal) {
    const raw = await getJson(FORECAST, {
      latitude: String(roundCoordinate(place.latitude)),
      longitude: String(roundCoordinate(place.longitude)),
      hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m',
      timezone: 'auto',
      forecast_days: '16',
    }, signal);
    const { timezone, hourly } = forecastSchema.parse(raw);

    const hours: Record<string, Weather> = {};
    hourly.time.forEach((time, i) => {
      const temperatureC = hourly.temperature_2m[i];
      const code = hourly.weather_code[i];
      if (temperatureC == null || code == null) return;
      hours[time] = {
        temperatureC,
        feelsLikeC: hourly.apparent_temperature[i] ?? temperatureC,
        condition: conditionFromCode(code),
        precipitationChance: hourly.precipitation_probability[i] ?? null,
        windKph: hourly.wind_speed_10m[i] ?? null,
        source: 'forecast',
      };
    });
    return { timeZone: timezone, hours };
  },
};
