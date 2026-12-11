/**
 * Counting what the worker agents actually returned.
 *
 * The client sends one entry per agent that finished, wrapped under that
 * agent's own name ({ clinical_trials: {...} }), and older callers sent
 * { name, data } or { name, result }. The fallback summary used to count only
 * the data/result shape, so a run where four agents came back still told the
 * user "0 agents returned data" - the exact opposite of the honest message it
 * was trying to write.
 */
export function countAgentResults(results) {
  if (Array.isArray(results)) {
    return results.filter(hasPayload).length;
  }
  if (results && typeof results === "object") {
    return Object.values(results).filter(hasPayload).length;
  }
  return 0;
}

function hasPayload(entry) {
  if (entry === null || entry === undefined) return false;
  if (typeof entry !== "object") return typeof entry === "string" ? entry.trim().length > 0 : true;
  if (entry.data || entry.result) return true;
  return Object.keys(entry).length > 0;
}

/**
 * What a visitor reads when no summary could be written. The technical reason
 * belongs in the logs and in the response's `reason` field, not on the page: a
 * researcher cannot act on "GEMINI_API_KEY is not configured", and printing it
 * reads like a broken site.
 */
export function buildFallbackSummary({ prompt, results }) {
  const collected = countAgentResults(results);
  const answered = collected
    ? ` (${collected} agent${collected === 1 ? "" : "s"} answered)`
    : "";
  return (
    `### Summary for ${prompt}\n\n` +
    `The AI summary is not available right now, so the results below are exactly what each source returned${answered}. ` +
    `You can open any agent's panel, and you can still ask follow-up questions about these results.`
  );
}

/** The technical reason, for logs and the response body. Never rendered. */
export function degradedReason(error) {
  const message = typeof error === "string" ? error.trim() : "";
  return message || "No language model provider is configured on this server.";
}

/**
 * One model call can write the report and the spoken summary together: the
 * second call in the old flow waited for the first, which put the synthesis at
 * two model round trips and over the function limit. The model is asked to put
 * the spoken part after a marker line, and this splits them apart. No marker
 * means the model wrote only a report, and the caller decides what to do.
 */
export function splitReportAndVoice(text) {
  const value = typeof text === "string" ? text : "";
  const marker = /^[ \t]*-{2,}[ \t]*VOICE[ \t]*-{2,}[ \t]*$/i;
  const lines = value.split(/\r?\n/);

  // A marker inside a fenced code block is part of the report the model is
  // writing, not the split point: a report that quotes this very marker must
  // not lose its second half.
  let inFence = false;
  let cut = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*```/.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && marker.test(lines[i])) {
      cut = i;
      break;
    }
  }

  if (cut === -1) return { report: value.trim(), voice: "" };

  return {
    report: lines.slice(0, cut).join("\n").trim(),
    // A model that repeats the marker would otherwise leave it in the spoken
    // line, where it would be read out loud.
    voice: lines
      .slice(cut + 1)
      .filter((line) => !marker.test(line))
      .join("\n")
      .trim(),
  };
}
