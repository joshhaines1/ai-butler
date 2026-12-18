import type { EntityTable } from 'dexie';
import { z } from 'zod';
import {
  draftSchema, feedbackSchema, garmentSchema, profileSchema, savedLookSchema, tripSchema, wearEventSchema,
} from '@butler/domain/schemas';
import type { BackupService } from '../contracts';
import type { ButlerDB } from './db';

/*
 * One JSON record per line. A closet with hundreds of photos can exceed the browser's maximum
 * string length, so the file is never held as a single string.
 */
const FORMAT = 'ai-butler-backup';
// No SVG: a blob URL opened in its own tab runs scripts on this origin.
const imageType = z.enum(['image/jpeg', 'image/png', 'image/webp']);

const headerSchema = z.object({ kind: z.literal('header'), format: z.literal(FORMAT), version: z.literal(1) });
const recordSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profile'), data: profileSchema }),
  z.object({ kind: z.literal('garment'), data: garmentSchema }),
  z.object({ kind: z.literal('draft'), data: draftSchema }),
  z.object({ kind: z.literal('wear'), data: wearEventSchema }),
  z.object({ kind: z.literal('look'), data: savedLookSchema }),
  z.object({ kind: z.literal('feedback'), data: feedbackSchema }),
  z.object({ kind: z.literal('trip'), data: tripSchema }),
  z.object({
    kind: z.literal('image'),
    data: z.object({
      id: z.string().min(1).max(200),
      type: imageType,
      full: z.base64(),
      thumbType: imageType,
      thumb: z.base64(),
    }),
  }),
]);
type BackupRecord = z.infer<typeof recordSchema>;

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function* readLines(file: Blob) {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let pending: string[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    const pieces = (done ? decoder.decode() : decoder.decode(value, { stream: true })).split('\n');
    pending.push(pieces[0]!);
    for (const piece of pieces.slice(1)) {
      const line = pending.join('');
      pending = [piece];
      if (line.trim()) yield line;
    }
    if (done) break;
  }
  const last = pending.join('');
  if (last.trim()) yield last;
}

export function createBackup(db: ButlerDB, userId: string): BackupService {
  return {
    async export() {
      const parts: BlobPart[] = [];
      const write = (record: unknown) => parts.push(new Blob([JSON.stringify(record), '\n']));
      write({ kind: 'header', format: FORMAT, version: 1 });

      const profile = await db.profiles.get(userId);
      if (profile) write({ kind: 'profile', data: profile });

      const tables = [
        ['garment', db.garments], ['draft', db.drafts], ['wear', db.wears],
        ['look', db.looks], ['feedback', db.feedback], ['trip', db.trips],
      ] as const;
      for (const [kind, table] of tables) {
        for (const data of await table.where('userId').equals(userId).toArray()) write({ kind, data });
      }

      // One image at a time, to keep memory flat.
      for (const id of await db.images.where('userId').equals(userId).primaryKeys()) {
        const image = await db.images.get(id);
        if (!image) continue;
        write({
          kind: 'image',
          data: { id, type: image.type, full: toBase64(image.full), thumbType: image.thumbType, thumb: toBase64(image.thumb) },
        });
      }
      return new Blob(parts, { type: 'application/x-ndjson' });
    },

    async import(file) {
      const records: BackupRecord[] = [];
      try {
        let first = true;
        for await (const line of readLines(file)) {
          const json: unknown = JSON.parse(line);
          if (first) headerSchema.parse(json);
          else records.push(recordSchema.parse(json));
          first = false;
        }
        if (first) throw new Error('Empty file');

        const images = new Set(records.flatMap((r) => (r.kind === 'image' ? [r.data.id] : [])));
        const intact = records.every(
          (r) => (r.kind !== 'garment' && r.kind !== 'draft') || images.has(r.data.imageId),
        );
        if (!intact) throw new Error('Missing photos');
      } catch {
        throw new Error("That file isn't a complete AI Butler export. Nothing was changed.");
      }

      const tables = [db.profiles, db.garments, db.drafts, db.images, db.wears, db.looks, db.feedback, db.trips];
      return db.transaction('rw', tables, async () => {
        // Keep IDs so importing twice, or back and forth between devices, merges instead of
        // duplicating. Only re-key what collides with another profile in this browser.
        const ids = new Map<string, string>();
        const tableFor = {
          garment: db.garments, draft: db.drafts, image: db.images,
          wear: db.wears, look: db.looks, feedback: db.feedback, trip: db.trips,
        };
        for (const record of records) {
          if (record.kind === 'profile') continue;
          // A draft keeps its ID when it becomes a garment, so those two share an ID space.
          const tables = record.kind === 'garment' || record.kind === 'draft'
            ? [tableFor.garment, tableFor.draft]
            : [tableFor[record.kind]];
          for (const table of tables) {
            const existing = await (table as unknown as EntityTable<{ id: string; userId: string }, 'id'>).get(record.data.id);
            if (existing && existing.userId !== userId) ids.set(record.data.id, `${userId}.${record.data.id}`);
          }
        }
        const key = (id: string) => ids.get(id) ?? id;
        const keys = (list: string[]) => list.map(key);

        let imported = 0;
        let skipped = 0;
        for (const record of records) {
          switch (record.kind) {
            case 'profile': {
              const current = await db.profiles.get(userId);
              if (!current?.updatedAt || record.data.updatedAt > current.updatedAt) {
                await db.profiles.put({ ...record.data, userId, onboarded: true });
              }
              break;
            }
            case 'image': {
              const { id, type, thumbType, full, thumb } = record.data;
              await db.images.put({ id: key(id), userId, type, thumbType, full: fromBase64(full), thumb: fromBase64(thumb) });
              break;
            }
            case 'garment': {
              const next = { ...record.data, id: key(record.data.id), userId, imageId: key(record.data.imageId) };
              const current = await db.garments.get(next.id);
              if (current && current.updatedAt >= next.updatedAt) {
                skipped++;
                break;
              }
              await db.garments.put(next);
              // It may still be an untagged draft here.
              await db.drafts.delete(next.id);
              imported++;
              break;
            }
            case 'draft': {
              const id = key(record.data.id);
              if (await db.garments.get(id)) break;
              await db.drafts.put({ ...record.data, id, userId, imageId: key(record.data.imageId) });
              break;
            }
            case 'wear': {
              const { data } = record;
              await db.wears.put({
                ...data, id: key(data.id), userId,
                garmentIds: keys(data.garmentIds),
                clearedPinIds: keys(data.clearedPinIds),
                launderedIds: keys(data.launderedIds),
              });
              break;
            }
            case 'look':
              await db.looks.put({ ...record.data, id: key(record.data.id), userId, garmentIds: keys(record.data.garmentIds) });
              break;
            case 'trip': {
              const { data } = record;
              await db.trips.put({
                ...data, id: key(data.id), userId,
                days: data.days.map((day) => ({ ...day, garmentIds: keys(day.garmentIds) })),
                packedIds: keys(data.packedIds),
              });
              break;
            }
            case 'feedback':
              await db.feedback.put({ ...record.data, id: key(record.data.id), userId, garmentIds: keys(record.data.garmentIds) });
              break;
          }
        }
        return { imported, skipped };
      });
    },
  };
}
