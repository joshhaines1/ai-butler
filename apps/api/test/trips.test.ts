import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OutfitAgent } from '../src/ai/provider';
import { newUser, testApp } from './stack';

/* What the API does with a trip plan it can't trust. */

let answers = 0;
/** Puts the same imaginary shirt on every day. */
const careless: OutfitAgent = {
  kind: 'model',
  suggest: async () => ({ outfits: [], missing: [] }),
  async planTrip(request) {
    answers++;
    return {
      days: request.days.map((d) => ({ date: d.date, garmentIds: ['not-yours'], note: '' })),
      missing: [],
      source: 'model',
    };
  },
};

const { app, close } = testApp({ agent: careless, tagger: null });
let user: Awaited<ReturnType<typeof newUser>>;
beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  user = await newUser();
});
afterAll(close);

const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('POST /butler/plan-trip', () => {
  const trip = {
    requestId: 't', latitude: null, note: '', maxShoes: 2, maxOuterwear: 1, includeLaundry: false,
    days: [{ date: '2026-06-10', formality: 2, weather: null }],
    profile: {
      userId: 'x', name: '', addressAs: '', style: '', sizes: { top: '', bottom: '', shoe: '' }, fit: null, likedColors: [],
      avoidedColors: [], temperatureTendency: 'neutral', home: null, units: 'C', onboarded: true, updatedAt: '',
    },
  };

  it('asks twice, then plans by the rules and says so', async () => {
    const response = await post('/butler/plan-trip', trip);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ source: 'rules', days: [{ date: '2026-06-10', garmentIds: [] }] });
    expect(answers).toBe(2);
  });

  it('refuses a trip that is too long', async () => {
    const days = Array.from({ length: 15 }, (_, i) => ({ date: `2026-06-${String(i + 1).padStart(2, '0')}`, formality: 2, weather: null }));
    expect((await post('/butler/plan-trip', { ...trip, days })).status).toBe(400);
  });
});
