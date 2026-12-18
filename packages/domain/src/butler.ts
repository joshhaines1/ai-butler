import { combinationKey, isEligible, wearStats, type WearStats } from './garments';
import type { Garment, Outfit, SuggestRequest, SuggestResponse, WearEvent } from './schemas';
import {
  CATEGORIES, NEUTRALS, OCCASION_FORMALITY, humanize, type Category, type Occasion, type SEASONS,
} from './vocab';

/*
 * The rules butler: plain scoring rules, standing in for an AI agent. It runs in the browser for
 * the demo and on the API until a model is connected. It does not read the free-text note, and
 * the UI says so.
 */

type Season = (typeof SEASONS)[number];

export interface Scene {
  request: Pick<SuggestRequest, 'profile'> & { occasion: Occasion | null };
  /** The formality to dress for, 1 to 5. */
  formality: number;
  stats: Map<string, WearStats>;
  when: Date;
  /** Feels-like, shifted for people who run hot or cold. */
  temperature: number | null;
  wet: boolean;
  season: Season;
}

const ACTIVE = new Set(['sports_top', 't_shirt', 'tank_top', 'athletic_shorts', 'leggings', 'joggers', 'running_shoes', 'sneakers']);
const COLD_ACCESSORIES = new Set(['scarf', 'beanie', 'gloves']);
const BARE = new Set(['shorts', 'athletic_shorts', 'sandals', 'tank_top', 'romper']);
const TIE_OCCASIONS = new Set<Occasion>(['formal', 'work']);

function seasonOf(localDateTime: string, latitude: number | null): Season {
  const month = Number(localDateTime.slice(5, 7));
  const north = (['winter', 'spring', 'summer', 'fall'] as const)[Math.floor((month % 12) / 3)]!;
  if (latitude === null || latitude >= 0) return north;
  return ({ winter: 'summer', spring: 'fall', summer: 'winter', fall: 'spring' } as const)[north];
}

export function readScene(
  request: Pick<SuggestRequest, 'profile' | 'weather' | 'localDateTime' | 'latitude'> & { occasion: Occasion | null },
  events: WearEvent[],
  formality = OCCASION_FORMALITY[request.occasion ?? 'everyday'],
): Scene {
  const { weather, profile } = request;
  const shift = { runs_cold: -3, neutral: 0, runs_hot: 3 }[profile.temperatureTendency];
  return {
    request,
    formality,
    stats: wearStats(events),
    when: new Date(request.localDateTime),
    temperature: weather ? weather.feelsLikeC + shift : null,
    wet: !!weather && (['rain', 'snow', 'storm'].includes(weather.condition) || (weather.precipitationChance ?? 0) >= 50),
    season: seasonOf(request.localDateTime, request.latitude),
  };
}

function idealWarmth(category: Category, temperature: number) {
  if (category === 'outerwear') return temperature < 3 ? 5 : temperature < 10 ? 4 : temperature < 16 ? 3 : 2;
  const base = temperature < 5 ? 4 : temperature < 14 ? 3.2 : temperature < 22 ? 2.2 : 1.2;
  return category === 'bottom' || category === 'footwear' ? Math.min(base, 3.2) : base;
}

export function scoreItem(g: Garment, scene: Scene) {
  const { request, temperature, wet, season, stats, when } = scene;
  const { occasion, profile } = request;
  const type = g.subcategory ?? '';

  let score = g.preference.weight * 4;
  score -= Math.abs(g.formality - scene.formality) * 1.7;
  if (occasion && g.occasions.length) score += g.occasions.includes(occasion) ? 1.5 : -1.5;
  if (occasion === 'active') score += ACTIVE.has(type) ? 3 : -2;

  if (temperature !== null) {
    if (g.category !== 'accessory') {
      // The coat does most of the work in the cold, so its warmth outweighs its formality.
      const importance = g.category === 'outerwear' ? 1.8 : 0.9;
      score -= Math.abs(g.warmth - idealWarmth(g.category, temperature)) * importance;
    }
    if (temperature < 12 && BARE.has(type)) score -= 6;
  }
  if (g.seasons.length && !g.seasons.includes(season)) score -= 2;
  if (wet && (g.category === 'outerwear' || g.category === 'footwear')) {
    if (g.waterResistant) score += 3;
    if (type === 'sandals' || g.materials.includes('suede')) score -= 4;
  }

  const last = stats.get(g.id)?.last;
  if (last) {
    const days = Math.abs(when.getTime() - new Date(last).getTime()) / 86_400_000;
    score -= days < 1.5 ? 3 : days < 4 ? 1.5 : days < 7 ? 0.5 : 0;
  }

  if (g.colors.some((c) => profile.avoidedColors.includes(c.family))) score -= 2.5;
  if (g.colors.some((c) => profile.likedColors.includes(c.family))) score += 0.8;
  if (g.fit && g.fit === profile.fit) score += 0.4;
  return g.pinned ? score + 100 : score;
}

