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

export function buildFallbackSummary({ prompt, error, results }) {
  const collected = countAgentResults(results);
  const reason = error
    ? `The summary model could not be reached (${error}).`
    : "No language model provider is configured on the server.";
  return (
    `### Summary for ${prompt}\n\n` +
    `${reason} ${collected} agent${collected === 1 ? "" : "s"} returned data, shown below exactly as the sources gave it.`
  );
}
