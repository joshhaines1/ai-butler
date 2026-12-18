import type { ButlerService, TaggerService } from '../contracts';
import { ok, type Api } from './http';

export interface ServerConfig {
  butler: { kind: 'rules' | 'model' };
  tagger: { available: boolean };
}

/** What to offer if the server can't say: the rules butler and no guessing. */
const FALLBACK: ServerConfig = { butler: { kind: 'rules' }, tagger: { available: false } };

/** Asks the server which AI it has. Gives up quickly, since the app waits for it to start. */
export async function loadServerConfig(api: Api, timeoutMs = 4000): Promise<ServerConfig> {
  try {
    const response = await api.rpc.config.$get({}, { init: { signal: AbortSignal.timeout(timeoutMs) } });
    return response.ok ? ((await response.json()) as ServerConfig) : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

/** The outfit agent on the API. Its answer is still checked with validateSuggestions here. */
export function createRemoteButler({ rpc }: Api, config: ServerConfig): ButlerService {
  return {
    isDemo: config.butler.kind === 'rules',
    async suggestOutfits(request, signal) {
      return (await ok(await rpc.butler.suggest.$post({ json: request }, { init: { signal } }))).json();
    },
    async planTrip(request, signal) {
      return (await ok(await rpc.butler['plan-trip'].$post({ json: request }, { init: { signal } }))).json();
    },
  };
}

/** The vision tagger on the API. The client still reads the answer with readTagResult. */
export function createRemoteTagger({ send }: Api, config: ServerConfig): TaggerService {
  return {
    available: config.tagger.available,
    async tag({ image, hint }, signal) {
      const form = new FormData();
      form.set('image', image.type === 'image/jpeg' ? image : new Blob([image], { type: 'image/jpeg' }), 'photo.jpg');
      form.set('hint', hint);
      return (await ok(await send('tagger/tag', { method: 'POST', body: form, signal }))).json();
    },
  };
}
