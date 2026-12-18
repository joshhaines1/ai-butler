import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useGarments, useProfile, useRefresh } from '@/app/data';
import { useUser } from '@/app/session';
import { useToast } from '@/components/toast';
import type { Place, Trip, TripDay, TripRequest, Weather } from '@butler/domain/schemas';
import { TRIP_MAX_DAYS } from '@butler/domain/schemas';
import { validateTrip } from '@butler/domain/trip';
import { friendlyError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { services } from '@/services';

/** Midday, so a date never slips to its neighbour in another time zone. */
export const atNoon = (date: string) => new Date(`${date}T12:00`);

/** Every date from start to end, up to the longest trip allowed. */
export function datesBetween(start: string, end: string) {
  const dates: string[] = [];
  if (!start || !end) return dates;
  for (let at = Date.parse(`${start}T12:00Z`); dates.length < TRIP_MAX_DAYS; at += 86_400_000) {
    const date = new Date(at).toISOString().slice(0, 10);
    if (date > end) break;
    dates.push(date);
  }
  return dates;
}

/** The midday forecast for each date, or null beyond what the forecast covers. */
export async function forecastFor(place: Place, dates: string[]): Promise<(Weather | null)[]> {
  const forecast = await services.weather.forecast(place);
  return dates.map((date) => forecast.hours[`${date}T12:00`] ?? null);
}

type Plannable = Pick<Trip, 'destination' | 'note' | 'maxShoes' | 'maxOuterwear' | 'includeLaundry' | 'days'>;

/** Asks the butler to fill in the given dates (all of them by default), keeping the other days. */
export function useTripPlanner() {
  const { api } = useUser();
  const { data: profile } = useProfile();
  const { data: garments } = useGarments();
  const toast = useToast();

  return async function plan(trip: Plannable, dates?: string[]) {
    const request: TripRequest = {
      requestId: newId(),
      latitude: trip.destination?.latitude ?? null,
      profile: profile!,
      note: trip.note,
      maxShoes: trip.maxShoes,
      maxOuterwear: trip.maxOuterwear,
      includeLaundry: trip.includeLaundry,
      days: trip.days.map((d) => ({
        date: d.date,
        formality: d.formality,
        weather: d.weather,
        ...(dates && !dates.includes(d.date) ? { fixed: d.garmentIds } : {}),
      })),
    };
    const result = validateTrip(await api.butler.planTrip(request), request, garments!);
    if (result.source === 'rules' && !api.butler.isDemo) toast('The butler wasn’t available, so simple rules planned this.');
    const days: TripDay[] = trip.days.map((day, i) => {
      const next = result.days[i]!;
      const kept = dates && !dates.includes(day.date);
      return { ...day, garmentIds: next.garmentIds, note: kept ? day.note : next.note };
    });
    return { days, missing: result.missing };
  };
}

/**
 * The trip as it looks on screen, and a way to change it. A change shows at once, in the same
 * render as the tap, and saves queue up behind each other, so ticking off a packing list quickly
 * never loses a tick.
 */
export function useEditableTrip(stored: Trip) {
  const { api } = useUser();
  const refresh = useRefresh();
  const toast = useToast();
  const [edited, setEdited] = useState<Trip | null>(null);
  const { mutate } = useMutation({
    scope: { id: 'save-trip' },
    mutationFn: (trip: Trip) => api.trips.save(trip),
    onSuccess: () => refresh(),
    onError: (error) => {
      setEdited(null); // Back to what's really saved.
      toast(friendlyError(error), { tone: 'error' });
    },
  });
  return {
    trip: edited ?? stored,
    save(trip: Trip) {
      setEdited(trip);
      mutate(trip);
    },
  };
}
