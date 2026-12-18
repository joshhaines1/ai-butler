import { describe, expect, it } from 'vitest';
import type { Garment, TripRequest } from '../src/schemas';
import { maxWears, planTrip, validateTrip, wearCounts } from '../src/trip';

function garment(id: string, category: Garment['category'], subcategory: string | null, patch: Partial<Garment> = {}): Garment {
  return {
    id, userId: 'u1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    name: id, description: '', category, subcategory, colors: [], pattern: null, materials: [],
    brand: '', size: '', fit: null, formality: 2, warmth: 2, waterResistant: false, seasons: [], occasions: [], tags: [],
    preference: { level: 'normal', weight: 0.5 }, pinned: false, status: 'available', imageId: `img-${id}`,
    fieldSource: {}, isSample: false, ...patch,
  } as Garment;
}

const closet = [
  ...[1, 2, 3, 4, 5].map((n) => garment(`tee${n}`, 'top', 't_shirt')),
  garment('jeans', 'bottom', 'jeans'),
  garment('chinos', 'bottom', 'chinos'),
  ...[1, 2, 3].map((n) => garment(`shoe${n}`, 'footwear', 'sneakers')),
  ...[1, 2, 3].map((n) => garment(`coat${n}`, 'outerwear', 'bomber')),
];

const request = (days: number, patch: Partial<TripRequest> = {}): TripRequest => ({
  requestId: 'r', latitude: 45, note: '', maxShoes: 2, maxOuterwear: 1, includeLaundry: false,
  profile: {
    userId: 'u1', name: '', addressAs: '', style: '', sizes: { top: '', bottom: '', shoe: '' }, fit: null,
    likedColors: [], avoidedColors: [], temperatureTendency: 'neutral', home: null, units: 'C', onboarded: true, updatedAt: '',
  },
  days: Array.from({ length: days }, (_, i) => ({
    date: `2026-06-${String(i + 1).padStart(2, '0')}`, formality: 2,
    weather: { temperatureC: 8, feelsLikeC: 8, condition: 'cloudy' as const, precipitationChance: null, windKph: null, source: 'manual' as const },
  })),
  ...patch,
});

const used = (ids: Iterable<string>, start: string) => [...ids].filter((id) => id.startsWith(start)).length;

describe('maxWears', () => {
  it('lets layers and shoes repeat, but not shirts', () => {
    expect(maxWears({ category: 'footwear', subcategory: 'boots' })).toBe(Infinity);
    expect(maxWears({ category: 'outerwear', subcategory: null })).toBe(Infinity);
    expect(maxWears({ category: 'bottom', subcategory: 'jeans' })).toBe(3);
    expect(maxWears({ category: 'top', subcategory: 't_shirt' })).toBe(1);
    expect(maxWears({ category: 'bottom', subcategory: null })).toBe(2);
  });
});

describe('planTrip', () => {
  it('never repeats a shirt and keeps to the shoe and jacket limits', () => {
    const plan = planTrip(closet, request(5));
    const counts = wearCounts(plan.days);
    expect(plan.days.every((d) => d.garmentIds.length >= 3)).toBe(true);
    expect([...counts].filter(([id]) => id.startsWith('tee')).every(([, n]) => n === 1)).toBe(true);
    expect(used(counts.keys(), 'shoe')).toBeLessThanOrEqual(2);
    expect(used(counts.keys(), 'coat')).toBe(1);
    expect(() => validateTrip(plan, request(5), closet)).not.toThrow();
  });

  it('leaves days open and says what is missing', () => {
    const plan = planTrip(closet, request(7));
    expect(plan.days.filter((d) => !d.garmentIds.length)).toHaveLength(2);
    expect(plan.missing.join()).toContain('2 more tops');
    expect(() => validateTrip(plan, request(7), closet)).not.toThrow();
  });

  it('keeps fixed days and counts their wears', () => {
    const asked = request(3);
    asked.days[0]!.fixed = ['tee1', 'jeans', 'shoe1'];
    const plan = planTrip(closet, asked);
    expect(plan.days[0]!.garmentIds).toEqual(['tee1', 'jeans', 'shoe1']);
    expect(plan.days.slice(1).flatMap((d) => d.garmentIds)).not.toContain('tee1');
  });
});

describe('validateTrip', () => {
  const answer = (...days: string[][]) => ({
    days: days.map((garmentIds, i) => ({ date: `2026-06-0${i + 1}`, garmentIds, note: '' })), missing: [], source: 'model',
  });

  it.each([
    ['a shirt worn twice', answer(['tee1', 'jeans', 'shoe1'], ['tee1', 'chinos', 'shoe1'])],
    ['too many shoes', answer(['tee1', 'jeans', 'shoe1'], ['tee2', 'jeans', 'shoe2'], ['tee3', 'jeans', 'shoe3'])],
    ['an unknown piece', answer(['tee1', 'kilt', 'shoe1'], ['tee2', 'jeans', 'shoe1'])],
    ['no shoes', answer(['tee1', 'jeans'], ['tee2', 'jeans', 'shoe1'])],
    ['an open day without a reason', answer(['tee1', 'jeans', 'shoe1'], [])],
  ])('refuses %s', (_, raw) => {
    expect(() => validateTrip(raw, request(raw.days.length), closet)).toThrow();
  });
});
