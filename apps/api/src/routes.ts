/**
 * The signed-in user's data. One route per method of the contracts in
 * apps/web/src/services/contracts.ts, which the web's remote services call.
 */
import { zValidator } from '@hono/zod-validator';
import { COPYABLE } from '@butler/domain/batch';
import {
  colorSchema, contextSchema, suggestRequestSchema, detailsSchema, draftPatchSchema, feedbackSchema, fieldSourceSchema, garmentPatchSchema,
  profilePatchSchema, savedLookSchema, tripInputSchema, tripRequestSchema, wearEventSchema,
} from '@butler/domain/schemas';
import { CATEGORIES } from '@butler/domain/vocab';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { AuthVariables } from './auth';
import { withUser, type Database } from './db/client';
import { ApiError, notFound } from './errors';
import { createRepository, type ProfileDefaults, type Repository } from './repository';
import { checkPhotos, checkPhoto, createPhotoStore, type PhotoStore } from './storage';
import type { AiProviders } from './ai/provider';
import { planTrip, suggestOutfits, tagPhoto } from './ai/service';
import { consume, rateLimit, type RateLimits } from './rateLimit';

type Env = { Variables: AuthVariables };

export interface RouteDeps {
  db: Database;
  photos: (c: Context<Env>) => PhotoStore;
  ai: AiProviders;
  limits: RateLimits;
}

/** Validation failures leave in the same error format as everything else. */
const body = <T extends z.ZodType>(schema: T) =>
  zValidator('json', schema, (result) => {
    if (!result.success) throw new ApiError(400, 'invalid', "That request isn't valid.");
  });

const id = z.string().min(1).max(200);
const ids = z.object({ ids: z.array(id).max(1000) });

const newGarmentSchema = z.object({
  details: detailsSchema.partial().extend({ category: z.enum(CATEGORIES) }),
  isSample: z.boolean().optional(),
});

function formJson(value: unknown, fallback: string): unknown {
  try {
    return JSON.parse(typeof value === 'string' ? value : fallback);
  } catch {
    throw new ApiError(400, 'invalid', "That request isn't valid.");
  }
}

/** Multipart: `items` is JSON, and `full`/`thumb` repeat once per item, in the same order. */
async function readGarmentUpload(c: Context<Env>) {
  const form = await c.req.formData();
  const items = z.array(newGarmentSchema).min(1).max(100).safeParse(formJson(form.get('items'), 'null'));
  const full = form.getAll('full');
  const thumb = form.getAll('thumb');
  if (!items.success || full.length !== items.data.length || thumb.length !== items.data.length) {
    throw new ApiError(400, 'invalid', "That request isn't valid.");
  }
  const photos = await Promise.all(items.data.map((_, i) => checkPhotos({ full: full[i], thumb: thumb[i] })));
  return { items: items.data, photos };
}

const draftOptionsSchema = z.object({ colors: z.array(colorSchema).max(8).optional(), analyze: z.boolean().optional() });

async function readDraftUpload(c: Context<Env>) {
  const form = await c.req.formData();
  const options = draftOptionsSchema.safeParse(formJson(form.get('options'), '{}'));
  if (!options.success) throw new ApiError(400, 'invalid', "That request isn't valid.");
  const photos = await checkPhotos({ full: form.get('full'), thumb: form.get('thumb') });
  return { options: options.data, photos };
}

function profileDefaults(c: Context<Env>): ProfileDefaults {
  // Matches the local store, which looks at navigator.language.
  const language = c.req.header('Accept-Language')?.split(',')[0]?.split(';')[0]?.trim();
  return { name: c.var.userName, units: language === 'en-US' ? 'F' : 'C' };
}

/** Stores photos under fresh IDs, and removes them again if what follows fails. */
async function withNewPhotos<T>(store: PhotoStore, photos: { full: Blob; thumb: Blob }[], fn: (imageIds: string[]) => Promise<T>) {
  const imageIds = photos.map(() => crypto.randomUUID());
  try {
    for (const [i, pair] of photos.entries()) await store.put(imageIds[i]!, pair);
    return await fn(imageIds);
  } catch (error) {
    await store.remove(imageIds);
    throw error;
  }
}

