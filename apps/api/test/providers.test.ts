import { describe, expect, it } from 'vitest';
import { createAiProviders } from '../src/ai/providers';

const env = { BUTLER_AGENT: 'rules', BUTLER_TAGGER: 'none', BUTLER_ALLOW_FAKE_AI: false, BUTLER_FAKE_TAGGER_DELAY_MS: 0 };

describe('choosing AI providers', () => {
  it('defaults to the rules and no tagger', () => {
    expect(createAiProviders(env)).toMatchObject({ agent: { kind: 'rules' }, tagger: null });
  });
  it('refuses unknown names instead of quietly falling back', () => {
    expect(() => createAiProviders({ ...env, BUTLER_AGENT: 'gpt' })).toThrow('Unknown BUTLER_AGENT');
    expect(() => createAiProviders({ ...env, BUTLER_TAGGER: 'vision-9000' })).toThrow('Unknown BUTLER_TAGGER');
  });
  it('keeps the fake tagger out unless explicitly allowed', () => {
    expect(() => createAiProviders({ ...env, BUTLER_TAGGER: 'fake' })).toThrow('BUTLER_ALLOW_FAKE_AI');
    expect(createAiProviders({ ...env, BUTLER_TAGGER: 'fake', BUTLER_ALLOW_FAKE_AI: true }).tagger).not.toBeNull();
  });
});
