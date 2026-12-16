import { describe, expect, it } from 'vitest';
import { byProminence, familyOf, fromHex, garmentShades, measureColors, rgbToLab, sampleAt, type Pixels } from '@/domain/color';
import { COLOR_FAMILIES, COLOR_HEX } from '@/domain/vocab';

type Paint = (x: number, y: number) => string;
const W = 300;
const H = 400;

function scene(paint: Paint, options: { noise?: number; light?: Paint | ((x: number, y: number) => number) } = {}): Pixels {
  const { noise = 0, light } = options;
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const gain = light ? Number(light(x, y)) : 1;
      const grain = noise ? random() * noise : 0;
      data.set([...fromHex(paint(x, y)).map((v) => v * gain + grain), 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

const torso = (x: number, y: number) => x > 70 && x < 230 && y > 70 && y < 340;
const on = (garment: string, floor: string): Paint => (x, y) => (torso(x, y) ? garment : floor);
const main = (pixels: Pixels) => measureColors(pixels)[0]!;
const error = (a: string, b: string) => {
  const [p, q] = [rgbToLab(fromHex(a)), rgbToLab(fromHex(b))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const GREEN = '#3f6b4a';

describe('measured color', () => {
  it.each([
    ['#3f6b4a', '#ffffff'], ['#25365a', '#eeeeee'], ['#17181a', '#ffffff'], ['#f7f7f5', '#8a5a3b'],
    ['#ffc0cb', '#f0f0f0'], ['#6d7045', '#d8c3a5'], ['#9ca3a8', '#ffffff'], ['#c63b3b', '#202020'],
    ['#efe4cc', '#4a4a4c'], ['#3f6b4a', '#8a5a3b'], ['#78599b', '#b5b5b5'], ['#e8c648', '#ffffff'],
  ])('finds %s on %s exactly', (garment, floor) => {
    expect(main(scene(on(garment, floor)))).toEqual({ family: familyOf(garment), hex: garment, source: 'photo' });
  });

  it('tells apart two greens that share a name', () => {
    expect(main(scene(on('#3f6b4a', '#ffffff'))).hex).not.toBe(main(scene(on('#2e5d3a', '#ffffff'))).hex);
  });
  it('holds up to sensor noise', () => {
    expect(error(main(scene(on(GREEN, '#eeeeee'), { noise: 14 })).hex, GREEN)).toBeLessThan(2);
  });
  it('holds up to creases', () => {
    const light = (x: number, y: number) => (torso(x, y) ? 1 + 0.14 * Math.sin(x / 9) : 1);
    const found = measureColors(scene(on(GREEN, '#ffffff'), { light, noise: 6 }));
    expect(found).toHaveLength(1);
    expect(error(found[0]!.hex, GREEN)).toBeLessThan(5);
  });
  it('holds up to uneven light', () => {
    const found = main(scene(on(GREEN, '#e8e8e8'), { light: (x: number) => 0.88 + (0.22 * x) / W, noise: 4 }));
    expect(found.family).toBe('green');
    expect(error(found.hex, GREEN)).toBeLessThan(5);
  });
  it('ignores a drop shadow', () => {
    const paint: Paint = (x, y) => (torso(x, y) ? GREEN : torso(x - 10, y - 10) ? '#b9b9b9' : '#ffffff');
    expect(measureColors(scene(paint))).toEqual([{ family: 'green', hex: GREEN, source: 'photo' }]);
  });
  it('ignores a wood-plank floor', () => {
    const plank = ['#8a5a3b', '#946447', '#7e5034'];
    expect(main(scene((x, y) => (torso(x, y) ? GREEN : plank[Math.floor(x / 25) % 3]!), { noise: 10 })).family).toBe('green');
  });
  it('ignores a two-tone backdrop', () => {
    expect(main(scene((x, y) => (torso(x, y) ? GREEN : y < 200 ? '#eeeeee' : '#76503a'))).hex).toBe(GREEN);
  });
  it('finds a garment that fills the frame', () => {
    expect(main(scene(() => GREEN, { noise: 8 })).family).toBe('green');
  });
  it('ignores a logo on a garment that fills the frame', () => {
    expect(main(scene((x, y) => (x > 100 && x < 200 && y > 120 && y < 200 ? '#ffffff' : GREEN))).hex).toBe(GREEN);
  });
  it('finds dark trousers with white showing between the legs', () => {
    const legs: Paint = (x, y) =>
      y > 50 && y < 370 && ((x > 85 && x < 140) || (x > 160 && x < 215) || (y < 120 && x > 85 && x < 215)) ? '#25365a' : '#fff0e8';
    expect(main(scene(legs)).hex).toBe('#25365a');
  });
  it('finds small shoes', () => {
    expect(main(scene((x, y) => (x > 90 && x < 210 && y > 180 && y < 240 ? '#76503a' : '#ffffff'))).hex).toBe('#76503a');
  });
  it('finds a garment touching the edge', () => {
    expect(main(scene((x, y) => (x < 230 && y > 120 && y < 330 ? GREEN : '#ffffff'))).hex).toBe(GREEN);
  });
  it('keeps white stripes on a white wall', () => {
    const striped: Paint = (x, y) => {
      if (!torso(x, y)) return '#ffffff';
      if (x < 80 || x > 220 || y < 80 || y > 330) return '#25365a';
      return Math.floor(y / 15) % 2 ? '#ffffff' : '#25365a';
    };
    expect(measureColors(scene(striped)).map((c) => c.family).sort()).toEqual(['navy', 'white']);
  });
  it('reads white on white as white', () => {
    expect(main(scene(on('#f4f4f2', '#ffffff'))).family).toBe('white');
  });
  it('stays inside the box the AI gives', () => {
    const paint: Paint = (x, y) => (x < 140 ? '#c63b3b' : x > 190 && x < 270 && y > 100 && y < 300 ? GREEN : '#ffffff');
    expect(measureColors(scene(paint), { x: 0.55, y: 0.15, width: 0.43, height: 0.7 })[0]!.hex).toBe(GREEN);
  });
  it('survives tiny photos', () => {
    for (const size of [1, 2, 5]) {
      const data = new Uint8ClampedArray(size * size * 4).fill(120);
      expect(measureColors({ width: size, height: size, data })[0]!.hex).toBe('#787878');
    }
  });
  it('is fast on a full-size photo', () => {
    let seed = 3;
    const data = new Uint8ClampedArray(1600 * 1600 * 4).map(() => (seed = (seed * 16807) % 2147483647) % 255);
    const started = performance.now();
    measureColors({ width: 1600, height: 1600, data }); // Pure noise is the worst case.
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe('eyedropper', () => {
  it('samples exactly, ignoring a stray thread', () => {
    const pixels = scene((x, y) => (x === 150 && y === 200 ? '#ffffff' : GREEN));
    expect(sampleAt(pixels, 150, 200)).toEqual({ family: 'green', hex: GREEN, source: 'eyedropper' });
  });
  it('works at every edge', () => {
    for (const [x, y] of [[-5, -5], [W + 5, H + 5], [0, H], [W, 0]] as const) {
      expect(sampleAt(scene(() => GREEN), x, y).hex).toBe(GREEN);
    }
  });
});

describe('color names', () => {
  it.each(COLOR_FAMILIES.filter((f) => f !== 'metallic'))('names the %s swatch', (family) => {
    expect(familyOf(COLOR_HEX[family])).toBe(family);
  });
  it.each([
    ['#3f6b4a', 'green'], ['#2f5f45', 'green'], ['#a3b899', 'green'], ['#1c2841', 'navy'], ['#6699cc', 'blue'],
    ['#101010', 'black'], ['#fafafa', 'white'], ['#848688', 'gray'], ['#f08080', 'pink'], ['#8e1b1b', 'red'],
    ['#5a5f3a', 'olive'], ['#6b4423', 'brown'], ['#117777', 'teal'], ['#e67e22', 'orange'], ['#65203a', 'burgundy'],
  ])('calls %s %s', (hex, family) => expect(familyOf(hex)).toBe(family));
});

describe('color order', () => {
  // Navy covers most of it, then red, then yellow.
  const striped = scene((x, y) => (!torso(x, y) ? '#ffffff' : y < 225 ? '#25365a' : y < 305 ? '#c63b3b' : '#e8c648'));
  const colors = (...hexes: string[]) => hexes.map((hex) => ({ family: familyOf(hex), hex, source: 'eyedropper' as const }));

  it('runs from most to least prominent, whatever order they were added in', () => {
    expect(byProminence(colors('#e8c648', '#c63b3b', '#25365a'), garmentShades(striped)).map((c) => c.hex))
      .toEqual(['#25365a', '#c63b3b', '#e8c648']);
  });
  it('puts colors that aren’t in the photo last, in the order added', () => {
    expect(byProminence(colors('#e8a0b2', '#3f6b4a', '#c63b3b'), garmentShades(striped)).map((c) => c.hex))
      .toEqual(['#c63b3b', '#e8a0b2', '#3f6b4a']);
  });
  it('matches a swatch to its color by name', () => {
    const navy = scene(on('#141c30', '#ffffff'));
    expect(byProminence(colors(COLOR_HEX.pink, COLOR_HEX.navy), garmentShades(navy))[0]!.family).toBe('navy');
  });
});
