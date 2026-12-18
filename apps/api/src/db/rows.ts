/**
 * Converts between database rows and the domain records the client sees. Reads are parsed with
 * the domain schemas, so a row that somehow drifted from the rules fails loudly here instead of
 * reaching the UI.
 */
import { preferenceOf } from '@butler/domain/preference';
import {
  draftSchema, feedbackSchema, garmentSchema, profileSchema, savedLookSchema, tripSchema, wearEventSchema,
  type Details, type Draft, type Feedback, type Garment, type Profile, type SavedLook, type Trip, type WearEvent,
} from '@butler/domain/schemas';
import type { drafts, feedback, garments, profiles, savedLooks, wearEvents, trips } from './schema';

type GarmentRow = typeof garments.$inferSelect;
type DraftRow = typeof drafts.$inferSelect;
type ProfileRow = typeof profiles.$inferSelect;

const iso = (date: Date) => date.toISOString();

function detailsFrom(row: GarmentRow | DraftRow) {
  return {
    name: row.name, description: row.description, subcategory: row.subcategory, colors: row.colors,
    pattern: row.pattern, materials: row.materials, brand: row.brand, size: row.size, fit: row.fit,
    formality: row.formality, warmth: row.warmth, waterResistant: row.waterResistant, seasons: row.seasons,
    occasions: row.occasions, tags: row.tags,
    preference: preferenceOf(row.preferenceLevel as Garment['preference']['level']),
    pinned: row.pinned, imageId: row.imageId, fieldSource: row.fieldSource,
  };
}

function detailsTo(item: Omit<Details, 'category'> & Pick<Garment, 'preference' | 'pinned' | 'imageId' | 'fieldSource'>) {
  return {
    name: item.name, description: item.description, subcategory: item.subcategory, colors: item.colors,
    pattern: item.pattern, materials: item.materials, brand: item.brand, size: item.size, fit: item.fit,
    formality: item.formality, warmth: item.warmth, waterResistant: item.waterResistant, seasons: item.seasons,
    occasions: item.occasions, tags: item.tags, preferenceLevel: item.preference.level, pinned: item.pinned,
    imageId: item.imageId, fieldSource: item.fieldSource,
  };
}

export const garmentFromRow = (row: GarmentRow): Garment =>
  garmentSchema.parse({
    ...detailsFrom(row),
    id: row.id, userId: row.userId, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
    category: row.category, status: row.status, isSample: row.isSample,
  });

export const garmentToRow = (g: Garment): typeof garments.$inferInsert => ({
  ...detailsTo(g),
  userId: g.userId, id: g.id, createdAt: new Date(g.createdAt), updatedAt: new Date(g.updatedAt),
  category: g.category, status: g.status, isSample: g.isSample,
});

export const draftFromRow = (row: DraftRow): Draft =>
  draftSchema.parse({
    ...detailsFrom(row),
    id: row.id, userId: row.userId, createdAt: iso(row.createdAt), category: row.category, analysis: row.analysis,
  });

export const draftToRow = (d: Draft): typeof drafts.$inferInsert => ({
  ...detailsTo(d),
  userId: d.userId, id: d.id, createdAt: new Date(d.createdAt), category: d.category, analysis: d.analysis,
});

export const profileFromRow = (row: ProfileRow): Profile =>
  profileSchema.parse({
    userId: row.userId, name: row.name, addressAs: row.addressAs, style: row.style, sizes: row.sizes, fit: row.fit,
    likedColors: row.likedColors, avoidedColors: row.avoidedColors, temperatureTendency: row.temperatureTendency,
    home: row.home, units: row.units, onboarded: row.onboarded, updatedAt: row.updatedAt ? iso(row.updatedAt) : '',
  });

export const profileToRow = (p: Profile): typeof profiles.$inferInsert => ({
  userId: p.userId, name: p.name, addressAs: p.addressAs, style: p.style, sizes: p.sizes, fit: p.fit,
  likedColors: p.likedColors, avoidedColors: p.avoidedColors, temperatureTendency: p.temperatureTendency,
  home: p.home, units: p.units, onboarded: p.onboarded, updatedAt: p.updatedAt ? new Date(p.updatedAt) : null,
});

export const wearFromRow = (row: typeof wearEvents.$inferSelect): WearEvent =>
  wearEventSchema.parse({ ...row, createdAt: iso(row.createdAt), wornAt: iso(row.wornAt) });

export const lookFromRow = (row: typeof savedLooks.$inferSelect): SavedLook =>
  savedLookSchema.parse({ ...row, createdAt: iso(row.createdAt) });

export const feedbackFromRow = (row: typeof feedback.$inferSelect): Feedback =>
  feedbackSchema.parse({ ...row, createdAt: iso(row.createdAt) });

export const tripFromRow = (row: typeof trips.$inferSelect): Trip =>
  tripSchema.parse({ ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) });
