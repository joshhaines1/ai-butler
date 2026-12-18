import Anthropic from '@anthropic-ai/sdk';
import { claudeAgent, claudeTagger } from './claude';
import { fakeTagger } from './fake';
import type { AiProviders, OutfitAgent, VisionTagger } from './provider';
import { rulesAgent } from './rules';

export interface AiEnv {
  /** Which outfit agent to use: 'rules' or 'claude'. */
  BUTLER_AGENT: string;
  /** Which vision tagger to use: 'none', 'claude', or 'fake' for browser tests. */
  BUTLER_TAGGER: string;
  /** Claude models for each job, used when 'claude' is chosen. */
  BUTLER_AGENT_MODEL: string;
  BUTLER_TAGGER_MODEL: string;
  /** Unset is allowed on a developer machine signed in with `ant auth login`. */
  ANTHROPIC_API_KEY?: string | undefined;
  /** Must be true to select a fake. Keeps test doubles out of a real deployment. */
  BUTLER_ALLOW_FAKE_AI: boolean;
  /** How long the fake tagger takes. */
  BUTLER_FAKE_TAGGER_DELAY_MS: number;
}

/** Picks the providers named in the environment, and refuses to start with an unknown name. */
export function createAiProviders(env: AiEnv): AiProviders {
  let client: Anthropic | undefined;
  const claude = () => {
    if (!client) {
      if (!env.ANTHROPIC_API_KEY) console.warn('ANTHROPIC_API_KEY is not set, so Claude calls use an `ant auth login` profile if there is one.');
      // One quick retry at most: the service's own deadline is the real limit.
      client = new Anthropic({ ...(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {}), maxRetries: 1 });
    }
    return client;
  };

  let agent: OutfitAgent;
  if (env.BUTLER_AGENT === 'rules') agent = rulesAgent;
  else if (env.BUTLER_AGENT === 'claude') agent = claudeAgent(claude(), env.BUTLER_AGENT_MODEL);
  else throw new Error(`Unknown BUTLER_AGENT "${env.BUTLER_AGENT}". Known: rules, claude.`);

  let tagger: VisionTagger | null;
  if (env.BUTLER_TAGGER === 'none') tagger = null;
  else if (env.BUTLER_TAGGER === 'claude') tagger = claudeTagger(claude(), env.BUTLER_TAGGER_MODEL);
  else if (env.BUTLER_TAGGER === 'fake') {
    if (!env.BUTLER_ALLOW_FAKE_AI) throw new Error('BUTLER_TAGGER=fake is for tests. Set BUTLER_ALLOW_FAKE_AI=true to use it.');
    tagger = fakeTagger(env.BUTLER_FAKE_TAGGER_DELAY_MS);
  } else throw new Error(`Unknown BUTLER_TAGGER "${env.BUTLER_TAGGER}". Known: none, claude.`);

  return { agent, tagger };
}
