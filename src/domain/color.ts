/*
 * Measures a garment's color from its photo, with no AI.
 *
 * 1. Background is whatever dominates the photo's edge and is connected to it.
 * 2. What's left is grouped by color, treating light and shade of one fabric as one color.
 * 3. The hex is the per-channel median of the winning group, so a flat color comes back exactly
 *    and highlights and creases don't pull it around.
 *
 * Colors are compared in CIE Lab, where distance roughly matches what the eye sees.
 */
import type { Box } from './analysis';
import type { Color } from './schemas';
import type { ColorFamily } from './vocab';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA */
  data: Uint8ClampedArray;
}
type RGB = [number, number, number];
type Lab = [number, number, number];

const SAMPLE_EDGE = 220;
/** How close to the edge color a pixel must be to count as background. */
const BACKGROUND_DISTANCE = 11;
/** Under this much left over, the garment is taken to fill the frame. */
const MIN_GARMENT_SHARE = 0.04;
/** How much of the garment a second color needs before it's recorded. */
const SECOND_COLOR_SHARE = 0.22;

const LINEAR = Float64Array.from({ length: 256 }, (_, i) =>
  i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4);
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

export function rgbToLab([red, green, blue]: RGB): Lab {
  const r = LINEAR[red]!;
  const g = LINEAR[green]!;
  const b = LINEAR[blue]!;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export const toHex = (rgb: RGB) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export const fromHex = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const chroma = (c: Lab) => Math.hypot(c[1], c[2]);
const hue = (c: Lab) => (Math.atan2(c[2], c[1]) * 180) / Math.PI;

/** One fabric in different light: similar hue, or both neutral and not too far apart in lightness. */
function sameFabric(a: Lab, b: Lab) {
  const lightness = Math.abs(a[0] - b[0]);
  const ca = chroma(a);
  const cb = chroma(b);
  if (ca < 8 && cb < 8) return lightness < 32;
  if (ca >= 5 && cb >= 5) {
    const turn = Math.abs(hue(a) - hue(b));
    return lightness < 34 && Math.abs(ca - cb) < 28 && Math.min(turn, 360 - turn) < 22;
  }
  return distance(a, b) < 14;
}

// Several examples of each family, because nearest-swatch alone calls forest green "teal".
const ANCHORS: Record<ColorFamily, string[]> = {
  black: ['#000000', '#17181a', '#222222', '#201e1c'],
  charcoal: ['#36383a', '#3e4347', '#4a4a4c', '#555759'],
  gray: ['#6e7072', '#808080', '#9ca3a8', '#b5b5b5', '#cccccc'],
  white: ['#ffffff', '#f7f7f5', '#ececec', '#e2e3e5'],
  cream: ['#efe4cc', '#f5eedc', '#fffdd0', '#e8dfc8'],
  beige: ['#cdb590', '#c3b091', '#d8c3a5', '#b8a07e', '#c19a6b', '#a89880'],
  brown: ['#76503a', '#8b5a2b', '#5c3a21', '#4b3621', '#964b00', '#3d2b1f', '#8a6f5c'],
  navy: ['#25365a', '#000080', '#1b2438', '#1f2a44', '#2b3a67', '#141c30', '#333f55'],
  blue: ['#5b8ec7', '#0000ff', '#1e5fbf', '#87ceeb', '#a7c4e2', '#4169e1', '#4f6d8f', '#007fff', '#33539e'],
  teal: ['#2c8785', '#008080', '#40e0d0', '#0f5c5e', '#5fb3b0', '#00a6a6'],
  green: ['#3d7a4e', '#3f6b4a', '#228b22', '#00a651', '#2e5d3a', '#1b4d2e', '#17301f', '#8fbc8f', '#50c878', '#9caf88', '#98ff98', '#00ff00', '#52796f', '#355e3b', '#7cb342'],
  olive: ['#6d7045', '#556b2f', '#808000', '#4b5320', '#8a8660', '#3f4128'],
  yellow: ['#e8c648', '#ffff00', '#ffd700', '#f0e68c', '#d4a017', '#fff176'],
  orange: ['#dc7e3a', '#ff8c00', '#f25c05', '#cc5500', '#ffa54f', '#ff4f00'],
  red: ['#c63b3b', '#ff0000', '#b22222', '#e03c31', '#9b111e', '#dc143c'],
  burgundy: ['#6e2639', '#800020', '#5e1224', '#722f37', '#4a1522', '#800000'],
  pink: ['#e8a0b2', '#ffc0cb', '#ff69b4', '#ff1493', '#ff6574', '#d87093', '#f4c2c2', '#d8a39d'],
  purple: ['#78599b', '#800080', '#4b0082', '#b497d6', '#e6e6fa', '#3c2350', '#9932cc'],
  metallic: [], // A finish rather than a color, so it is never detected.
};
const ANCHOR_LABS = Object.entries(ANCHORS).flatMap(([family, list]) =>
  list.map((hex) => ({ family: family as ColorFamily, lab: rgbToLab(fromHex(hex)) })));

export function familyOf(hex: string): ColorFamily {
  const [l, a, b] = rgbToLab(fromHex(hex));
  let best: ColorFamily = 'gray';
  let nearest = Infinity;
  for (const { family, lab } of ANCHOR_LABS) {
    // Shade matters less than hue when naming a color.
    const d = Math.hypot((l - lab[0]) * 0.7, a - lab[1], b - lab[2]);
    if (d < nearest) {
      nearest = d;
      best = family;
    }
  }
  return best;
}

interface Group {
  lab: Lab;
  members: number[];
}

/** Groups pixels by color, largest first. */
function group(indices: number[], labs: Lab[], rgbs: RGB[], same: (a: Lab, b: Lab) => boolean): Group[] {
  const bins = new Map<number, number[]>();
  for (const i of indices) {
    const [r, g, b] = rgbs[i]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bin = bins.get(key);
    if (bin) bin.push(i);
    else bins.set(key, [i]);
  }
  const groups: Group[] = [];
  for (const members of [...bins.values()].sort((a, b) => b.length - a.length)) {
    const lab = labs[members[0]!]!;
    const home = groups.find((existing) => same(existing.lab, lab));
    if (home) for (const i of members) home.members.push(i);
    else groups.push({ lab, members: [...members] });
  }
  return groups.sort((a, b) => b.members.length - a.members.length);
}

function medianRGB(members: number[], rgbs: RGB[]): RGB {
  return [0, 1, 2].map((channel) =>
    Uint8Array.from(members, (i) => rgbs[i]![channel]!).sort()[Math.floor(members.length / 2)]!) as RGB;
}

/** The pixels that are the garment rather than its background. */
function findGarment({ width, height, data }: Pixels, box: Box | null) {
  const left = Math.min(width - 1, Math.floor((box?.x ?? 0) * width));
  const top = Math.min(height - 1, Math.floor((box?.y ?? 0) * height));
  const spanX = Math.max(1, Math.min(width - left, Math.round((box?.width ?? 1) * width)));
  const spanY = Math.max(1, Math.min(height - top, Math.round((box?.height ?? 1) * height)));
  // Sample real pixels. Scaling down would blend the garment into the background.
  const step = Math.max(1, Math.ceil(Math.max(spanX, spanY) / SAMPLE_EDGE));
  const w = Math.ceil(spanX / step);
  const h = Math.ceil(spanY / step);
  if (!w || !h || !data.length) return null;

  const rgbs: RGB[] = [];
  const labs: Lab[] = [];
  const all: number[] = [];
  const border: number[] = [];
  const middle: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = ((top + y * step) * width + left + x * step) * 4;
      const rgb: RGB = [data[at]!, data[at + 1]!, data[at + 2]!];
      const i = rgbs.length;
      rgbs.push(rgb);
      labs.push(rgbToLab(rgb));
      all.push(i);
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) border.push(i);
      if (x >= w * 0.3 && x < w * 0.7 && y >= h * 0.3 && y < h * 0.7) middle.push(i);
    }
  }

  const close = (a: Lab, b: Lab) => distance(a, b) < BACKGROUND_DISTANCE;
  const centre = group(middle, labs, rgbs, sameFabric)[0];
  const backdrop = group(border, labs, rgbs, close)
    .slice(0, 5)
    .filter(({ lab, members }) => {
      if (members.length < border.length * 0.1) return false;
      // A colorful edge that matches most of the middle is the garment, filling the frame.
      const fillsFrame = !!centre && chroma(lab) >= 10 && sameFabric(lab, centre.lab)
        && centre.members.length > middle.length * 0.6;
      return !fillsFrame;
    })
    .map((g) => g.lab);

  // Flood in from the edge, so white stripes inside a garment survive a white wall.
  const background = new Uint8Array(all.length);
  const isBackdrop = (i: number) => backdrop.some((lab) => close(lab, labs[i]!));
  const queue = border.filter(isBackdrop);
  for (const i of queue) background[i] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w;
    for (const next of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (next < 0 || next >= all.length || background[next] || !isBackdrop(next)) continue;
      background[next] = 1;
      queue.push(next);
    }
  }

  let garment = all.filter((i) => !background[i]);
  if (garment.length < all.length * MIN_GARMENT_SHARE) {
    garment = all;
  } else {
    // Drop specks: grain in the floor, dust, the edge of a shadow.
    const unseen = new Uint8Array(all.length);
    for (const i of garment) unseen[i] = 1;
    const parts: number[][] = [];
    for (const start of garment) {
      if (!unseen[start]) continue;
      unseen[start] = 0;
      const part = [start];
      for (let n = 0; n < part.length; n++) {
        const i = part[n]!;
        const x = i % w;
        for (const next of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (next < 0 || next >= all.length || !unseen[next]) continue;
          unseen[next] = 0;
          part.push(next);
        }
      }
      parts.push(part);
    }
    const biggest = parts.reduce((max, part) => Math.max(max, part.length), 0);
    garment = parts.filter((part) => part.length >= biggest * 0.2).flat();
  }

  return { garment, labs, rgbs };
}

