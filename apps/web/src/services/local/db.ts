import Dexie, { type EntityTable } from 'dexie';
import type { Draft, Feedback, Garment, Profile, SavedLook, Trip, WearEvent } from '@butler/domain/schemas';
import type { User } from '../contracts';

/** ArrayBuffers rather than Blobs: WebKit can fail to store Blobs in IndexedDB. */
export interface StoredImage {
  id: string;
  userId: string;
  type: string;
  full: ArrayBuffer;
  thumbType: string;
  thumb: ArrayBuffer;
}

export class ButlerDB extends Dexie {
  users!: EntityTable<User, 'id'>;
  profiles!: EntityTable<Profile, 'userId'>;
  garments!: EntityTable<Garment, 'id'>;
  images!: EntityTable<StoredImage, 'id'>;
  drafts!: EntityTable<Draft, 'id'>;
  wears!: EntityTable<WearEvent, 'id'>;
  looks!: EntityTable<SavedLook, 'id'>;
  feedback!: EntityTable<Feedback, 'id'>;
  trips!: EntityTable<Trip, 'id'>;

  constructor(name = 'ai-butler') {
    super(name);
    this.version(1).stores({
      users: 'id, &email',
      profiles: 'userId',
      garments: 'id, userId',
      images: 'id, userId',
      drafts: 'id, userId',
      wears: 'id, userId',
      looks: 'id, userId',
      feedback: 'id, userId',
    });
    this.version(2).stores({ trips: 'id, userId' });
  }
}