export function harmony(items: Garment[]) {
  const main = items.filter((g) => g.category !== 'accessory');
  const families = main.flatMap((g) => g.colors.slice(0, 1).map((c) => c.family));
  const accents = new Set(families.filter((family) => !NEUTRALS.has(family)));

  let score = accents.size > 1 ? -1.5 * (accents.size - 1) : accents.size === 1 ? 0.5 : 0;
  if (main.filter((g) => g.pattern && g.pattern !== 'solid').length > 1) score -= 1.5;
  const levels = main.map((g) => g.formality);
  score -= Math.max(0, Math.max(...levels) - Math.min(...levels) - 1);
  return score;
}

function explain(items: Garment[], scene: Scene) {
  const { request, temperature, wet } = scene;
  const points: string[] = [];
  const outer = items.find((g) => g.category === 'outerwear');

  if (wet && outer?.waterResistant) points.push('a layer that handles the wet');
  else if (temperature !== null && temperature < 16 && outer) points.push('a layer for the chill');
  else if (temperature !== null && temperature >= 24 && !outer) points.push('no extra layers in the heat');

  const pins = items.filter((g) => g.pinned).length;
  if (pins) points.push(pins === 1 ? 'the piece you pinned' : `the ${pins} pieces you pinned`);
  else if (items.some((g) => g.preference.level === 'favorite')) points.push('one of your favorites');

  const colors = items.filter((g) => g.category !== 'accessory').flatMap((g) => g.colors.slice(0, 1));
  if (colors.length && colors.every((c) => NEUTRALS.has(c.family))) points.push('easy neutral colors');

  const start = `Picked for ${humanize(request.occasion ?? 'everyday').toLowerCase()}`;
  if (!points.length) return `${start}.`;
  const joined = points.length > 1 ? `${points.slice(0, -1).join(', ')} and ${points.at(-1)}` : points[0];
  return `${start}, with ${joined}.`;
}

