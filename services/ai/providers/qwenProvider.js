import OpenAICompatibleProvider from "./openAiCompatibleProvider.js";

/**
 * Qwen (Alibaba DashScope) provider — OpenAI-compatible chat completions.
 * Open-weight Qwen models on a free quota. Docs:
 * https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope
 */
export default class QwenProvider extends OpenAICompatibleProvider {
  constructor(opts = {}) {
    super({
      ...opts,
      name: "qwen",
      baseUrl:
        opts.baseUrl ||
        process.env.QWEN_BASE_URL ||
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
      model: opts.model || process.env.QWEN_MODEL || "qwen-plus",
    });
  }
}
