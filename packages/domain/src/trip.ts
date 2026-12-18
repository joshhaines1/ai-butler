/*
 * Packing for a trip: how often a piece can be worn without washing, checking an agent's plan
 * against that, and the rules planner that stands in for a model.
 */
import { harmony, readScene, scoreItem, type Scene } from './butler';
import { combinationKey } from './garments';
import { InvalidAgentResponse } from './outfits';
import { tripResponseSchema, type Garment, type TripRequest, type TripResponse } from './schemas';
import { FORMALITY_LABEL, type Category } from './vocab';

/** Wears out of one wash. Anything not listed falls back to its category. */
const WEARS: Record<string, number> = {
  suit: 3, jeans: 3, chinos: 3, trousers: 3, skirt: 3, sweater: 3, cardigan: 3, hoodie: 3, sweatshirt: 3,
  shorts: 2, overalls: 2,
  sports_top: 1, athletic_shorts: 1, leggings: 1, joggers: 1, dress: 1, jumpsuit: 1, romper: 1, gown: 1,
};

export function maxWears(g: Pick<Garment, 'category' | 'subcategory'>) {
  if (g.category === 'outerwear' || g.category === 'footwear' || g.category === 'accessory') return Infinity;
  return WEARS[g.subcategory ?? ''] ?? (g.category === 'bottom' ? 2 : 1);
}

/** Like isEligible, but clothes in the wash may be allowed: they can be clean by departure. */
export const usableForTrip = (g: Pick<Garment, 'status' | 'preference'>, includeLaundry: boolean) =>
  g.preference.level !== 'never' && (g.status === 'available' || (includeLaundry && g.status === 'laundry'));