export function userRoutes({ db, photos, ai, limits }: RouteDeps) {
  const run = <T>(c: Context<Env>, fn: (repo: Repository) => Promise<T>) =>
    withUser(db, c.var.userId, (tx) => fn(createRepository(tx, c.var.userId)));
  const done = (c: Context<Env>) => c.body(null, 204);

  return new Hono<Env>()
    // Profile ------------------------------------------------------------------------------
    .get('/profile', async (c) => c.json(await run(c, (r) => r.profile.get(profileDefaults(c)))))
    .patch('/profile', body(profilePatchSchema), async (c) =>
      c.json(await run(c, (r) => r.profile.update(c.req.valid('json'), profileDefaults(c)))))

    // Closet -------------------------------------------------------------------------------
    .get('/garments', async (c) => c.json(await run(c, (r) => r.closet.list())))
    .post('/garments', bodyLimit({ maxSize: 100 * 1024 * 1024 }), async (c) => {
      const { items, photos: pairs } = await readGarmentUpload(c);
      await withNewPhotos(photos(c), pairs, (imageIds) => run(c, (r) => r.closet.createMany(items, imageIds)));
      return done(c);
    })
    .patch('/garments', body(ids.extend({ patch: garmentPatchSchema })), async (c) => {
      const { ids, patch } = c.req.valid('json');
      await run(c, (r) => r.closet.update(ids, patch));
      return done(c);
    })
    .post('/garments/remove', body(ids), async (c) => {
      const imageIds = await run(c, (r) => r.closet.remove(c.req.valid('json').ids));
      await photos(c).remove(imageIds);
      return done(c);
    })
    .post('/garments/remove-samples', async (c) => {
      const imageIds = await run(c, (r) => r.closet.removeSamples());
      await photos(c).remove(imageIds);
      return done(c);
    })

    // Drafts -------------------------------------------------------------------------------
    .get('/drafts', async (c) => c.json(await run(c, (r) => r.drafts.list())))
    .post('/drafts', bodyLimit({ maxSize: 15 * 1024 * 1024 }), async (c) => {
      const { options, photos: pair } = await readDraftUpload(c);
      const draft = await withNewPhotos(photos(c), [pair], ([imageId]) => run(c, (r) => r.drafts.create(imageId!, options)));
      return c.json(draft, 201);
    })
    .patch('/drafts', body(ids.extend({ patch: draftPatchSchema })), async (c) => {
      const { ids, patch } = c.req.valid('json');
      await run(c, (r) => r.drafts.update(ids, patch));
      return done(c);
    })
    .post(
      '/drafts/copy',
      body(z.object({
        source: detailsSchema.extend({ id, fieldSource: fieldSourceSchema }),
        keys: z.array(z.enum(COPYABLE)),
        replaceGuesses: z.boolean(),
      })),
      async (c) => {
        const { source, keys, replaceGuesses } = c.req.valid('json');
        return c.json({ changed: await run(c, (r) => r.drafts.copyToOthers(source, keys, replaceGuesses)) });
      },
    )
    .post('/drafts/:id/request-analysis', async (c) => {
      await run(c, (r) => r.drafts.requestAnalysis(c.req.param('id')));
      return done(c);
    })
    .post(
      '/drafts/:id/finish-analysis',
      body(z.object({
        requestId: z.string().max(200),
        result: z.object({ details: detailsSchema.partial(), colors: z.array(colorSchema).max(8).nullable(), hint: z.string().max(2000) }).nullable(),
      })),
      async (c) => {
        const { requestId, result } = c.req.valid('json');
        await run(c, (r) => r.drafts.finishAnalysis(c.req.param('id'), requestId, result));
        return done(c);
      },
    )
    .post('/drafts/:id/commit', async (c) => {
      await run(c, (r) => r.drafts.commit(c.req.param('id')));
      return done(c);
    })
    .delete('/drafts/:id', async (c) => {
      const imageId = await run(c, (r) => r.drafts.discard(c.req.param('id')));
      if (imageId) await photos(c).remove([imageId]);
      return done(c);
    })

    // Photos -------------------------------------------------------------------------------
    .get('/images/:id/:size', async (c) => {
      const { id, size } = c.req.param();
      if ((size !== 'full' && size !== 'thumb') || !(await run(c, (r) => r.images.exists(id)))) throw notFound('That photo');
      const blob = await photos(c).get(id, size);
      if (!blob) throw notFound('That photo');
      // An image ID never points at different bytes, so the browser may keep it.
      return c.body(blob.stream(), 200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=31536000, immutable',
      });
    })

    // History ------------------------------------------------------------------------------
    .get('/wears', async (c) => c.json(await run(c, (r) => r.wears.list())))
    .post(
      '/wears',
      body(z.object({ garmentIds: wearEventSchema.shape.garmentIds, wornAt: z.iso.datetime(), context: contextSchema.nullable() })),
      async (c) => c.json(await run(c, (r) => r.wears.record(c.req.valid('json'))), 201),
    )
    .post('/wears/:id/laundry', body(z.object({ garmentIds: z.array(id).max(1000).optional() })), async (c) => {
      await run(c, (r) => r.wears.sendToLaundry(c.req.param('id'), c.req.valid('json').garmentIds));
      return done(c);
    })
    .delete('/wears/:id', async (c) => {
      await run(c, (r) => r.wears.undo(c.req.param('id')));
      return done(c);
    })

    .get('/looks', async (c) => c.json(await run(c, (r) => r.looks.list())))
    .post('/looks', body(savedLookSchema.pick({ garmentIds: true, name: true })), async (c) =>
      c.json(await run(c, (r) => r.looks.save(c.req.valid('json'))), 201))
    .delete('/looks/:id', async (c) => {
      await run(c, (r) => r.looks.remove(c.req.param('id')));
      return done(c);
    })

    .get('/feedback', async (c) => c.json(await run(c, (r) => r.feedback.list())))
    .post('/feedback', body(feedbackSchema.omit({ id: true, userId: true, createdAt: true })), async (c) =>
      c.json(await run(c, (r) => r.feedback.add(c.req.valid('json'))), 201))
    .delete('/feedback/:id', async (c) => {
      await run(c, (r) => r.feedback.remove(c.req.param('id')));
      return done(c);
    })

    .get('/trips', async (c) => c.json(await run(c, (r) => r.trips.list())))
    .post('/trips', body(tripInputSchema.extend({ id: id.optional() })), async (c) =>
      c.json(await run(c, (r) => r.trips.save(c.req.valid('json')))))
    .delete('/trips/:id', async (c) => {
      await run(c, (r) => r.trips.remove(c.req.param('id')));
      return done(c);
    })

    // AI ------------------------------------------------------------------------------------
    .post('/butler/suggest', rateLimit(db, 'suggest', limits.suggest), body(suggestRequestSchema), async (c) =>
      c.json(await suggestOutfits(
        { db, userId: c.var.userId, agent: ai.agent, signal: c.req.raw.signal },
        c.req.valid('json'),
      )))
    .post('/butler/plan-trip', rateLimit(db, 'trip', limits.trip), body(tripRequestSchema), async (c) =>
      c.json(await planTrip(
        { db, userId: c.var.userId, agent: ai.agent, signal: c.req.raw.signal },
        c.req.valid('json'),
      )))
    .post('/tagger/tag', bodyLimit({ maxSize: 12 * 1024 * 1024 }), async (c) => {
      if (!ai.tagger) throw new ApiError(404, 'tagger_unavailable', 'Guessing from photos isn’t switched on.');
      await consume(db, c.var.userId, 'tag', limits.tag);
      const form = await c.req.formData();
      const image = await checkPhoto(form.get('image'), 'full');
      const hint = z.string().max(2000).catch('').parse(form.get('hint') ?? '');
      return c.json(await tagPhoto({ tagger: ai.tagger, signal: c.req.raw.signal }, { image, hint }));
    });
}

export const photoStoreFor = (supabaseUrl: string, publishableKey: string) => (c: Context<Env>) =>
  createPhotoStore({ supabaseUrl, publishableKey, token: c.var.token, userId: c.var.userId });
