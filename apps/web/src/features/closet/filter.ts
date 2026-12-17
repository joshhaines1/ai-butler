import type { WearStats } from '@butler/domain/garments';
import type { Garment } from '@butler/domain/schemas';

export const FACETS = ['category', 'color', 'season', 'occasion', 'preference', 'status'] as const;
export type Facet = (typeof FACETS)[number];
export type Filters = Record<Facet, string[]> & { q: string; sort: Sort };

export const SORTS = {
  newest: 'Newest',
  name: 'Name',
  preference: 'Preference',
  most_worn: 'Most worn',
  least_recent: 'Least recently worn',
} as const;
export type Sort = keyof typeof SORTS;

export function readFilters(params: URLSearchParams): Filters {
  const sort = params.get('sort') ?? '';
  return {
    ...(Object.fromEntries(FACETS.map((f) => [f, params.getAll(f)])) as Record<Facet, string[]>),
    q: params.get('q') ?? '',
    sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : 'newest',
  };
}

const haystack = (g: Garment) =>
  [g.name, g.description, g.category, g.subcategory, g.brand, g.pattern, ...g.colors.map((c) => c.family), ...g.materials, ...g.tags]
    .join(' ')
    .replaceAll('_', ' ')
    .toLowerCase();

export function filterCloset(garments: Garment[], filters: Filters, stats: Map<string, WearStats>) {
  const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
  // An empty facet, or an empty list on the garment (season, occasion), means "any".
  const passes = (wanted: string[], actual: readonly string[], emptyMatches = false) =>
    !wanted.length || (emptyMatches && !actual.length) || actual.some((v) => wanted.includes(v));

  const result = garments.filter((g) => {
    if (
      !passes(filters.category, [g.category])
      || !passes(filters.color, g.colors.map((c) => c.family))
      || !passes(filters.season, g.seasons, true)
      || !passes(filters.occasion, g.occasions, true)
      || !passes(filters.preference, [g.preference.level])
      || !passes(filters.status, [g.status])
    ) return false;
    if (!words.length) return true;
    const text = haystack(g);
    return words.every((word) => text.includes(word));
  });

  const count = (g: Garment) => stats.get(g.id)?.count ?? 0;
  const last = (g: Garment) => stats.get(g.id)?.last ?? '';
  const compare: Record<Sort, (a: Garment, b: Garment) => number> = {
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    name: (a, b) => a.name.localeCompare(b.name),
    preference: (a, b) => b.preference.weight - a.preference.weight,
    most_worn: (a, b) => count(b) - count(a),
    least_recent: (a, b) => last(a).localeCompare(last(b)),
  };
  return result.sort(compare[filters.sort]);
}