/** One or two colors, most prominent first. Empty only when there are no visible pixels. */
export function measureColors(pixels: Pixels, box: Box | null = null): Color[] {
  const found = findGarment(pixels, box);
  if (!found) return [];
  const { garment, labs, rgbs } = found;
  return group(garment, labs, rgbs, sameFabric)
    .slice(0, 2)
    .filter((g, i) => i === 0 || g.members.length >= garment.length * SECOND_COLOR_SHARE)
    .map(({ members }) => {
      const hex = toHex(medianRGB(members, rgbs));
      return { family: familyOf(hex), hex, source: 'photo' };
    });
}

export interface Shade {
  lab: Lab;
  family: ColorFamily;
  count: number;
}

/** How much of each shade the garment has: all that's needed to rank its colors. */
export function garmentShades(pixels: Pixels): Shade[] {
  const found = findGarment(pixels, null);
  if (!found) return [];
  const { garment, labs, rgbs } = found;
  const shades = new Map<number, Shade>();
  for (const i of garment) {
    const [r, g, b] = rgbs[i]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const shade = shades.get(key);
    if (shade) shade.count++;
    else shades.set(key, { lab: labs[i]!, family: familyOf(toHex(rgbs[i]!)), count: 1 });
  }
  return [...shades.values()];
}

