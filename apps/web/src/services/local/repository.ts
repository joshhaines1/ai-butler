import type { EntityTable } from 'dexie';
import { copyPatch } from '@butler/domain/batch';
import { applyEdit, displayName, emptyDetails, mergeSuggestedTags, newDraft, type Edit } from '@butler/domain/garments';
import { preferenceOf } from '@butler/domain/preference';
import {
  NO_ANALYSIS, draftSchema, feedbackSchema, garmentSchema, profileSchema, savedLookSchema, tripSchema, wearEventSchema,
  type Color, type Draft, type Garment, type Profile, type WearEvent,
} from '@butler/domain/schemas';
import { subcategoryDefaults } from '@butler/domain/vocab';
import { newId } from '@/lib/id';
import type { BackupService, PreparedImage, UserServices } from '../contracts';
import { createBackup } from './backup';
import type { ButlerDB, StoredImage } from './db';

const now = () => new Date().toISOString();

/*
 * Records saved before measured color lack these fields. They're filled in on read, with no
 * database migration, so existing closets are never rewritten.
 */
const withSources = (colors: Color[]) => colors.map((c) => ({ ...c, source: c.source ?? 'swatch' }));
const readGarment = (g: Garment): Garment => ({ ...g, colors: withSources(g.colors) });
const readDraft = (d: Draft): Draft => ({ ...d, colors: withSources(d.colors), analysis: d.analysis ?? NO_ANALYSIS });

async function storeImage(id: string, userId: string, { full, thumb }: PreparedImage): Promise<StoredImage> {
  const [fullBytes, thumbBytes] = await Promise.all([full.arrayBuffer(), thumb.arrayBuffer()]);
  return { id, userId, type: full.type, full: fullBytes, thumbType: thumb.type, thumb: thumbBytes };
}

