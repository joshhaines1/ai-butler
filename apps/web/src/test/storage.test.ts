import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { preferenceOf } from '@butler/domain/preference';
import { createLocalAuth } from '@/services/local/auth';
import { ButlerDB } from '@/services/local/db';
import { createRepository } from '@/services/local/repository';
import { friendlyError } from '@/lib/errors';

const image = () => ({
  full: new Blob([new Uint8Array([1, 2, 3, 255])], { type: 'image/jpeg' }),
  thumb: new Blob([new Uint8Array([9, 8])], { type: 'image/jpeg' }),
});

let db: ButlerDB;
let a: ReturnType<typeof createRepository>;
let b: ReturnType<typeof createRepository>;
let count = 0;

beforeEach(() => {
  db = new ButlerDB(`test-${++count}`);
  a = createRepository(db, 'a');
  b = createRepository(db, 'b');
});

async function seed() {
  await a.closet.createMany([
    { details: { category: 'top', name: 'Shirt' }, image: image() },
    { details: { category: 'footwear', name: 'Shoes' }, image: image() },
  ]);
  const list = await a.closet.list();
  return { shirt: list.find((g) => g.name === 'Shirt')!, shoes: list.find((g) => g.name === 'Shoes')! };
}

describe('user isolation', () => {
  it('hides and protects one user from another', async () => {
    const { shirt } = await seed();
    expect(await b.closet.list()).toEqual([]);
    expect(await b.images.get(shirt.imageId, 'full')).toBeNull();
    await b.closet.update([shirt.id], { name: 'Hijacked' });
    await b.closet.remove([shirt.id]);
    expect((await a.closet.list()).find((g) => g.id === shirt.id)?.name).toBe('Shirt');
  });

  it('protects drafts, looks and history', async () => {
    const { shirt } = await seed();
    const draft = await a.drafts.create(image());
    const look = await a.looks.save({ garmentIds: [shirt.id], name: 'Look' });
    const event = await a.wears.record({ garmentIds: [shirt.id], wornAt: new Date().toISOString(), context: null });
    await b.drafts.discard(draft.id);
    await b.looks.remove(look.id);
    await b.wears.undo(event.id);
    expect(await a.drafts.list()).toHaveLength(1);
    expect(await a.looks.list()).toHaveLength(1);
    expect(await a.wears.list()).toHaveLength(1);
  });
});

describe('drafts', () => {
  it('needs a category, and committing twice makes one garment', async () => {
    const draft = await a.drafts.create(image());
    await expect(a.drafts.commit(draft.id)).rejects.toThrow('category');
    await a.drafts.update([draft.id], { category: 'bottom', preference: preferenceOf('favorite') });
    await a.drafts.commit(draft.id);
    await a.drafts.commit(draft.id);
    const list = await a.closet.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Bottom', preference: { weight: 1 } });
    expect(await a.drafts.list()).toEqual([]);
  });
});

describe('wear and undo', () => {
  it('clears pins, launders clothes but not shoes, and undoes both', async () => {
    const { shirt, shoes } = await seed();
    await a.closet.update([shirt.id], { pinned: true });
    const event = await a.wears.record({ garmentIds: [shirt.id, shoes.id], wornAt: new Date().toISOString(), context: null });
    await a.wears.sendToLaundry(event.id);

    const find = async (id: string) => (await a.closet.list()).find((g) => g.id === id);
    expect(await find(shirt.id)).toMatchObject({ pinned: false, status: 'laundry' });
    expect(await find(shoes.id)).toMatchObject({ status: 'available' });

    await a.wears.undo(event.id);
    expect(await find(shirt.id)).toMatchObject({ pinned: true, status: 'available' });
    expect(await a.wears.list()).toEqual([]);
  });
});

describe('samples', () => {
  it('removes samples and leaves real clothes', async () => {
    await seed();
    await a.closet.createMany([{ details: { category: 'top', subcategory: 'hoodie' }, image: image(), isSample: true }]);
    expect((await a.closet.list()).find((g) => g.isSample)).toMatchObject({ formality: 1, warmth: 4 });
    await a.closet.removeSamples();
    expect(await a.closet.list()).toHaveLength(2);
  });
});

