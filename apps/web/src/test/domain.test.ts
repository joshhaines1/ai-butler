import { describe, expect, it } from 'vitest';
import { copyPatch } from '@butler/domain/batch';
import { filterCloset, readFilters } from '@/features/closet/filter';
import { applyEdit, editField, emptyDetails, isEligible, mergeSuggestedTags, newDraft, wearStats, type Editable } from '@butler/domain/garments';
import { validateSuggestions } from '@butler/domain/outfits';
import { PREFERENCE_LEVELS, preferenceOf } from '@butler/domain/preference';
import { garmentSchema } from '@butler/domain/schemas';
import { fromUnit, temperature } from '@/lib/format';
import { conditionFromCode, roundCoordinate } from '@/services/weather/openMeteo';
import { garment, request, wear } from './fixtures';

describe('schemas', () => {
  it('maps the five levels to their weights', () => {
    expect(PREFERENCE_LEVELS.map((level) => preferenceOf(level).weight)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
  it('rejects a weight that contradicts its level', () => {
    expect(garmentSchema.safeParse(garment({ preference: { level: 'often', weight: 0.2 } })).success).toBe(false);
  });
  it('rejects a type from another category', () => {
    expect(garmentSchema.safeParse(garment({ subcategory: 'sneakers' })).success).toBe(false);
    expect(garmentSchema.safeParse(garment({ subcategory: 'polo' })).success).toBe(true);
  });
  it('rejects values outside the vocabulary', () => {
    expect(garmentSchema.safeParse(garment({ warmth: 6 })).success).toBe(false);
    expect(garmentSchema.safeParse({ ...garment(), status: 'lost' }).success).toBe(false);
  });
});

describe('exclusions', () => {
  it.each([
    { status: 'laundry' as const },
    { status: 'stored' as const },
    { preference: preferenceOf('never') },
  ])('excludes %o even when pinned', (patch) => {
    expect(isEligible(garment({ ...patch, pinned: true }))).toBe(false);
  });
});

describe('editing', () => {
  const item: Editable = { ...emptyDetails(), category: 'top', fieldSource: {} };

  it('records the user as the source', () => {
    expect(editField(item, 'brand', 'Acme').fieldSource).toEqual({ brand: 'user' });
  });
  it('fills formality and warmth from the type, unless the user rated them', () => {
    expect(applyEdit(item, editField(item, 'subcategory', 'hoodie'))).toMatchObject({ formality: 1, warmth: 4 });
    const rated: Editable = { ...item, warmth: 2, fieldSource: { warmth: 'user' } };
    expect(applyEdit(rated, editField(rated, 'subcategory', 'hoodie')).warmth).toBe(2);
  });
  it('clears the type when the category changes', () => {
    const polo: Editable = { ...item, subcategory: 'polo' };
    expect(applyEdit(polo, editField(polo, 'category', 'bottom')).subcategory).toBeNull();
  });
  it('never lets AI overwrite a user edit', () => {
    const patch = mergeSuggestedTags({ ...item, fieldSource: { name: 'user' as const } }, { name: 'AI', brand: 'Acme' });
    expect(patch).not.toHaveProperty('name');
    expect(patch.fieldSource).toEqual({ brand: 'ai' });
  });
});

describe('apply to the rest', () => {
  const source = {
    ...newDraft('a', 'u', 'i'), category: 'top' as const, subcategory: 'sweater', formality: 3, warmth: 4,
    fieldSource: { category: 'user' as const, subcategory: 'user' as const },
  };
  it('copies a type along with its ratings', () => {
    const target = newDraft('b', 'u', 'j');
    expect(applyEdit(target, copyPatch(source, target, ['category', 'subcategory'])))
      .toMatchObject({ category: 'top', subcategory: 'sweater', warmth: 4 });
  });
  it('leaves hand-set fields, and never gives a type to the wrong category', () => {
    const target = { ...newDraft('b', 'u', 'j'), category: 'bottom' as const, fieldSource: { category: 'user' as const } };
    expect(copyPatch(source, target, ['category', 'subcategory'])).toEqual({});
  });
});

describe('wear stats', () => {
  it('ignores planned wears', () => {
    const past = wear({ garmentIds: ['a'], wornAt: '2026-01-01T09:00:00.000Z' });
    const planned = wear({ garmentIds: ['a'], wornAt: '2026-12-31T09:00:00.000Z' });
    expect(wearStats([past, planned], new Date('2026-06-01')).get('a')).toEqual({ count: 1, last: past.wornAt });
  });
});

describe('closet filters', () => {
  const navy = garment({ name: 'Oxford', colors: [{ family: 'navy', hex: '#25365a', source: 'swatch' }], seasons: ['winter'] });
  const tee = garment({ name: 'Tee', category: 'bottom' });
  const run = (query: string) => filterCloset([navy, tee], readFilters(new URLSearchParams(query)), new Map());

  it('searches across fields', () => expect(run('q=navy+oxf')).toEqual([navy]));
  it('treats no season as all year', () => expect(run('season=summer')).toEqual([tee]));
  it('combines facets', () => expect(run('category=top&color=red')).toEqual([]));
  it('ignores a bad sort', () => expect(readFilters(new URLSearchParams('sort=constructor')).sort).toBe('newest'));
});

describe('agent response validation', () => {
  const top = garment();
  const dirty = garment({ status: 'laundry' });
  const never = garment({ preference: preferenceOf('never'), pinned: true });
  const closet = [top, dirty, never];
  const outfit = (garmentId: string, slot = 'top') => ({ id: garmentId, title: 't', reason: 'r', items: [{ garmentId, slot }] });
  const check = (outfits: unknown[], patch = {}) => validateSuggestions({ outfits, missing: [] }, request(patch), closet);

  it('accepts a good answer', () => expect(check([outfit(top.id)]).outfits).toHaveLength(1));
  it('drops a hallucinated item and keeps the rest', () => {
    expect(check([outfit('made-up'), outfit(top.id)]).outfits.map((o) => o.id)).toEqual([top.id]);
  });
  it.each([
    ['an unknown item', [outfit('made-up')]],
    ['laundry', [outfit(dirty.id)]],
    ['Never', [outfit(never.id)]],
    ['a wrong slot', [outfit(top.id, 'bottom')]],
    ['a repeated item', [{ ...outfit(top.id), items: [{ garmentId: top.id, slot: 'top' }, { garmentId: top.id, slot: 'top' }] }]],
  ])('refuses %s', (_, outfits) => expect(() => check(outfits)).toThrow(/didn't match/));
  it('refuses excluded combinations, swapped items and dropped locks', () => {
    expect(() => check([outfit(top.id)], { excludeCombinations: [[top.id]] })).toThrow();
    expect(() => check([outfit(top.id)], { swapGarmentId: top.id })).toThrow();
    expect(() => check([outfit(top.id)], { lockedGarmentIds: ['other'] })).toThrow();
  });
  it('refuses malformed data', () => expect(() => validateSuggestions({ text: 'wear jeans' }, request(), closet)).toThrow());
});

describe('weather and units', () => {
  it.each([[0, 'clear'], [3, 'cloudy'], [45, 'fog'], [63, 'rain'], [75, 'snow'], [81, 'rain'], [86, 'snow'], [96, 'storm']])(
    'maps code %i to %s', (code, condition) => expect(conditionFromCode(code as number)).toBe(condition),
  );
  it('rounds coordinates', () => expect(roundCoordinate(37.774929)).toBe(37.8));
  it('converts units', () => {
    expect(temperature(0, 'F')).toBe('32°F');
    expect(fromUnit(212, 'F')).toBe(100);
  });
});