/** newId makes outfit IDs. Pass the platform's own, since crypto.randomUUID needs HTTPS in browsers. */
export function suggest(
  garments: Garment[],
  events: WearEvent[],
  request: SuggestRequest,
  newId: () => string,
): SuggestResponse {
  const scene = readScene(request, events);
  const { temperature, wet } = scene;
  const usable = garments.filter((g) => isEligible(g) && g.id !== request.swapGarmentId);
  const locked = new Set(request.lockedGarmentIds);
  const scores = new Map(usable.map((g) => [g.id, scoreItem(g, scene)]));
  const score = (g: Garment) => scores.get(g.id)!;
  const swapped = garments.find((g) => g.id === request.swapGarmentId);

  const pools = Object.fromEntries(CATEGORIES.map((category) => {
    const all = usable.filter((g) => g.category === category);
    const held = all.filter((g) => locked.has(g.id));
    const candidates = held.length ? held : all;
    return [category, candidates.sort((a, b) => score(b) - score(a)).slice(0, 14)];
  })) as Record<Category, Garment[]>;

  const cores: Garment[][] = [];
  const isLocked = (category: Category) => pools[category].some((g) => locked.has(g.id));
  if (!isLocked('one_piece')) {
    for (const top of pools.top) for (const bottom of pools.bottom) cores.push([top, bottom]);
  }
  if (!isLocked('top') && !isLocked('bottom')) {
    for (const piece of pools.one_piece) cores.push([piece]);
  }

  const missing: string[] = [];
  if (!cores.length) {
    if (!pools.top.length) missing.push('A top that’s clean and available');
    if (!pools.bottom.length) missing.push('A bottom that’s clean and available, or a one-piece');
  }
  if (!pools.footwear.length) missing.push('A pair of shoes');
  if (!cores.length || !pools.footwear.length) return { outfits: [], missing };

  if (swapped?.category === 'outerwear' && !pools.outerwear.length) {
    return { outfits: [], missing: ['Another layer to swap in'] };
  }

  const wantsLayer = wet || (temperature !== null && temperature < 16);
  if (wantsLayer && !pools.outerwear.length) missing.push('A layer for this weather');

  const needsOuter = isLocked('outerwear') || wantsLayer || swapped?.category === 'outerwear' || !!pools.outerwear[0]?.pinned;
  // A swap holds the rest of the outfit still, so it may not introduce a new kind of layer.
  const swapping = !!request.swapGarmentId;
  const addOuter = needsOuter && (!swapping || isLocked('outerwear') || swapped?.category === 'outerwear');
  const outers: (Garment | null)[] = addOuter && pools.outerwear.length ? pools.outerwear.slice(0, 5) : [null];

  const excluded = new Set(request.excludeCombinations.map(combinationKey));
  let extras = pools.accessory.filter((g) => locked.has(g.id));
  if (!swapping && !extras.length) {
    extras = pools.accessory.filter((g) =>
      g.pinned
      || (temperature !== null && temperature < 6 && COLD_ACCESSORIES.has(g.subcategory ?? ''))
      || (g.subcategory === 'tie' && TIE_OCCASIONS.has(request.occasion) && g.preference.weight >= 0.75),
    ).slice(0, 3);
  } else if (swapped?.category === 'accessory') {
    const replacement = usable
      .filter((g) => g.category === 'accessory' && !locked.has(g.id))
      .sort((a, b) => score(b) - score(a))
      .find((g) => !excluded.has(combinationKey([...locked, g.id])));
    if (!replacement) return { outfits: [], missing: ['Another accessory to swap in'] };
    extras = [...extras, replacement];
  }

  const candidates: { items: Garment[]; score: number }[] = [];
  for (const core of cores) {
    for (const shoes of pools.footwear.slice(0, 8)) {
      for (const outer of outers) {
        const items = [...core, shoes, ...(outer ? [outer] : []), ...extras];
        if (excluded.has(combinationKey(items.map((g) => g.id)))) continue;
        // A one-piece fills two slots, so count it twice to compete fairly with top + bottom.
        const coreScore = core.length === 1 ? score(core[0]!) * 2 : score(core[0]!) + score(core[1]!);
        candidates.push({ items, score: coreScore + score(shoes) + (outer ? score(outer) : 0) + harmony(items) });
      }
    }
  }
  if (!candidates.length) return { outfits: [], missing: [...missing, 'Something new to combine. You’ve seen every option that fits'] };

  const used = new Map<string, number>();
  const outfits: Outfit[] = [];
  const titles = ['The first choice', 'An alternative', 'Something different'];
  while (outfits.length < 3 && candidates.length) {
    let best = 0;
    let bestScore = -Infinity;
    candidates.forEach((candidate, i) => {
      const repeats = candidate.items.reduce((sum, g) => {
        if (g.pinned || g.category === 'accessory') return sum;
        const weight = g.category === 'top' || g.category === 'one_piece' ? 4 : 1.5;
        return sum + (used.get(g.id) ?? 0) * weight;
      }, 0);
      if (candidate.score - repeats > bestScore) {
        bestScore = candidate.score - repeats;
        best = i;
      }
    });

    const { items } = candidates.splice(best, 1)[0]!;
    for (const g of items) used.set(g.id, (used.get(g.id) ?? 0) + 1);
    outfits.push({
      id: newId(),
      items: items.map((g) => ({ garmentId: g.id, slot: g.category })),
      title: titles[outfits.length]!,
      reason: explain(items, scene),
    });
  }
  return { outfits, missing };
}
