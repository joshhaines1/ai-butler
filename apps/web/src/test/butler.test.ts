import { describe, expect, it } from 'vitest';
import { validateSuggestions } from '@butler/domain/outfits';
import { combinationKey, isEligible } from '@butler/domain/garments';
import { PREFERENCE_LEVELS, preferenceOf } from '@butler/domain/preference';
import { CATEGORIES, OCCASIONS, STATUSES, SUBCATEGORIES } from '@butler/domain/vocab';
import { suggest as suggestWith } from '@butler/domain/butler';
import type { Garment, SuggestRequest, WearEvent } from '@butler/domain/schemas';
import { newId } from '@/lib/id';
import { garment, request, weather } from './fixtures';

const suggest = (g: Garment[], e: WearEvent[], r: SuggestRequest) => suggestWith(g, e, r, newId);

const item = (category: Garment['category'], subcategory: string, patch: Partial<Garment> = {}) => {
  const [formality, warmth] = (SUBCATEGORIES[category] as Record<string, readonly [number, number]>)[subcategory]!;
  return garment({ category, subcategory, formality, warmth, ...patch });
};

const tee = item('top', 't_shirt');
const sweater = item('top', 'sweater');
const dressShirt = item('top', 'dress_shirt');
const jeans = item('bottom', 'jeans');
const shorts = item('bottom', 'shorts');
const trousers = item('bottom', 'trousers');
const sneakers = item('footwear', 'sneakers');
const dressShoes = item('footwear', 'dress_shoes');
const rain = item('outerwear', 'rain_jacket', { waterResistant: true });
const coat = item('outerwear', 'overcoat');
const scarf = item('accessory', 'scarf');
const closet = [tee, sweater, dressShirt, jeans, shorts, trousers, sneakers, dressShoes, rain, coat, scarf];

const first = (patch = {}, items = closet) => suggest(items, [], request(patch)).outfits[0]!.items.map((i) => i.garmentId);

describe('demo butler', () => {
  it('dresses for heat', () => {
    const ids = first({ weather: weather(31) });
    expect(ids).toContain(tee.id);
    expect(ids).not.toContain(coat.id);
  });
  it('dresses for cold', () => {
    const ids = first({ weather: weather(-4) });
    expect(ids).toEqual(expect.arrayContaining([sweater.id, coat.id, scarf.id]));
    expect(ids).not.toContain(shorts.id);
  });
  it('dresses for rain', () => {
    expect(first({ weather: weather(15, { condition: 'rain' }) })).toContain(rain.id);
  });
  it('dresses for formal occasions', () => {
    expect(first({ occasion: 'formal', weather: weather(20) }))
      .toEqual(expect.arrayContaining([dressShirt.id, trousers.id, dressShoes.id]));
  });
  it('works in every pin', () => {
    const items = closet.map((g) => ([scarf.id, shorts.id].includes(g.id) ? { ...g, pinned: true } : g));
    expect(first({}, items)).toEqual(expect.arrayContaining([scarf.id, shorts.id]));
  });
  it('favors higher preference', () => {
    const loved = item('top', 't_shirt', { preference: preferenceOf('favorite') });
    expect(first({ weather: weather(28) }, [tee, loved, jeans, sneakers])).toContain(loved.id);
  });
  it('says what is missing', () => {
    expect(suggest([], [], request())).toEqual({ outfits: [], missing: expect.arrayContaining(['A pair of shoes']) });
    const washing = closet.map((g) => ({ ...g, status: 'laundry' as const }));
    expect(suggest(washing, [], request()).outfits).toEqual([]);
  });

  it.each([tee, jeans, sneakers, coat, scarf])('swaps only the requested slot ($subcategory)', (out) => {
    const spare = item('accessory', 'hat');
    const outfit = [tee, jeans, sneakers, coat, scarf];
    const locked = outfit.filter((g) => g !== out).map((g) => g.id);
    const result = suggest([...closet, spare], [], request({ swapGarmentId: out.id, lockedGarmentIds: locked }));
    const ids = result.outfits[0]!.items;
    expect(ids).toHaveLength(outfit.length);
    expect(ids.map((i) => i.garmentId)).toEqual(expect.arrayContaining(locked));
    expect(ids.map((i) => i.slot).sort()).toEqual(outfit.map((g) => g.category).sort());
  });

  it('does not answer an impossible outerwear swap by just removing the layer', () => {
    const result = suggest([tee, jeans, sneakers, coat], [], request({
      swapGarmentId: coat.id, lockedGarmentIds: [tee.id, jeans.id, sneakers.id],
    }));
    expect(result.outfits).toEqual([]);
  });

  it('never breaks the contract across 1,500 random closets', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;

    for (let run = 0; run < 1500; run++) {
      const items = Array.from({ length: Math.floor(random() * 22) }, () => {
        const category = pick(CATEGORIES);
        return item(category, pick(Object.keys(SUBCATEGORIES[category])), {
          status: random() < 0.75 ? 'available' : pick(STATUSES),
          preference: preferenceOf(pick(PREFERENCE_LEVELS)),
          pinned: random() < 0.15,
        });
      });
      const base = request({ occasion: pick(OCCASIONS), weather: random() < 0.2 ? null : weather(Math.round(random() * 50 - 12)) });
      const result = suggest(items, [], base);
      expect(validateSuggestions(result, base, items).outfits).toHaveLength(result.outfits.length);

      const outfit = result.outfits[0];
      if (!outfit) continue;
      const ids = outfit.items.map((i) => i.garmentId);

      const others = { ...base, excludeCombinations: result.outfits.map((o) => o.items.map((i) => i.garmentId)) };
      const more = suggest(items, [], others);
      expect(more.outfits.map((o) => combinationKey(o.items.map((i) => i.garmentId)))).not.toContain(combinationKey(ids));

      const out = pick(ids);
      const swap = { ...base, swapGarmentId: out, lockedGarmentIds: ids.filter((id) => id !== out) };
      const swapped = suggest(items, [], swap);
      expect(validateSuggestions(swapped, swap, items).outfits).toHaveLength(swapped.outfits.length);
      for (const o of swapped.outfits) {
        for (const i of o.items) expect(isEligible(items.find((g) => g.id === i.garmentId)!)).toBe(true);
      }
    }
  });
});