/**
 * Orders colors by how much of the garment each covers. A shade counts toward the closest color
 * that is the same fabric or has the same name, since a swatch's hex is only approximate.
 * Colors that aren't in the photo go last, in the order they were added.
 */
export function byProminence(colors: Color[], shades: Shade[]): Color[] {
  const listed = colors.map((color) => ({ color, lab: rgbToLab(fromHex(color.hex)), covered: 0 }));
  for (const shade of shades) {
    let best: (typeof listed)[number] | undefined;
    let nearest = Infinity;
    for (const entry of listed) {
      if (entry.color.family !== shade.family && !sameFabric(entry.lab, shade.lab)) continue;
      const d = distance(entry.lab, shade.lab);
      if (d < nearest) {
        nearest = d;
        best = entry;
      }
    }
    if (best) best.covered += shade.count;
  }
  return listed.sort((a, b) => b.covered - a.covered).map(({ color }) => color);
}

/** The eyedropper: a median of the small area around a point, so one stray thread doesn't decide. */
export function sampleAt({ width, height, data }: Pixels, x: number, y: number, radius = 4): Color {
  const rgbs: RGB[] = [];
  const cx = Math.min(width - 1, Math.max(0, Math.round(x)));
  const cy = Math.min(height - 1, Math.max(0, Math.round(y)));
  for (let py = Math.max(0, cy - radius); py <= Math.min(height - 1, cy + radius); py++) {
    for (let px = Math.max(0, cx - radius); px <= Math.min(width - 1, cx + radius); px++) {
      const at = (py * width + px) * 4;
      rgbs.push([data[at]!, data[at + 1]!, data[at + 2]!]);
    }
  }
  const hex = toHex(medianRGB(rgbs.map((_, i) => i), rgbs));
  return { family: familyOf(hex), hex, source: 'eyedropper' };
}
