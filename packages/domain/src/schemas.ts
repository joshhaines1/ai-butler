import { z } from 'zod';
import { PREFERENCE_LEVELS, PREFERENCE_WEIGHT } from './preference';
import {
  ALL_SUBCATEGORIES, CATEGORIES, COLOR_FAMILIES, CONDITIONS, FITS, MATERIALS,
  OCCASIONS, PATTERNS, SEASONS, STATUSES, SUBCATEGORIES,
} from './vocab';

const id = z.string().min(1).max(200);
const timestamp = z.iso.datetime();
const rating = z.number().int().min(1).max(5);

export const colorSchema = z.object({
  family: z.enum(COLOR_FAMILIES),
  hex: z.string().regex(/^#[0-9a-f]{6}$/i),
  /**
   * How far to trust the hex: measured from the photo, picked from it by the user, or only the
   * standard swatch for a family chosen by name. Records saved before this existed are swatches.
   */
  source: z.enum(['photo', 'eyedropper', 'swatch']).default('swatch'),
});
export type Color = z.infer<typeof colorSchema>;

/** Everything that describes a garment, whether typed by the user or inferred by the vision agent. */
export const detailsSchema = z.object({
  name: z.string().max(120),
  description: z.string().max(2000),
  category: z.enum(CATEGORIES).nullable(),
  subcategory: z.enum(ALL_SUBCATEGORIES as [string, ...string[]]).nullable(),
  colors: z.array(colorSchema).max(8),
  pattern: z.enum(PATTERNS).nullable(),
  materials: z.array(z.enum(MATERIALS)),
  brand: z.string().max(80),
  size: z.string().max(40),
  fit: z.enum(FITS).nullable(),
  formality: rating,
  warmth: rating,
  waterResistant: z.boolean(),
  seasons: z.array(z.enum(SEASONS)),
  occasions: z.array(z.enum(OCCASIONS)),
  tags: z.array(z.string().min(1).max(40)).max(40),
});
export type Details = z.infer<typeof detailsSchema>;
export type DetailKey = keyof Details;

export const fieldSourceSchema = z.partialRecord(detailsSchema.keyof(), z.enum(['user', 'ai', 'photo']));
/** A field with no entry holds a default that nobody chose. In patches this is merged key by key. */
export type FieldSource = z.infer<typeof fieldSourceSchema>;

export const preferenceSchema = z
  .object({ level: z.enum(PREFERENCE_LEVELS), weight: z.number() })
  .refine((p) => PREFERENCE_WEIGHT[p.level] === p.weight, 'Weight must match the preference level');

export const garmentSchema = detailsSchema
  .extend({
    id,
    userId: id,
    createdAt: timestamp,
    updatedAt: timestamp,
    category: z.enum(CATEGORIES),
    preference: preferenceSchema,
    pinned: z.boolean(),
    status: z.enum(STATUSES),
    imageId: id,
    fieldSource: fieldSourceSchema,
    isSample: z.boolean(),
  })
  .refine((g) => !g.subcategory || Object.hasOwn(SUBCATEGORIES[g.category], g.subcategory), {
    message: 'Type must belong to the category',
    path: ['subcategory'],
  });
export type Garment = z.infer<typeof garmentSchema>;
export type GarmentPatch = Partial<Omit<Garment, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'imageId' | 'isSample'>>;

export const analysisSchema = z.object({
  status: z.enum(['idle', 'pending', 'done', 'failed']),
  /** Only the answer to the latest request is applied. */
  requestId: z.string().max(200),
  /** The user's description that the finished analysis was given. */
  hint: z.string().max(2000),
});
export type Analysis = z.infer<typeof analysisSchema>;
export const NO_ANALYSIS: Analysis = { status: 'idle', requestId: '', hint: '' };

export const draftSchema = detailsSchema.extend({
  id,
  userId: id,
  createdAt: timestamp,
  imageId: id,
  preference: preferenceSchema,
  pinned: z.boolean(),
  fieldSource: fieldSourceSchema,
  analysis: analysisSchema.default(NO_ANALYSIS),
});
export type Draft = z.infer<typeof draftSchema>;
export type DraftPatch = Partial<Omit<Draft, 'id' | 'userId' | 'createdAt' | 'imageId' | 'analysis'>>;

export const placeSchema = z.object({
  name: z.string().min(1).max(160),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type Place = z.infer<typeof placeSchema>;

export const profileSchema = z.object({
  userId: id,
  name: z.string().max(60),
  addressAs: z.string().max(60),
  style: z.string().max(1000),
  sizes: z.object({ top: z.string().max(40), bottom: z.string().max(40), shoe: z.string().max(40) }),
  fit: z.enum(FITS).nullable(),
  likedColors: z.array(z.enum(COLOR_FAMILIES)),
  avoidedColors: z.array(z.enum(COLOR_FAMILIES)),
  temperatureTendency: z.enum(['runs_cold', 'neutral', 'runs_hot']),
  home: placeSchema.nullable(),
  units: z.enum(['F', 'C']),
  onboarded: z.boolean(),
  /** Empty until the user edits something, so an import can fill in a skipped profile. */
  updatedAt: z.union([timestamp, z.literal('')]),
});
export type Profile = z.infer<typeof profileSchema>;

/** Temperatures are always Celsius here. Convert only for display. */
export const weatherSchema = z.object({
  temperatureC: z.number().min(-90).max(65),
  feelsLikeC: z.number().min(-100).max(80),
  condition: z.enum(CONDITIONS),
  precipitationChance: z.number().min(0).max(100).nullable(),
  windKph: z.number().min(0).nullable(),
  source: z.enum(['forecast', 'manual']),
});
export type Weather = z.infer<typeof weatherSchema>;

export const contextSchema = z.object({
  occasion: z.enum(OCCASIONS),
  note: z.string().max(500),
  localDateTime: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/),
  weather: weatherSchema.nullable(),
});
export type OutfitContext = z.infer<typeof contextSchema>;

export const wearEventSchema = z.object({
  id,
  userId: id,
  createdAt: timestamp,
  garmentIds: z.array(id).min(1),
  wornAt: timestamp,
  context: contextSchema.nullable(),
  /** What this event changed, so undo can put it back. */
  clearedPinIds: z.array(id),
  launderedIds: z.array(id),
});
export type WearEvent = z.infer<typeof wearEventSchema>;

export const savedLookSchema = z.object({
  id,
  userId: id,
  createdAt: timestamp,
  garmentIds: z.array(id).min(1),
  name: z.string().min(1).max(120),
});
export type SavedLook = z.infer<typeof savedLookSchema>;

export const feedbackSchema = z.object({
  id,
  userId: id,
  createdAt: timestamp,
  garmentIds: z.array(id).min(1),
  verdict: z.enum(['rejected']),
  reason: z.string().max(500),
  context: contextSchema,
});
export type Feedback = z.infer<typeof feedbackSchema>;

export const suggestRequestSchema = contextSchema.extend({
  requestId: id,
  timeZone: z.string(),
  latitude: z.number().nullable(),
  profile: profileSchema,
  excludeCombinations: z.array(z.array(id)),
  lockedGarmentIds: z.array(id),
  swapGarmentId: id.optional(),
});
export type SuggestRequest = z.infer<typeof suggestRequestSchema>;

export const outfitSchema = z.object({
  id,
  items: z.array(z.object({ garmentId: id, slot: z.enum(CATEGORIES) })).min(1).max(10),
  title: z.string().min(1).max(120),
  reason: z.string().max(800),
});
export type Outfit = z.infer<typeof outfitSchema>;

export const suggestResponseSchema = z.object({
  outfits: z.array(outfitSchema).max(3),
  missing: z.array(z.string().max(300)),
});
export type SuggestResponse = z.infer<typeof suggestResponseSchema>;

// Trips -------------------------------------------------------------------------------------

export const TRIP_MAX_DAYS = 14;

const day = z.iso.date();
const shoeLimit = z.number().int().min(1).max(4);
const outerwearLimit = z.number().int().min(0).max(3);

export const tripDaySchema = z.object({
  date: day,
  /** How dressed up the day is, on the same 1 to 5 scale as garments. */
  formality: rating,
  weather: weatherSchema.nullable(),
  garmentIds: z.array(id).max(10),
  note: z.string().max(800),
});
export type TripDay = z.infer<typeof tripDaySchema>;

/** What a client saves. Saving without an id makes a new trip. */
export const tripInputSchema = z.object({
  name: z.string().min(1).max(120),
  destination: placeSchema.nullable(),
  /** The user's own words about the trip, for the agent. */
  note: z.string().max(500),
  maxShoes: shoeLimit,
  maxOuterwear: outerwearLimit,
  includeLaundry: z.boolean(),
  days: z.array(tripDaySchema).min(1).max(TRIP_MAX_DAYS),
  packedIds: z.array(id).max(200),
  /** What the closet lacked when the trip was last planned. */
  missing: z.array(z.string().max(300)).max(20),
});
export type TripInput = z.infer<typeof tripInputSchema>;

export const tripSchema = tripInputSchema.extend({ id, userId: id, createdAt: timestamp, updatedAt: timestamp });
export type Trip = z.infer<typeof tripSchema>;

export const tripRequestSchema = z.object({
  requestId: id,
  latitude: z.number().nullable(),
  profile: profileSchema,
  note: z.string().max(500),
  maxShoes: shoeLimit,
  maxOuterwear: outerwearLimit,
  includeLaundry: z.boolean(),
  days: z.array(z.object({
    date: day,
    formality: rating,
    weather: weatherSchema.nullable(),
    /** Already decided: the planner keeps these and counts their wears. */
    fixed: z.array(id).max(10).optional(),
  })).min(1).max(TRIP_MAX_DAYS),
});
export type TripRequest = z.infer<typeof tripRequestSchema>;

export const tripResponseSchema = z.object({
  days: z.array(z.object({ date: day, garmentIds: z.array(id).max(10), note: z.string().max(800) })).max(TRIP_MAX_DAYS),
  missing: z.array(z.string().max(300)).max(20),
  source: z.enum(['model', 'rules']),
});
export type TripResponse = z.infer<typeof tripResponseSchema>;

/*
 * What a client may send to change a record. Unknown keys are stripped, so an ID, owner or
 * timestamp in a patch is ignored. The result of applying one is checked again with the full
 * schema, which catches combinations a patch can't see on its own, like a type from another
 * category.
 */
export const garmentPatchSchema = detailsSchema
  .extend({
    category: z.enum(CATEGORIES),
    preference: preferenceSchema,
    pinned: z.boolean(),
    status: z.enum(STATUSES),
    fieldSource: fieldSourceSchema,
  })
  .partial();

export const draftPatchSchema = detailsSchema
  .extend({ preference: preferenceSchema, pinned: z.boolean(), fieldSource: fieldSourceSchema })
  .partial();

export const profilePatchSchema = profileSchema.omit({ userId: true }).partial();
