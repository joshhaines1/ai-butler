import { readTagResult } from '@butler/domain/analysis';
import { isEligible } from '@butler/domain/garments';
import { InvalidAgentResponse, validateSuggestions } from '@butler/domain/outfits';
import type { Garment, SuggestRequest, SuggestResponse, TripRequest, TripResponse } from '@butler/domain/schemas';
import { planTrip as planByRules, usableForTrip, validateTrip } from '@butler/domain/trip';
import { withUser, type Database } from '../db/client';
import { ApiError } from '../errors';
import { createRepository } from '../repository';
import type { ClosetTools, OutfitAgent, VisionTagger } from './provider';

const AGENT_TIMEOUT_MS = 45_000;
/** A whole trip is a bigger answer than one day's outfits. */
const TRIP_TIMEOUT_MS = 90_000;
const TAGGER_TIMEOUT_MS = 30_000;

/**
 * Read-only tools scoped to one user. Each call is its own short transaction, so nothing is held
 * open while a model thinks, and each answer is kept for the rest of the request.
 */
function closetTools(db: Database, userId: string): ClosetTools & { allGarments(): Promise<Garment[]> } {
  const read = <T>(fn: (repo: ReturnType<typeof createRepository>) => Promise<T>) =>
    withUser(db, userId, (tx) => fn(createRepository(tx, userId)));
  const once = <T>(load: () => Promise<T>) => {
    let value: Promise<T> | undefined;
    return () => (value ??= load());
  };
  const allGarments = once(() => read((r) => r.closet.list()));
  return {
    allGarments,
    eligibleGarments: async () => (await allGarments()).filter(isEligible),
    tripGarments: async (includeLaundry) => (await allGarments()).filter((g) => usableForTrip(g, includeLaundry)),
    wearHistory: once(() => read((r) => r.wears.list())),
    rejections: once(() => read((r) => r.feedback.list())),
  };
}

const timeoutError = (what: string) => new ApiError(504, 'ai_timeout', `${what} took too long. Please try again.`);

/**
 * Runs a provider with a deadline. A provider's own failure (its service is down, it refused)
 * becomes a 502 with a plain message, and the details go to the log, not the user.
 */
async function callProvider<T>(ms: number, outer: AbortSignal, what: string, run: (signal: AbortSignal) => Promise<T>) {
  const signal = AbortSignal.any([outer, AbortSignal.timeout(ms)]);
  try {
    return await run(signal);
  } catch (error) {
    if (signal.aborted && !outer.aborted) throw timeoutError(what);
    if (outer.aborted || error instanceof ApiError) throw error;
    console.error(`${what} failed`, error);
    throw new ApiError(502, 'ai_unavailable', `${what} isn’t available right now. Please try again.`);
  }
}

/**
 * Asks the agent, checks every outfit against the user's real closet with the same
 * validateSuggestions the client uses, and asks once more if nothing usable came back.
 */
export async function suggestOutfits(
  options: { db: Database; userId: string; agent: OutfitAgent; signal: AbortSignal },
  clientRequest: SuggestRequest,
): Promise<SuggestResponse> {
  const { db, userId, agent, signal } = options;
  const tools = closetTools(db, userId);
  // The profile comes from the database, not from what the client sent.
  const profile = await withUser(db, userId, (tx) => createRepository(tx, userId).profile.get({ name: '', units: clientRequest.profile.units }));
  const request: SuggestRequest = { ...clientRequest, profile };

  for (let attempt = 0; ; attempt++) {
    const raw = await callProvider(AGENT_TIMEOUT_MS, signal, 'The butler', (s) => agent.suggest(request, tools, s));
    try {
      return validateSuggestions(raw, request, await tools.allGarments());
    } catch (error) {
      if (!(error instanceof InvalidAgentResponse)) throw error;
      if (attempt >= 1) throw new ApiError(502, 'invalid_agent_response', error.message);
    }
  }
}

/**
 * Plans a trip with the agent and checks it against the closet and the rewear rules. If the agent
 * fails or breaks a rule twice, the built-in rules plan it instead, and the answer says so.
 */
export async function planTrip(
  options: { db: Database; userId: string; agent: OutfitAgent; signal: AbortSignal },
  clientRequest: TripRequest,
): Promise<TripResponse> {
  const { db, userId, agent, signal } = options;
  const tools = closetTools(db, userId);
  const profile = await withUser(db, userId, (tx) => createRepository(tx, userId).profile.get({ name: '', units: clientRequest.profile.units }));
  const request: TripRequest = { ...clientRequest, profile };
  const garments = await tools.allGarments();

  for (let attempt = 0; agent.planTrip && attempt < 2; attempt++) {
    try {
      const raw = await callProvider(TRIP_TIMEOUT_MS, signal, 'The butler', (s) => agent.planTrip!(request, tools, s));
      return validateTrip(raw, request, garments);
    } catch (error) {
      if (signal.aborted) throw error;
      // A rule-breaking answer is worth one more try. A failed call isn't worth another wait.
      if (!(error instanceof InvalidAgentResponse)) break;
      console.error('The trip plan broke a rule', { attempt });
    }
  }
  return planByRules(garments, request);
}

/** Runs the tagger and keeps only what readTagResult accepts. */
export async function tagPhoto(
  options: { tagger: VisionTagger; signal: AbortSignal },
  input: { image: Blob; hint: string },
) {
  const raw = await callProvider(TAGGER_TIMEOUT_MS, options.signal, 'The tagger', (s) => options.tagger.tag(input, s));
  let result;
  try {
    result = readTagResult(raw);
  } catch {
    throw new ApiError(502, 'invalid_tagger_response', "The tagger's answer couldn't be read.");
  }
  return { details: result.details, ...(result.box ? { garmentBox: result.box } : {}) };
}
