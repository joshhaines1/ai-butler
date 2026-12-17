/**
 * Helpers for tests against the local Supabase stack. Keys are read from `supabase status`, so
 * nothing secret is committed and the tests fail loudly if the stack isn't running.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { AiProviders } from '../src/ai/provider';
import { rulesAgent } from '../src/ai/rules';
import { createApp } from '../src/app';
import { supabaseKeys } from '../src/auth';
import { createDatabase } from '../src/db/client';
import { DEFAULT_LIMITS, type RateLimits } from '../src/rateLimit';

interface Status {
  API_URL: string;
  DB_URL: string;
  ANON_KEY: string;
  SERVICE_ROLE_KEY: string;
}

function readStatus(): Status {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  try {
    const out = execFileSync('supabase', ['status', '-o', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out) as Status;
  } catch {
    throw new Error('Local Supabase is not running. Start it with `supabase start` from the repo root.');
  }
}

export const stack = readStatus();

export function testApp(ai: AiProviders = { agent: rulesAgent, tagger: null }, limits: RateLimits = DEFAULT_LIMITS) {
  const { db, close } = createDatabase(stack.DB_URL);
  const app = createApp({ db, ai, limits, keys: supabaseKeys(stack.API_URL), supabaseUrl: stack.API_URL, supabasePublishableKey: stack.ANON_KEY, webOrigins: ['http://localhost:5173'] });
  return { app, db, close };
}

async function auth(path: string, init: RequestInit & { key: string }): Promise<Record<string, unknown>> {
  const response = await fetch(new URL(`/auth/v1${path}`, stack.API_URL), {
    ...init,
    headers: { apikey: init.key, Authorization: `Bearer ${init.key}`, 'Content-Type': 'application/json' },
  });
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`Auth ${path} failed: ${JSON.stringify(body)}`);
  return body;
}

/** A fresh confirmed user and an access token for them. */
export async function newUser(): Promise<{ id: string; token: string }> {
  const email = `test-${randomUUID()}@example.test`;
  const password = randomUUID();
  const user = await auth('/admin/users', {
    method: 'POST',
    key: stack.SERVICE_ROLE_KEY,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const session = await auth('/token?grant_type=password', {
    method: 'POST',
    key: stack.ANON_KEY,
    body: JSON.stringify({ email, password }),
  });
  return { id: user.id as string, token: session.access_token as string };
}
