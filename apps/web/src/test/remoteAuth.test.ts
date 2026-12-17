import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createRemoteAuth } from '@/services/remote/auth';

const supaUser = (overrides: object = {}) => ({ id: 'u1', email: 'sam@example.com', user_metadata: { name: 'Sam' }, ...overrides });
const authError = (code: string, status = 400) => Object.assign(new Error(code), { code, status, name: 'AuthApiError' });

function fakeSupabase(auth: Record<string, unknown>) {
  return { auth } as unknown as SupabaseClient;
}

describe('remote auth', () => {
  it('is not the demo', () => {
    expect(createRemoteAuth(fakeSupabase({})).isDemo).toBe(false);
  });

  it('reads the name from user metadata and keeps the same object across reads', async () => {
    let session: unknown = { user: supaUser() };
    const auth = createRemoteAuth(fakeSupabase({ getSession: async () => ({ data: { session }, error: null }) }));
    const first = await auth.current();
    expect(first).toEqual({ id: 'u1', name: 'Sam', email: 'sam@example.com' });
    // A refreshed token carries a new user object with the same contents.
    session = { user: supaUser() };
    expect(await auth.current()).toBe(first);
    session = null;
    expect(await auth.current()).toBeNull();
  });

  it('sends the name as metadata on sign-up', async () => {
    const signUp = vi.fn(async () => ({ data: { user: supaUser(), session: {} }, error: null }));
    const auth = createRemoteAuth(fakeSupabase({ signUp }));
    await auth.signUp({ name: ' Sam ', email: ' sam@example.com ', password: 'long enough' });
    expect(signUp).toHaveBeenCalledWith({ email: 'sam@example.com', password: 'long enough', options: { data: { name: 'Sam' } } });
  });

  it('explains when sign-up needs email confirmation', async () => {
    const auth = createRemoteAuth(fakeSupabase({ signUp: async () => ({ data: { user: supaUser(), session: null }, error: null }) }));
    await expect(auth.signUp({ name: 'Sam', email: 'a@b.c', password: 'x'.repeat(8) })).rejects.toThrow(/check your email/i);
  });

  it.each([
    ['invalid_credentials', /don't match/],
    ['user_already_exists', /already exists/],
    ['weak_password', /longer password/],
  ])('turns %s into a plain sentence', async (code, message) => {
    const auth = createRemoteAuth(fakeSupabase({ signInWithPassword: async () => ({ data: {}, error: authError(code) }) }));
    const error = await auth.signIn({ email: 'a@b.c', password: 'x' }).catch((e: Error) => e);
    // A plain Error, so friendlyError shows the message as is.
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('Error');
    expect((error as Error).message).toMatch(message);
  });

  it('ignores token refreshes but reports sign-in and sign-out', async () => {
    vi.useFakeTimers();
    let callback: (event: string) => void = () => {};
    const unsubscribe = vi.fn();
    const auth = createRemoteAuth(fakeSupabase({
      onAuthStateChange: (cb: typeof callback) => {
        callback = cb;
        return { data: { subscription: { unsubscribe } } };
      },
    }));
    const listener = vi.fn();
    const stop = auth.subscribe(listener);
    callback('TOKEN_REFRESHED');
    callback('SIGNED_OUT');
    vi.runAllTimers();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    expect(unsubscribe).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
