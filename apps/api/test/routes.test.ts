import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUser, testApp } from './stack';

const { app, close } = testApp();
afterAll(close);

const jpeg = (size = 8) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(size).fill(7)])], { type: 'image/jpeg' });

let alice: { id: string; token: string };
let bob: { id: string; token: string };
beforeAll(async () => {
  [alice, bob] = await Promise.all([newUser(), newUser()]);
});

const call = (user: { token: string }, path: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { Authorization: `Bearer ${user.token}`, ...init.headers } });
const json = (user: { token: string }, path: string, method: string, body: unknown) =>
  call(user, path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

function draftForm(full: Blob = jpeg(), thumb: Blob = jpeg(), options = '{}') {
  const form = new FormData();
  form.set('options', options);
  form.set('full', full, 'full.jpg');
  form.set('thumb', thumb, 'thumb.jpg');
  return form;
}

async function errorOf(response: Response) {
  return { status: response.status, body: (await response.json()) as { error: { code: string } } };
}

describe('uploads', () => {
  it('rejects a photo that is not a JPEG, whatever it claims to be', async () => {
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/jpeg' });
    const { status, body } = await errorOf(await call(alice, '/drafts', { method: 'POST', body: draftForm(svg) }));
    expect(status).toBe(415);
    expect(body.error.code).toBe('invalid_photo');
  });

  it('rejects a missing photo and malformed options', async () => {
    const form = draftForm();
    form.delete('thumb');
    expect((await call(alice, '/drafts', { method: 'POST', body: form })).status).toBe(400);
    expect((await call(alice, '/drafts', { method: 'POST', body: draftForm(jpeg(), jpeg(), '{not json') })).status).toBe(400);
  });

  it('rejects a garment batch whose photos do not line up with its items', async () => {
    const form = new FormData();
    form.set('items', JSON.stringify([{ details: { category: 'top' } }, { details: { category: 'top' } }]));
    form.append('full', jpeg(), 'full.jpg');
    form.append('thumb', jpeg(), 'thumb.jpg');
    expect((await call(alice, '/garments', { method: 'POST', body: form })).status).toBe(400);
  });

  it('rejects a photo over the size limit', async () => {
    const big = jpeg(2 * 1024 * 1024 + 1);
    expect((await call(alice, '/drafts', { method: 'POST', body: draftForm(jpeg(), big) })).status).toBe(413);
  });
});

describe('patches', () => {
  it('ignores IDs, owners and timestamps in a patch', async () => {
    const draft = (await (await call(alice, '/drafts', { method: 'POST', body: draftForm() })).json()) as { id: string; imageId: string; createdAt: string };
    const response = await json(alice, '/drafts', 'PATCH', {
      ids: [draft.id],
      patch: { name: 'Mine', userId: bob.id, id: 'other', imageId: 'stolen', createdAt: '2000-01-01T00:00:00.000Z' },
    });
    expect(response.status).toBe(204);
    const [saved] = (await (await call(alice, '/drafts')).json()) as { id: string; userId: string; imageId: string; createdAt: string; name: string }[];
    expect(saved).toMatchObject({ id: draft.id, userId: alice.id, imageId: draft.imageId, createdAt: draft.createdAt, name: 'Mine' });
  });

  it('answers a malformed body in the error format', async () => {
    const response = await call(alice, '/garments', { method: 'PATCH', body: '{', headers: { 'Content-Type': 'application/json' } });
    expect(await errorOf(response)).toEqual({ status: 400, body: { error: { code: 'invalid', message: expect.any(String) } } });
    expect((await json(alice, '/garments', 'PATCH', { ids: ['x'], patch: { status: 'lost' } })).status).toBe(400);
  });
});

describe('photos', () => {
  it("serves the owner's photo as a cacheable JPEG and hides it from everyone else", async () => {
    const draft = (await (await call(alice, '/drafts', { method: 'POST', body: draftForm(jpeg(20)) })).json()) as { imageId: string };
    const own = await call(alice, `/images/${draft.imageId}/full`);
    expect(own.status).toBe(200);
    expect(own.headers.get('Content-Type')).toBe('image/jpeg');
    expect(own.headers.get('Cache-Control')).toContain('private');
    expect((await own.arrayBuffer()).byteLength).toBe(24);

    expect((await call(bob, `/images/${draft.imageId}/full`)).status).toBe(404);
    expect((await call(alice, `/images/${draft.imageId}/huge`)).status).toBe(404);
  });
});
