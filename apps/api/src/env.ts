import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  SUPABASE_URL: z.url(),
  /** The publishable (anon) key, sent to Storage alongside the user's token. Not a secret. */
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
});

export type Env = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid API environment. See apps/api/.env.example.\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
