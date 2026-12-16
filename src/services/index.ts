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
import { openMeteo } from './weather/openMeteo';

const db = new ButlerDB();

export const services: Services = {
  auth: createLocalAuth(db),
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
