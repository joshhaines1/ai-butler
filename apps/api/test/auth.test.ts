import { images } from '../src/db/schema';
import { withUser } from '../src/db/client';
import { SignJWT, generateKeyPair } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUser, stack, testApp } from './stack';

const { app, db, close } = testApp();
afterAll(close);

const get = (path: string, token?: string) =>
  app.request(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe('health', () => {
  it('reports the database is reachable', async () => {
    const response = await get('/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("answers unknown paths with 404 when signed in, and doesn't reveal them otherwise", async () => {
    const { token } = await newUser();
    const response = await get('/nope', token);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
    expect((await get('/nope')).status).toBe(401);
  });
});

describe('auth', () => {
  let user: { id: string; token: string };
  beforeAll(async () => {
    user = await newUser();
  });

  it('takes the user from a valid token, and the database agrees', async () => {
    const response = await get('/me', user.token);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId: user.id });
  });

  it.each([
    ['no token', undefined],
    ['a malformed token', 'not-a-jwt'],
    ['the anon key, which has no user', stack.ANON_KEY],
  ])('rejects %s', async (_, token) => {
    const response = await get('/me', token);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: 'unauthorized', message: expect.any(String) } });
  });

  it('rejects a well-formed token signed by someone else', async () => {
    const { privateKey } = await generateKeyPair('ES256');
    const forged = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256' })
      .setSubject(user.id)
      .setIssuer(new URL('/auth/v1', stack.API_URL).toString())
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(privateKey);
    expect((await get('/me', forged)).status).toBe(401);
  });

  it('rejects a token whose signature was tampered with', async () => {
    const [header, payload, signature] = user.token.split('.');
    const tampered = `${header}.${payload}.${signature!.slice(0, -4)}AAAA`;
    expect((await get('/me', tampered)).status).toBe(401);
  });
});

describe('row-level security inside withUser', () => {
  it("keeps one user's rows invisible and unwritable to another", async () => {
    const [alice, bob] = await Promise.all([newUser(), newUser()]);

    await withUser(db, alice.id, (tx) => tx.insert(images).values({ userId: alice.id, id: 'img-1' }));

    const aliceSees = await withUser(db, alice.id, (tx) => tx.select().from(images));
    const bobSees = await withUser(db, bob.id, (tx) => tx.select().from(images));
    expect(aliceSees.map((row) => row.id)).toEqual(['img-1']);
    expect(bobSees).toEqual([]);

    // Writing a row that claims to be Alice's fails when acting as Bob.
    await expect(withUser(db, bob.id, (tx) => tx.insert(images).values({ userId: alice.id, id: 'img-2' })))
      .rejects.toThrow();
  });
});
