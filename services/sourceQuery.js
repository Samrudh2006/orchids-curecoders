/**
 * Turning a question into a search term for a source API.
 *
 * ClinicalTrials.gov and Google Patents search on subject terms, not on
 * sentences. Handing them the whole question returns nothing: measured on
 * 2026-12-12, "Show market size trends for GLP-1 agonists in obesity." gave 0
 * studies, while "GLP-1 agonists obesity" gave 5 from the same endpoint. Every
 * run that asked a question the way a person asks it therefore showed an empty
 * agent, which is the bug this module exists to fix.
 *
 * The rule is deliberately simple and readable: drop the words that only frame
 * a question, keep the ones that name the subject, and never return an empty
 * string when the caller gave something.
 */

const FRAMING_WORDS = new Set([
  // asking
  "show", "display", "list", "find", "get", "give", "tell", "please", "me", "my",
  "what", "which", "who", "how", "why", "when", "where", "is", "are", "was",
  "were", "be", "been", "being", "do", "does", "did", "can", "could", "would",
  "should", "will", "shall", "may", "might", "must", "i", "we", "our", "us",
  "you", "your", "it", "its", "there", "their", "this", "that", "these", "those",
  // joining
  "a", "an", "the", "of", "for", "in", "on", "at", "to", "from", "with", "and",
  "or", "but", "about", "into", "over", "under", "by", "as", "per", "than",
  "then", "so", "if", "any", "all", "some", "each", "every", "most", "more",
  // asking about a report rather than a subject
  "trend", "trends", "analysis", "analyse", "analyze", "data", "report",
  "reports", "overview", "summary", "size", "market", "share", "forecast",
  "growth", "figures", "figure", "numbers", "number", "statistics", "stats",
]);

/** Words longer than this are usually prose, not a subject term. */
const MAX_TERMS = 8;

export function sourceQueryTerms(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw) return "";

  const terms = raw
    .replace(/[?!.,;:()"“”']/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => {
      const lower = word.toLowerCase();
      if (FRAMING_WORDS.has(lower)) return false;
      // Keep anything with a digit or a hyphen: GLP-1, Phase 2b, NCT04427501.
      if (/[\d-]/.test(word)) return true;
      return lower.length > 2;
    })
    .slice(0, MAX_TERMS);

  // A question made only of framing words still has to search for something.
  return terms.length ? terms.join(" ") : raw;
}

export default sourceQueryTerms;
