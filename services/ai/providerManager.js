import GeminiProvider from "./providers/geminiProvider.js";
import GroqProvider from "./providers/groqProvider.js";
import OpenRouterProvider from "./providers/openRouterProvider.js";
import CohereProvider from "./providers/cohereProvider.js";
import MistralProvider from "./providers/mistralProvider.js";
import NVIDIAProvider from "./providers/nvidiaProvider.js";
import CerebrasProvider from "./providers/cerebrasProvider.js";
import QwenProvider from "./providers/qwenProvider.js";
import LocalProvider from "./providers/localProvider.js";
import LegacyProvider from "./providers/legacyProvider.js";
import {
  AIUnavailableError,
  AIConfigurationError,
  normalizeError,
} from "./errors.js";

/**
 * ProviderManager
 *
 * Responsibilities:
 *   - Load the configured providers (only those whose API keys exist).
 *   - Detect missing/commented-out API keys and disable those providers.
 *   - Select the requested provider (by name) from the available set.
 *   - Automatically fall back to the next provider in the configured order
 *     when a provider fails (network, timeout, HTTP error, etc.).
 *   - Log provider errors WITHOUT crashing the server.
 *   - Keep a single shared instance of each provider (lazy init, reuse).
 *
 * The default fallback order (configurable via AI_PROVIDER_FALLBACK_ORDER), open
 * weights first and the proprietary model last:
 *   groq → openrouter → qwen → mistral → nvidia → cerebras → cohere → local
 *   → gemini → gemini_backup → legacy
 */
export default class ProviderManager {
  /**
   * @param {object} [opts]
   * @param {string} [opts.defaultProvider]  default provider name
   * @param {string[]} [opts.fallbackOrder]  explicit fallback order
   * @param {boolean} [opts.includeLegacy]   include the legacy fallback provider
   */
  constructor(opts = {}) {
    this.defaultProvider = opts.defaultProvider || "groq";
    this.includeLegacy =
      opts.includeLegacy !== undefined ? opts.includeLegacy : true;

    // Build the provider registry keyed by provider name.
    this.providers = this._buildProviders();

    // Resolve the fallback order (configurable, not hardcoded through the app).
    this.fallbackOrder = this._resolveFallbackOrder(opts.fallbackOrder);

    // Cache of the last error per provider (for diagnostics).
    this.lastErrors = new Map();
    // One throttled minute must not lose a whole run. A run fires several AI
    // calls at once against a single provider; capping how many are in flight
    // keeps the burst under a free tier's per-minute limit, and a single
    // bounded retry rides out a 429 that still gets through.
    this.maxConcurrent = Number(process.env.AI_MAX_CONCURRENT || 2);
    this.retryDelayMs = Number(process.env.AI_RETRY_DELAY_MS || 1500);
    this.retryOnThrottle = process.env.AI_RETRY_ON_THROTTLE !== "false";
    this._active = 0;
    this._waiting = [];

  }

  _buildProviders() {
    const registry = {};
    const add = (provider) => {
      if (provider && provider.providerName) {
        registry[provider.providerName()] = provider;
      }
    };

    add(new GeminiProvider({ apiKey: process.env.GEMINI_API_KEY }));
    add(new GeminiProvider({ apiKey: process.env.GEMINI_API_KEY_2, aliasName: "gemini_backup" }));
    add(new GroqProvider({ apiKey: process.env.GROQ_API_KEY }));
    add(new CerebrasProvider({ apiKey: process.env.CEREBRAS_API_KEY }));
    add(new OpenRouterProvider({ apiKey: process.env.OPENROUTER_API_KEY }));
    add(new QwenProvider({ apiKey: process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY }));
    add(new MistralProvider({ apiKey: process.env.MISTRAL_API_KEY }));
    add(new NVIDIAProvider({ apiKey: process.env.NVIDIA_API_KEY }));
    add(new CohereProvider({ apiKey: process.env.COHERE_API_KEY }));
    // Last resort before the proprietary model: an OpenAI-compatible server on
    // the same machine (Ollama, llama.cpp). Disabled unless its base URL is set.
    if (process.env.LOCAL_AI_BASE_URL) {
      add(
        new LocalProvider({
          baseUrl: process.env.LOCAL_AI_BASE_URL,
          apiKey: process.env.LOCAL_AI_API_KEY || "local",
        }),
      );
    }
    if (this.includeLegacy) {
      add(new LegacyProvider({}));
    }

    return registry;
  }

