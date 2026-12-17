import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { JWTVerifyGetKey } from 'jose';
import { requireUser, type AuthVariables } from './auth';
import { withUser, type Database } from './db/client';
import { handleError, notFound } from './errors';
import { photoStoreFor, userRoutes, type RouteDeps } from './routes';

export interface AppDeps {
  db: Database;
  keys: JWTVerifyGetKey;
  /** The Supabase project URL. Tokens must be issued by <url>/auth/v1. */
  supabaseUrl: string;
  supabasePublishableKey: string;
  webOrigins: string[];
  /** Tests can swap photo storage. */
  photos?: RouteDeps['photos'];
}

export function createApp({ db, keys, supabaseUrl, supabasePublishableKey, webOrigins, photos }: AppDeps) {
  const issuer = new URL('/auth/v1', supabaseUrl).toString();

  const authed = new Hono<{ Variables: AuthVariables }>()
    .use(requireUser({ keys, issuer }))
    // Who the API thinks you are, as seen from inside the database. Proves the token and the
    // RLS claims agree.
    .get('/me', async (c) => {
      const userId = await withUser(db, c.var.userId, async (tx) => {
        const [row] = await tx.execute<{ uid: string }>(sql`select auth.uid()::text as uid`);
        return row?.uid ?? null;
      });
      return c.json({ userId });
    })
    .route('/', userRoutes({ db, photos: photos ?? photoStoreFor(supabaseUrl, supabasePublishableKey) }));

  return new Hono()
    .use(secureHeaders())
    .use(cors({ origin: webOrigins, allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 }))
    .get('/health', async (c) => {
      await db.execute(sql`select 1`);
      return c.json({ ok: true });
    })
    .route('/', authed)
    .notFound((c) => handleError(notFound('That endpoint'), c))
    .onError(handleError);
}

/** For the web client's typed RPC (`hc<AppType>`). */
export type AppType = ReturnType<typeof createApp>;
