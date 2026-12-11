// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// In-memory stand-ins for the two tables the router touches, so the delete
// routes are exercised without a database.
let workspaces = [];
let queries = [];

// withTenant hands the router a transaction client. These stand-ins do not need
// a real one: the same in-memory tables are passed straight through.
vi.mock("../../services/prismaClient.js", () => ({
  withTenant: async (_user, fn) => fn(globalThis.__fakeTx),
  default: {
    workspace: {
      findFirst: async ({ where }) =>
        workspaces
          .filter((workspace) => workspace.userId === where.userId)
          .sort((a, b) => a.createdAt - b.createdAt)[0] ?? null,
    },
    searchQuery: {
      findMany: async ({ where }) => queries.filter((query) => query.workspaceId === where.workspaceId),
      findFirst: async ({ where }) =>
        queries.find(
          (query) =>
            query.id === where.id &&
            (where.workspaceId === undefined || query.workspaceId === where.workspaceId),
        ) ?? null,
      delete: async ({ where }) => {
        const index = queries.findIndex((query) => query.id === where.id);
        const [removed] = queries.splice(index, 1);
        return removed;
      },
      deleteMany: async ({ where }) => {
        const before = queries.length;
        queries = queries.filter((query) => query.workspaceId !== where.workspaceId);
        return { count: before - queries.length };
      },
    },
  },
}));

import prismaMock from "../../services/prismaClient.js";
globalThis.__fakeTx = prismaMock;

const SECRET = "test-secret-that-is-long-enough-for-jwt-ready";
process.env.JWT_SECRET = SECRET;

let server;
let base;
let token;
let otherToken;

const json = (response) => response.json();

beforeAll(async () => {
  const express = (await import("express")).default;
  const jwt = (await import("jsonwebtoken")).default;
  const router = (await import("../history.js")).default;

  const app = express();
  app.use(express.json());
  app.use("/api/history", router);

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

  token = jwt.sign({ id: "user-1" }, SECRET);
  otherToken = jwt.sign({ id: "user-2" }, SECRET);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  workspaces = [
    { id: "ws-1", userId: "user-1", createdAt: new Date("2026-01-01T00:00:00Z") },
    { id: "ws-2", userId: "user-2", createdAt: new Date("2026-01-01T00:00:00Z") },
  ];
  queries = [
    { id: "q-1", workspaceId: "ws-1", prompt: "first run", synthesis: "s", createdAt: new Date("2026-02-01T00:00:00Z"), results: [] },
    { id: "q-2", workspaceId: "ws-1", prompt: "second run", synthesis: "s", createdAt: new Date("2026-02-02T00:00:00Z"), results: [] },
    { id: "q-3", workspaceId: "ws-2", prompt: "someone else's run", synthesis: "s", createdAt: new Date("2026-02-03T00:00:00Z"), results: [] },
  ];
});

describe("DELETE /api/history/:id", () => {
  it("refuses a caller with no token", async () => {
    const response = await fetch(`${base}/api/history/q-1`, { method: "DELETE" });
    expect(response.status).toBe(401);
    expect(queries.map((query) => query.id)).toContain("q-1");
  });

  it("refuses an invalid token", async () => {
    const response = await fetch(`${base}/api/history/q-1`, {
      method: "DELETE",
      headers: { Authorization: "Bearer not-a-real-token" },
    });
    expect(response.status).toBe(401);
    expect(queries.map((query) => query.id)).toContain("q-1");
  });

  it("deletes the caller's own run", async () => {
    const response = await fetch(`${base}/api/history/q-1`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ deleted: "q-1" });
    expect(queries.map((query) => query.id)).toEqual(["q-2", "q-3"]);
  });

  it("cannot delete another account's run", async () => {
    const response = await fetch(`${base}/api/history/q-3`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(404);
    expect(queries.map((query) => query.id)).toContain("q-3");
  });

  it("reports a run that does not exist as not found", async () => {
    const response = await fetch(`${base}/api/history/q-missing`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(404);
  });
});

describe("DELETE /api/history", () => {
  it("refuses a caller with no token", async () => {
    const response = await fetch(`${base}/api/history`, { method: "DELETE" });
    expect(response.status).toBe(401);
    expect(queries).toHaveLength(3);
  });

  it("clears the caller's runs and leaves other accounts alone", async () => {
    const response = await fetch(`${base}/api/history`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ deleted: 2 });
    expect(queries.map((query) => query.id)).toEqual(["q-3"]);
  });
});

describe("GET /api/history", () => {
  it("gives an anonymous caller no server history", async () => {
    const response = await fetch(`${base}/api/history`);
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual([]);
  });

  it("lists only the caller's own runs", async () => {
    const response = await fetch(`${base}/api/history`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const rows = await json(response);
    expect(rows.map((row) => row.id)).toEqual(["q-1", "q-2"]);
  });
});