  /**
   * Resolve the fallback order. Priority:
   *   1. Explicit opts.fallbackOrder
   *   2. AI_PROVIDER_FALLBACK_ORDER env var (comma-separated)
   *   3. Built-in default
   */
  _resolveFallbackOrder(explicit) {
    // Open-weight models first, proprietary last. Groq serves openai/gpt-oss-120b,
    // OpenRouter serves an open Gemma, Mistral and NVIDIA serve open-weight models;
    // Gemini is the last resort rather than the default.
    const builtin = [
      "groq",        // openai/gpt-oss-120b
      "openrouter",  // google/gemma-4-31b-it:free
      "qwen",        // Qwen on DashScope
      "mistral",     // mistral-small
      "nvidia",      // meta/llama-3.3-70b-instruct
      "cerebras",    // qwen-3-32b on Cerebras free tier
      "cohere",      // command-r
      "local",       // a model on this machine, when one is configured
      "gemini",      // proprietary, last resort
      "gemini_backup",
      "legacy",
    ];

    if (explicit && Array.isArray(explicit) && explicit.length) {
      return explicit;
    }

    if (process.env.AI_PROVIDER_FALLBACK_ORDER) {
      const parsed = process.env.AI_PROVIDER_FALLBACK_ORDER.split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (parsed.length) {
        // Ensure any built-in providers not mentioned are appended after, so a
        // provider is never silently dropped from the available pool.
        const merged = [...parsed];
        for (const name of builtin) {
          if (!merged.includes(name)) merged.push(name);
        }
        return this._openWeightsFirst(merged);
      }
    }

    return this._openWeightsFirst(builtin);
  }

  /**
   * Open-weight models lead and the proprietary model is the last resort, even when
   * AI_PROVIDER_FALLBACK_ORDER in the environment was written before that policy
   * changed. Set AI_ALLOW_PROPRIETARY_FIRST=true to keep an explicit order as-is.
   */
  _openWeightsFirst(order) {
    if (String(process.env.AI_ALLOW_PROPRIETARY_FIRST || "").toLowerCase() === "true") {
      return order;
    }
    const proprietary = new Set(["gemini", "gemini_backup", "legacy"]);
    return [
      ...order.filter((name) => !proprietary.has(name)),
      ...order.filter((name) => proprietary.has(name)),
    ];
  }

  /** List all registered providers. */
  listProviders() {
    return Object.values(this.providers);
  }

  /** Get a provider by name (or null if not registered). */
  getProvider(name) {
    return this.providers[name] || null;
  }

  /**
   * Return the ordered list of providers we can actually try, starting from
   * the requested provider (or the default), following the fallback order.
   */
  _orderedCandidates(requested) {
    const start = requested || this.defaultProvider;
    const order = this.fallbackOrder;
    const startIdx = order.indexOf(start);
    const ordered = [];
    if (startIdx >= 0) {
      ordered.push(...order.slice(startIdx));
      ordered.push(...order.slice(0, startIdx));
    } else {
      // Unknown requested provider → use the full configured order.
      ordered.push(...order);
      // Still attempt the specifically requested provider first if it exists.
      if (this.providers[start]) {
        ordered.unshift(start);
      }
    }
    return ordered;
  }

  /**
   * Whether a provider is enabled (has a valid API key).
   */
  isEnabled(name) {
    const provider = this.providers[name];
    return Boolean(provider && provider.enabled);
  }

  /**
   * Detect which providers are missing API keys. Returns a list of
   * { name, enabled, hasKey } entries for diagnostics.
   */
  detectMissingKeys() {
    return this.fallbackOrder.map((name) => {
      const provider = this.providers[name];
      return {
        name,
        enabled: Boolean(provider && provider.enabled),
        hasKey: Boolean(provider && provider.apiKey),
      };
    });
  }


  /** Run `task` once a concurrency slot is free. */
  async _gate(task) {
    if (this._active >= this.maxConcurrent) {
      await new Promise((resolve) => this._waiting.push(resolve));
    }
    this._active += 1;
    try {
      return await task();
    } finally {
      this._active -= 1;
      const next = this._waiting.shift();
      if (next) next();
    }
  }

