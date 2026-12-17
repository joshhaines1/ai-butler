import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { applyEdit, combinationKey, emptyDetails, mergeSuggestedTags, type Editable } from '@butler/domain/garments';
import { toLocalInput, wallTimeIn, zonedToDate } from '@/lib/format';
import { ButlerDB } from '@/services/local/db';
import { createRepository } from '@/services/local/repository';
import { suggest as suggestWith } from '@butler/domain/butler';
import type { Garment, SuggestRequest, WearEvent } from '@butler/domain/schemas';
import { newId } from '@/lib/id';
import { garment, request } from './fixtures';

const suggest = (g: Garment[], e: WearEvent[], r: SuggestRequest) => suggestWith(g, e, r, newId);

let count = 0;
const fresh = () => new ButlerDB(`regression-${++count}`);
const image = (bytes = 3) => ({
  full: new Blob([new Uint8Array(bytes).fill(200)], { type: 'image/jpeg' }),
  thumb: new Blob([new Uint8Array(3)], { type: 'image/jpeg' }),
});

describe('regressions', () => {
  it('import never deletes another profile’s draft with the same id', async () => {
    const here = fresh();
    const a = createRepository(here, 'a');
    const draft = await a.drafts.create(image());

    // The same draft was exported, tagged on another device, and exported again.
    const there = createRepository(fresh(), 'x');
    await there.backup.import(await a.backup.export());
    await there.drafts.update([draft.id], { category: 'top' });
    await there.drafts.commit(draft.id);

    const b = createRepository(here, 'b');
    await b.backup.import(await there.backup.export());
    expect(await a.drafts.list()).toHaveLength(1);
    expect(await b.closet.list()).toHaveLength(1);
  });

  it('handles multi-megabyte photos in a backup', async () => {
    const a = createRepository(fresh(), 'a');
    await a.drafts.create(image(3_000_000));
    const b = createRepository(fresh(), 'b');
    await b.backup.import(await a.backup.export());
    expect(await b.drafts.list()).toHaveLength(1);
  });

  it('undoing an old wear leaves clothes a newer wear sent to the wash', async () => {
    const a = createRepository(fresh(), 'a');
    await a.closet.createMany([{ details: { category: 'top' }, image: image() }]);
    const id = (await a.closet.list())[0]!.id;
    const first = await a.wears.record({ garmentIds: [id], wornAt: '2026-01-01T09:00:00.000Z', context: null });
    await a.wears.sendToLaundry(first.id);
    await a.closet.update([id], { status: 'available' });
    const second = await a.wears.record({ garmentIds: [id], wornAt: '2026-01-03T09:00:00.000Z', context: null });
    await a.wears.sendToLaundry(second.id);
    await a.wears.undo(first.id);
    expect((await a.closet.list())[0]!.status).toBe('laundry');
  });

  it('keeps AI category and type consistent', () => {
    const item: Editable = { ...emptyDetails(), category: 'top', subcategory: 'polo', fieldSource: {} };
    expect(applyEdit(item, mergeSuggestedTags(item, { category: 'bottom' })).subcategory).toBeNull();
    const byHand = { ...emptyDetails(), category: 'top' as const, fieldSource: { category: 'user' as const } };
    expect(mergeSuggestedTags(byHand, { subcategory: 'jeans' })).toEqual({});
  });

  it('finds another accessory when the first replacement is excluded', () => {
    const top = garment();
    const bottom = garment({ category: 'bottom' });
    const shoes = garment({ category: 'footwear' });
    const [out, b, c] = [garment({ category: 'accessory' }), garment({ category: 'accessory' }), garment({ category: 'accessory' })];
    const locked = [top, bottom, shoes].map((g) => g.id);
    const result = suggest([top, bottom, shoes, out, b, c], [], request({
      lockedGarmentIds: locked, swapGarmentId: out.id, excludeCombinations: [[...locked, b.id]],
    }));
    expect(combinationKey(result.outfits[0]!.items.map((i) => i.garmentId))).toBe(combinationKey([...locked, c.id]));
  });

  it('converts wall-clock time at the destination', () => {
    const instant = new Date('2026-07-01T23:30:00Z');
    expect(wallTimeIn(instant, 'Asia/Tokyo')).toBe('2026-07-02T08:30');
    expect(zonedToDate('2026-07-02T08:30', 'Asia/Tokyo').toISOString()).toBe('2026-07-01T23:30:00.000Z');
    expect(zonedToDate('2026-12-16T09:00', 'America/New_York').toISOString()).toBe('2026-12-16T14:00:00.000Z');
    expect(zonedToDate('2026-03-08T09:00', 'America/New_York').toISOString()).toBe('2026-03-08T13:00:00.000Z');
    expect(wallTimeIn(instant, 'Not/AZone')).toBe(toLocalInput(instant));
  });
});
