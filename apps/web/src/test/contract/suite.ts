/**
 * The data contract, as behaviour. Runs against the local store (contract.local.test.ts) and the
 * real API on local Supabase (contract.remote.test.ts), so the two can't drift apart.
 *
 * Each test gets two fresh users, a and b.
 */
import { editField } from '@butler/domain/garments';
import { preferenceOf } from '@butler/domain/preference';
import type { Color, Details, Draft } from '@butler/domain/schemas';
import { beforeEach, describe, expect, it } from 'vitest';
import type { UserServices } from '@/services/contracts';

export type DataServices = Omit<UserServices, 'butler' | 'tagger' | 'backup'>;

/** Starts like a JPEG, so the API's format check accepts it. Not a real picture. */
const image = (seed = 1) => ({
  full: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, seed, 2, 3, 255])], { type: 'image/jpeg' }),
  thumb: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, seed, 8])], { type: 'image/jpeg' }),
});
const measured: Color[] = [{ family: 'green', hex: '#3f6b4a', source: 'photo' }];
const guesses: Partial<Details> = {
  name: 'AI name', description: 'AI words', category: 'top', subcategory: 'sweatshirt', formality: 1, warmth: 5,
};

export function contractSuite(newUsers: () => Promise<[DataServices, DataServices]>) {
  let a: DataServices;
  let b: DataServices;
  beforeEach(async () => {
    [a, b] = await newUsers();
  });

  async function seed() {
    await a.closet.createMany([
      { details: { category: 'top', name: 'Shirt' }, image: image(1) },
      { details: { category: 'footwear', name: 'Shoes' }, image: image(2) },
    ]);
    const list = await a.closet.list();
    return { shirt: list.find((g) => g.name === 'Shirt')!, shoes: list.find((g) => g.name === 'Shoes')! };
  }

  const upload = () => a.drafts.create(image(), { colors: measured, analyze: true });
  const draftOf = async (id: string) => (await a.drafts.list()).find((d) => d.id === id)!;
  const finish = (draft: Draft, details = guesses, colors: Color[] | null = null, hint = '') =>
    a.drafts.finishAnalysis(draft.id, draft.analysis.requestId, { details, colors, hint });
  const type = async <K extends keyof Details>(draft: Draft, key: K, value: Details[K]) =>
    a.drafts.update([draft.id], editField(await draftOf(draft.id), key, value));

  describe('closet', () => {
    it('lists a batch newest first, in the order given, with type defaults filled in', async () => {
      await a.closet.createMany([
        { details: { category: 'top', name: 'First' }, image: image(1) },
        { details: { category: 'top', subcategory: 'hoodie' }, image: image(2) },
      ]);
      const list = await a.closet.list();
      expect(list.map((g) => g.name)).toEqual(['First', 'Hoodie']);
      expect(list[1]).toMatchObject({ formality: 1, warmth: 4, status: 'available', pinned: false, preference: { level: 'normal' } });
    });

    it('applies patches to the latest record and merges field sources key by key', async () => {
      const { shirt } = await seed();
      await a.closet.update([shirt.id], { brand: 'Acme', fieldSource: { brand: 'user' } });
      await a.closet.update([shirt.id], { size: 'M', fieldSource: { size: 'ai' } });
      expect((await a.closet.list()).find((g) => g.id === shirt.id)).toMatchObject({
        name: 'Shirt', brand: 'Acme', size: 'M', fieldSource: { brand: 'user', size: 'ai' },
      });
    });

    it('rejects a patch that breaks a rule, and changes nothing', async () => {
      const { shirt } = await seed();
      await expect(a.closet.update([shirt.id], { warmth: 9 })).rejects.toThrow();
      expect((await a.closet.list()).find((g) => g.id === shirt.id)?.warmth).toBe(3);
    });

    it('stores photos byte for byte and forgets them on removal', async () => {
      const { shirt } = await seed();
      const full = await a.images.get(shirt.imageId, 'full');
      expect(new Uint8Array(await full!.arrayBuffer())).toEqual(new Uint8Array(await image(1).full.arrayBuffer()));
      expect((await a.images.get(shirt.imageId, 'thumb'))?.size).toBe(image(1).thumb.size);
      await a.closet.remove([shirt.id]);
      expect((await a.closet.list()).map((g) => g.name)).toEqual(['Shoes']);
      expect(await a.images.get(shirt.imageId, 'full')).toBeNull();
    });

    it('removes samples and the history made only of samples, and leaves real clothes', async () => {
      const { shirt } = await seed();
      await a.closet.createMany([{ details: { category: 'top', subcategory: 'hoodie' }, image: image(), isSample: true }]);
      const sample = (await a.closet.list()).find((g) => g.isSample)!;
      await a.looks.save({ garmentIds: [sample.id], name: 'Only samples' });
      await a.looks.save({ garmentIds: [sample.id, shirt.id], name: 'Mixed' });
      await a.closet.removeSamples();
      expect(await a.closet.list()).toHaveLength(2);
      expect((await a.looks.list()).map((l) => l.name)).toEqual(['Mixed']);
    });
  });

  describe('user isolation', () => {
    it('hides and protects one user from another', async () => {
      const { shirt } = await seed();
      expect(await b.closet.list()).toEqual([]);
      expect(await b.images.get(shirt.imageId, 'full')).toBeNull();
      await b.closet.update([shirt.id], { name: 'Hijacked' });
      await b.closet.remove([shirt.id]);
      expect((await a.closet.list()).find((g) => g.id === shirt.id)?.name).toBe('Shirt');
      expect(await a.images.get(shirt.imageId, 'full')).not.toBeNull();
    });

    it('protects drafts, looks, feedback and history', async () => {
      const { shirt } = await seed();
      const draft = await a.drafts.create(image());
      const look = await a.looks.save({ garmentIds: [shirt.id], name: 'Look' });
      const event = await a.wears.record({ garmentIds: [shirt.id], wornAt: new Date().toISOString(), context: null });
      const note = await a.feedback.add({
        garmentIds: [shirt.id], verdict: 'rejected', reason: '',
        context: { occasion: 'work', note: '', localDateTime: '2026-06-10T09:00', weather: null },
      });
      await b.drafts.discard(draft.id);
      await b.drafts.commit(draft.id);
      await b.looks.remove(look.id);
      await b.wears.undo(event.id);
      await b.wears.sendToLaundry(event.id);
      await b.feedback.remove(note.id);
      await expect(b.wears.record({ garmentIds: [shirt.id], wornAt: new Date().toISOString(), context: null })).rejects.toThrow();
      expect(await a.drafts.list()).toHaveLength(1);
      expect(await a.looks.list()).toHaveLength(1);
      expect(await a.wears.list()).toHaveLength(1);
      expect(await a.feedback.list()).toHaveLength(1);
      expect((await a.closet.list()).find((g) => g.id === shirt.id)?.status).toBe('available');
      expect(await b.drafts.list()).toEqual([]);
    });
  });

  describe('profile', () => {
    it('starts blank, and skipping onboarding is not an edit', async () => {
      expect(await a.profile.get()).toMatchObject({ onboarded: false, updatedAt: '', style: '' });
      expect((await a.profile.update({ onboarded: true })).updatedAt).toBe('');
      const edited = await a.profile.update({ style: 'Relaxed' });
      expect(edited.updatedAt).not.toBe('');
      expect(await a.profile.get()).toMatchObject({ onboarded: true, style: 'Relaxed' });
      expect((await b.profile.get()).style).toBe('');
    });
  });

  describe('drafts', () => {
    it('needs a category, and committing twice makes one garment with the same id', async () => {
      const draft = await a.drafts.create(image());
      await expect(a.drafts.commit(draft.id)).rejects.toThrow('category');
      await a.drafts.update([draft.id], { category: 'bottom', preference: preferenceOf('favorite') });
      await a.drafts.commit(draft.id);
      await a.drafts.commit(draft.id);
      const list = await a.closet.list();
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: draft.id, imageId: draft.imageId, name: 'Bottom', preference: { weight: 1 } });
      expect(await a.drafts.list()).toEqual([]);
    });

    it('discards a draft and its photo', async () => {
      const draft = await a.drafts.create(image());
      await a.drafts.discard(draft.id);
      expect(await a.drafts.list()).toEqual([]);
      expect(await a.images.get(draft.imageId, 'full')).toBeNull();
    });

    it('marks measured colors as from the photo', async () => {
      const draft = await upload();
      expect(draft).toMatchObject({ colors: measured, fieldSource: { colors: 'photo' }, analysis: { status: 'pending' } });
      expect(await draftOf(draft.id)).toEqual(draft);
    });
  });

  describe('typing while the AI works', () => {
    it('keeps words typed before the answer', async () => {
      const draft = await upload();
      await type(draft, 'name', 'MY OWN WORDS');
      await finish(draft);
      expect(await draftOf(draft.id)).toMatchObject({
        name: 'MY OWN WORDS', category: 'top', fieldSource: { name: 'user', category: 'ai' },
      });
    });

    it('keeps the AI’s other fields when a stale edit saves after the answer', async () => {
      const draft = await upload();
      const stale = editField(draft, 'name', 'MY OWN WORDS');
      await finish(draft);
      await a.drafts.update([draft.id], stale);
      expect(await draftOf(draft.id)).toMatchObject({
        name: 'MY OWN WORDS', subcategory: 'sweatshirt', warmth: 5,
        fieldSource: { name: 'user', warmth: 'ai', colors: 'photo' },
      });
    });

    it('never replaces the user’s description or color', async () => {
      const draft = await upload();
      await type(draft, 'description', 'my old college one');
      await type(draft, 'colors', [{ family: 'olive', hex: '#556b2f', source: 'eyedropper' }]);
      await finish(draft, guesses, measured);
      expect(await draftOf(draft.id)).toMatchObject({ description: 'my old college one', colors: [{ hex: '#556b2f' }] });
    });

    it('keeps a confirmed type inside its category', async () => {
      const draft = await upload();
      await finish(draft);
      await type(draft, 'subcategory', 'hoodie');
      await a.drafts.requestAnalysis(draft.id);
      await finish(await draftOf(draft.id), { category: 'bottom', subcategory: 'jeans' });
      expect(await draftOf(draft.id)).toMatchObject({ category: 'top', subcategory: 'hoodie' });
    });

    it('keeps the AI’s ratings when the type is corrected', async () => {
      const draft = await upload();
      await finish(draft);
      await type(draft, 'subcategory', 'hoodie');
      expect(await draftOf(draft.id)).toMatchObject({ subcategory: 'hoodie', warmth: 5, formality: 1 });
    });
  });

  describe('apply to the rest', () => {
    it('copies the user’s choices into blanks and counts what changed', async () => {
      const source = await a.drafts.create(image(1));
      const target = await a.drafts.create(image(2));
      await type(source, 'category', 'outerwear');
      expect(await a.drafts.copyToOthers(await draftOf(source.id), ['category'], false)).toBe(1);
      expect(await draftOf(target.id)).toMatchObject({ category: 'outerwear', fieldSource: { category: 'user' } });
    });

    it('checks the latest records, not what was on screen', async () => {
      const first = await a.drafts.create(image());
      const second = await upload();
      await type(first, 'category', 'bottom');
      await finish(second);
      expect(await a.drafts.copyToOthers(await draftOf(first.id), ['category'], false)).toBe(0);
      expect((await draftOf(second.id)).category).toBe('top');
    });
  });

  describe('the analysis lifecycle', () => {
    it('ignores an answer to a superseded request', async () => {
      const first = await upload();
      await a.drafts.requestAnalysis(first.id);
      await finish(first);
      expect(await draftOf(first.id)).toMatchObject({ name: '', analysis: { status: 'pending' } });
    });

    it('records failure and allows a retry', async () => {
      const draft = await upload();
      await a.drafts.finishAnalysis(draft.id, draft.analysis.requestId, null);
      expect((await draftOf(draft.id)).analysis.status).toBe('failed');
      await a.drafts.requestAnalysis(draft.id);
      expect((await draftOf(draft.id)).analysis.status).toBe('pending');
    });

    it('records the hint the finished answer was given', async () => {
      const draft = await upload();
      await finish(draft, guesses, null, 'green sweatshirt');
      expect((await draftOf(draft.id)).analysis).toMatchObject({ status: 'done', hint: 'green sweatshirt' });
    });

    it('ignores an answer after save', async () => {
      const draft = await upload();
      await type(draft, 'category', 'top');
      await a.drafts.commit(draft.id);
      await finish(draft);
      expect((await a.closet.list())[0]).toMatchObject({ name: 'Green top', subcategory: null });
    });

    it('lands an edit that arrives just after save', async () => {
      const draft = await upload();
      await type(draft, 'category', 'top');
      await a.drafts.commit(draft.id);
      await a.drafts.update([draft.id], editField(draft, 'name', 'Typed then saved all'));
      expect((await a.closet.list())[0]!.name).toBe('Typed then saved all');
    });

    it('is scoped to the user', async () => {
      const draft = await upload();
      await b.drafts.finishAnalysis(draft.id, draft.analysis.requestId, { details: guesses, colors: null, hint: '' });
      await b.drafts.requestAnalysis(draft.id);
      await b.drafts.update([draft.id], { name: 'Hijacked' });
      expect(await draftOf(draft.id)).toEqual(draft);
    });
  });

  describe('wear and undo', () => {
    it('clears pins, launders clothes but not shoes, and undoes both', async () => {
      const { shirt, shoes } = await seed();
      await a.closet.update([shirt.id], { pinned: true });
      const event = await a.wears.record({ garmentIds: [shirt.id, shoes.id], wornAt: new Date().toISOString(), context: null });
      expect(event).toMatchObject({ garmentIds: [shirt.id, shoes.id], clearedPinIds: [shirt.id], launderedIds: [] });
      await a.wears.sendToLaundry(event.id);

      const find = async (id: string) => (await a.closet.list()).find((g) => g.id === id);
      expect(await find(shirt.id)).toMatchObject({ pinned: false, status: 'laundry' });
      expect(await find(shoes.id)).toMatchObject({ status: 'available' });
      expect((await a.wears.list())[0]!.launderedIds).toEqual([shirt.id]);

      await a.wears.undo(event.id);
      expect(await find(shirt.id)).toMatchObject({ pinned: true, status: 'available' });
      expect(await a.wears.list()).toEqual([]);
    });

    it('launders only the chosen pieces', async () => {
      await a.closet.createMany([
        { details: { category: 'top' }, image: image() },
        { details: { category: 'bottom' }, image: image() },
      ]);
      const ids = (await a.closet.list()).map((g) => g.id);
      const event = await a.wears.record({ garmentIds: ids, wornAt: new Date().toISOString(), context: null });
      await a.wears.sendToLaundry(event.id, [ids[0]!]);

      const status = new Map((await a.closet.list()).map((g) => [g.id, g.status]));
      expect(ids.map((id) => status.get(id))).toEqual(['laundry', 'available']);
      expect((await a.wears.list())[0]!.launderedIds).toEqual([ids[0]]);
    });

    it('undoing an old wear leaves clothes a newer wear sent to the wash', async () => {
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

    it('lists history newest first, and keeps planned wears', async () => {
      const { shirt } = await seed();
      await a.wears.record({ garmentIds: [shirt.id], wornAt: '2026-01-01T09:00:00.000Z', context: null });
      await a.wears.record({ garmentIds: [shirt.id], wornAt: '2099-01-01T09:00:00.000Z', context: null });
      expect((await a.wears.list()).map((w) => w.wornAt)).toEqual(['2099-01-01T09:00:00.000Z', '2026-01-01T09:00:00.000Z']);
    });

    it('refuses a wear of clothes that are gone', async () => {
      await expect(a.wears.record({ garmentIds: ['missing'], wornAt: new Date().toISOString(), context: null }))
        .rejects.toThrow('no longer in your closet');
    });
  });

  describe('trips', () => {
    const input = (garmentIds: string[]) => ({
      name: 'Lisbon', destination: null, note: '', maxShoes: 2, maxOuterwear: 1, includeLaundry: false,
      days: [{ date: '2026-06-10', formality: 3, weather: null, garmentIds, note: '' }], packedIds: [], missing: [],
    });

    it('saves, replaces, lists and removes', async () => {
      const { shirt, shoes } = await seed();
      const trip = await a.trips.save(input([shirt.id, shoes.id]));
      expect(await a.trips.list()).toEqual([trip]);

      const changed = await a.trips.save({ ...input([shirt.id]), id: trip.id, packedIds: [shirt.id] });
      expect(changed).toMatchObject({ id: trip.id, createdAt: trip.createdAt, packedIds: [shirt.id] });
      expect(await a.trips.list()).toEqual([changed]);

      await a.trips.remove(trip.id);
      expect(await a.trips.list()).toEqual([]);
    });

    it('keeps one user’s trips from another', async () => {
      const trip = await a.trips.save(input([]));
      expect(await b.trips.list()).toEqual([]);
      await expect(b.trips.save({ ...input([]), id: trip.id, name: 'Hijacked' })).rejects.toThrow('no longer exists');
      await b.trips.remove(trip.id);
      expect(await a.trips.list()).toEqual([trip]);
    });
  });

  describe('looks and feedback', () => {
    it('saves, lists and removes', async () => {
      const { shirt, shoes } = await seed();
      const look = await a.looks.save({ garmentIds: [shirt.id, shoes.id], name: 'Weekend' });
      expect(await a.looks.list()).toEqual([look]);
      await a.looks.remove(look.id);
      expect(await a.looks.list()).toEqual([]);

      const context = { occasion: 'work' as const, note: 'Client lunch', localDateTime: '2026-06-10T09:00', weather: null };
      const note = await a.feedback.add({ garmentIds: [shirt.id, shoes.id], verdict: 'rejected', reason: 'Too casual', context });
      expect(await a.feedback.list()).toEqual([note]);
      await a.feedback.remove(note.id);
      expect(await a.feedback.list()).toEqual([]);
    });
  });
}
