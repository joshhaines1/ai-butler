import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OutfitAgent, VisionTagger } from '../src/ai/provider';
import { rulesAgent } from '../src/ai/rules';
import { createDatabase } from '../src/db/client';
import { consume, parseLimits } from '../src/rateLimit';
import { newUser, stack, testApp } from './stack';

type User = { id: string; token: string };
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], { type: 'image/jpeg' });
const suggestBody = JSON.stringify({
  requestId: 'r', occasion: 'everyday', note: '', localDateTime: '2026-06-10T09:00', timeZone: 'UTC', latitude: null,
  weather: null, excludeCombinations: [], lockedGarmentIds: [],
  profile: {
    userId: 'x', name: '', addressAs: '', style: '', sizes: { top: '', bottom: '', shoe: '' }, fit: null, likedColors: [],
    avoidedColors: [], temperatureTendency: 'neutral', home: null, units: 'C', onboarded: true, updatedAt: '',
  },
});

describe('parsing limits', () => {
  it('reads windows and refuses nonsense', () => {
    expect(parseLimits('10/minute, 200/day')).toEqual([{ max: 10, windowSeconds: 60 }, { max: 200, windowSeconds: 86_400 }]);
    expect(() => parseLimits('lots')).toThrow('10/minute');
    expect(() => parseLimits('5/fortnight')).toThrow();
  });
});

describe('counting', () => {
  const { db, close } = createDatabase(stack.DB_URL);
  afterAll(close);
  let user: User;
  beforeAll(async () => {
    user = await newUser();
  });

  it('allows up to the limit, then says when to come back', async () => {
    const at = new Date('2026-06-10T09:00:20Z');
    const limits = [{ max: 2, windowSeconds: 60 }];
    await consume(db, user.id, 'count-a', limits, at);
    await consume(db, user.id, 'count-a', limits, at);
    const error = await consume(db, user.id, 'count-a', limits, at).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'rate_limited', headers: { 'Retry-After': '40' } });
    // A new window starts fresh.
    await expect(consume(db, user.id, 'count-a', limits, new Date('2026-06-10T09:01:00Z'))).resolves.toBeUndefined();
  });

  it('does not spend the daily allowance on a request the minute limit refused', async () => {
    const at = new Date('2026-06-10T10:00:00Z');
    const limits = [{ max: 1, windowSeconds: 60 }, { max: 2, windowSeconds: 86_400 }];
    await consume(db, user.id, 'count-b', limits, at);
    for (let i = 0; i < 5; i++) await expect(consume(db, user.id, 'count-b', limits, at)).rejects.toMatchObject({ status: 429 });
    // One more minute, one more request: the day still has room, because refusals didn't count.
    await expect(consume(db, user.id, 'count-b', limits, new Date('2026-06-10T10:01:00Z'))).resolves.toBeUndefined();
    await expect(consume(db, user.id, 'count-b', limits, new Date('2026-06-10T10:02:00Z'))).rejects.toMatchObject({ status: 429 });
  });

  it('counts concurrent requests exactly', async () => {
    const at = new Date('2026-06-10T11:00:00Z');
    const limits = [{ max: 5, windowSeconds: 60 }];
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => consume(db, user.id, 'count-c', limits, at)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  });
});

describe('on the AI routes', () => {
  let alice: User;
  let bob: User;
  beforeAll(async () => {
    [alice, bob] = await Promise.all([newUser(), newUser()]);
  });

  const suggest = (app: ReturnType<typeof testApp>['app'], user: User) =>
    app.request('/butler/suggest', { method: 'POST', body: suggestBody, headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' } });

  it('limits suggestions per user, before the agent runs', async () => {
    const agent: OutfitAgent = { kind: 'model', suggest: vi.fn(rulesAgent.suggest) };
    const { app, close } = testApp({ agent, tagger: null }, { suggest: [{ max: 2, windowSeconds: 3600 }], tag: [], trip: [] });
    expect((await suggest(app, alice)).status).toBe(200);
    expect((await suggest(app, alice)).status).toBe(200);
    const refused = await suggest(app, alice);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await refused.json()).toEqual({ error: { code: 'rate_limited', message: expect.stringContaining('try again in') } });
    expect(agent.suggest).toHaveBeenCalledTimes(2);
    // Someone else isn't affected.
    expect((await suggest(app, bob)).status).toBe(200);
    await close();
  });

  it('limits tagging, but not when no tagger is connected', async () => {
    const tagger: VisionTagger = { tag: vi.fn(async () => ({ details: {} })) };
    const limits = { suggest: [], trip: [], tag: [{ max: 1, windowSeconds: 3600 }] };
    const tag = (app: ReturnType<typeof testApp>['app']) => {
      const form = new FormData();
      form.set('image', jpeg(), 'p.jpg');
      form.set('hint', '');
      return app.request('/tagger/tag', { method: 'POST', body: form, headers: { Authorization: `Bearer ${bob.token}` } });
    };

    const off = testApp({ agent: rulesAgent, tagger: null }, limits);
    expect((await tag(off.app)).status).toBe(404);
    expect((await tag(off.app)).status).toBe(404);
    await off.close();

    const on = testApp({ agent: rulesAgent, tagger }, limits);
    expect((await tag(on.app)).status).toBe(200);
    expect((await tag(on.app)).status).toBe(429);
    expect(tagger.tag).toHaveBeenCalledTimes(1);
    await on.close();
  });
});
