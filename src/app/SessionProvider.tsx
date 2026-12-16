import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Notice } from '@/components/ui';
import { services, type User } from '@/services';
import { SessionContext, UserContext, type Session } from './session';

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [user, setUser] = useState<User | null>();
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(() => {
    services.auth.current().then(setUser, () => setFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    return services.auth.subscribe(refresh);
  }, [refresh]);

  const session = useMemo<Session>(() => ({
    user: user ?? null,
    async signUp(input) {
      setUser(await services.auth.signUp(input));
    },
    async signIn(input) {
      setUser(await services.auth.signIn(input));
    },
    async signOut() {
      await services.auth.signOut();
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('butler.')) sessionStorage.removeItem(key);
      }
      setUser(null);
      client.clear();
    },
  }), [user, client]);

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
