import { COLOR_HEX, type Category, type ColorFamily } from '@butler/domain/vocab';
import type { NewGarment } from '@/services';
import { prepareImage } from './image';

/* Simple drawings on a 300 x 400 canvas. {c} is the garment's color. */
const SHAPES = {
  tee: '<path d="M110 90 60 120 35 180 80 198 94 170V315H206V170L220 198 265 180 240 120 190 90Q150 125 110 90Z" fill="{c}"/>',
  shirt: '<path d="M115 80 65 110 40 270 78 280 94 170V325H206V170L222 280 260 270 235 110 185 80 150 105Z" fill="{c}"/><path d="M150 108V325M115 80 133 130 150 105 167 130 185 80" fill="none"/><path d="M158 160h.1M158 200h.1M158 240h.1M158 280h.1" stroke-width="7"/>',
  knit: '<path d="M115 85 65 112 38 280 82 290 96 170V320H204V170L218 290 262 280 235 112 185 85Q150 112 115 85Z" fill="{c}"/><path d="M96 298H204M42 260l44 10M258 260l-44 10M115 85Q150 135 185 85" fill="none"/>',
  trousers: '<path d="M98 60H202L218 342H165L150 150 135 342H82Z" fill="{c}"/><path d="M96 90H204M150 90V148M108 92 98 135M192 92l10 43" fill="none"/>',
  shorts: '<path d="M92 120H208L228 280H165L150 215 135 280H72Z" fill="{c}"/><path d="M89 148H211M150 148V213" fill="none"/>',
  dress: '<path d="M113 55H129Q150 100 171 55H187L192 135 178 170 230 340H70L122 170 108 135Z" fill="{c}"/><path d="M122 170H178" fill="none"/>',
  suit: '<path d="M110 45 62 72 48 190 80 195 94 120V210L98 360H142L150 240 158 360H202L206 210V120L220 195 252 190 238 72 190 45 150 125Z" fill="{c}"/><path d="M110 45 150 125 190 45M94 210H206M150 125V210" fill="none"/>',
  jacket: '<path d="M112 70 62 100 36 295 80 303 96 170V315H204V170L220 303 264 295 238 100 188 70 150 150Z" fill="{c}"/><path d="M150 150V315M112 70 98 110 150 150 202 110 188 70M106 250h30M164 250h30" fill="none"/>',
  coat: '<path d="M112 45 64 75 40 280 80 287 96 150 86 360H214L204 150 220 287 260 280 236 75 188 45 150 130Z" fill="{c}"/><path d="M150 130V360M112 45 100 90 150 130 200 90 188 45M98 240h34M168 240h34" fill="none"/>',
  shoe: '<path d="M55 245V190Q55 165 85 170L125 168Q150 215 225 220Q262 225 260 258H55Z" fill="{c}"/><path d="M50 258H264V276H50ZM130 185l22-12M145 198l22-12M160 208l22-12" fill="#fff"/>',
  loafer: '<path d="M45 250Q40 190 70 195Q120 215 160 205Q190 225 235 225Q272 235 262 260H45Z" fill="{c}"/><path d="M45 260H262V270H45ZM140 208Q170 238 198 222" fill="none"/>',
  boot: '<path d="M90 110H170V195Q175 220 215 228Q262 238 258 270H80Q96 190 90 110Z" fill="{c}"/><path d="M76 270H262V290H76ZM170 140H135M170 165H140M172 190H145" fill="none"/>',
  scarf: '<path d="M96 70Q150 40 204 70Q214 110 190 135L218 330H166L150 200 134 330H82L110 135Q86 110 96 70Z" fill="{c}"/><path d="M96 70Q150 120 204 70M110 135Q150 160 190 135M86 303h52M162 303h52M150 160v40" fill="none"/>',
  tie: '<path d="M127 70H173L162 110 188 290 150 340 112 290 138 110Z" fill="{c}"/><path d="M138 110h24" fill="none"/>',
} as const;

export type Shape = keyof typeof SHAPES;

