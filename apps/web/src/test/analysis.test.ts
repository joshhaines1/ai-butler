import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { readTagResult } from '@butler/domain/analysis';
import { copyPatch } from '@butler/domain/batch';
import { applyEdit, combineEdits, editField, emptyDetails, newDraft, type Editable } from '@butler/domain/garments';
import type { Color, Details, Draft } from '@butler/domain/schemas';
import { SUBCATEGORIES } from '@butler/domain/vocab';
import { ButlerDB } from '@/services/local/db';
import { createRepository } from '@/services/local/repository';

const image = () => ({
  full: new Blob(['full'], { type: 'image/jpeg' }),
  thumb: new Blob(['thumb'], { type: 'image/jpeg' }),
});
const measured: Color[] = [{ family: 'green', hex: '#3f6b4a', source: 'photo' }];
const guesses: Partial<Details> = {
  name: 'AI name', description: 'AI words', category: 'top', subcategory: 'sweatshirt', formality: 1, warmth: 5,
};

let db: ButlerDB;
let api: ReturnType<typeof createRepository>;
let count = 0;
beforeEach(() => {
  db = new ButlerDB(`analysis-${++count}`);
  api = createRepository(db, 'a');
});

const upload = () => api.drafts.create(image(), { colors: measured, analyze: true });
const get = async (id: string) => (await api.drafts.list()).find((d) => d.id === id)!;
const finish = (draft: Draft, details = guesses, colors: Color[] | null = null, hint = '') =>
  api.drafts.finishAnalysis(draft.id, draft.analysis.requestId, { details, colors, hint });
const type = async <K extends keyof Details>(draft: Draft, key: K, value: Details[K]) =>
  api.drafts.update([draft.id], editField(await get(draft.id), key, value));

describe('1. typing while the AI works', () => {
  it('keeps words typed before the answer', async () => {
    const draft = await upload();
    await type(draft, 'name', 'MY OWN WORDS');
    await finish(draft);
    expect(await get(draft.id)).toMatchObject({
      name: 'MY OWN WORDS', category: 'top', fieldSource: { name: 'user', category: 'ai' },
    });
  });
  it('keeps the AI’s other fields when a stale edit saves after the answer', async () => {
    const draft = await upload();
    const stale = editField(draft, 'name', 'MY OWN WORDS');
    await finish(draft);
    await api.drafts.update([draft.id], stale);
    expect(await get(draft.id)).toMatchObject({
      name: 'MY OWN WORDS', subcategory: 'sweatshirt', warmth: 5,
      fieldSource: { name: 'user', warmth: 'ai', colors: 'photo' },
    });
  });
  it('never replaces the user’s description or color', async () => {
    const draft = await upload();
    await type(draft, 'description', 'my old college one');
    await type(draft, 'colors', [{ family: 'olive', hex: '#556b2f', source: 'eyedropper' }]);
    await finish(draft, guesses, measured);
    expect(await get(draft.id)).toMatchObject({ description: 'my old college one', colors: [{ hex: '#556b2f' }] });
  });
  it('keeps a confirmed type inside its category', async () => {
    const draft = await upload();
    await finish(draft);
    await type(draft, 'subcategory', 'hoodie');
    await api.drafts.requestAnalysis(draft.id);
    await finish(await get(draft.id), { category: 'bottom', subcategory: 'jeans' });
    expect(await get(draft.id)).toMatchObject({ category: 'top', subcategory: 'hoodie' });
  });
});

describe('2. apply to the rest', () => {
  const source: Draft = {
    ...newDraft('a', 'u', 'i'), category: 'top', subcategory: 'sweater', fieldSource: { category: 'user', subcategory: 'user' },
  };
  const jeans: Draft = {
    ...newDraft('b', 'u', 'j'), category: 'bottom', subcategory: 'jeans', fieldSource: { category: 'ai', subcategory: 'ai' },
  };
  it('leaves a correct guess alone', () => expect(copyPatch(source, jeans, ['category', 'subcategory'])).toEqual({}));
  it('leaves a guess still being made alone', () => {
    const pending: Draft = { ...newDraft('c', 'u', 'k'), analysis: { status: 'pending', requestId: 'r', hint: '' } };
    expect(copyPatch(source, pending, ['category'])).toEqual({});
  });
  it('never spreads one photo’s guess to the others', () => {
    expect(copyPatch(jeans, newDraft('c', 'u', 'k'), ['category', 'subcategory'])).toEqual({});
  });
  it('replaces guesses only when asked, and never the user’s edits', () => {
    expect(copyPatch(source, jeans, ['category'], true)).toMatchObject({ category: 'top' });
    const own: Draft = { ...jeans, fieldSource: { category: 'user' } };
    expect(copyPatch(source, own, ['category'], true)).toEqual({});
  });
  it('checks the latest records, not what was on screen', async () => {
    const a = await api.drafts.create(image());
    const b = await upload();
    await type(a, 'category', 'bottom');
    await finish(b);
    expect(await api.drafts.copyToOthers(await get(a.id), ['category'], false)).toBe(0);
    expect((await get(b.id)).category).toBe('top');
  });
});

