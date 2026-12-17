import type { UserServices } from '../contracts';
import { ok, type Api } from './http';

type DataServices = Omit<UserServices, 'butler' | 'tagger'>;

const jpeg = (blob: Blob) => (blob.type === 'image/jpeg' ? blob : new Blob([blob], { type: 'image/jpeg' }));

/**
 * The closet on the API. The server applies the same rules as the local store, so the UI
 * can't tell them apart, apart from the network.
 */
export function createRemoteRepository({ rpc, send }: Api): DataServices {
  const json = async <T>(call: Promise<{ json(): Promise<T> } & Response>) => (await ok(await call)).json() as Promise<T>;
  const done = async (call: Promise<Response>) => {
    await ok(await call);
  };

  return {
    profile: {
      get: () => json(rpc.profile.$get()),
      update: (patch) => json(rpc.profile.$patch({ json: patch })),
    },

    closet: {
      list: () => json(rpc.garments.$get()),
      async createMany(items) {
        const form = new FormData();
        form.set('items', JSON.stringify(items.map(({ details, isSample }) => ({ details, isSample }))));
        for (const { image } of items) {
          form.append('full', jpeg(image.full), 'full.jpg');
          form.append('thumb', jpeg(image.thumb), 'thumb.jpg');
        }
        await done(send('garments', { method: 'POST', body: form }));
      },
      update: (ids, patch) => done(rpc.garments.$patch({ json: { ids, patch } })),
      remove: (ids) => done(rpc.garments.remove.$post({ json: { ids } })),
      removeSamples: () => done(rpc.garments['remove-samples'].$post()),
    },

    drafts: {
      list: () => json(rpc.drafts.$get()),
      async create(image, options = {}) {
        const form = new FormData();
        form.set('options', JSON.stringify(options));
        form.set('full', jpeg(image.full), 'full.jpg');
        form.set('thumb', jpeg(image.thumb), 'thumb.jpg');
        return (await ok(await send('drafts', { method: 'POST', body: form }))).json();
      },
      update: (ids, patch) => done(rpc.drafts.$patch({ json: { ids, patch } })),
      async copyToOthers(source, keys, replaceGuesses) {
        // Only what the server reads: the details, their sources and the ID.
        const { id, fieldSource, name, description, category, subcategory, colors, pattern, materials, brand, size, fit,
          formality, warmth, waterResistant, seasons, occasions, tags } = source;
        const body = { id, fieldSource, name, description, category, subcategory, colors, pattern, materials, brand, size,
          fit, formality, warmth, waterResistant, seasons, occasions, tags };
        return (await json(rpc.drafts.copy.$post({ json: { source: body, keys: [...keys], replaceGuesses } }))).changed;
      },
      requestAnalysis: (id) => done(rpc.drafts[':id']['request-analysis'].$post({ param: { id } })),
      finishAnalysis: (id, requestId, result) =>
        done(rpc.drafts[':id']['finish-analysis'].$post({ param: { id }, json: { requestId, result } })),
      commit: (id) => done(rpc.drafts[':id'].commit.$post({ param: { id } })),
      discard: (id) => done(rpc.drafts[':id'].$delete({ param: { id } })),
    },

    images: {
      async get(id, size) {
        const response = await rpc.images[':id'][':size'].$get({ param: { id, size } });
        if ((response.status as number) === 404) return null;
        return (await ok(response)).blob();
      },
    },

    wears: {
      list: () => json(rpc.wears.$get()),
      record: (input) => json(rpc.wears.$post({ json: input })),
      sendToLaundry: (id) => done(rpc.wears[':id'].laundry.$post({ param: { id } })),
      undo: (id) => done(rpc.wears[':id'].$delete({ param: { id } })),
    },

    looks: {
      list: () => json(rpc.looks.$get()),
      save: (input) => json(rpc.looks.$post({ json: input })),
      remove: (id) => done(rpc.looks[':id'].$delete({ param: { id } })),
    },

    feedback: {
      list: () => json(rpc.feedback.$get()),
      add: (input) => json(rpc.feedback.$post({ json: input })),
      remove: (id) => done(rpc.feedback[':id'].$delete({ param: { id } })),
    },

    // Export and import move to the server in a later phase. Until then, say so plainly.
    backup: {
      export: () => Promise.reject(new Error('Export isn’t available with an account yet. It’s coming soon.')),
      import: () => Promise.reject(new Error('Import isn’t available with an account yet. It’s coming soon.')),
    },
  };
}
