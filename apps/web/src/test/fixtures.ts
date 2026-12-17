import { emptyDetails } from '@butler/domain/garments';
import { preferenceOf } from '@butler/domain/preference';
import type { Garment, Profile, SuggestRequest, WearEvent, Weather } from '@butler/domain/schemas';

const AT = '2026-06-01T10:00:00.000Z';
let next = 0;

export const garment = (patch: Partial<Garment> = {}): Garment => ({
  ...emptyDetails(), id: `g${++next}`, userId: 'u', createdAt: AT, updatedAt: AT, category: 'top',
  preference: preferenceOf('normal'), pinned: false, status: 'available', imageId: `i${next}`,
  fieldSource: {}, isSample: false, ...patch,
});

export const profile = (patch: Partial<Profile> = {}): Profile => ({
  userId: 'u', name: 'Sam', addressAs: '', style: '', sizes: { top: '', bottom: '', shoe: '' }, fit: null,
  likedColors: [], avoidedColors: [], temperatureTendency: 'neutral', home: null, units: 'C',
  onboarded: true, updatedAt: '', ...patch,
});

export const weather = (feelsLikeC: number, patch: Partial<Weather> = {}): Weather => ({
  temperatureC: feelsLikeC, feelsLikeC, condition: 'clear', precipitationChance: 0, windKph: 5, source: 'forecast', ...patch,
});

export const request = (patch: Partial<SuggestRequest> = {}): SuggestRequest => ({
  requestId: 'r', occasion: 'everyday', note: '', localDateTime: '2026-06-10T09:00', timeZone: 'UTC',
  latitude: 50, weather: null, profile: profile(), excludeCombinations: [], lockedGarmentIds: [], ...patch,
});

export const wear = (patch: Partial<WearEvent> = {}): WearEvent => ({
  id: `w${++next}`, userId: 'u', createdAt: AT, wornAt: AT, garmentIds: ['g'], context: null,
  clearedPinIds: [], launderedIds: [], ...patch,
});
