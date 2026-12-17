export const CATEGORIES = ['top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  top: 'Top',
  bottom: 'Bottom',
  one_piece: 'One-piece',
  outerwear: 'Outerwear',
  footwear: 'Shoes',
  accessory: 'Accessory',
};

/** [formality, warmth] is a starting point, used until the user rates the item. */
export const SUBCATEGORIES = {
  top: {
    t_shirt: [2, 1], tank_top: [1, 1], polo: [3, 2], oxford_shirt: [3, 2], dress_shirt: [4, 2],
    blouse: [4, 2], long_sleeve: [2, 2], sweater: [3, 4], sweatshirt: [1, 3], hoodie: [1, 4], cardigan: [3, 3],
    turtleneck: [3, 4], sports_top: [1, 1],
  },
  bottom: {
    jeans: [2, 3], chinos: [3, 2], trousers: [4, 3], shorts: [1, 1], skirt: [3, 2],
    leggings: [1, 2], joggers: [1, 3], athletic_shorts: [1, 1],
  },
  one_piece: { dress: [3, 2], gown: [5, 2], jumpsuit: [3, 2], romper: [2, 1], suit: [5, 3], overalls: [1, 3] },
  outerwear: {
    blazer: [4, 2], denim_jacket: [2, 3], bomber: [2, 3], leather_jacket: [3, 3], rain_jacket: [2, 2],
    trench_coat: [4, 3], overcoat: [4, 5], puffer: [2, 5], fleece: [1, 4], vest: [2, 2],
  },
  footwear: {
    sneakers: [2, 2], running_shoes: [1, 2], loafers: [3, 2], dress_shoes: [5, 2], boots: [3, 4],
    heels: [4, 1], flats: [3, 1], sandals: [1, 1],
  },
  accessory: {
    hat: [2, 2], beanie: [2, 4], scarf: [3, 4], gloves: [3, 4], belt: [3, 1], tie: [5, 1],
    bag: [3, 1], watch: [3, 1], jewelry: [3, 1], sunglasses: [2, 1],
  },
} as const satisfies Record<Category, Record<string, readonly [number, number]>>;

export const ALL_SUBCATEGORIES = Object.values(SUBCATEGORIES).flatMap((group) => Object.keys(group));

export function subcategoryDefaults(category: Category | null, subcategory: string | null) {
  if (!category || !subcategory) return null;
  const pair = (SUBCATEGORIES[category] as Record<string, readonly [number, number]>)[subcategory];
  return pair ? { formality: pair[0], warmth: pair[1] } : null;
}

export const COLOR_FAMILIES = [
  'black', 'charcoal', 'gray', 'white', 'cream', 'beige', 'brown', 'navy', 'blue',
  'teal', 'green', 'olive', 'yellow', 'orange', 'red', 'burgundy', 'pink', 'purple', 'metallic',
] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];
export const COLOR_HEX: Record<ColorFamily, string> = {
  black: '#17181a', charcoal: '#3e4347', gray: '#9ca3a8', white: '#f7f7f5', cream: '#efe4cc',
  beige: '#cdb590', brown: '#76503a', navy: '#25365a', blue: '#5b8ec7', teal: '#2c8785',
  green: '#3d7a4e', olive: '#6d7045', yellow: '#e8c648', orange: '#dc7e3a', red: '#c63b3b',
  burgundy: '#6e2639', pink: '#e8a0b2', purple: '#78599b', metallic: '#b8b29f',
};
export const NEUTRALS = new Set<ColorFamily>([
  'black', 'charcoal', 'gray', 'white', 'cream', 'beige', 'brown', 'navy', 'metallic',
]);

export const PATTERNS = ['solid', 'striped', 'plaid', 'checked', 'floral', 'graphic', 'polka_dot', 'camo', 'textured', 'other'] as const;
export const MATERIALS = ['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'suede', 'polyester', 'nylon', 'viscose', 'down', 'rubber', 'metal'] as const;
export const SEASONS = ['spring', 'summer', 'fall', 'winter'] as const;
export const FITS = ['slim', 'regular', 'relaxed', 'oversized'] as const;
export const STATUSES = ['available', 'laundry', 'stored'] as const;
export const STATUS_LABEL = { available: 'Available', laundry: 'In the wash', stored: 'Stored away' } as const;

export const OCCASIONS = ['everyday', 'work', 'date', 'night_out', 'formal', 'active', 'travel', 'lounge'] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const OCCASION_FORMALITY: Record<Occasion, number> = {
  everyday: 2, work: 3.5, date: 3.3, night_out: 3, formal: 4.8, active: 1, travel: 2, lounge: 1,
};

export const FORMALITY_LABEL = ['Very casual', 'Casual', 'Smart casual', 'Dressy', 'Formal'] as const;
export const WARMTH_LABEL = ['Very light', 'Light', 'Medium', 'Warm', 'Very warm'] as const;

export const CONDITIONS = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'] as const;

/** Turns a stored key such as "night_out" into "Night out". */
export function humanize(value: string) {
  const text = value === 't_shirt' ? 't-shirt' : value.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
