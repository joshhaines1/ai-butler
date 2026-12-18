import type { CopyKey } from '@butler/domain/batch';
import type { Editable } from '@butler/domain/garments';
import type {
  Color, Details, Draft, DraftPatch, Feedback, Garment, GarmentPatch, OutfitContext, Place,
  Profile, SavedLook, SuggestRequest, Trip, TripInput, TripRequest, WearEvent, Weather,
} from '@butler/domain/schemas';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface AuthService {
  /** True for the local stand-in, which separates profiles on one browser and protects nothing. */
  readonly isDemo: boolean;
  current(): Promise<User | null>;
  signUp(input: { name: string; email: string; password: string }): Promise<User>;
  signIn(input: { email: string; password: string }): Promise<User>;
  signOut(): Promise<void>;
  /** Fires when the session changes elsewhere, for example in another tab. */
  subscribe(listener: () => void): () => void;
}

export interface ProfileService {
  get(): Promise<Profile>;
  update(patch: Partial<Omit<Profile, 'userId'>>): Promise<Profile>;
}

export interface PreparedImage {
  full: Blob;
  thumb: Blob;
}

export interface NewGarment {
  details: Partial<Details> & Pick<Garment, 'category'>;
  image: PreparedImage;
  isSample?: boolean;
}

export interface ClosetService {
  list(): Promise<Garment[]>;
  createMany(items: NewGarment[]): Promise<void>;
  /** Applies the patch to the latest record with applyEdit, atomically. */
  update(ids: string[], patch: GarmentPatch): Promise<void>;
  remove(ids: string[]): Promise<void>;
  removeSamples(): Promise<void>;
}

export interface DraftService {
  list(): Promise<Draft[]>;
  create(image: PreparedImage, options?: { colors?: Color[]; analyze?: boolean }): Promise<Draft>;
  /** Uses applyEdit, atomically. An edit that arrives just after commit lands on the garment. */
  update(ids: string[], patch: DraftPatch): Promise<void>;
  /** Copies with copyPatch against the latest records. Resolves to how many changed. */
  copyToOthers(source: Editable & { id: string }, keys: readonly CopyKey[], replaceGuesses: boolean): Promise<number>;
  requestAnalysis(id: string): Promise<void>;
  /** Ignored unless requestId is still the latest. A null result means it failed. */
  finishAnalysis(
    id: string,
    requestId: string,
    result: { details: Partial<Details>; colors: Color[] | null; hint: string } | null,
  ): Promise<void>;
  /** Turns a draft into a garment. Safe to retry. */
  commit(id: string): Promise<void>;
  discard(id: string): Promise<void>;
}

export interface ImageService {
  get(id: string, size: 'full' | 'thumb'): Promise<Blob | null>;
}

export interface WearService {
  list(): Promise<WearEvent[]>;
  record(input: { garmentIds: string[]; wornAt: string; context: OutfitContext | null }): Promise<WearEvent>;
  /** Moves the tops, bottoms and one-pieces of a wear: all of them, or only those in `garmentIds`. */
  sendToLaundry(eventId: string, garmentIds?: string[]): Promise<void>;
  undo(eventId: string): Promise<void>;
}

export interface LookService {
  list(): Promise<SavedLook[]>;
  save(input: { garmentIds: string[]; name: string }): Promise<SavedLook>;
  remove(id: string): Promise<void>;
}

export interface TripService {
  /** Newest first. */
  list(): Promise<Trip[]>;
  /** With an id, replaces that trip. Without one, makes a new trip. */
  save(input: TripInput & { id?: string }): Promise<Trip>;
  remove(id: string): Promise<void>;
}

export interface FeedbackService {
  list(): Promise<Feedback[]>;
  add(input: Omit<Feedback, 'id' | 'userId' | 'createdAt'>): Promise<Feedback>;
  remove(id: string): Promise<void>;
}

export interface ButlerService {
  readonly isDemo: boolean;
  /** Deliberately unknown: validate with validateSuggestions before use. */
  suggestOutfits(request: SuggestRequest, signal?: AbortSignal): Promise<unknown>;
  /** Deliberately unknown too: validate with validateTrip before use. */
  planTrip(request: TripRequest, signal?: AbortSignal): Promise<unknown>;
}

export interface TaggerService {
  /** False until a vision model is connected. */
  readonly available: boolean;
  /**
   * hint is the user's own description, or empty to guess from the photo alone.
   * Resolves to { details, garmentBox? }. Deliberately unknown: read it with readTagResult.
   */
  tag(input: { image: Blob; hint: string }, signal: AbortSignal): Promise<unknown>;
}

export interface BackupService {
  export(): Promise<Blob>;
  import(file: Blob): Promise<{ imported: number; skipped: number }>;
}

/** Everything here is scoped to one user. */
export interface UserServices {
  profile: ProfileService;
  closet: ClosetService;
  drafts: DraftService;
  images: ImageService;
  wears: WearService;
  looks: LookService;
  feedback: FeedbackService;
  trips: TripService;
  butler: ButlerService;
  tagger: TaggerService;
  /** Only where the closet lives in the browser, for moving it between browsers. */
  backup?: BackupService;
}

export interface Forecast {
  timeZone: string;
  /** Wall-clock time at the destination ("2026-12-16T09:00") to conditions. */
  hours: Record<string, Weather>;
}

export interface WeatherService {
  search(query: string, signal?: AbortSignal): Promise<Place[]>;
  forecast(place: Place, signal?: AbortSignal): Promise<Forecast>;
}

export interface Services {
  /** Where the closet lives, which decides how the UI treats being offline. */
  readonly dataLocation: 'browser' | 'server';
  auth: AuthService;
  weather: WeatherService;
  forUser(userId: string): UserServices;
}
