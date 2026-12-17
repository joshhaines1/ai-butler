/**
 * Chooses the implementation of each contract in ./contracts, and the UI follows.
 *
 * - Nothing configured: the local demo. Everything lives in this browser.
 * - VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY: real accounts, closet still in the browser.
 * - Those plus VITE_API_URL: real accounts, with the closet, photos, outfit agent and tagger on the API.
 */
import type { Services } from './contracts';
import { createLocalAuth } from './local/auth';
import { ButlerDB } from './local/db';
import { createRepository } from './local/repository';
import { createDemoButler } from './mock/butler';
import { noopTagger } from './mock/tagger';
import { createRemoteButler, createRemoteTagger, loadServerConfig } from './remote/ai';
import { createRemoteAuth } from './remote/auth';
import { createApi } from './remote/http';
import { createRemoteRepository } from './remote/repository';
import { createSupabase, readRemoteConfig } from './remote/supabase';
import { openMeteo } from './weather/openMeteo';

const remote = readRemoteConfig();
const supabase = remote && createSupabase(remote);
const api = remote?.apiUrl && supabase
  ? createApi({
      apiUrl: remote.apiUrl,
      // getSession renews a token that has expired, so this is normally all it takes.
      getToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
      // For a token refused anyway, for example after a clock change.
      refreshToken: async () => (await supabase.auth.refreshSession()).data.session?.access_token ?? null,
      // Signing out locally fires the auth listener, which takes the user to sign-in.
      onUnauthorized: () => void supabase.auth.signOut({ scope: 'local' }),
    })
  : null;
// Which AI the server offers decides what the UI shows, so the app waits for it to start.
const config = api ? await loadServerConfig(api) : null;
// Opened only when something lives in the browser, so an API build never creates the database.
let db: ButlerDB | undefined;
const local = () => (db ??= new ButlerDB());

export const services: Services = {
  dataLocation: api ? 'server' : 'browser',
  auth: supabase ? createRemoteAuth(supabase) : createLocalAuth(local()),
  weather: openMeteo,
  forUser(userId) {
    if (api && config) {
      return { ...createRemoteRepository(api), butler: createRemoteButler(api, config), tagger: createRemoteTagger(api, config) };
    }
    const repository = createRepository(local(), userId);
    return {
      ...repository,
      butler: createDemoButler(repository.closet.list, repository.wears.list),
      tagger: noopTagger,
    };
  },
};

export type * from './contracts';
export { isOffline, isSignedOut, rateLimitedFor } from './remote/http';
