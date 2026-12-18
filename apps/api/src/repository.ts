/**
 * The closet rules, on Postgres. A port of apps/web/src/services/local/repository.ts that keeps
 * its behaviour exactly: the shared contract suite runs against both.
 *
 * Every function runs inside one withUser transaction, so RLS scopes it to the caller, and reads
 * the rows it edits with FOR UPDATE, so two edits to the same record queue rather than one
 * silently undoing the other. Photos are handled by the routes, outside the transaction.
 */
import { randomUUID } from 'node:crypto';
import { copyPatch, type CopyKey } from '@butler/domain/batch';
import { applyEdit, displayName, emptyDetails, mergeSuggestedTags, newDraft, type Edit, type Editable } from '@butler/domain/garments';
import { preferenceOf } from '@butler/domain/preference';
import {
  NO_ANALYSIS, draftSchema, feedbackSchema, garmentSchema, profileSchema, savedLookSchema, tripSchema, wearEventSchema,
  type Color, type Details, type Draft, type DraftPatch, type Feedback, type Garment, type GarmentPatch,
  type OutfitContext, type Profile, type TripInput, type WearEvent,
} from '@butler/domain/schemas';
import { subcategoryDefaults } from '@butler/domain/vocab';
import { and, arrayContained, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import type { Tx } from './db/client';
import {
  draftFromRow, draftToRow, feedbackFromRow, garmentFromRow, garmentToRow, lookFromRow, profileFromRow, profileToRow,
  tripFromRow, wearFromRow,
} from './db/rows';
import { drafts, feedback, garments, images, profiles, savedLooks, trips, wearEvents } from './db/schema';
import { ApiError } from './errors';

const newId = () => randomUUID();
const now = () => new Date().toISOString();

export interface NewGarmentInput {
  details: Partial<Details> & Pick<Garment, 'category'>;
  isSample?: boolean;
}

/** What a new profile starts with, from the account and the request. */
export interface ProfileDefaults {
  name: string;
  units: 'F' | 'C';
}

export function createRepository(tx: Tx, userId: string) {
  const mine = <T extends typeof garments | typeof drafts | typeof wearEvents | typeof savedLooks | typeof feedback | typeof trips>(table: T) =>
    eq(table.userId, userId);

  async function lockGarments(ids: string[]): Promise<Garment[]> {
    if (!ids.length) return [];
    const rows = await tx.select().from(garments).where(and(mine(garments), inArray(garments.id, ids))).for('update');
    return rows.map(garmentFromRow);
  }

  async function lockDraft(id: string): Promise<Draft | null> {
    const [row] = await tx.select().from(drafts).where(and(mine(drafts), eq(drafts.id, id))).for('update');
    return row ? draftFromRow(row) : null;
  }

  async function lockWear(id: string): Promise<WearEvent | null> {
    const [row] = await tx.select().from(wearEvents).where(and(mine(wearEvents), eq(wearEvents.id, id))).for('update');
    return row ? wearFromRow(row) : null;
  }

  const editGarment = (g: Garment, patch: object) =>
    garmentSchema.parse({
      ...applyEdit(g, patch as Edit<Garment>),
      id: g.id, userId, imageId: g.imageId, createdAt: g.createdAt, isSample: g.isSample,
      updatedAt: now(),
    });

  const editDraft = (d: Draft, patch: object) =>
    draftSchema.parse({
      ...applyEdit(d, patch as Edit<Draft>),
      id: d.id, userId, imageId: d.imageId, createdAt: d.createdAt, analysis: d.analysis,
    });

  // The owner and ID are what the row is found by, never what an update changes.
  async function saveGarments(list: Garment[]) {
    for (const g of list) {
      const values: Partial<ReturnType<typeof garmentToRow>> = garmentToRow(g);
      delete values.userId;
      delete values.id;
      await tx.update(garments).set(values).where(and(mine(garments), eq(garments.id, g.id)));
    }
  }

  async function saveDraft(d: Draft) {
    const values: Partial<ReturnType<typeof draftToRow>> = draftToRow(d);
    delete values.userId;
    delete values.id;
    await tx.update(drafts).set(values).where(and(mine(drafts), eq(drafts.id, d.id)));
  }

  async function getProfile(defaults: ProfileDefaults, lock = false): Promise<Profile> {
    const query = tx.select().from(profiles).where(eq(profiles.userId, userId));
    const [row] = lock ? await query.for('update') : await query;
    if (row) return profileFromRow(row);
    return {
      userId,
      name: defaults.name,
      addressAs: '',
      style: '',
      sizes: { top: '', bottom: '', shoe: '' },
      fit: null,
      likedColors: [],
      avoidedColors: [],
      temperatureTendency: 'neutral',
      home: null,
      units: defaults.units,
      onboarded: false,
      updatedAt: '',
    };
  }

  return {
    profile: {
      get: (defaults: ProfileDefaults) => getProfile(defaults),

      async update(patch: Partial<Omit<Profile, 'userId'>>, defaults: ProfileDefaults) {
        // Skipping onboarding isn't an edit, so it leaves updatedAt alone.
        const edited = Object.keys(patch).some((key) => key !== 'onboarded');
        const current = await getProfile(defaults, true);
        const next = profileSchema.parse({ ...current, ...patch, userId, updatedAt: edited ? now() : current.updatedAt });
        const row = profileToRow(next);
        await tx.insert(profiles).values(row).onConflictDoUpdate({ target: profiles.userId, set: row });
        return next;
      },
    },

    closet: {
      async list() {
        const rows = await tx.select().from(garments).where(mine(garments)).orderBy(desc(garments.createdAt));
        return rows.map(garmentFromRow);
      },

      /** imageIds[i] is the already-stored photo for items[i]. */
      async createMany(items: NewGarmentInput[], imageIds: string[]) {
        const start = Date.now();
        const list = items.map(({ details, isSample = false }, index) => {
          // A millisecond apart, so "newest" lists a batch in the order it was given.
          const createdAt = new Date(start - index).toISOString();
          const merged = { ...emptyDetails(), ...subcategoryDefaults(details.category, details.subcategory ?? null), ...details };
          return garmentSchema.parse({
            ...merged,
            name: displayName(merged),
            id: newId(), userId, createdAt, updatedAt: createdAt,
            preference: preferenceOf('normal'), pinned: false, status: 'available',
            imageId: imageIds[index], fieldSource: {}, isSample,
          });
        });
        if (!list.length) return;
        await tx.insert(images).values(imageIds.map((id) => ({ userId, id })));
        await tx.insert(garments).values(list.map(garmentToRow));
      },

      async update(ids: string[], patch: GarmentPatch) {
        await saveGarments((await lockGarments(ids)).map((g) => editGarment(g, patch)));
      },

      /** Resolves to the photos to delete once the transaction commits. */
      async remove(ids: string[]): Promise<string[]> {
        const list = await lockGarments(ids);
        if (!list.length) return [];
        await tx.delete(garments).where(and(mine(garments), inArray(garments.id, list.map((g) => g.id))));
        await tx.delete(images).where(and(eq(images.userId, userId), inArray(images.id, list.map((g) => g.imageId))));
        return list.map((g) => g.imageId);
      },

      async removeSamples(): Promise<string[]> {
        const samples = await tx.select({ id: garments.id, imageId: garments.imageId }).from(garments)
          .where(and(mine(garments), eq(garments.isSample, true))).for('update');
        if (!samples.length) return [];
        const ids = samples.map((g) => g.id);
        // Records that mix sample and real clothes stay.
        await tx.delete(wearEvents).where(and(mine(wearEvents), arrayContained(wearEvents.garmentIds, ids)));
        await tx.delete(savedLooks).where(and(mine(savedLooks), arrayContained(savedLooks.garmentIds, ids)));
        await tx.delete(feedback).where(and(mine(feedback), arrayContained(feedback.garmentIds, ids)));
        // A trip is a plan the user made, so it stays, without the sample pieces.
        const sampleIds = new Set(ids);
        const real = (list: string[]) => list.filter((id) => !sampleIds.has(id));
        for (const row of await tx.select().from(trips).where(mine(trips)).for('update')) {
          await tx.update(trips)
            .set({ days: row.days.map((day) => ({ ...day, garmentIds: real(day.garmentIds) })), packedIds: real(row.packedIds) })
            .where(and(mine(trips), eq(trips.id, row.id)));
        }
        await tx.delete(garments).where(and(mine(garments), inArray(garments.id, ids)));
        await tx.delete(images).where(and(eq(images.userId, userId), inArray(images.id, samples.map((g) => g.imageId))));
        return samples.map((g) => g.imageId);
      },
    },

    drafts: {
      async list() {
        const rows = await tx.select().from(drafts).where(mine(drafts)).orderBy(asc(drafts.createdAt));
        return rows.map(draftFromRow);
      },

      async create(imageId: string, { colors = [], analyze = false }: { colors?: Color[]; analyze?: boolean }) {
        const draft = draftSchema.parse({
          ...newDraft(newId(), userId, imageId),
          colors,
          fieldSource: colors.length ? { colors: 'photo' } : {},
          analysis: analyze ? { status: 'pending', requestId: newId(), hint: '' } : NO_ANALYSIS,
        });
        await tx.insert(images).values({ userId, id: imageId });
        await tx.insert(drafts).values(draftToRow(draft));
        return draft;
      },

      async update(ids: string[], patch: DraftPatch) {
        for (const id of ids) {
          const draft = await lockDraft(id);
          if (draft) {
            await saveDraft(editDraft(draft, patch));
            continue;
          }
          // Committed a moment ago, for example typing and then tapping "Save all" straight away.
          const [garment] = await lockGarments([id]);
          if (garment) await saveGarments([editGarment(garment, patch)]);
        }
      },

      async copyToOthers(source: Editable & { id: string }, keys: readonly CopyKey[], replaceGuesses: boolean) {
        const rows = await tx.select().from(drafts).where(mine(drafts)).for('update');
        let changed = 0;
        for (const target of rows.map(draftFromRow)) {
          if (target.id === source.id) continue;
          const patch = copyPatch(source, target, keys, replaceGuesses);
          if (!Object.keys(patch).length) continue;
          await saveDraft(editDraft(target, patch));
          changed++;
        }
        return changed;
      },

      async requestAnalysis(id: string) {
        const draft = await lockDraft(id);
        if (!draft) return;
        await saveDraft({ ...draft, analysis: { ...draft.analysis, status: 'pending', requestId: newId() } });
      },

      async finishAnalysis(
        id: string,
        requestId: string,
        result: { details: Partial<Details>; colors: Color[] | null; hint: string } | null,
      ) {
        // Merge into the record as it is now, not as it was when the model was asked.
        const draft = await lockDraft(id);
        if (draft?.analysis.status !== 'pending' || draft.analysis.requestId !== requestId) return;
        if (!result) {
          await saveDraft({ ...draft, analysis: { ...draft.analysis, status: 'failed' } });
          return;
        }
        const patch = mergeSuggestedTags(draft, result.details);
        if (result.colors?.length && draft.fieldSource.colors !== 'user') {
          patch.colors = result.colors;
          patch.fieldSource = { ...patch.fieldSource, colors: 'photo' };
        }
        await saveDraft({ ...editDraft(draft, patch), analysis: { status: 'done', requestId, hint: result.hint } });
      },

      async commit(id: string) {
        const draft = await lockDraft(id);
        if (!draft) return; // Already committed, or not this user's.
        if (!draft.category) throw new ApiError(400, 'category_required', 'Choose a category first.');
        const garment = garmentSchema.parse({
          ...draft,
          name: displayName(draft),
          status: 'available',
          isSample: false,
          createdAt: now(),
          updatedAt: now(),
        });
        await tx.delete(drafts).where(and(mine(drafts), eq(drafts.id, id)));
        await tx.insert(garments).values(garmentToRow(garment));
      },

      /** Resolves to the photo to delete once the transaction commits. */
      async discard(id: string): Promise<string | null> {
        const draft = await lockDraft(id);
        if (!draft) return null;
        await tx.delete(drafts).where(and(mine(drafts), eq(drafts.id, id)));
        await tx.delete(images).where(and(eq(images.userId, userId), eq(images.id, draft.imageId)));
        return draft.imageId;
      },
    },

    images: {
      async exists(id: string) {
        const [row] = await tx.select({ id: images.id }).from(images).where(and(eq(images.userId, userId), eq(images.id, id)));
        return !!row;
      },
    },

    wears: {
      async list() {
        const rows = await tx.select().from(wearEvents).where(mine(wearEvents)).orderBy(desc(wearEvents.wornAt));
        return rows.map(wearFromRow);
      },

      async record(input: { garmentIds: string[]; wornAt: string; context: OutfitContext | null }) {
        const list = await lockGarments(input.garmentIds);
        if (!list.length) throw new ApiError(409, 'garments_gone', 'Those clothes are no longer in your closet.');
        // In the order given, as the local store keeps them.
        const byId = new Map(list.map((g) => [g.id, g]));
        const found = [...new Set(input.garmentIds)].map((id) => byId.get(id)).filter((g): g is Garment => !!g);
        const pinned = found.filter((g) => g.pinned);
        const event = wearEventSchema.parse({
          id: newId(), userId, createdAt: now(),
          garmentIds: found.map((g) => g.id),
          wornAt: input.wornAt, context: input.context,
          clearedPinIds: pinned.map((g) => g.id), launderedIds: [],
        });
        await tx.insert(wearEvents).values({ ...event, createdAt: new Date(event.createdAt), wornAt: new Date(event.wornAt) });
        await saveGarments(pinned.map((g) => ({ ...g, pinned: false, updatedAt: now() })));
        return event;
      },

      async sendToLaundry(eventId: string, garmentIds?: string[]) {
        const event = await lockWear(eventId);
        if (!event) return;
        // Shoes and accessories rarely go in the wash after one wear.
        const moving = (await lockGarments(event.garmentIds)).filter(
          (g) => g.status === 'available' && ['top', 'bottom', 'one_piece'].includes(g.category) && (!garmentIds || garmentIds.includes(g.id)),
        );
        await saveGarments(moving.map((g) => ({ ...g, status: 'laundry' as const, updatedAt: now() })));
        const launderedIds = [...new Set([...event.launderedIds, ...moving.map((g) => g.id)])];
        await tx.update(wearEvents).set({ launderedIds }).where(and(mine(wearEvents), eq(wearEvents.id, eventId)));
      },

      async undo(eventId: string) {
        const event = await lockWear(eventId);
        if (!event) return;
        // Leave anything a later wear sent to the wash.
        const later = await tx.select({ launderedIds: wearEvents.launderedIds }).from(wearEvents)
          .where(and(mine(wearEvents), gt(wearEvents.wornAt, new Date(event.wornAt))));
        const dirtiedLater = new Set(later.flatMap((w) => w.launderedIds));
        const restored = (await lockGarments(event.garmentIds)).map((g): Garment => ({
          ...g,
          pinned: g.pinned || event.clearedPinIds.includes(g.id),
          status: g.status === 'laundry' && event.launderedIds.includes(g.id) && !dirtiedLater.has(g.id) ? 'available' : g.status,
          updatedAt: now(),
        }));
        await saveGarments(restored);
        await tx.delete(wearEvents).where(and(mine(wearEvents), eq(wearEvents.id, eventId)));
      },
    },

    looks: {
      async list() {
        const rows = await tx.select().from(savedLooks).where(mine(savedLooks)).orderBy(desc(savedLooks.createdAt));
        return rows.map(lookFromRow);
      },
      async save(input: { garmentIds: string[]; name: string }) {
        const look = savedLookSchema.parse({ ...input, id: newId(), userId, createdAt: now() });
        await tx.insert(savedLooks).values({ ...look, createdAt: new Date(look.createdAt) });
        return look;
      },
      async remove(id: string) {
        await tx.delete(savedLooks).where(and(mine(savedLooks), eq(savedLooks.id, id)));
      },
    },

    trips: {
      async list() {
        const rows = await tx.select().from(trips).where(mine(trips)).orderBy(desc(trips.createdAt));
        return rows.map(tripFromRow);
      },
      async save(input: TripInput & { id?: string }) {
        let existing;
        if (input.id) {
          [existing] = await tx.select().from(trips).where(and(mine(trips), eq(trips.id, input.id))).for('update');
          if (!existing) throw new ApiError(409, 'trip_gone', 'That trip no longer exists.');
        }
        const trip = tripSchema.parse({
          ...input, id: existing?.id ?? newId(), userId, createdAt: existing?.createdAt.toISOString() ?? now(), updatedAt: now(),
        });
        const values = { ...trip, createdAt: new Date(trip.createdAt), updatedAt: new Date(trip.updatedAt) };
        if (existing) await tx.update(trips).set(values).where(and(mine(trips), eq(trips.id, trip.id)));
        else await tx.insert(trips).values(values);
        return trip;
      },
      async remove(id: string) {
        await tx.delete(trips).where(and(mine(trips), eq(trips.id, id)));
      },
    },

    feedback: {
      async list() {
        const rows = await tx.select().from(feedback).where(mine(feedback)).orderBy(asc(feedback.createdAt));
        return rows.map(feedbackFromRow);
      },
      async add(input: Omit<Feedback, 'id' | 'userId' | 'createdAt'>) {
        const row = feedbackSchema.parse({ ...input, id: newId(), userId, createdAt: now() });
        await tx.insert(feedback).values({ ...row, createdAt: new Date(row.createdAt) });
        return row;
      },
      async remove(id: string) {
        await tx.delete(feedback).where(and(mine(feedback), eq(feedback.id, id)));
      },
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
