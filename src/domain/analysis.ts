import { z } from 'zod';
import { detailsSchema, type DetailKey, type Details } from './schemas';

export const ANALYSIS_TIMEOUT_MS = 30_000;

/** Fractions of the photo, from the top left. */
export const boxSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(0.02).max(1),
    height: z.number().min(0.02).max(1),
  })
  .refine((b) => b.x + b.width <= 1.01 && b.y + b.height <= 1.01, 'Box must be inside the photo');
export type Box = z.infer<typeof boxSchema>;

const envelope = z.object({
  details: z.record(z.string(), z.unknown()),
  garmentBox: z.unknown().optional(),
});

const GUESSABLE = detailsSchema.keyof().options.filter((key) => key !== 'colors');

/**
 * Reads the vision model's answer, which is untrusted. One bad field doesn't cost the good ones,
 * and anything outside the vocabulary, or not a detail at all (preference, status), is dropped.
 */
export function readTagResult(raw: unknown): { details: Partial<Details>; box: Box | null } {
  const { details: given, garmentBox } = envelope.parse(raw);
  const details: Partial<Record<DetailKey, unknown>> = {};
  for (const key of GUESSABLE) {
    const field = detailsSchema.shape[key].safeParse(given[key]);
    if (given[key] !== undefined && field.success) details[key] = field.data;
  }
  const box = boxSchema.safeParse(garmentBox);
  return { details: details as Partial<Details>, box: box.success ? box.data : null };
}
