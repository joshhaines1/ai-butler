/**
 * Drizzle mirror of supabase/migrations. The SQL migrations are the source of truth for the
 * database; keep this file in step with them. Row shapes are converted to and from the domain
 * types in packages/domain/src/schemas.ts by the API's services.
 */
import type { Analysis, Color, FieldSource, OutfitContext, Place, TripDay } from '@butler/domain/schemas';
import { sql } from 'drizzle-orm';
import { boolean, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const owner = () => uuid('user_id').notNull();
const createdAt = () => timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow();
const textArray = (name: string) => text(name).array().notNull().default(sql`'{}'`);

const detailColumns = () => ({
  name: text('name').notNull().default(''),
  description: text('description').notNull().default(''),
  subcategory: text('subcategory'),
  colors: jsonb('colors').$type<Color[]>().notNull().default([]),
  pattern: text('pattern'),
  materials: textArray('materials'),
  brand: text('brand').notNull().default(''),
  size: text('size').notNull().default(''),
  fit: text('fit'),
  formality: smallint('formality').notNull().default(3),
  warmth: smallint('warmth').notNull().default(3),
  waterResistant: boolean('water_resistant').notNull().default(false),
  seasons: textArray('seasons'),
  occasions: textArray('occasions'),
  tags: textArray('tags'),
  preferenceLevel: text('preference_level').notNull().default('normal'),
  pinned: boolean('pinned').notNull().default(false),
  imageId: text('image_id').notNull(),
  fieldSource: jsonb('field_source').$type<FieldSource>().notNull().default({}),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id').primaryKey(),
  name: text('name').notNull().default(''),
  addressAs: text('address_as').notNull().default(''),
  style: text('style').notNull().default(''),
  sizes: jsonb('sizes').$type<{ top: string; bottom: string; shoe: string }>().notNull(),
  fit: text('fit'),
  likedColors: textArray('liked_colors'),
  avoidedColors: textArray('avoided_colors'),
  temperatureTendency: text('temperature_tendency').notNull().default('neutral'),
  home: jsonb('home').$type<Place>(),
  units: text('units').notNull().default('C'),
  onboarded: boolean('onboarded').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }),
});

export const images = pgTable('images', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const garments = pgTable('garments', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  category: text('category').notNull(),
  ...detailColumns(),
  status: text('status').notNull().default('available'),
  isSample: boolean('is_sample').notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const drafts = pgTable('drafts', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  category: text('category'),
  ...detailColumns(),
  analysis: jsonb('analysis').$type<Analysis>().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const wearEvents = pgTable('wear_events', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  garmentIds: text('garment_ids').array().notNull(),
  wornAt: timestamp('worn_at', { withTimezone: true, mode: 'date' }).notNull(),
  context: jsonb('context').$type<OutfitContext>(),
  clearedPinIds: textArray('cleared_pin_ids'),
  launderedIds: textArray('laundered_ids'),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const savedLooks = pgTable('saved_looks', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  garmentIds: text('garment_ids').array().notNull(),
  name: text('name').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const trips = pgTable('trips', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  name: text('name').notNull(),
  destination: jsonb('destination').$type<Place>(),
  note: text('note').notNull().default(''),
  maxShoes: smallint('max_shoes').notNull(),
  maxOuterwear: smallint('max_outerwear').notNull(),
  includeLaundry: boolean('include_laundry').notNull().default(false),
  days: jsonb('days').$type<TripDay[]>().notNull(),
  packedIds: textArray('packed_ids'),
  missing: textArray('missing'),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const feedback = pgTable('feedback', {
  userId: owner(),
  id: text('id').notNull(),
  createdAt: createdAt(),
  garmentIds: text('garment_ids').array().notNull(),
  verdict: text('verdict').notNull(),
  reason: text('reason').notNull().default(''),
  context: jsonb('context').$type<OutfitContext>().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const rateLimits = pgTable('rate_limits', {
  userId: owner(),
  bucket: text('bucket').notNull(),
  windowStart: timestamp('window_start', { withTimezone: true, mode: 'date' }).notNull(),
  count: integer('count').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.bucket, t.windowStart] })]);
