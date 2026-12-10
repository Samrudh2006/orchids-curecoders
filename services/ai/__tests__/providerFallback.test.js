import { describe, it, expect, vi } from 'vitest';
import ProviderManager from '../providerManager.js';

// A provider whose `enabled` flag and generateResponse we control, so the test
// does not touch any real API or need an API key.
function fakeProvider(name, behaviour) {
  return {
    providerName: () => name,
    enabled: true,
    generateResponse: behaviour,
  };
}

describe('provider fallback', () => {
  it('puts the open-weight providers ahead of the proprietary model', () => {
    const manager = new ProviderManager({});
    const order = manager.fallbackOrder;
    expect(order.indexOf('groq')).toBeLessThan(order.indexOf('openrouter'));
    expect(order.indexOf('openrouter')).toBeLessThan(order.indexOf('mistral'));
    expect(order.indexOf('mistral')).toBeLessThan(order.indexOf('gemini'));
    expect(order.indexOf('cohere')).toBeLessThan(order.indexOf('gemini'));
    expect(order.indexOf('cerebras')).toBeLessThan(order.indexOf('cohere'));
    expect(order.indexOf('qwen')).toBeLessThan(order.indexOf('mistral'));
    expect(order.indexOf('local')).toBeLessThan(order.indexOf('gemini'));
    expect(manager.defaultProvider).toBe('groq');
  });

  it('keeps open weights first even when the environment order was written the old way', () => {
    const original = process.env.AI_PROVIDER_FALLBACK_ORDER;
    process.env.AI_PROVIDER_FALLBACK_ORDER = 'gemini,gemini_backup,groq,openrouter,mistral';
    try {
      const manager = new ProviderManager({});
      const order = manager.fallbackOrder;
      expect(order.indexOf('groq')).toBeLessThan(order.indexOf('gemini'));
      expect(order.indexOf('openrouter')).toBeLessThan(order.indexOf('gemini_backup'));
    } finally {
      if (original === undefined) delete process.env.AI_PROVIDER_FALLBACK_ORDER;
      else process.env.AI_PROVIDER_FALLBACK_ORDER = original;
    }
  });

  it('calls the open-weight provider and never the proprietary one when it is healthy', async () => {
    const manager = new ProviderManager({
      defaultProvider: 'groq',
      fallbackOrder: ['groq', 'gemini'],
      includeLegacy: false,
    });

    const groq = vi.fn(async () => ({ text: 'summary written by the open-weight model' }));
    const gemini = vi.fn(async () => ({ text: 'summary written by gemini' }));

    manager.providers = {
      groq: fakeProvider('groq', groq),
      gemini: fakeProvider('gemini', gemini),
    };

    const result = await manager.generateResponse('summarise these results', {});

    expect(groq).toHaveBeenCalledTimes(1);
    expect(gemini).not.toHaveBeenCalled();
    expect(result.text).toBe('summary written by the open-weight model');
    // The caller has to be able to say who wrote the answer.
    expect(result.provider).toBe('groq');
  });


  it('returns a synthesis from the next provider when the open-weight one fails', async () => {
    const manager = new ProviderManager({
      defaultProvider: 'primary',
      fallbackOrder: ['primary', 'backup'],
      includeLegacy: false,
    });

    const primary = vi.fn(async () => {
      throw new Error('primary provider is down');
    });
    const backup = vi.fn(async () => ({ text: 'synthesis from the backup provider' }));

    manager.providers = {
      primary: fakeProvider('primary', primary),
      backup: fakeProvider('backup', backup),
    };

    const result = await manager.generateResponse('summarise these results', {});

    expect(primary).toHaveBeenCalledTimes(1);
    expect(backup).toHaveBeenCalledTimes(1);
    expect(result.text).toBe('synthesis from the backup provider');
    // The provider that answered is named, not the one that was asked first.
    expect(result.provider).toBe('backup');
  });

  it('names the model the provider used when it reports one', async () => {
    const manager = new ProviderManager({
      defaultProvider: 'groq',
      fallbackOrder: ['groq'],
      includeLegacy: false,
    });

    manager.providers = {
      groq: { ...fakeProvider('groq', async () => ({ text: 'answer', model: 'openai/gpt-oss-120b' })), model: 'fallback-model' },
    };

    const result = await manager.generateResponse('question', {});
    expect(result.provider).toBe('groq');
    expect(result.model).toBe('openai/gpt-oss-120b');
  });

  it('raises a clear error only when every provider in the chain fails', async () => {
    const manager = new ProviderManager({
      defaultProvider: 'primary',
      fallbackOrder: ['primary', 'backup'],
      includeLegacy: false,
    });

    manager.providers = {
      primary: fakeProvider('primary', async () => {
        throw new Error('primary down');
      }),
      backup: fakeProvider('backup', async () => {
        throw new Error('backup down');
      }),
    };

    await expect(manager.generateResponse('summarise these results', {})).rejects.toThrow(
      /All AI providers failed/,
    );
  });
});
