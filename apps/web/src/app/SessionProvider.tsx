import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '@/components/toast';
import { Notice } from '@/components/ui';
import { services, type User } from '@/services';
import { SessionContext, UserContext, type Session } from './session';

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [user, setUser] = useState<User | null>();
  const [failed, setFailed] = useState(false);
  const toast = useToast();
  const current = useRef<User | null | undefined>(undefined);
  const signingOut = useRef(false);

  const clearSession = useCallback(() => {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('butler.')) sessionStorage.removeItem(key);
    }
    client.clear();
  }, [client]);

  const refresh = useCallback(() => {
    services.auth.current().then((next) => {
      // Signed out without asking: the session expired, was revoked, or ended in another tab.
      if (current.current && !next && !signingOut.current) {
        clearSession();
        toast('You’ve been signed out. Sign in again to carry on.');
      }
      current.current = next;
      setUser(next);
    }, () => setFailed(true));
  }, [clearSession, toast]);

  useEffect(() => {
    refresh();
    return services.auth.subscribe(refresh);
  }, [refresh]);

  const session = useMemo<Session>(() => ({
    user: user ?? null,
    async signUp(input) {
      setUser((current.current = await services.auth.signUp(input)));
    },
    async signIn(input) {
      setUser((current.current = await services.auth.signIn(input)));
    },
    async signOut() {
      signingOut.current = true;
      try {
        await services.auth.signOut();
      } finally {
        signingOut.current = false;
      }
      clearSession();
      current.current = null;
      setUser(null);
    },
  }), [user, clearSession]);

  if (failed) {
    return (
      <main className="mx-auto max-w-md p-6 pt-20">
        <Notice role="alert">
          <strong>AI Butler can’t open storage in this browser.</strong> Private windows and some in-app browsers block
          it. Open this page in a normal browser window.
        </Notice>
      </main>
    );
  }
  if (user === undefined) return null;
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function UserProvider({ user, children }: { user: User; children: ReactNode }) {
  const value = useMemo(() => ({ user, api: services.forUser(user.id) }), [user]);
  return <UserContext value={value}>{children}</UserContext>;
}
