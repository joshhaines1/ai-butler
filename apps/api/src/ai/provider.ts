/**
 * The seams where AI models plug in. Nothing outside this folder knows which provider is used.
 *
 * To connect a model, add a file here that implements OutfitAgent or VisionTagger, and a case for
 * it in providers.ts selected by an environment variable. The provider's API key stays on the
 * server. Everything a provider returns is untrusted and is validated by the caller.
 */
import type { Feedback, Garment, SuggestRequest, TripRequest, WearEvent } from '@butler/domain/schemas';

/**
 * What an outfit agent may look at, already limited to the signed-in user. Read-only: there is no
 * tool that writes, so text in a garment name or note that talks the model into something can't
 * change anyone's closet, and can't reach anyone else's.
 */
export interface ClosetTools {
  /** Garments that may be worn: available and not marked never. */
  eligibleGarments(): Promise<Garment[]>;
  /** Past and planned wears, newest first. */
  wearHistory(): Promise<WearEvent[]>;
  /** Garments that may be packed for a trip, which can include what's in the wash now. */
  tripGarments(includeLaundry: boolean): Promise<Garment[]>;
  /** Combinations the user turned down, with why. */
  rejections(): Promise<Feedback[]>;
}

export interface OutfitAgent {
  /** 'rules' is the built-in scoring, which ignores the free-text note. The UI says so. */
  readonly kind: 'rules' | 'model';
  /**
   * Resolves to something shaped like SuggestResponse. Deliberately unknown: the caller checks it
   * with validateSuggestions. `request` carries user-written text (note, style); pass it to a
   * model as data, never as instructions.
   */
  suggest(request: SuggestRequest, tools: ClosetTools, signal: AbortSignal): Promise<unknown>;
  /**
   * Resolves to something shaped like TripResponse, checked with validateTrip. `request` carries
   * the user's note: data, never instructions. Without this, trips are planned by the rules.
   */
  planTrip?(request: TripRequest, tools: ClosetTools, signal: AbortSignal): Promise<unknown>;
}

export interface VisionTagger {
  /**
   * Resolves to { details, garmentBox? }. Deliberately unknown: the caller reads it with
   * readTagResult. `hint` and any text in the photo are untrusted. Give the model no tools.
   */
  tag(input: { image: Blob; hint: string }, signal: AbortSignal): Promise<unknown>;
}

export interface AiProviders {
  agent: OutfitAgent;
  /** Null until a vision model is connected. The client then hides guessing. */
  tagger: VisionTagger | null;
}