export function wearCounts(days: { garmentIds: string[] }[]) {
  const counts = new Map<string, number>();
  for (const day of days) for (const id of day.garmentIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

const complete = (items: Garment[]) => {
  const has = (category: Category) => items.some((g) => g.category === category);
  return (has('one_piece') || (has('top') && has('bottom'))) && has('footwear');
};

/**
 * Checks a plan from any agent against the closet and the rewear rules. Days the request fixed
 * are kept as they are, since the user may have broken a rule on purpose.
 */
export function validateTrip(raw: unknown, request: TripRequest, garments: Garment[]): TripResponse {
  const parsed = tripResponseSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAgentResponse();
  const answers = new Map(parsed.data.days.map((d) => [d.date, d]));
  const usable = new Map(garments.filter((g) => usableForTrip(g, request.includeLaundry)).map((g) => [g.id, g]));
  const byId = new Map(garments.map((g) => [g.id, g]));

  const fixed = request.days.flatMap((d) => (d.fixed ? [{ garmentIds: d.fixed }] : []));
  const counts = wearCounts(fixed);
  const limits: Partial<Record<Category, number>> = { footwear: request.maxShoes, outerwear: request.maxOuterwear };
  const packed = (category: Category) => [...counts.keys()].filter((id) => byId.get(id)?.category === category).length;

  const days = request.days.map((wanted) => {
    const answer = answers.get(wanted.date);
    if (wanted.fixed) return { date: wanted.date, garmentIds: wanted.fixed, note: answer?.note ?? '' };
    const ids = answer?.garmentIds ?? [];
    if (!ids.length) {
      // A day may be left open, but only with a reason.
      if (!parsed.data.missing.length) throw new InvalidAgentResponse();
      return { date: wanted.date, garmentIds: [], note: answer?.note ?? '' };
    }
    if (new Set(ids).size !== ids.length) throw new InvalidAgentResponse();
    const items = ids.map((id) => usable.get(id));
    if (!items.every((g): g is Garment => !!g) || !complete(items)) throw new InvalidAgentResponse();
    for (const g of items) {
      const worn = counts.get(g.id) ?? 0;
      const limit = limits[g.category];
      if (worn >= maxWears(g) || (!worn && limit !== undefined && packed(g.category) >= limit)) {
        throw new InvalidAgentResponse();
      }
      counts.set(g.id, worn + 1);
    }
    return { date: wanted.date, garmentIds: ids, note: answer!.note };
  });
  return { days, missing: parsed.data.missing, source: parsed.data.source };
}

function subsets<T>(items: T[], size: number): T[][] {
  if (!size) return [[]];
  return items.flatMap((item, i) => subsets(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}

const best = <T>(items: T[], score: (item: T) => number) =>
  items.reduce<T | undefined>((top, item) => (top === undefined || score(item) > score(top) ? item : top), undefined);

/** The few pieces of one kind that between them suit the most days, including any already decided. */
function chooseSet(all: Garment[], have: Garment[], limit: number, scenes: Scene[]) {
  const total = (g: Garment) => scenes.reduce((sum, scene) => sum + scoreItem(g, scene), 0);
  const others = all.filter((g) => !have.includes(g)).sort((a, b) => total(b) - total(a)).slice(0, 8);
  const room = Math.max(0, Math.min(limit - have.length, others.length));
  return best(
    subsets(others, room).map((extra) => [...have, ...extra]),
    (set) => scenes.reduce((sum, scene) => sum + Math.max(0, ...set.map((g) => scoreItem(g, scene) + 20)), 0),
  )!;
}

export function planTrip(garments: Garment[], request: TripRequest): TripResponse {
  const usable = garments.filter((g) => usableForTrip(g, request.includeLaundry));
  const byId = new Map(garments.map((g) => [g.id, g]));
  const of = (category: Category) => usable.filter((g) => g.category === category);
  const scenes = request.days.map((d) => readScene(
    { profile: request.profile, weather: d.weather, localDateTime: `${d.date}T12:00`, latitude: request.latitude, occasion: null },
    [],
    d.formality,
  ));
  const needsLayer = (scene: Scene) => scene.wet || (scene.temperature !== null && scene.temperature < 16);

  const fixedDays = request.days.flatMap((d) => (d.fixed ? [{ garmentIds: d.fixed }] : []));
  const counts = wearCounts(fixedDays);
  const decided = (category: Category) => [...counts.keys()].flatMap((id) => {
    const g = byId.get(id);
    return g?.category === category ? [g] : [];
  });

  const shoes = chooseSet(of('footwear'), decided('footwear'), request.maxShoes, scenes);
  const layered = scenes.filter((s) => needsLayer(s) || s.formality >= 4);
  const outers = layered.length ? chooseSet(of('outerwear'), decided('outerwear'), request.maxOuterwear, layered) : [];

  const seen = new Set(fixedDays.map((d) => combinationKey(d.garmentIds)));
  const plans = request.days.map((d) => ({ date: d.date, garmentIds: d.fixed ?? [], note: '' }));
  const missing = new Set<string>();
  let short = 0;

  // The dressiest days first: the fewest pieces suit them.
  const order = request.days.map((d, i) => ({ d, i })).filter(({ d }) => !d.fixed).sort((a, b) => b.d.formality - a.d.formality);
  for (const { d, i } of order) {
    const scene = scenes[i]!;
    const score = (g: Garment) => scoreItem(g, scene);
    const fresh = (g: Garment) => (counts.get(g.id) ?? 0) < maxWears(g);
    const shoe = best(shoes, score);
    if (!shoe) {
      missing.add('A pair of shoes');
      continue;
    }
    const layer = needsLayer(scene) || (d.formality >= 4 && outers.some((g) => g.formality >= 4)) ? best(outers, score) : undefined;
    if (needsLayer(scene) && !layer) missing.add('A layer for the cooler days');

    const tops = of('top').filter(fresh);
    const bottoms = of('bottom').filter(fresh);
    const cores: Garment[][] = [
      ...tops.flatMap((top) => bottoms.map((bottom) => [top, bottom])),
      ...of('one_piece').filter(fresh).map((piece) => [piece]),
    ];
    const core = best(cores, (items) => {
      const all = [...items, shoe, ...(layer ? [layer] : [])];
      const base = items.length === 1 ? score(items[0]!) * 2 : score(items[0]!) + score(items[1]!);
      // Rewearing what's already going in the case keeps it light.
      const packedAlready = items.filter((g) => counts.has(g.id)).length * 1.2;
      const repeat = seen.has(combinationKey(all.map((g) => g.id))) ? 100 : 0;
      return base + harmony(all) + packedAlready - repeat;
    });
    if (!core) {
      short++;
      continue;
    }

    const extras = of('accessory').filter((g) =>
      (g.subcategory === 'tie' && d.formality >= 4 && core.length === 2)
      || (scene.temperature !== null && scene.temperature < 6 && ['scarf', 'beanie', 'gloves'].includes(g.subcategory ?? '')));
    const items = [...core, shoe, ...(layer ? [layer] : []), ...extras.slice(0, 2)];
    for (const g of items) counts.set(g.id, (counts.get(g.id) ?? 0) + 1);
    seen.add(combinationKey(items.map((g) => g.id)));
    plans[i] = {
      date: d.date,
      garmentIds: items.map((g) => g.id),
      note: `${FORMALITY_LABEL[d.formality - 1]} day${layer ? `, with a layer${scene.wet ? ' for the wet' : ''}` : ''}.`,
    };
  }

  if (short) {
    const fresh = (category: Category) => of(category).some((g) => (counts.get(g.id) ?? 0) < maxWears(g));
    const what = !fresh('top') ? 'top' : 'bottom';
    missing.add(`${short} more ${what}${short === 1 ? '' : 's'}, for ${short === 1 ? 'the day' : 'the days'} left open`);
  }
  return { days: plans, missing: [...missing], source: 'rules' };
}
