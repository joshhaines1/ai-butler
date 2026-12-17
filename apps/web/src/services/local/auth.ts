import { newId } from '@/lib/id';
import type { AuthService } from '../contracts';
import type { ButlerDB } from './db';

const SESSION = 'butler.session';

/** A stand-in. It separates profiles on one browser and protects nothing. */
export function createLocalAuth(db: ButlerDB, storage: () => Storage = () => localStorage): AuthService {
  return {
    isDemo: true,
    async current() {
      const id = storage().getItem(SESSION);
      return id ? ((await db.users.get(id)) ?? null) : null;
    },
    // The password is part of the contract for real auth. Here it is never read or stored.
    async signUp({ name, email }) {
      const normalized = email.trim().toLowerCase();
      const user = { id: newId(), name: name.trim(), email: normalized };
      await db.transaction('rw', db.users, async () => {
        if (await db.users.where('email').equals(normalized).first()) {
          throw new Error('A profile with that email is already on this device. Sign in instead.');
        }
        await db.users.add(user);
      });
      storage().setItem(SESSION, user.id);
      return user;
    },
    async signIn({ email }) {
      const user = await db.users.where('email').equals(email.trim().toLowerCase()).first();
      if (!user) throw new Error("There's no profile with that email on this device. Create one first.");
      storage().setItem(SESSION, user.id);
      return user;
    },
    async signOut() {
      storage().removeItem(SESSION);
    },
    subscribe(listener) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === SESSION || event.key === null) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
  };
}
