import { fakeTagger } from './fake';
import type { AiProviders, VisionTagger } from './provider';
import { rulesAgent } from './rules';

export interface AiEnv {
  /** Which outfit agent to use. Only 'rules' exists so far. */
  BUTLER_AGENT: string;
  /** Which vision tagger to use: 'none', or 'fake' for browser tests. */
  BUTLER_TAGGER: string;
  /** Must be true to select a fake. Keeps test doubles out of a real deployment. */
  BUTLER_ALLOW_FAKE_AI: boolean;
  /** How long the fake tagger takes. */
  BUTLER_FAKE_TAGGER_DELAY_MS: number;
}

/** Picks the providers named in the environment, and refuses to start with an unknown name. */
export function createAiProviders(env: AiEnv): AiProviders {
  const agent = { rules: rulesAgent }[env.BUTLER_AGENT];
  if (!agent) throw new Error(`Unknown BUTLER_AGENT "${env.BUTLER_AGENT}". Known: rules.`);

  let tagger: VisionTagger | null;
  if (env.BUTLER_TAGGER === 'none') tagger = null;
  else if (env.BUTLER_TAGGER === 'fake') {
    if (!env.BUTLER_ALLOW_FAKE_AI) throw new Error('BUTLER_TAGGER=fake is for tests. Set BUTLER_ALLOW_FAKE_AI=true to use it.');
    tagger = fakeTagger(env.BUTLER_FAKE_TAGGER_DELAY_MS);
  } else throw new Error(`Unknown BUTLER_TAGGER "${env.BUTLER_TAGGER}". Known: none.`);

  return { agent, tagger };
}
