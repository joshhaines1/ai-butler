/**
 * The same contract against the real API and local Supabase, over HTTP.
 * Run with `npm run test:api` from the repo root; it needs `supabase start`.
 */
import { randomUUID } from 'node:crypto';
import { describe, inject } from 'vitest';
import { createApi } from '@/services/remote/http';
import { createRemoteRepository } from '@/services/remote/repository';
import { contractSuite } from './contract/suite';

const { apiUrl, supabaseUrl, anonKey, serviceKey } = inject('stack');

async function auth(path: string, key: string, body: object): Promise<Record<string, unknown>> {
  const response = await fetch(new URL(`/auth/v1${path}`, supabaseUrl), {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`Auth ${path} failed: ${JSON.stringify(json)}`);
  return json;
}

async function remoteUser() {
  const email = `contract-${randomUUID()}@example.test`;
  const password = randomUUID();
  await auth('/admin/users', serviceKey, { email, password, email_confirm: true });
  const session = await auth('/token?grant_type=password', anonKey, { email, password });
  const token = session.access_token as string;
  return createRemoteRepository(createApi({ apiUrl, getToken: async () => token }));
}

describe('API', () => {
  contractSuite(async () => Promise.all([remoteUser(), remoteUser()]));
});
