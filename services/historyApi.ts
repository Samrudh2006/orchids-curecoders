/**
 * Saved runs as the server holds them, for the History page.
 *
 * A signed-in account's runs live in the database (POST /api/save-query writes
 * them, GET /api/history lists them). The page reads this so its list is the
 * account's real history, not just what this browser happens to remember.
 */
import { getApiUrl, getAuthHeaders } from './apiConfig';
import type { BrowserHistoryEntry } from './browserHistory';

interface ServerQueryRow {
  id?: unknown;
  prompt?: unknown;
  synthesis?: unknown;
  createdAt?: unknown;
  results?: unknown;
}

function toEntry(row: ServerQueryRow): BrowserHistoryEntry | null {
  const id = typeof row.id === 'string' ? row.id : '';
  const prompt = typeof row.prompt === 'string' ? row.prompt : '';
  if (!id || !prompt.trim()) return null;
  return {
    id,
    prompt,
    summary: typeof row.synthesis === 'string' ? row.synthesis : '',
    timestamp: typeof row.createdAt === 'string' ? row.createdAt : new Date(row.createdAt as string).toISOString(),
    agentCount: Array.isArray(row.results) ? row.results.length : 0,
    queryId: id,
    degraded: false,
  };
}

let inFlight: Promise<BrowserHistoryEntry[]> | null = null;

/**
 * Empty on any failure: the page still shows this browser's own runs.
 * Callers that ask at the same time share one request.
 */
export function fetchServerHistory(): Promise<BrowserHistoryEntry[]> {
  if (!inFlight) {
    inFlight = loadServerHistory().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function loadServerHistory(): Promise<BrowserHistoryEntry[]> {
  try {
    const response = await fetch(`${getApiUrl()}/api/history`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data
      .map(toEntry)
      .filter((entry): entry is BrowserHistoryEntry => entry !== null);
  } catch {
    return [];
  }
}

export async function deleteServerHistoryRun(queryId: string): Promise<boolean> {
  try {
    const response = await fetch(`${getApiUrl()}/api/history/${encodeURIComponent(queryId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function deleteAllServerHistory(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiUrl()}/api/history`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}
