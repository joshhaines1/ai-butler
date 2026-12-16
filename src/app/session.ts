import { createContext, useContext } from 'react';
import type { User, UserServices } from '@/services';

export interface Session {
  user: User | null;
  signUp(input: { name: string; email: string; password: string }): Promise<void>;
  signIn(input: { email: string; password: string }): Promise<void>;
  signOut(): Promise<void>;
}

export const SessionContext = createContext<Session | null>(null);
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}

export const UserContext = createContext<{ user: User; api: UserServices } | null>(null);
export function useUser() {
  const value = useContext(UserContext);
  if (!value) throw new Error('useUser needs a signed-in user');
  return value;
}