describe('3. correcting the type', () => {
  it('keeps the AI’s ratings', async () => {
    const draft = await upload();
    await finish(draft);
    await type(draft, 'subcategory', 'hoodie');
    expect(await get(draft.id)).toMatchObject({ subcategory: 'hoodie', warmth: 5, formality: 1 });
  });
  it('still fills ratings nobody gave', async () => {
    const draft = await upload();
    await finish(draft, { category: 'top', subcategory: 'sweatshirt' });
    expect(await get(draft.id)).toMatchObject({ warmth: 3, formality: 1 });
  });
  it('drops a pending type when the category changes before saving', () => {
    const top: Editable = { ...emptyDetails(), category: 'top', fieldSource: {} };
    const edit = combineEdits(editField(top, 'subcategory', 'polo'), editField(top, 'category', 'bottom'));
    expect(applyEdit(top, edit)).toMatchObject({ category: 'bottom', subcategory: null });
  });
});

describe('5. the request lifecycle', () => {
  it('is saved as waiting, so a reload can resume', async () => {
    const draft = await upload();
    expect((await createRepository(db, 'a').drafts.list())[0]!.analysis).toEqual(draft.analysis);
    expect(draft.analysis.status).toBe('pending');
  });
  it('ignores an answer to a superseded request', async () => {
    const first = await upload();
    await api.drafts.requestAnalysis(first.id);
    await finish(first);
    expect(await get(first.id)).toMatchObject({ name: '', analysis: { status: 'pending' } });
  });
  it('records failure and allows a retry', async () => {
    const draft = await upload();
    await api.drafts.finishAnalysis(draft.id, draft.analysis.requestId, null);
    expect((await get(draft.id)).analysis.status).toBe('failed');
    await api.drafts.requestAnalysis(draft.id);
    expect((await get(draft.id)).analysis.status).toBe('pending');
  });
  it('ignores an answer after save', async () => {
    const draft = await upload();
    await type(draft, 'category', 'top');
    await api.drafts.commit(draft.id);
    await finish(draft);
    expect((await api.closet.list())[0]).toMatchObject({ name: 'Green top', subcategory: null });
  });
  it('lands an edit that arrives just after save', async () => {
    const draft = await upload();
    await type(draft, 'category', 'top');
    await api.drafts.commit(draft.id);
    await api.drafts.update([draft.id], editField(draft, 'name', 'Typed then saved all'));
    expect((await api.closet.list())[0]!.name).toBe('Typed then saved all');
  });
  it('is scoped to the user', async () => {
    const draft = await upload();
    const other = createRepository(db, 'b');
    await other.drafts.finishAnalysis(draft.id, draft.analysis.requestId, { details: guesses, colors: null, hint: '' });
    await other.drafts.requestAnalysis(draft.id);
    expect(await get(draft.id)).toEqual(draft);
  });
});

describe('untrusted answers', () => {
  it('keeps good fields and drops bad ones', () => {
    expect(readTagResult({
      details: {
        category: 'top', subcategory: 'spacesuit', warmth: 9, name: 'Crew', colors: [{ family: 'red', hex: '#ff0000' }],
        preference: { level: 'favorite', weight: 1 }, pinned: true, status: 'laundry', userId: 'victim',
      },
    })).toEqual({ details: { category: 'top', name: 'Crew' }, box: null });
  });
  it('ignores a bad box', () => {
    expect(readTagResult({ details: {}, garmentBox: { x: 0.9, y: 0, width: 0.8, height: 1 } }).box).toBeNull();
  });
  it.each([null, 'a sweatshirt', [], { details: 'nope' }, {}])('refuses %o', (raw) => expect(() => readTagResult(raw)).toThrow());
});

it('7. knows what a sweatshirt is', () => {
  expect(SUBCATEGORIES.top.sweatshirt).toEqual([1, 3]);
});

describe('closets saved before this change', () => {
  it('loads, edits, exports and re-imports', async () => {
    const at = '2026-12-16T18:00:00.000Z';
    const color = [{ family: 'green', hex: '#3d7a4e' }];
    const common = { ...emptyDetails(), userId: 'a', createdAt: at, colors: color, preference: { level: 'normal', weight: 0.5 }, pinned: false };
    await db.table('images').bulkAdd(['i1', 'i2'].map((id) => ({
      id, userId: 'a', type: 'image/jpeg', thumbType: 'image/jpeg', full: new ArrayBuffer(3), thumb: new ArrayBuffer(3),
    })));
    await db.table('garments').add({
      ...common, id: 'g', imageId: 'i1', category: 'top', updatedAt: at, status: 'available', isSample: false, fieldSource: { colors: 'user' },
    });
    await db.table('drafts').add({ ...common, id: 'd', imageId: 'i2', fieldSource: {} });

    expect((await api.closet.list())[0]!.colors[0]).toEqual({ ...color[0], source: 'swatch' });
    expect((await api.drafts.list())[0]!.analysis.status).toBe('idle');

    const file = await api.backup.export();
    const other = createRepository(new ButlerDB(`analysis-other-${count}`), 'z');
    expect((await other.backup.import(file)).imported).toBe(1);
    expect((await other.drafts.list())[0]!.colors[0]!.source).toBe('swatch');

    await api.closet.update(['g'], { name: 'Edited', fieldSource: { name: 'user' } });
    expect((await api.closet.list())[0]!.fieldSource).toEqual({ colors: 'user', name: 'user' });
    await api.drafts.update(['d'], { category: 'top', fieldSource: { category: 'user' } });
    await api.drafts.commit('d');
    expect(await api.closet.list()).toHaveLength(2);
    // Version 2 only added the trips table. Old records are still read as they are, not rewritten.
    expect(db.verno).toBe(2);
  });
});
