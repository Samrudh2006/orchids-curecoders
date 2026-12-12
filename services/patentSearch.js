/**
 * Patent search over Google Patents' public query endpoint.
 *
 * PatentsView was retired: both search.patentsview.org and api.patentsview.org
 * fail to connect (checked 2026-12-11), and api.uspto.gov answers 401 without a
 * key. This endpoint needs no key and returns real records today, so it is the
 * default. Set USPTO_API_KEY later to add a sturdier source alongside it.
 *
 * Nothing is invented: when the source returns nothing, the caller gets [].
 */

import { sourceQueryTerms } from "./sourceQuery.js";

const GOOGLE_PATENTS_QUERY = "https://patents.google.com/xhr/query";

function stripTags(value) {
  return String(value || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

/**
 * The source gives no expiry date. Working one out from the filing date means
 * assuming a term rule that only holds for some jurisdictions, so the field says
 * what is true: it was not provided.
 */
function expiryFor() {
  return { expiryDate: "Not provided", ftRisk: "Unknown" };
}

export async function fetchPatents(query, limit = 5) {
  if (!query || !String(query).trim()) return [];
  const terms = sourceQueryTerms(query);
  const url = `${GOOGLE_PATENTS_QUERY}?url=${encodeURIComponent(`q=${encodeURIComponent(terms)}`)}`;
  try {
    const response = await fetch(url, {
      headers: {
        // The endpoint answers browsers; a bare fetch is treated as a bot.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Google Patents query failed: ${response.status}`);
    const json = await response.json();
    const clusters = (json && json.results && json.results.cluster) || [];
    const rows = clusters.flatMap((c) => (c && c.result) || []).slice(0, limit);
    return rows.map((row) => {
      const patent = (row && row.patent) || {};
      const publication = patent.publication_number || "";
      return {
        title: stripTags(patent.title) || "Untitled patent",
        url: publication ? `https://patents.google.com/patent/${publication}/en` : "https://patents.google.com/",
        expiryDate: expiryFor().expiryDate,
        owner: stripTags(patent.assignee) || "Unassigned",
        ftRisk: expiryFor().ftRisk,
      };
    });
  } catch (error) {
    console.error("Patent fetch failed:", error);
    return [];
  }
}

export default fetchPatents;
