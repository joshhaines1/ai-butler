/**
 * Tries the real Claude providers once, outside the app. Costs a few cents.
 *
 *   npm run ai:smoke -w @butler/api -- photo1.jpg photo2.jpg
 *
 * Each photo (JPEG) is tagged with the tagger model, then the agent model is asked for outfits
 * from a small made-up closet on a cool, rainy evening. It prints what survives the app's own
 * checks, and the tokens and estimated cost of each call. Needs ANTHROPIC_API_KEY in apps/api/.env,
 * or an `ant auth login` profile. Uses BUTLER_AGENT_MODEL and BUTLER_TAGGER_MODEL if set.
 */
import { readFile } from 'node:fs/promises';
import Anthropic from '@anthropic-ai/sdk';
import { readTagResult } from '@butler/domain/analysis';
import { validateSuggestions } from '@butler/domain/outfits';
import { PREFERENCE_WEIGHT } from '@butler/domain/preference';
import type { Garment, SuggestRequest } from '@butler/domain/schemas';
import type { Category } from '@butler/domain/vocab';
import { claudeAgent, claudeTagger } from '../src/ai/claude';

const agentModel = process.env.BUTLER_AGENT_MODEL || 'claude-sonnet-5-5';
const taggerModel = process.env.BUTLER_TAGGER_MODEL || 'claude-haiku-5-5';

/** USD per million tokens: input, output. Cache reads and writes are priced from input. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
};

let total = 0;
const log = console.log;
console.log = (...args: unknown[]) => {
  const line = String(args[0]);
  if (!line.startsWith('{"ai"')) return log(...args);
  const u = JSON.parse(line) as { ai: string; model: string; input: number; cacheRead: number; cacheWrite: number; output: number };
  const price = PRICES[u.model];
  const cost = price
    ? (u.input * price.input + u.cacheWrite * price.input * 1.25 + u.cacheRead * price.cacheRead + u.output * price.output) / 1e6
    : NaN;
  total += cost || 0;
  log(`  tokens: ${u.input} in, ${u.cacheRead} cache read, ${u.cacheWrite} cache write, ${u.output} out (incl. thinking) ≈ $${cost.toFixed(4)}`);
};

const client = new Anthropic({ maxRetries: 1 });
const signal = () => AbortSignal.timeout(60_000);

for (const path of process.argv.slice(2)) {
  log(`\nTagging ${path} with ${taggerModel}`);
  const image = new Blob([await readFile(path)], { type: 'image/jpeg' });
  const started = Date.now();
  const raw = await claudeTagger(client, taggerModel).tag({ image, hint: '' }, signal());
  log(`  ${Date.now() - started} ms`);
  log('  kept:', JSON.stringify(readTagResult(raw), null, 2).replace(/\n/g, '\n  '));
}

let n = 0;
function item(name: string, category: Category, subcategory: string, colour: string, formality: number, warmth: number, extra: Partial<Garment> = {}): Garment {
  n += 1;
  return {
    id: `g${n}`, userId: 'smoke', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    name, description: '', category, subcategory, colors: [{ family: colour, hex: '#888888', source: 'swatch' }],
    pattern: 'solid', materials: [], brand: '', size: '', fit: 'regular', formality, warmth, waterResistant: false,
    seasons: [], occasions: [], tags: [], preference: { level: 'normal', weight: PREFERENCE_WEIGHT.normal },
    pinned: false, status: 'available', imageId: `i${n}`, fieldSource: {}, isSample: false, ...extra,
  } as Garment;
}

const closet = [
  item('White oxford shirt', 'top', 'oxford_shirt', 'white', 3, 2),
  item('Navy merino sweater', 'top', 'sweater', 'navy', 3, 4, { materials: ['wool'] }),
  item('Grey hoodie', 'top', 'hoodie', 'grey', 1, 4),
  item('Black T-shirt', 'top', 't_shirt', 'black', 2, 1),
  item('Dark jeans', 'bottom', 'jeans', 'navy', 2, 3, { materials: ['denim'] }),
  item('Beige chinos', 'bottom', 'chinos', 'beige', 3, 2),
  item('Charcoal trousers', 'bottom', 'trousers', 'charcoal', 4, 3),
  item('White sneakers', 'footwear', 'sneakers', 'white', 2, 2),
  item('Brown leather boots', 'footwear', 'boots', 'brown', 3, 4, { waterResistant: true, materials: ['leather'] }),
  item('Navy rain jacket', 'outerwear', 'rain_jacket', 'navy', 2, 2, { waterResistant: true }),
  item('Camel overcoat', 'outerwear', 'overcoat', 'beige', 4, 5, { materials: ['wool'] }),
  item('Grey wool scarf', 'accessory', 'scarf', 'grey', 3, 4),
];

const request: SuggestRequest = {
  requestId: 'smoke', occasion: 'date', note: 'Dinner at a small restaurant, we might walk there', localDateTime: '2026-11-14T18:30',
  timeZone: 'Europe/London', latitude: 51.5, excludeCombinations: [], lockedGarmentIds: [],
  weather: { temperatureC: 8, feelsLikeC: 5, condition: 'rain', precipitationChance: 70, windKph: 18, source: 'forecast' },
  profile: {
    userId: 'smoke', name: 'Sam', addressAs: '', style: 'Simple, classic, not too flashy', sizes: { top: '', bottom: '', shoe: '' },
    fit: 'regular', likedColors: ['navy'], avoidedColors: ['orange'], temperatureTendency: 'runs_cold', home: null, units: 'C',
    onboarded: true, updatedAt: '',
  },
};

log(`\nAsking ${agentModel} for outfits (12-garment closet, 5°C feels-like, rain, date night)`);
const started = Date.now();
const raw = await claudeAgent(client, agentModel).suggest(
  request,
  { eligibleGarments: async () => closet, tripGarments: async () => closet, wearHistory: async () => [], rejections: async () => [] },
  signal(),
);
log(`  ${Date.now() - started} ms`);
const result = validateSuggestions(raw, request, closet);
const name = new Map(closet.map((g) => [g.id, g.name]));
for (const outfit of result.outfits) {
  log(`\n  ${outfit.title}: ${outfit.items.map((i) => name.get(i.garmentId)).join(', ')}`);
  log(`  ${outfit.reason}`);
}
if (result.missing.length) log(`\n  Missing: ${result.missing.join('; ')}`);
log(`\nEstimated total: $${total.toFixed(4)}`);
