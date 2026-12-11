/**
 * The runs this browser has made.
 *
 * A signed-in account also stores its runs on the server (POST /api/save-query,
 * read back from GET /api/history), but a visitor who never signs in has only
 * the browser. The History page used to read this key while nothing ever wrote
 * it, so it always showed "No search history yet" even straight after a run.
 *
 * Everything here is written from a completed run: prompt, the synthesis the
 * user actually saw, how many agents returned data. No placeholders.
 */

export interface BrowserHistoryEntry {
  id: string;
  prompt: string;
  summary: string;
  /** ISO timestamp of when the run finished. */
  timestamp: string;
  /** How many worker agents returned data for this run. */
  agentCount: number;
  /** Server id from /api/save-query, empty when the run could not be saved. */
  queryId: string;
  /** True when the summary model was unreachable and the agents' own data was shown. */
  degraded: boolean;
}

export const BROWSER_HISTORY_KEY = "searchHistoryDetailed";
const MAX_ENTRIES = 50;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Private mode or blocked storage: history simply does not persist.
    return null;
  }
}

function isEntry(value: unknown): value is BrowserHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.prompt === "string" &&
    entry.prompt.trim().length > 0 &&
    typeof entry.timestamp === "string"
  );
}

function normalise(entry: BrowserHistoryEntry): BrowserHistoryEntry {
  return {
    id: entry.id,
    prompt: entry.prompt,
    summary: typeof entry.summary === "string" ? entry.summary : "",
    timestamp: entry.timestamp,
    agentCount: Number.isFinite(entry.agentCount) ? entry.agentCount : 0,
    queryId: typeof entry.queryId === "string" ? entry.queryId : "",
    degraded: Boolean(entry.degraded),
  };
}

/** Newest first. Corrupt or hand-edited storage reads as empty rather than throwing. */
export function readBrowserHistory(): BrowserHistoryEntry[] {
  const store = storage();
  if (!store) return [];
  const raw = store.getItem(BROWSER_HISTORY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isEntry)
      .map(normalise)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch {
    return [];
  }
}

export interface NewBrowserHistoryEntry {
  prompt: string;
  summary?: string;
  agentCount?: number;
  queryId?: string;
  degraded?: boolean;
  /** Defaults to now; only tests pass this. */
  timestamp?: string;
}

/**
 * Record a finished run. Returns the stored list, newest first, so a caller can
 * drop it straight into state. A run with no prompt is not a run and is ignored.
 */
export function appendBrowserHistory(input: NewBrowserHistoryEntry): BrowserHistoryEntry[] {
  const prompt = (input.prompt || "").trim();
  const existing = readBrowserHistory();
  if (!prompt) return existing;

  const entry: BrowserHistoryEntry = {
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    prompt,
    summary: input.summary || "",
    timestamp: input.timestamp || new Date().toISOString(),
    agentCount: Number.isFinite(input.agentCount) ? Number(input.agentCount) : 0,
    queryId: input.queryId || "",
    degraded: Boolean(input.degraded),
  };

  const next = [entry, ...existing].slice(0, MAX_ENTRIES);
  const store = storage();
  if (store) {
    try {
      store.setItem(BROWSER_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Quota or blocked storage: keep the in-memory list for this session.
    }
  }
  return next;
}

export function removeBrowserHistoryEntry(id: string): BrowserHistoryEntry[] {
  const next = readBrowserHistory().filter((entry) => entry.id !== id);
  const store = storage();
  if (store) {
    try {
      store.setItem(BROWSER_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignored: the list the caller renders is still correct for this session.
    }
  }
  return next;
}

export function clearBrowserHistory(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(BROWSER_HISTORY_KEY);
  } catch {
    // Ignored.
  }
}

/**
 * One list from the account's saved runs and this browser's own.
 *
 * A run the server already holds wins over the browser's copy of the same run,
 * and anything only this browser knows about (a run whose save failed, or a
 * guest run) is kept. Newest first.
 */
export function mergeHistory(
  serverEntries: BrowserHistoryEntry[],
  browserEntries: BrowserHistoryEntry[],
): BrowserHistoryEntry[] {
  const serverIds = new Set(serverEntries.map((entry) => entry.id));
  const browserOnly = browserEntries.filter((entry) => {
    if (serverIds.has(entry.id)) return false;
    if (entry.queryId && serverIds.has(entry.queryId)) return false;
    return true;
  });
  return [...serverEntries, ...browserOnly].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}
