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

/**
 * Two different empty results, told apart.
 *
 * A source that answered "nothing matched" and a source that refused us both
 * used to come back as [], so the panel read "no patents" either way. On
 * 2026-12-12 the live host answered [] for "semaglutide" while the same
 * request answered 29,276 results from a sandbox, and nothing in the response
 * said which of the two had happened. Callers now get ok and reason, and the
 * UI can say what is true.
 */
export async function fetchPatents(query, limit = 5) {
  if (!query || !String(query).trim()) return { patents: [], ok: true, reason: null };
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
    const body = await response.text();
    if (!response.ok) {
      return { patents: [], ok: false, reason: `http ${response.status}` };
    }
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      // A 200 that is not JSON is a block or consent page, not a result list.
      return {
        patents: [],
        ok: false,
        reason: `not json: ${body.replace(/\s+/g, " ").trim().slice(0, 120)}`,
      };
    }
    const clusters = (json && json.results && json.results.cluster) || [];
    const rows = clusters.flatMap((c) => (c && c.result) || []).slice(0, limit);
    const patents = rows.map((row) => {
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
    return { patents, ok: true, reason: null };
  } catch (error) {
    console.error("Patent fetch failed:", error);
    return { patents: [], ok: false, reason: `request failed: ${String((error && error.message) || error).slice(0, 120)}` };
  }
}

/**
 * The same request the search makes, reported rather than swallowed.
 *
 * fetchPatents answers [] on any failure, which is right for a run and useless
 * for finding out why a deployment returns nothing: on 2026-12-12 the live host
 * answered [] for "semaglutide" while the identical request answered 29,276
 * results from a sandbox. This probe exists so the deployment can be asked what
 * it actually receives: the upstream status and the first line of the body.
 */
export async function probePatentSource(term = "semaglutide") {
  const started = Date.now();
  const url = `${GOOGLE_PATENTS_QUERY}?url=${encodeURIComponent(`q=${encodeURIComponent(term)}`)}`;
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.text();
    let total = null;
    try {
      total = JSON.parse(body)?.results?.total_num_results ?? null;
    } catch {
      total = null;
    }
    return {
      ok: response.ok && total !== null,
      status: response.status,
      total,
      latencyMs: Date.now() - started,
      firstLine: body.split("\n")[0].slice(0, 200),
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      error: String((error && error.message) || error).slice(0, 200),
      latencyMs: Date.now() - started,
    };
  }
}

export default fetchPatents;
