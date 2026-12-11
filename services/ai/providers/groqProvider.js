import OpenAICompatibleProvider from "./openAiCompatibleProvider.js";

/**
 * Groq provider — OpenAI-compatible chat completions.
 * Docs: https://console.groq.com/docs/openai
 */
export default class GroqProvider extends OpenAICompatibleProvider {
  constructor(opts) {
    super({
      ...opts,
      name: "groq",
      baseUrl: opts.baseUrl || "https://api.groq.com/openai/v1",
      model: opts.model || process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    });
  }
}
