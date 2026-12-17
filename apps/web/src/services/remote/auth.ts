import type { AuthError, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import type { AuthService, User } from '../contracts';

/** Supabase's error codes, turned into sentences the sign-in page can show as is. */
function friendly(error: AuthError): Error {
  switch (error.code) {
    case 'user_already_exists':
    case 'email_exists':
      return new Error('An account with that email already exists. Sign in instead.');
    case 'invalid_credentials':
      return new Error("That email and password don't match.");
    case 'weak_password':
      return new Error('Choose a longer password, at least 8 characters.');
    case 'email_not_confirmed':
      return new Error('Confirm your email first, using the link we sent you.');
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return new Error('Too many attempts. Wait a minute and try again.');
    default:
      if (error.status === 0 || error.name === 'AuthRetryableFetchError') {
        return new Error("Can't reach the server. Check your connection and try again.");
      }
      console.error(error);
      return new Error("Couldn't sign you in. Please try again.");
  }
}

/** Real accounts through Supabase Auth. The access token it keeps is what the API trusts. */
export function createRemoteAuth(supabase: SupabaseClient): AuthService {
  // Same user, same object, so a token refresh doesn't look like a new sign-in to React.
  let last: User | null = null;
  function toUser(user: SupabaseUser | null | undefined): User | null {
    if (!user) return (last = null);
    const next = {
      id: user.id,
      name: typeof user.user_metadata.name === 'string' ? user.user_metadata.name : '',
      email: user.email ?? '',
    };
    if (last && last.id === next.id && last.name === next.name && last.email === next.email) return last;
    return (last = next);
  }

  return {
    isDemo: false,

    async current() {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw friendly(error);
      return toUser(data.session?.user);
    },

    async signUp({ name, email, password }) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } },
      });
      if (error) throw friendly(error);
      // With email confirmation on there is no session until the link is followed.
      if (!data.session) throw new Error('Check your email for a link to finish creating your account.');
      return toUser(data.user)!;
    },

    async signIn({ email, password }) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw friendly(error);
      return toUser(data.user)!;
    },

    async signOut() {
      const { error } = await supabase.auth.signOut();
      if (error) throw friendly(error);
    },

    subscribe(listener) {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        // Refreshes happen every hour and change nothing the UI shows.
        if (event === 'TOKEN_REFRESHED') return;
        // Supabase warns against calling it back from inside this callback, so wait a tick.
        setTimeout(listener, 0);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