/** One drawing from the sample closet, on a clear background. */
export function garmentArt(shape: Shape, family: ColorFamily, background = '') {
  const dark = family === 'black' || family === 'charcoal' || family === 'navy';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 300 400">${background}
    <g stroke="${dark ? '#7c878e' : '#34393b'}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      ${SHAPES[shape].replace('{c}', COLOR_HEX[family])}
    </g></svg>`;
}
type Extra = Partial<NewGarment['details']>;
type Row = [name: string, category: Category, type: string, color: ColorFamily, shape: Shape, extra?: Extra];

const ROWS: Row[] = [
  ['White T-shirt', 'top', 't_shirt', 'white', 'tee'],
  ['Black T-shirt', 'top', 't_shirt', 'black', 'tee'],
  ['Olive T-shirt', 'top', 't_shirt', 'olive', 'tee'],
  ['Running top', 'top', 'sports_top', 'teal', 'tee', { materials: ['polyester'] }],
  ['Navy polo', 'top', 'polo', 'navy', 'tee'],
  ['Blue Oxford shirt', 'top', 'oxford_shirt', 'blue', 'shirt'],
  ['White dress shirt', 'top', 'dress_shirt', 'white', 'shirt'],
  ['Linen shirt', 'top', 'oxford_shirt', 'cream', 'shirt', { materials: ['linen'], warmth: 1, seasons: ['spring', 'summer'] }],
  ['Gray wool sweater', 'top', 'sweater', 'gray', 'knit', { materials: ['wool'] }],
  ['Burgundy cardigan', 'top', 'cardigan', 'burgundy', 'knit'],
  ['Charcoal hoodie', 'top', 'hoodie', 'charcoal', 'knit'],
  ['Indigo jeans', 'bottom', 'jeans', 'navy', 'trousers', { materials: ['denim'] }],
  ['Black jeans', 'bottom', 'jeans', 'black', 'trousers', { materials: ['denim'] }],
  ['Beige chinos', 'bottom', 'chinos', 'beige', 'trousers'],
  ['Charcoal trousers', 'bottom', 'trousers', 'charcoal', 'trousers', { materials: ['wool'] }],
  ['Gray joggers', 'bottom', 'joggers', 'gray', 'trousers'],
  ['Khaki shorts', 'bottom', 'shorts', 'beige', 'shorts', { seasons: ['spring', 'summer'] }],
  ['Running shorts', 'bottom', 'athletic_shorts', 'black', 'shorts'],
  ['Green dress', 'one_piece', 'dress', 'green', 'dress'],
  ['Navy suit', 'one_piece', 'suit', 'navy', 'suit', { materials: ['wool'] }],
  ['Navy blazer', 'outerwear', 'blazer', 'navy', 'jacket'],
  ['Denim jacket', 'outerwear', 'denim_jacket', 'blue', 'jacket', { materials: ['denim'] }],
  ['Olive rain jacket', 'outerwear', 'rain_jacket', 'olive', 'jacket', { waterResistant: true }],
  ['Camel overcoat', 'outerwear', 'overcoat', 'brown', 'coat', { materials: ['wool'] }],
  ['Black puffer', 'outerwear', 'puffer', 'black', 'jacket', { waterResistant: true, materials: ['down'] }],
  ['White sneakers', 'footwear', 'sneakers', 'white', 'shoe'],
  ['Running shoes', 'footwear', 'running_shoes', 'orange', 'shoe'],
  ['Brown loafers', 'footwear', 'loafers', 'brown', 'loafer', { materials: ['leather'] }],
  ['Black dress shoes', 'footwear', 'dress_shoes', 'black', 'loafer', { materials: ['leather'] }],
  ['Leather boots', 'footwear', 'boots', 'brown', 'boot', { waterResistant: true, materials: ['leather'] }],
  ['Gray scarf', 'accessory', 'scarf', 'gray', 'scarf'],
  ['Burgundy tie', 'accessory', 'tie', 'burgundy', 'tie'],
];

export async function buildSampleCloset(): Promise<NewGarment[]> {
  const items: NewGarment[] = [];
  for (const [name, category, subcategory, family, shape, extra] of ROWS) {
    const hex = COLOR_HEX[family];
    const svg = garmentArt(shape, family, '<rect width="300" height="400" fill="#fff"/>');
    items.push({
      isSample: true,
      // Stored as JPEG like any photo, so backups never need to accept SVG.
      image: await prepareImage(new Blob([svg], { type: 'image/svg+xml' })),
      details: { name, category, subcategory, colors: [{ family, hex, source: 'swatch' }], ...extra },
    });
  }
  return items;
}
