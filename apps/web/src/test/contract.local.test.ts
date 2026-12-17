import 'fake-indexeddb/auto';
import { describe } from 'vitest';
import { ButlerDB } from '@/services/local/db';
import { createRepository } from '@/services/local/repository';
import { contractSuite } from './contract/suite';

let count = 0;

describe('local store', () => {
  contractSuite(async () => {
    const db = new ButlerDB(`contract-${++count}`);
    return [createRepository(db, 'a'), createRepository(db, 'b')];
  });
});
