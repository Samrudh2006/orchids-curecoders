import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
  BROWSER_HISTORY_KEY,
  appendBrowserHistory,
  clearBrowserHistory,
  mergeHistory,
  readBrowserHistory,
  removeBrowserHistoryEntry,
} from "../browserHistory";

describe("browser history", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts empty", () => {
    expect(readBrowserHistory()).toEqual([]);
  });

  it("records a finished run with what the user actually saw", () => {
    const stored = appendBrowserHistory({
      prompt: "KRAS G12C competitive landscape",
      summary: "### Summary for KRAS G12C",
      agentCount: 3,
      queryId: "q_123",
      degraded: false,
    });

    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      prompt: "KRAS G12C competitive landscape",
      summary: "### Summary for KRAS G12C",
      agentCount: 3,
      queryId: "q_123",
      degraded: false,
    });
    expect(stored[0].id).toMatch(/^run-/);
    expect(new Date(stored[0].timestamp).getTime()).toBeGreaterThan(0);

    const reread = readBrowserHistory();
    expect(reread).toHaveLength(1);
    expect(reread[0].prompt).toBe("KRAS G12C competitive landscape");
  });

  it("keeps newest first", () => {
    appendBrowserHistory({ prompt: "first", timestamp: "2026-01-01T10:00:00.000Z" });
    appendBrowserHistory({ prompt: "second", timestamp: "2026-01-02T10:00:00.000Z" });
    const stored = readBrowserHistory();
    expect(stored.map((entry) => entry.prompt)).toEqual(["second", "first"]);
  });

  it("ignores an empty prompt instead of storing a blank row", () => {
    appendBrowserHistory({ prompt: "   " });
    expect(readBrowserHistory()).toEqual([]);
  });

  it("caps the list and drops the oldest runs", () => {
    for (let i = 0; i < 60; i += 1) {
      appendBrowserHistory({
        prompt: `run ${i}`,
        timestamp: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      });
    }
    const stored = readBrowserHistory();
    expect(stored).toHaveLength(50);
    expect(stored[0].prompt).toBe("run 59");
    expect(stored.some((entry) => entry.prompt === "run 9")).toBe(false);
  });

  it("deletes one entry and leaves the rest", () => {
    appendBrowserHistory({ prompt: "keep me" });
    appendBrowserHistory({ prompt: "delete me" });
    const target = readBrowserHistory().find((entry) => entry.prompt === "delete me")!;

    const remaining = removeBrowserHistoryEntry(target.id);

    expect(remaining.map((entry) => entry.prompt)).toEqual(["keep me"]);
    expect(readBrowserHistory().map((entry) => entry.prompt)).toEqual(["keep me"]);
  });

  it("clears everything", () => {
    appendBrowserHistory({ prompt: "gone" });
    clearBrowserHistory();
    expect(readBrowserHistory()).toEqual([]);
    expect(localStorage.getItem(BROWSER_HISTORY_KEY)).toBeNull();
  });

  it("reads corrupt storage as empty rather than throwing", () => {
    localStorage.setItem(BROWSER_HISTORY_KEY, "{not json");
    expect(readBrowserHistory()).toEqual([]);
  });

  it("skips rows that are not runs", () => {
    localStorage.setItem(
      BROWSER_HISTORY_KEY,
      JSON.stringify([
        { id: "run-1", prompt: "real run", timestamp: "2026-01-01T00:00:00.000Z" },
        { id: "run-2" },
        "not an object",
        null,
      ]),
    );
    const stored = readBrowserHistory();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ prompt: "real run", summary: "", agentCount: 0, queryId: "", degraded: false });
  });
});

describe("mergeHistory", () => {
  const run = (over: Partial<import("../browserHistory").BrowserHistoryEntry>) => ({
    id: "id",
    prompt: "prompt",
    summary: "",
    timestamp: "2026-01-01T00:00:00.000Z",
    agentCount: 0,
    queryId: "",
    degraded: false,
    ...over,
  });

  it("keeps the server copy of a run this browser also recorded", () => {
    const server = [run({ id: "q-1", prompt: "saved run", queryId: "q-1", agentCount: 4 })];
    const local = [run({ id: "run-abc", prompt: "saved run", queryId: "q-1", agentCount: 4 })];
    const merged = mergeHistory(server, local);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("q-1");
  });

  it("keeps a run the server never stored", () => {
    const server = [run({ id: "q-1", prompt: "saved run", queryId: "q-1" })];
    const local = [run({ id: "run-abc", prompt: "offline run", queryId: "" })];
    const merged = mergeHistory(server, local);
    expect(merged).toHaveLength(2);
    expect(merged.map((entry) => entry.prompt).sort()).toEqual(["offline run", "saved run"]);
  });

  it("orders the combined list newest first", () => {
    const server = [run({ id: "q-1", prompt: "older", queryId: "q-1", timestamp: "2026-01-01T00:00:00.000Z" })];
    const local = [run({ id: "run-abc", prompt: "newer", timestamp: "2026-02-01T00:00:00.000Z" })];
    const merged = mergeHistory(server, local);
    expect(merged.map((entry) => entry.prompt)).toEqual(["newer", "older"]);
  });
});
