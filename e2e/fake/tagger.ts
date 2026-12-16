import { measureColors } from '../../src/domain/color';
import { readPixels } from '../../src/lib/image';
import type { TaggerService } from '../../src/services/contracts';

/** A test-only vision model, scripted through window.fakeAI. It never reaches the real build. */
export interface FakeAI {
  delay: number;
  mode: 'ok' | 'fail' | 'hang' | 'garbage' | 'some-bad-fields';
  box?: { x: number; y: number; width: number; height: number };
  calls: { hint: string; active: number }[];
  active: number;
}
declare global {
  interface Window {
    fakeAI: FakeAI;
  }
}

export const noopTagger: TaggerService = {
  available: true,
  async tag({ image, hint }) {
    const ai = window.fakeAI;
    ai.active++;
    ai.calls.push({ hint, active: ai.active });
    try {
      const { delay, mode, box } = ai;
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (mode === 'hang') await new Promise(() => {});
      if (mode === 'fail') throw new Error('Model unavailable');
      if (mode === 'garbage') return 'Looks like a lovely sweatshirt!';
      if (mode === 'some-bad-fields') return { details: { category: 'top', subcategory: 'spacesuit', warmth: 42, pinned: true } };

      const navy = measureColors(await readPixels(image))[0]?.family === 'navy';
      const details = navy
        ? { name: 'AI jeans', category: 'bottom', subcategory: 'jeans', formality: 2, warmth: 3, pattern: 'solid' }
        : {
            name: hint ? `AI: ${hint}` : 'AI green sweatshirt',
            category: 'top',
            subcategory: 'sweatshirt',
            formality: 1,
            warmth: 5,
            materials: ['cotton'],
          };
      return { details, garmentBox: box };
    } finally {
      ai.active--;
    }
  },
};
