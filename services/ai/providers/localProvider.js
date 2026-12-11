import OpenAICompatibleProvider from "./openAiCompatibleProvider.js";

/**
 * Last-resort local model: any OpenAI-compatible server running on the same
 * machine, such as Ollama (http://localhost:11434/v1) or llama.cpp.
 *
 * Disabled unless LOCAL_AI_BASE_URL is set, because a hosted deployment has no
 * local model to call. The browser-side open model (services/localModel.ts) is
 * the client counterpart for visitors.
 */
export default class LocalProvider extends OpenAICompatibleProvider {
  constructor(opts = {}) {
    super({
      ...opts,
      name: "local",
      baseUrl: opts.baseUrl || process.env.LOCAL_AI_BASE_URL || "",
      model: opts.model || process.env.LOCAL_AI_MODEL || "qwen2.5:3b-instruct",
      // Local servers usually need no key; a placeholder keeps the client happy.
      apiKey: opts.apiKey || process.env.LOCAL_AI_API_KEY || "local",
    });
  }
}