  /**
   * Run a provider method across the ordered candidates with automatic
   * fallback. `fn` should be `(provider) => Promise<T>`.
   */
  async _withFallback(fn, requested, label) {
    const candidates = this._orderedCandidates(requested).filter((name) =>
      this.isEnabled(name),
    );

    if (candidates.length === 0) {
      throw new AIUnavailableError(
        "No AI provider is configured on this deployment. Add a provider key such as GEMINI_API_KEY or GROQ_API_KEY to the environment and redeploy.",
        { attempts: [] },
      );
    }

    const attempts = [];
    for (const name of candidates) {
      const provider = this.providers[name];
      // A 429 means "not now", not "never": one retry after a short wait, then
      // move on to the next provider. Bounded, so a provider that keeps
      // throttling cannot hold the request open.
      const maxRetries = this.retryOnThrottle ? 1 : 0;
      for (let attempt = 0; ; attempt += 1) {
        try {
          const result = await this._gate(() => fn(provider));
          this.lastErrors.delete(name);
          // Record who actually answered. Without this the caller gets the text
          // and no way to say which provider wrote it, which is how an answer
          // ends up attributed to nobody.
          const body =
            result && typeof result === "object" ? result : { text: result };
          return {
            ...body,
            provider: body.provider || name,
            model: body.model || provider.model || null,
          };
        } catch (error) {
          const normalized = normalizeError(error, name);
          const isThrottle =
            normalized.status === 429 ||
            /429|rate.?limit|quota|too many requests/i.test(normalized.message || "");
          if (isThrottle && attempt < maxRetries) {
            console.warn(
              `[AI:Manager] Provider "${name}" throttled during ${label}; retrying once in ${this.retryDelayMs}ms.`,
            );
            await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
            continue;
          }
          this.lastErrors.set(name, normalized);
          attempts.push({ provider: name, error: normalized.message });
          // Log clearly but never crash.
          console.error(
            `[AI:Manager] Provider "${name}" failed during ${label}: ${normalized.message}`,
          );
          break; // next candidate (automatic fallback)
        }
      }
    }

    throw new AIUnavailableError(`All AI providers failed during ${label}.`, {
      attempts,
    });
  }

  /**
   * Generate a response using the requested (or default) provider, with
   * automatic fallback.
   *
   * @param {string|object} input
   * @param {object} [options]  { provider, model, timeoutMs }
   * @returns {Promise<{ text: string, provider: string }>}
   */
  async generateResponse(input, options = {}) {
    const requested = options.provider || this.defaultProvider;
    const result = await this._withFallback(
      (provider) => provider.generateResponse(input, options),
      requested,
      "generateResponse",
    );
    return { ...result, provider: result.provider || null };
  }

  /**
   * Stream a response. Falls back to non-streaming across providers.
   *
   * @param {string|object} input
   * @param {(delta: string) => void} onDelta
   * @param {object} [options]  { provider, model, timeoutMs }
   * @returns {Promise<{ text: string, provider: string }>}
   */
  async streamResponse(input, onDelta, options = {}) {
    const requested = options.provider || this.defaultProvider;
    const result = await this._withFallback(
      (provider) => provider.streamResponse(input, onDelta, options),
      requested,
      "streamResponse",
    );
    return { ...result, provider: result.provider || null };
  }

  /**
   * Health-check the requested provider (or default). Never throws — returns
   * a status object.
   */
  async healthCheck(providerName) {
    const name = providerName || this.defaultProvider;
    const provider = this.providers[name];
    if (!provider) {
      return { ok: false, provider: name, error: "Unknown provider." };
    }
    if (!provider.enabled) {
      return {
        ok: false,
        provider: name,
        error: "Provider disabled (no API key).",
      };
    }
    return provider.healthCheck();
  }

  /** Health-check ALL providers (best-effort, never throws). */
  async healthCheckAll() {
    const results = [];
    for (const name of this.fallbackOrder) {
      const provider = this.providers[name];
      if (!provider) {
        results.push({ provider: name, enabled: false, ok: false });
        continue;
      }
      if (!provider.enabled) {
        results.push({ provider: name, enabled: false, ok: false });
        continue;
      }
      try {
        const check = await provider.healthCheck();
        results.push({ provider: name, enabled: true, ...check });
      } catch (error) {
        results.push({
          provider: name,
          enabled: true,
          ok: false,
          error: normalizeError(error, name).message,
        });
      }
    }
    return results;
  }
}
