import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { unauthorized } from './errors';

export interface AuthVariables {
  /** The verified Supabase user ID (the token's `sub`). The only user ID the API trusts. */
  userId: string;
  /** The name given at sign-up, from the token's user metadata. Only a default for the profile. */
  userName: string;
  /** The caller's own access token, passed on to Storage so its policies apply too. */
  token: string;
}

/** Supabase publishes its signing keys here. jose caches them and refetches on an unknown kid. */
export function supabaseKeys(supabaseUrl: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', supabaseUrl));
}

export function requireUser(options: { keys: JWTVerifyGetKey; issuer: string }) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const header = c.req.header('Authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();

    let payload: Record<string, unknown>;
    try {
      ({ payload } = await jwtVerify(token, options.keys, { issuer: options.issuer, audience: 'authenticated' }));
    } catch {
      throw unauthorized();
    }
    const sub = payload.sub;
    if (typeof sub !== 'string' || !sub) throw unauthorized();

    const metadata = payload.user_metadata as { name?: unknown } | undefined;
    c.set('userId', sub);
    c.set('userName', typeof metadata?.name === 'string' ? metadata.name.slice(0, 60) : '');
    c.set('token', token);
    await next();
  });
}
