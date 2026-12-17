/**
 * The one file to change when the backend arrives.
 * Replace each implementation with one that satisfies ./contracts and the UI follows.
 */
import type { Services } from './contracts';
import { createLocalAuth } from './local/auth';
import { ButlerDB } from './local/db';
import { createRepository } from './local/repository';
import { createDemoButler } from './mock/butler';
import { noopTagger } from './mock/tagger';
import { createRemoteAuth } from './remote/auth';
import { createSupabase, readRemoteConfig } from './remote/supabase';
import { openMeteo } from './weather/openMeteo';

const db = new ButlerDB();
const remote = readRemoteConfig();

export const services: Services = {
  // Real accounts when a backend is configured. The closet itself still lives in this browser,
  // keyed by the account's ID, until the data services move to the API.
  auth: remote ? createRemoteAuth(createSupabase(remote)) : createLocalAuth(db),
  weather: openMeteo,
  forUser(userId) {
    const repository = createRepository(db, userId);
    return {
      ...repository,
      butler: createDemoButler(repository.closet.list, repository.wears.list),
      tagger: noopTagger,
    };
  },
};

export type * from './contracts';
