import type { PreparedImage } from '@/services';

const FULL_EDGE = 1600;
const THUMB_EDGE = 400;
const MAX_BYTES = 40 * 1024 * 1024;

function decode(blob: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    image.src = url;
  });
}

/** Drawing an <img> applies EXIF rotation, and re-encoding drops all metadata, GPS included. */
async function resize(image: HTMLImageElement, edge: number): Promise<Blob> {
  const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t process photos.');
  context.fillStyle = '#fff'; // JPEG has no transparency.
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  // JPEG, because Safari silently writes PNG when asked for WebP.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
  canvas.width = canvas.height = 0; // iOS caps total canvas memory.
  if (!blob) throw new Error('This browser can’t process photos.');
  return blob;
}

export async function prepareImage(file: Blob): Promise<PreparedImage> {
  if (file.size > MAX_BYTES) throw new Error('That photo is over 40 MB.');
  let image: HTMLImageElement;
  try {
    image = await decode(file);
  } catch (error) {
    const looksHeic =
      /hei[cf]/i.test(file.type) || /ftyp(heic|heix|hevc|hevx|mif1|msf1)/.test(await file.slice(0, 16).text());
    if (!looksHeic) throw error;
    // Only browsers that can't open iPhone photos pay for the decoder download.
    const { heicTo } = await import('heic-to/csp');
    image = await decode(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
  }
  return { full: await resize(image, FULL_EDGE), thumb: await resize(image, THUMB_EDGE) };
}

/** The pixels of a stored photo, unscaled, so a sampled color is one that's really in it. */
export async function readPixels(blob: Blob): Promise<ImageData> {
  const image = await decode(blob);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser can’t read photo colors.');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  return pixels;
}
