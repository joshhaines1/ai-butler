import { and, eq, lt, sql } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import type { AuthVariables } from './auth';
import { withUser, type Database } from './db/client';
import { rateLimits } from './db/schema';
import { ApiError } from './errors';

export interface Limit {
  max: number;
  windowSeconds: number;
}

export interface RateLimits {
  /** Outfit suggestions. */
  suggest: Limit[];
  /** Trip plans, each a bigger request than a day's suggestions. */
  trip: Limit[];
  /** Photo tagging. A batch of photos runs three at a time, so this allows for a big upload. */
  tag: Limit[];
}

/*
 * Defaults sized for a person using the app, not a script. Fixed windows can let up to twice the
 * limit through around a window boundary, which is fine for cost control.
 */
export const DEFAULT_LIMITS: RateLimits = {
  suggest: [{ max: 10, windowSeconds: 60 }, { max: 50, windowSeconds: 86_400 }],
  trip: [{ max: 3, windowSeconds: 60 }, { max: 10, windowSeconds: 86_400 }],
  tag: [{ max: 40, windowSeconds: 60 }, { max: 1000, windowSeconds: 86_400 }],
};

const UNITS: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86_400 };

/** Reads limits written like "10/minute,50/day". */
export function parseLimits(value: string): Limit[] {
  const limits = value.split(',').map((part) => {
    const match = /^\s*(\d+)\s*\/\s*(second|minute|hour|day)\s*$/.exec(part);
    if (!match) throw new Error(`Can't read the rate limit "${part.trim()}". Write it like 10/minute.`);
    return { max: Number(match[1]), windowSeconds: UNITS[match[2]!]! };
  });
  if (!limits.length) throw new Error('A rate limit needs at least one window.');
  return limits;
}

class Exceeded extends Error {
  constructor(readonly retryAfter: number) {
    super('rate limited');
  }
}

function waitPhrase(seconds: number) {
  if (seconds < 90) return 'a minute';
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} minutes`;
  if (seconds < 86_400) return seconds < 5400 ? 'an hour' : `${Math.ceil(seconds / 3600)} hours`;
  return 'a day';
}

/**
 * Counts one request against every window of a bucket, in one transaction. If any window is full
 * the transaction rolls back, so a refused request uses up nothing, and the caller is told when to
 * come back. Runs before the work it protects, so a refused request never reaches a paid model.
 */
export async function consume(db: Database, userId: string, bucket: string, limits: Limit[], now = new Date()) {
  try {
    await withUser(db, userId, async (tx) => {
      let retryAfter = 0;
      for (const { max, windowSeconds } of limits) {
        const startMs = Math.floor(now.getTime() / (windowSeconds * 1000)) * windowSeconds * 1000;
        const [row] = await tx
          .insert(rateLimits)
          .values({ userId, bucket: `${bucket}:${windowSeconds}`, windowStart: new Date(startMs), count: 1 })
          .onConflictDoUpdate({
            target: [rateLimits.userId, rateLimits.bucket, rateLimits.windowStart],
            set: { count: sql`${rateLimits.count} + 1` },
          })
          .returning({ count: rateLimits.count });
        if (row!.count > max) {
          retryAfter = Math.max(retryAfter, Math.ceil((startMs + windowSeconds * 1000 - now.getTime()) / 1000));
        }
      }
      if (retryAfter) throw new Exceeded(retryAfter);
      // Now and then, clear this user's windows that ended long ago.
      if (Math.random() < 0.02) {
        await tx.delete(rateLimits).where(and(eq(rateLimits.userId, userId), lt(rateLimits.windowStart, new Date(now.getTime() - 2 * 86_400_000))));
      }
    });
  } catch (error) {
    if (!(error instanceof Exceeded)) throw error;
    throw new ApiError(429, 'rate_limited', `That’s a lot of requests in a short time. Please try again in ${waitPhrase(error.retryAfter)}.`, {
      'Retry-After': String(error.retryAfter),
    });
  }
}

/** Limits a route per signed-in user. */
export const rateLimit = (db: Database, bucket: string, limits: Limit[]) =>
  createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    await consume(db, c.var.userId, bucket, limits);
    await next();
  });
