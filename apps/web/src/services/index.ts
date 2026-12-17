/**
 * Chooses the implementation of each contract in ./contracts, and the UI follows.
 *
 * - Nothing configured: the local demo. Everything lives in this browser.
 * - VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY: real accounts, closet still in the browser.
 * - Those plus VITE_API_URL: real accounts, closet and photos on the API.
 */
import type { Services } from './contracts';
import { createLocalAuth } from './local/auth';
import { ButlerDB } from './local/db';
import { createRepository } from './local/repository';
import { createDemoButler } from './mock/butler';
import { noopTagger } from './mock/tagger';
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
      getToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
    })
  : null;
// Opened only when something lives in the browser, so an API build never creates the database.
let db: ButlerDB | undefined;
const local = () => (db ??= new ButlerDB());

export const services: Services = {
  auth: supabase ? createRemoteAuth(supabase) : createLocalAuth(local()),
  weather: openMeteo,
  forUser(userId) {
    const repository = api ? createRemoteRepository(api) : createRepository(local(), userId);
    return {
      ...repository,
      butler: createDemoButler(repository.closet.list, repository.wears.list),
      tagger: noopTagger,
    };
  },
};

export type * from './contracts';
