// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// A tiny in-memory stand-in for the bookmark table, so this test exercises the
// router's auth and ownership logic without a database.
const rows = new Map();
let nextId = 1;

vi.mock("../../services/prismaClient.js", () => ({
  default: {
    bookmark: {
      findMany: async ({ where }) =>
        [...rows.values()].filter((b) => b.userId === where.userId),
      findUnique: async ({ where }) => rows.get(where.id) ?? null,
      create: async ({ data }) => {
        const row = { id: `b-${nextId++}`, createdAt: new Date(), ...data };
        rows.set(row.id, row);
        return row;
      },
      delete: async ({ where }) => {
        const row = rows.get(where.id);
        rows.delete(where.id);
        return row;
      },
      update: async ({ where, data }) => {
        const row = { ...rows.get(where.id), ...data };
        rows.set(where.id, row);
        return row;
      },
    },
  },
}));

const SECRET = "test-secret-that-is-long-enough-for-jwt-ready";
process.env.JWT_SECRET = SECRET;

let server;
let base;
let tokenA;
let tokenB;

beforeAll(async () => {
  const express = (await import("express")).default;
  const jwt = (await import("jsonwebtoken")).default;
  const router = (await import("../bookmarks.js")).default;

  const app = express();
  app.use(express.json());
  app.use("/api/bookmarks", router);

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  tokenA = jwt.sign({ id: "u-a", email: "a@example.com" }, SECRET);
  tokenB = jwt.sign({ id: "u-b", email: "b@example.com" }, SECRET);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const as = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

describe("bookmarks router identity", () => {
  it("refuses a caller with no token", async () => {
    const res = await fetch(`${base}/api/bookmarks`);
    expect(res.status).toBe(401);
  });

  it("ignores an x-user-id header that claims to be another account", async () => {
    const res = await fetch(`${base}/api/bookmarks`, {
      headers: { "x-user-id": "u-b" },
    });
    expect(res.status).toBe(401);
  });

  it("ignores a userId query parameter", async () => {
    const res = await fetch(`${base}/api/bookmarks?userId=u-b`);
    expect(res.status).toBe(401);
  });

  it("refuses a forged token", async () => {
    const res = await fetch(`${base}/api/bookmarks`, {
      headers: { Authorization: "Bearer not-a-real-token" },
    });
    expect(res.status).toBe(401);
  });

  it("creates a bookmark for the token's owner, not the userId in the body", async () => {
    const res = await fetch(`${base}/api/bookmarks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...as(tokenA) },
      body: JSON.stringify({ userId: "u-b", queryId: "q-1", title: "Mine" }),
    });
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created.userId).toBe("u-a");
  });

  it("lists only the caller's own bookmarks", async () => {
    const mine = await (await fetch(`${base}/api/bookmarks`, { headers: as(tokenA) })).json();
    const theirs = await (await fetch(`${base}/api/bookmarks`, { headers: as(tokenB) })).json();
    expect(mine.length).toBe(1);
    expect(theirs).toEqual([]);
  });

  it("will not delete another account's bookmark", async () => {
    const id = [...rows.keys()][0];
    const res = await fetch(`${base}/api/bookmarks/${id}`, {
      method: "DELETE",
      headers: as(tokenB),
    });
    expect(res.status).toBe(403);
    expect(rows.has(id)).toBe(true);
  });

  it("will not edit another account's bookmark", async () => {
    const id = [...rows.keys()][0];
    const res = await fetch(`${base}/api/bookmarks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...as(tokenB) },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    expect(res.status).toBe(403);
    expect(rows.get(id).title).toBe("Mine");
  });

  it("lets the owner delete their own bookmark", async () => {
    const id = [...rows.keys()][0];
    const res = await fetch(`${base}/api/bookmarks/${id}`, {
      method: "DELETE",
      headers: as(tokenA),
    });
    expect(res.status).toBe(200);
    expect(rows.has(id)).toBe(false);
  });
});
