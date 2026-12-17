import { StorageClient } from '@supabase/storage-js';
import { ApiError } from './errors';

const BUCKET = 'garment-images';
const LIMITS = { full: 10 * 1024 * 1024, thumb: 2 * 1024 * 1024 } as const;
export type ImageSize = keyof typeof LIMITS;

export interface PhotoPair {
  full: Blob;
  thumb: Blob;
}

/**
 * Photos in the private bucket, at {userId}/{imageId}/{size}.jpg. Calls go out with the user's own
 * access token, so Storage's policy (owners only, in their own folder) applies on top of the
 * paths built here. The API holds no key that can read anyone else's photos.
 */
export interface PhotoStore {
  put(imageId: string, photos: PhotoPair): Promise<void>;
  get(imageId: string, size: ImageSize): Promise<Blob | null>;
  remove(imageIds: string[]): Promise<void>;
}

const isJpeg = async (blob: Blob) => {
  const head = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
};

/** Rejects anything that isn't a JPEG within the size limit. */
export async function checkPhoto(blob: unknown, size: ImageSize): Promise<Blob> {
  if (!(blob instanceof Blob) || blob.size === 0) throw new ApiError(400, 'invalid_photo', 'A photo is missing.');
  if (blob.size > LIMITS[size]) throw new ApiError(413, 'photo_too_large', 'That photo is too large.');
  if (!(await isJpeg(blob))) throw new ApiError(415, 'invalid_photo', "That photo couldn't be read. Try another.");
  return blob;
}

/** Checks both sizes of a photo before it's stored. */
export async function checkPhotos(photos: Partial<Record<ImageSize, unknown>>): Promise<PhotoPair> {
  return { full: await checkPhoto(photos.full, 'full'), thumb: await checkPhoto(photos.thumb, 'thumb') };
}

export function createPhotoStore(options: { supabaseUrl: string; publishableKey: string; token: string; userId: string }): PhotoStore {
  const client = new StorageClient(new URL('/storage/v1', options.supabaseUrl).toString(), {
    apikey: options.publishableKey,
    Authorization: `Bearer ${options.token}`,
  }).from(BUCKET);
  const path = (imageId: string, size: ImageSize) => `${options.userId}/${imageId}/${size}.jpg`;

  return {
    async put(imageId, photos) {
      for (const size of ['full', 'thumb'] as const) {
        const { error } = await client.upload(path(imageId, size), photos[size], {
          contentType: 'image/jpeg',
          upsert: true,
        });
        if (error) throw new Error(`Photo upload failed: ${error.message}`);
      }
    },

    async get(imageId, size) {
      const { data, error } = await client.download(path(imageId, size));
      if (error) {
        if ('status' in error && (error.status === 400 || error.status === 404)) return null;
        throw new Error(`Photo download failed: ${error.message}`);
      }
      return data;
    },

    async remove(imageIds) {
      if (!imageIds.length) return;
      const paths = imageIds.flatMap((id) => [path(id, 'full'), path(id, 'thumb')]);
      const { error } = await client.remove(paths);
      // The rows are already gone, so a leftover file is only wasted space. Log it and move on.
      if (error) console.error('Photo cleanup failed', error);
    },
  };
}
