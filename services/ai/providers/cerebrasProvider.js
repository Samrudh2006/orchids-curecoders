import OpenAICompatibleProvider from "./openAiCompatibleProvider.js";

/**
 * Cerebras provider — OpenAI-compatible chat completions on their free tier.
 * Docs: https://inference-docs.cerebras.ai
 */
export default class CerebrasProvider extends OpenAICompatibleProvider {
  constructor(opts = {}) {
    super({
      ...opts,
      name: "cerebras",
      baseUrl: opts.baseUrl || "https://api.cerebras.ai/v1",
      model: opts.model || process.env.CEREBRAS_MODEL || "qwen-3-32b",
    });
  }
}
