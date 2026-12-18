import { serve } from '@hono/node-server';
import { createAiProviders } from './ai/providers';
import { createApp } from './app';
import { supabaseKeys } from './auth';
import { createDatabase } from './db/client';
import { readEnv } from './env';
import { DEFAULT_LIMITS } from './rateLimit';

const env = readEnv();
const { db, close } = createDatabase(env.DATABASE_URL);
const limits = {
  suggest: env.BUTLER_RATE_SUGGEST ?? DEFAULT_LIMITS.suggest,
  trip: env.BUTLER_RATE_TRIP ?? DEFAULT_LIMITS.trip,
  tag: env.BUTLER_RATE_TAG ?? DEFAULT_LIMITS.tag,
};
const app = createApp({ db, ai: createAiProviders(env), limits, keys: supabaseKeys(env.SUPABASE_URL), supabaseUrl: env.SUPABASE_URL, issuer: env.SUPABASE_ISSUER, supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY, webOrigins: env.WEB_ORIGINS });

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void close().finally(() => process.exit(0));
  });
}
