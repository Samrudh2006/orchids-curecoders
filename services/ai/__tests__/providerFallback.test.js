import { describe, it, expect, vi } from 'vitest';
import ProviderManager from '../providerManager.js';
import { AIProviderError } from '../errors.js';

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

describe('a throttled minute', () => {
  it('never runs more provider calls at once than the configured limit', async () => {
    const manager = new ProviderManager({ defaultProvider: 'groq', fallbackOrder: ['groq'], includeLegacy: false });
    manager.maxConcurrent = 2;
    let inFlight = 0;
    let peak = 0;
    const slow = async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return { text: 'ok' };
    };
    manager.providers = { groq: fakeProvider('groq', slow) };

    await Promise.all(Array.from({ length: 8 }, () => manager.generateResponse('question', {})));

    expect(peak).toBe(2);
  });

  it('retries a 429 once and returns the answer from the retry', async () => {
    const manager = new ProviderManager({ defaultProvider: 'groq', fallbackOrder: ['groq'], includeLegacy: false });
    manager.retryDelayMs = 1;
    let calls = 0;
    const throttledOnce = async () => {
      calls += 1;
      if (calls === 1) {
        throw new AIProviderError('429 Too Many Requests', { provider: 'groq', status: 429 });
      }
      return { text: 'written after the throttle cleared' };
    };
    manager.providers = { groq: fakeProvider('groq', throttledOnce) };

    const result = await manager.generateResponse('summarise', {});

    expect(calls).toBe(2);
    expect(result.text).toBe('written after the throttle cleared');
    expect(result.provider).toBe('groq');
  });

  it('stops after one retry and falls through to the next provider', async () => {
    const manager = new ProviderManager({ defaultProvider: 'groq', fallbackOrder: ['groq', 'gemini'], includeLegacy: false });
    manager.retryDelayMs = 1;
    let groqCalls = 0;
    const alwaysThrottled = async () => {
      groqCalls += 1;
      throw new AIProviderError('429 Too Many Requests', { provider: 'groq', status: 429 });
    };
    const gemini = vi.fn(async () => ({ text: 'gemini answered' }));
    manager.providers = { groq: fakeProvider('groq', alwaysThrottled), gemini: fakeProvider('gemini', gemini) };

    const result = await manager.generateResponse('summarise', {});

    expect(groqCalls).toBe(2);
    expect(result.text).toBe('gemini answered');
  });

  it('does not retry an error that is not a throttle', async () => {
    const manager = new ProviderManager({ defaultProvider: 'groq', fallbackOrder: ['groq', 'gemini'], includeLegacy: false });
    manager.retryDelayMs = 1;
    let groqCalls = 0;
    const broken = async () => {
      groqCalls += 1;
      throw new AIProviderError('500 upstream exploded', { provider: 'groq', status: 500 });
    };
    const gemini = vi.fn(async () => ({ text: 'gemini answered' }));
    manager.providers = { groq: fakeProvider('groq', broken), gemini: fakeProvider('gemini', gemini) };

    const result = await manager.generateResponse('summarise', {});

    expect(groqCalls).toBe(1);
    expect(result.text).toBe('gemini answered');
  });
});
