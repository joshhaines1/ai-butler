import type { TaggerService } from '../contracts';

/** No vision model yet. The UI hides guessing rather than pretending, and still measures color. */
export const noopTagger: TaggerService = {
  available: false,
  tag: async () => ({ details: {} }),
};