describe('export and import', () => {
  it('round-trips every record and byte', async () => {
    const { shirt } = await seed();
    await a.profile.update({ name: 'Sam', style: 'Plain' });
    await a.drafts.create(image());
    await a.looks.save({ garmentIds: [shirt.id], name: 'Look' });
    await a.wears.record({ garmentIds: [shirt.id], wornAt: new Date().toISOString(), context: null });
    const file = await a.backup.export();

    const other = createRepository(new ButlerDB(`other-${count}`), 'z');
    expect(await other.backup.import(file)).toEqual({ imported: 2, skipped: 0 });
    expect((await other.profile.get()).style).toBe('Plain');
    expect(await other.drafts.list()).toHaveLength(1);
    expect(await other.looks.list()).toHaveLength(1);
    expect(await other.wears.list()).toHaveLength(1);
    const bytes = new Uint8Array(await (await other.images.get(shirt.imageId, 'full'))!.arrayBuffer());
    expect([...bytes]).toEqual([1, 2, 3, 255]);
  });

  it('merges on repeat imports, and newer edits win', async () => {
    const { shirt } = await seed();
    const file = await a.backup.export();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await a.closet.update([shirt.id], { name: 'Newer' });
    expect(await a.backup.import(file)).toEqual({ imported: 0, skipped: 2 });
    expect((await a.closet.list()).map((g) => g.name)).toContain('Newer');
  });

  it('copies into another profile on the same browser without stealing', async () => {
    const { shirt } = await seed();
    await a.looks.save({ garmentIds: [shirt.id], name: 'Look' });
    const file = await a.backup.export();
    await b.backup.import(file);
    await b.backup.import(file);

    expect(await a.closet.list()).toHaveLength(2);
    const copies = await b.closet.list();
    expect(copies).toHaveLength(2);
    expect(copies.map((g) => g.id)).toContain((await b.looks.list())[0]!.garmentIds[0]);
    expect(await b.images.get(copies[0]!.imageId, 'thumb')).not.toBeNull();
  });

  it('rejects bad, truncated and SVG files without writing', async () => {
    await seed();
    const text = await (await a.backup.export()).text();
    const bad = [
      'hello',
      '',
      text.slice(0, text.length - 40),
      text.split('\n').filter((line) => !line.includes('"kind":"image"')).join('\n'),
      text.replace('"type":"image/jpeg"', '"type":"image/svg+xml"'),
    ];
    for (const content of bad) await expect(b.backup.import(new Blob([content]))).rejects.toThrow('Nothing was changed');
    expect(await b.closet.list()).toEqual([]);
  });

  it('keeps unicode intact', async () => {
    const { shirt } = await seed();
    const name = 'Café 👔 '.repeat(14);
    await a.closet.update([shirt.id], { name });
    await b.backup.import(await a.backup.export());
    expect((await b.closet.list()).map((g) => g.name)).toContain(name);
  });
});

describe('demo auth', () => {
  it('never stores the password', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    } as unknown as Storage;
    const auth = createLocalAuth(db, () => storage);

    await auth.signUp({ name: 'Sam', email: ' Sam@Example.com ', password: 'hunter2-secret' });
    expect(JSON.stringify([await db.users.toArray(), [...store]])).not.toContain('hunter2');
    await expect(auth.signUp({ name: 'S', email: 'sam@example.com', password: 'x' })).rejects.toThrow('already');
    await auth.signOut();
    expect(await auth.current()).toBeNull();
    expect((await auth.signIn({ email: 'SAM@example.com', password: 'x' })).name).toBe('Sam');
  });
});

describe('storage full', () => {
  it('explains itself', () => {
    const quota = { name: 'AbortError', inner: { name: 'QuotaExceededError' } };
    expect(friendlyError(quota)).toContain('out of storage');
  });
});
