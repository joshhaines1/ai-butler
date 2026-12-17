import { serve } from '@hono/node-server';
import { createApp } from './app';
import { supabaseKeys } from './auth';
import { createDatabase } from './db/client';
import { readEnv } from './env';

const env = readEnv();
const { db, close } = createDatabase(env.DATABASE_URL);
const app = createApp({ db, keys: supabaseKeys(env.SUPABASE_URL), supabaseUrl: env.SUPABASE_URL, supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY, webOrigins: env.WEB_ORIGINS });

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void close().finally(() => process.exit(0));
  });
}
