import { z } from 'zod';
import { parseLimits } from './rateLimit';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  SUPABASE_URL: z.url(),
  /** The issuer tokens must carry. Defaults to <SUPABASE_URL>/auth/v1. Set it only when the API
   * reaches Supabase at a different address than the one users sign in at, as in local Docker. */
  SUPABASE_ISSUER: z.url().optional(),
  /** The publishable (anon) key, sent to Storage alongside the user's token. Not a secret. */
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  BUTLER_AGENT: z.string().default('rules'),
  BUTLER_TAGGER: z.string().default('none'),
  BUTLER_AGENT_MODEL: z.string().default('claude-sonnet-5-5'),
  BUTLER_TAGGER_MODEL: z.string().default('claude-haiku-5-5'),
  /** Needed when BUTLER_AGENT or BUTLER_TAGGER is 'claude'. A secret: keep it on the server. */
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => v || undefined),
  BUTLER_ALLOW_FAKE_AI: z.stringbool().default(false),
  /** Per user, like "10/minute,50/day". Defaults in src/rateLimit.ts. */
  BUTLER_RATE_SUGGEST: z.string().optional().transform((v) => (v ? parseLimits(v) : undefined)),
  BUTLER_RATE_TRIP: z.string().optional().transform((v) => (v ? parseLimits(v) : undefined)),
  BUTLER_RATE_TAG: z.string().optional().transform((v) => (v ? parseLimits(v) : undefined)),
  BUTLER_FAKE_TAGGER_DELAY_MS: z.coerce.number().int().min(0).max(60_000).default(1500),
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
