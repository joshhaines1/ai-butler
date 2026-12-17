import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { unauthorized } from './errors';

export interface AuthVariables {
  /** The verified Supabase user ID (the token's `sub`). The only user ID the API trusts. */
  userId: string;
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

    let sub: unknown;
    try {
      const { payload } = await jwtVerify(token, options.keys, {
        issuer: options.issuer,
        audience: 'authenticated',
      });
      sub = payload.sub;
    } catch {
      throw unauthorized();
    }
    if (typeof sub !== 'string' || !sub) throw unauthorized();

    c.set('userId', sub);
    await next();
  });
}
