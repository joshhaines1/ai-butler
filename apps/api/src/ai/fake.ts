import type { VisionTagger } from './provider';

/**
 * A stand-in vision model for browser tests of the full backend. It ignores the pixels and always
 * guesses a sweatshirt, after a delay, so tests can type while it "thinks". It also returns a few
 * invalid fields, which must be dropped. Only selectable with BUTLER_ALLOW_FAKE_AI=true.
 */
export function fakeTagger(delayMs: number): VisionTagger {
  return {
    async tag({ hint }, signal) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(signal.reason);
        }, { once: true });
      });
      if (hint.includes('[fail]')) throw new Error('The fake model was asked to fail.');
      return {
        details: {
          name: hint ? `AI: ${hint}` : 'AI green sweatshirt',
          category: 'top', subcategory: 'sweatshirt', formality: 1, warmth: 5, materials: ['cotton'],
          // Not details, or not in the vocabulary. readTagResult drops them.
          pinned: true, pattern: 'spacesuit',
        },
        garmentBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
      };
    },
  };
}
