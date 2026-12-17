import { describe, expect, it, vi } from 'vitest';
import { OFFLINE, SIGNED_OUT, createApi, ok, rateLimitedFor } from '@/services/remote/http';

type Step = number | 'offline' | { status: number; retryAfter: number };
const BASE = 'http://api.test';

/** A fetch that answers each call with the next scripted status, recording what it was sent. */
function scripted(...steps: Step[]) {
  const calls: { url: string; method: string; auth: string | null; keepalive?: boolean }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: input.toString(), method: init.method ?? 'GET', auth: new Headers(init.headers).get('Authorization'), keepalive: init.keepalive });
    const next = steps.shift() ?? 200;
    if (next === 'offline') throw new TypeError('Failed to fetch');
    const [step, headers] = typeof next === 'number' ? [next, {}] : [next.status, { 'Retry-After': String(next.retryAfter) }];
    const code = step === 429 ? 'rate_limited' : 'x';
    return new Response(step === 204 ? null : JSON.stringify(step < 400 ? [] : { error: { code, message: `status ${step}` } }), { status: step, headers });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

const api = (fetch: typeof globalThis.fetch, extra: Partial<Parameters<typeof createApi>[0]> = {}) =>
  createApi({ apiUrl: BASE, getToken: async () => 'token-1', fetch, retryDelays: [1, 1], ...extra });

describe('retries', () => {
  it('retries a read through a dropped connection and a busy server', async () => {
    const { fetch, calls } = scripted('offline', 503, 200);
    const response = await api(fetch).rpc.garments.$get();
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.auth === 'Bearer token-1')).toBe(true);
  });

  it('gives up with the offline message after its retries', async () => {
    const { fetch, calls } = scripted('offline', 'offline', 'offline');
    await expect(api(fetch).rpc.garments.$get()).rejects.toThrow(OFFLINE);
    expect(calls).toHaveLength(3);
  });

  it('never repeats a write that would save twice', async () => {
    const { fetch, calls } = scripted('offline');
    await expect(api(fetch).rpc.wears.$post({ json: { garmentIds: ['g'], wornAt: '2026-01-01T00:00:00.000Z', context: null } }))
      .rejects.toThrow(OFFLINE);
    expect(calls).toHaveLength(1);
  });

  it('repeats a write that is safe to repeat', async () => {
    const { fetch, calls } = scripted(503, 204);
    await api(fetch).rpc.drafts[':id'].commit.$post({ param: { id: 'd1' } });
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/drafts/d1/commit`, `${BASE}/drafts/d1/commit`]);
  });

  it('does not retry a request the server refused', async () => {
    const { fetch, calls } = scripted(400);
    const response = await api(fetch).rpc.garments.$get();
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(1);
    await expect(ok(response)).rejects.toThrow('status 400');
  });

  it('stops waiting when the caller aborts', async () => {
    const { fetch } = scripted('offline', 'offline');
    const controller = new AbortController();
    const pending = api(fetch, { retryDelays: [5000] }).send('garments', { method: 'GET', signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow();
  });
});

describe('rate limits', () => {
  it('does not wait out a long rate limit, and says how long it is', async () => {
    const { fetch, calls } = scripted({ status: 429, retryAfter: 600 });
    const response = await api(fetch).rpc.butler.suggest.$post({ json: {} as never });
    expect(calls).toHaveLength(1);
    const error = await ok(response).catch((e: unknown) => e);
    expect(rateLimitedFor(error)).toBe(600);
    expect((error as Error).name).toBe('Error');
  });

  it('waits out a short one', async () => {
    const { fetch, calls } = scripted({ status: 429, retryAfter: 0.01 }, 200);
    expect((await api(fetch).rpc.garments.$get()).status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it('tells other errors apart from rate limits', async () => {
    expect(rateLimitedFor(await ok(new Response('{}', { status: 500 })).catch((e: unknown) => e))).toBeNull();
  });
});

describe('sessions', () => {
  it('renews the token once on a 401 and carries on', async () => {
    const { fetch, calls } = scripted(401, 200);
    const onUnauthorized = vi.fn();
    const response = await api(fetch, { refreshToken: async () => 'token-2', onUnauthorized }).rpc.garments.$get();
    expect(response.status).toBe(200);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer token-1', 'Bearer token-2']);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('ends the session when renewal fails or the new token is refused too', async () => {
    for (const [refreshToken, steps] of [[async () => null, [401]], [async () => 'token-2', [401, 401]]] as const) {
      const { fetch } = scripted(...steps);
      const onUnauthorized = vi.fn();
      await expect(api(fetch, { refreshToken, onUnauthorized }).rpc.garments.$get()).rejects.toThrow(SIGNED_OUT);
      expect(onUnauthorized).toHaveBeenCalledOnce();
    }
  });
});

it('sends small patches with keepalive, so autosave survives closing the tab', async () => {
  const { fetch, calls } = scripted(204);
  await api(fetch).rpc.garments.$patch({ json: { ids: ['g'], patch: { name: 'Coat' } } });
  expect(calls[0]).toMatchObject({ method: 'PATCH', keepalive: true });
});

it('explains a busy server in plain words when the body is not ours', async () => {
  await expect(ok(new Response('<html>Bad gateway</html>', { status: 502 }))).rejects.toThrow('busy');
});
