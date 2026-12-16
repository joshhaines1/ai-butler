import { combinationKey, isEligible } from './garments';
import { suggestResponseSchema, type Garment, type SuggestRequest, type SuggestResponse } from './schemas';

export class InvalidAgentResponse extends Error {
  constructor() {
    super("The butler's answer didn't match your closet, so I haven't shown it. Please try again.");
    this.name = 'InvalidAgentResponse';
  }
}

/**
 * The last line of defense between any agent and the screen. An outfit is dropped if it names
 * an unknown, excluded or mis-slotted garment, or ignores the request's constraints.
 */
export function validateSuggestions(raw: unknown, request: SuggestRequest, garments: Garment[]): SuggestResponse {
  const parsed = suggestResponseSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAgentResponse();

  const eligible = new Map(garments.filter(isEligible).map((g) => [g.id, g]));
  const seen = new Set(request.excludeCombinations.map(combinationKey));

  const outfits = parsed.data.outfits.filter(({ items }) => {
    const ids = items.map((item) => item.garmentId);
    if (new Set(ids).size !== ids.length) return false;
    if (!items.every((item) => eligible.get(item.garmentId)?.category === item.slot)) return false;
    if (request.swapGarmentId && ids.includes(request.swapGarmentId)) return false;
    if (!request.lockedGarmentIds.every((id) => ids.includes(id))) return false;

    const key = combinationKey(ids);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (parsed.data.outfits.length && !outfits.length) throw new InvalidAgentResponse();
  return { outfits, missing: parsed.data.missing };
}
