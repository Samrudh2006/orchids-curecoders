import dotenv from 'dotenv';
dotenv.config();

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.DEFAULT_AI_API_KEY;
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const EMBED_DIMENSIONS = 1536;

// Real embeddings from the official Gemini API. If it is unavailable this throws,
// so the caller reports the failure. It no longer substitutes a fake vector, which
// made document search return unrelated passages without any error.
export const generateEmbedding = async (text) => {
    if (!GEMINI_KEY) {
        throw new Error("Embeddings are unavailable: no Gemini API key is configured.");
    }
    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:embedContent`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
            body: JSON.stringify({
                model: `models/${EMBED_MODEL}`,
                content: { parts: [{ text }] },
                outputDimensionality: EMBED_DIMENSIONS,
            }),
            signal: AbortSignal.timeout(20000),
        }
    );
    if (!response.ok) {
        throw new Error(`Embeddings request failed: ${response.status}`);
    }
    const data = await response.json();
    const values = data.embedding && data.embedding.values;
    if (!Array.isArray(values)) throw new Error("Embeddings response had no vector");
    return values;
};

// The fake-vector fallback that used to live here is gone on purpose: a made-up
// vector looks like a successful embedding while matching nothing, so callers now
// get the real error instead.

