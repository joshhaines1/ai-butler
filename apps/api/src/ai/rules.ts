import { randomUUID } from 'node:crypto';
import { suggest } from '@butler/domain/butler';
import type { OutfitAgent } from './provider';

/** The scoring rules from the domain package, the same ones the demo runs in the browser. */
export const rulesAgent: OutfitAgent = {
  kind: 'rules',
  async suggest(request, tools) {
    const [garments, wears] = await Promise.all([tools.eligibleGarments(), tools.wearHistory()]);
    return suggest(garments, wears, request, randomUUID);
  },
};