export function createRepository(db: ButlerDB, userId: string): Omit<UserServices, 'butler' | 'tagger'> & { backup: BackupService } {
  function mine<T extends { id: string; userId: string }>(table: EntityTable<T, 'id'>): Promise<T[]> {
    return table.where('userId').equals(userId).toArray() as Promise<T[]>;
  }

  async function ownedGarments(ids: string[]): Promise<Garment[]> {
    const found = await db.garments.bulkGet(ids);
    return found.filter((g): g is Garment => g?.userId === userId).map(readGarment);
  }

  async function ownedDraft(id: string): Promise<Draft | null> {
    const draft = await db.drafts.get(id);
    return draft?.userId === userId ? readDraft(draft) : null;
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

  async function ownedWear(id: string): Promise<WearEvent | null> {
    const event = await db.wears.get(id);
    return event?.userId === userId ? event : null;
  }

  async function getProfile(): Promise<Profile> {
    const saved = await db.profiles.get(userId);
    if (saved) return saved;
    const user = await db.users.get(userId);
    return {
      userId,
      name: user?.name ?? '',
      addressAs: '',
      style: '',
      sizes: { top: '', bottom: '', shoe: '' },
      fit: null,
      likedColors: [],
      avoidedColors: [],
      temperatureTendency: 'neutral',
      home: null,
      units: globalThis.navigator?.language === 'en-US' ? 'F' : 'C',
      onboarded: false,
      updatedAt: '',
    };
  }

  return {
    profile: {
      get: getProfile,
      update: (patch) =>
        db.transaction('rw', db.profiles, db.users, async () => {
          // Skipping onboarding isn't an edit, so it leaves updatedAt alone.
          const edited = Object.keys(patch).some((key) => key !== 'onboarded');
          const current = await getProfile();
          const next = profileSchema.parse({
            ...current, ...patch, userId, updatedAt: edited ? now() : current.updatedAt,
          });
          await db.profiles.put(next);
          return next;
        }),
    },

    closet: {
      async list() {
        return (await mine(db.garments)).map(readGarment).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      async createMany(items) {
        const garments: Garment[] = [];
        const images: StoredImage[] = [];
        const start = Date.now();
        for (const [index, { details, image, isSample = false }] of items.entries()) {
          const imageId = newId();
          // A millisecond apart, so "newest" lists a batch in the order it was given.
          const createdAt = new Date(start - index).toISOString();
          const merged = {
            ...emptyDetails(),
            ...subcategoryDefaults(details.category, details.subcategory ?? null),
            ...details,
          };
          garments.push(garmentSchema.parse({
            ...merged,
            name: displayName(merged),
            id: newId(),
            userId,
            createdAt,
            updatedAt: createdAt,
            preference: preferenceOf('normal'),
            pinned: false,
            status: 'available',
            imageId,
            fieldSource: {},
            isSample,
          }));
          images.push(await storeImage(imageId, userId, image));
        }
        await db.transaction('rw', db.garments, db.images, async () => {
          await db.images.bulkAdd(images);
          await db.garments.bulkAdd(garments);
        });
      },

      update: (ids, patch) =>
        db.transaction('rw', db.garments, async () => {
          await db.garments.bulkPut((await ownedGarments(ids)).map((g) => editGarment(g, patch)));
        }),

      remove: (ids) =>
        db.transaction('rw', db.garments, db.images, async () => {
          const garments = await ownedGarments(ids);
          await db.images.bulkDelete(garments.map((g) => g.imageId));
          await db.garments.bulkDelete(garments.map((g) => g.id));
        }),

      removeSamples: () =>
        db.transaction('rw', [db.garments, db.images, db.wears, db.looks, db.feedback, db.trips], async () => {
          const samples = (await mine(db.garments)).filter((g) => g.isSample);
          const ids = new Set(samples.map((g) => g.id));
          // Records that mix sample and real clothes stay.
          const onlySamples = (row: { garmentIds: string[] }) => row.garmentIds.every((id) => ids.has(id));
          await db.wears.bulkDelete((await mine(db.wears)).filter(onlySamples).map((r) => r.id));
          await db.looks.bulkDelete((await mine(db.looks)).filter(onlySamples).map((r) => r.id));
          await db.feedback.bulkDelete((await mine(db.feedback)).filter(onlySamples).map((r) => r.id));
          // A trip is a plan the user made, so it stays, without the sample pieces.
          const real = (list: string[]) => list.filter((id) => !ids.has(id));
          await db.trips.bulkPut((await mine(db.trips)).map((trip) => ({
            ...trip, days: trip.days.map((day) => ({ ...day, garmentIds: real(day.garmentIds) })), packedIds: real(trip.packedIds),
          })));
          await db.images.bulkDelete(samples.map((g) => g.imageId));
          await db.garments.bulkDelete([...ids]);
        }),
    },

    drafts: {
      async list() {
        return (await mine(db.drafts)).map(readDraft).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      },

      async create(image, { colors = [], analyze = false } = {}) {
        const draft = draftSchema.parse({
          ...newDraft(newId(), userId, newId()),
          colors,
          fieldSource: colors.length ? { colors: 'photo' } : {},
          analysis: analyze ? { status: 'pending', requestId: newId(), hint: '' } : NO_ANALYSIS,
        });
        const stored = await storeImage(draft.imageId, userId, image);
        await db.transaction('rw', db.drafts, db.images, async () => {
          await db.images.add(stored);
          await db.drafts.add(draft);
        });
        return draft;
      },

      update: (ids, patch) =>
        db.transaction('rw', db.drafts, db.garments, async () => {
          for (const id of ids) {
            const draft = await ownedDraft(id);
            if (draft) {
              await db.drafts.put(editDraft(draft, patch));
              continue;
            }
            // Committed a moment ago, for example typing and then tapping "Save all" straight away.
            const [garment] = await ownedGarments([id]);
            if (garment) await db.garments.put(editGarment(garment, patch));
          }
        }),

      copyToOthers: (source, keys, replaceGuesses) =>
        db.transaction('rw', db.drafts, async () => {
          let changed = 0;
          for (const target of (await mine(db.drafts)).map(readDraft)) {
            if (target.id === source.id) continue;
            const patch = copyPatch(source, target, keys, replaceGuesses);
            if (!Object.keys(patch).length) continue;
            await db.drafts.put(editDraft(target, patch));
            changed++;
          }
          return changed;
        }),

      requestAnalysis: (id) =>
        db.transaction('rw', db.drafts, async () => {
          const draft = await ownedDraft(id);
          if (!draft) return;
          await db.drafts.put({ ...draft, analysis: { ...draft.analysis, status: 'pending', requestId: newId() } });
        }),

      finishAnalysis: (id, requestId, result) =>
        db.transaction('rw', db.drafts, async () => {
          // Merge into the record as it is now, not as it was when the model was asked.
          const draft = await ownedDraft(id);
          if (draft?.analysis.status !== 'pending' || draft.analysis.requestId !== requestId) return;
          if (!result) {
            await db.drafts.put({ ...draft, analysis: { ...draft.analysis, status: 'failed' } });
            return;
          }
          const patch = mergeSuggestedTags(draft, result.details);
          if (result.colors?.length && draft.fieldSource.colors !== 'user') {
            patch.colors = result.colors;
            patch.fieldSource = { ...patch.fieldSource, colors: 'photo' };
          }
          await db.drafts.put({ ...editDraft(draft, patch), analysis: { status: 'done', requestId, hint: result.hint } });
        }),

      commit: (id) =>
        db.transaction('rw', db.drafts, db.garments, async () => {
          const draft = await db.drafts.get(id);
          if (draft?.userId !== userId) return; // Already committed, or not this user's.
          if (!draft.category) throw new Error('Choose a category first.');
          await db.garments.put(garmentSchema.parse({
            ...draft,
            name: displayName(draft),
            status: 'available',
            isSample: false,
            createdAt: now(),
            updatedAt: now(),
          }));
          await db.drafts.delete(id);
        }),

      discard: (id) =>
        db.transaction('rw', db.drafts, db.images, async () => {
          const draft = await db.drafts.get(id);
          if (draft?.userId !== userId) return;
          await db.images.delete(draft.imageId);
          await db.drafts.delete(id);
        }),
    },

    images: {
      async get(id, size) {
        const image = await db.images.get(id);
        if (image?.userId !== userId) return null;
        return size === 'full'
          ? new Blob([image.full], { type: image.type })
          : new Blob([image.thumb], { type: image.thumbType });
      },
    },

    wears: {
      async list() {
        return (await mine(db.wears)).sort((a, b) => b.wornAt.localeCompare(a.wornAt));
      },

      record: (input) =>
        db.transaction('rw', db.wears, db.garments, async () => {
          const garments = await ownedGarments(input.garmentIds);
          if (!garments.length) throw new Error('Those clothes are no longer in your closet.');
          const pinned = garments.filter((g) => g.pinned);
          const event = wearEventSchema.parse({
            id: newId(),
            userId,
            createdAt: now(),
            garmentIds: garments.map((g) => g.id),
            wornAt: input.wornAt,
            context: input.context,
            clearedPinIds: pinned.map((g) => g.id),
            launderedIds: [],
          });
          await db.wears.add(event);
          await db.garments.bulkPut(pinned.map((g) => ({ ...g, pinned: false, updatedAt: now() })));
          return event;
        }),

      sendToLaundry: (eventId, garmentIds) =>
        db.transaction('rw', db.wears, db.garments, async () => {
          const event = await ownedWear(eventId);
          if (!event) return;
          // Shoes and accessories rarely go in the wash after one wear.
          const moving = (await ownedGarments(event.garmentIds)).filter(
            (g) => g.status === 'available' && ['top', 'bottom', 'one_piece'].includes(g.category) && (!garmentIds || garmentIds.includes(g.id)),
          );
          await db.garments.bulkPut(moving.map((g) => ({ ...g, status: 'laundry' as const, updatedAt: now() })));
          const launderedIds = [...new Set([...event.launderedIds, ...moving.map((g) => g.id)])];
          await db.wears.put({ ...event, launderedIds });
        }),

      undo: (eventId) =>
        db.transaction('rw', db.wears, db.garments, async () => {
          const event = await ownedWear(eventId);
          if (!event) return;
          // Leave anything a later wear sent to the wash.
          const dirtiedLater = new Set(
            (await mine(db.wears)).filter((w) => w.wornAt > event.wornAt).flatMap((w) => w.launderedIds),
          );
          const restored = (await ownedGarments(event.garmentIds)).map((g): Garment => ({
            ...g,
            pinned: g.pinned || event.clearedPinIds.includes(g.id),
            status: g.status === 'laundry' && event.launderedIds.includes(g.id) && !dirtiedLater.has(g.id) ? 'available' : g.status,
            updatedAt: now(),
          }));
          await db.garments.bulkPut(restored);
          await db.wears.delete(eventId);
        }),
    },

    looks: {
      async list() {
        return (await mine(db.looks)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
      async save(input) {
        const look = savedLookSchema.parse({ ...input, id: newId(), userId, createdAt: now() });
        await db.looks.add(look);
        return look;
      },
      async remove(id) {
        await db.looks.where('id').equals(id).and((row) => row.userId === userId).delete();
      },
    },

    trips: {
      async list() {
        return (await mine(db.trips)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
      save: (input) =>
        db.transaction('rw', db.trips, async () => {
          const existing = input.id ? await db.trips.get(input.id) : undefined;
          if (input.id && existing?.userId !== userId) throw new Error('That trip no longer exists.');
          const trip = tripSchema.parse({
            ...input, id: existing?.id ?? newId(), userId, createdAt: existing?.createdAt ?? now(), updatedAt: now(),
          });
          await db.trips.put(trip);
          return trip;
        }),
      async remove(id) {
        await db.trips.where('id').equals(id).and((row) => row.userId === userId).delete();
      },
    },

    feedback: {
      list: () => mine(db.feedback),
      async add(input) {
        const row = feedbackSchema.parse({ ...input, id: newId(), userId, createdAt: now() });
        await db.feedback.add(row);
        return row;
      },
      async remove(id) {
        await db.feedback.where('id').equals(id).and((row) => row.userId === userId).delete();
      },
    },

    backup: createBackup(db, userId),
  };
}
