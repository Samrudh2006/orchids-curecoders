// Proves tenant isolation in both directions against a running server and a
// real Postgres. Not a unit test: it registers two accounts, writes a run, and
// then tries to read and delete it as the other account.
//
// Usage (server already running against the same database):
//   BASE_URL=http://127.0.0.1:3001 DATABASE_URL=postgresql://... node scripts/rls-two-direction.mjs
//
// Exits non-zero on the first failed assertion.
import { readFileSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3001";
const stamp = Date.now();
let failures = 0;

const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  " + detail : ""}`);
  if (!ok) failures += 1;
};

// A run leaves real rows behind: two named accounts, two anonymous sessions, their
// workspaces, runs, agent results, an uploaded document and a chat message. The
// stamp identifies all of it. This mode removes exactly those rows and nothing
// else, which matters most on a database that is not a scratch one.
const cleanupIndex = process.argv.indexOf("--cleanup");
if (cleanupIndex !== -1) {
  const stampArg = process.argv[cleanupIndex + 1];
  const manifestPath = process.env.RLS_MANIFEST || `/tmp/rls-run-${stampArg}.json`;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    console.error(`No manifest at ${manifestPath}. Cleanup only removes what a recorded run created; it will not guess.`);
    process.exit(1);
  }
  const { withTenant } = await import("../services/prismaClient.js");
  const raw = new PrismaClient();
  const totals = { workspaces: 0, queries: 0, results: 0, files: 0, chunks: 0, bookmarks: 0, chat: 0, users: 0 };
  for (const user of manifest.users || []) {
    const removed = await withTenant({ id: user.id }, async (tx) => ({
      chat: (await tx.teamChatMessage.deleteMany({ where: { userId: user.id } })).count,
      chunks: (await tx.documentChunk.deleteMany({})).count,
      files: (await tx.uploadedFile.deleteMany({})).count,
      results: (await tx.agentResult.deleteMany({})).count,
      queries: (await tx.searchQuery.deleteMany({})).count,
      bookmarks: (await tx.bookmark.deleteMany({})).count,
      workspaces: (await tx.workspace.deleteMany({})).count,
    }));
    for (const k of Object.keys(removed)) totals[k] += removed[k];
    console.log(`  ${user.email || user.id}: ${JSON.stringify(removed)}`);
  }
  const ids = (manifest.users || []).map((u) => u.id);
  if (ids.length) {
    const gone = await raw.user.deleteMany({ where: { id: { in: ids } } });
    totals.users = gone.count;
  }
  await raw.$disconnect();
  console.log(`\ncleaned stamp ${manifest.stamp}:`, JSON.stringify(totals));
  process.exit(0);
}

const post = async (path, body, headers = {}) => {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const get = async (path, headers = {}) => {
  const res = await fetch(BASE + path, { headers });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
};

const register = async (who) => {
  const { status, json } = await post("/api/auth/register", {
    email: `rls-${who}-${stamp}@example.invalid`,
    password: "two-direction-test-1",
  });
  if (status !== 201 || !json || !json.token) {
    console.error(`could not register ${who}: ${status} ${JSON.stringify(json)}`);
    process.exit(1);
  }
  return { token: json.token, auth: { Authorization: `Bearer ${json.token}` } };
};

const ann = await register("ann");
const ben = await register("ben");

// Everything this run creates is recorded so --cleanup <stamp> can remove
// exactly it later.
const manifestPath = process.env.RLS_MANIFEST || `/tmp/rls-run-${stamp}.json`;
const manifest = { stamp, users: [], createdAt: new Date().toISOString() };
const recordUser = (user) => {
  if (!user || !user.id) return;
  if (!manifest.users.some((u) => u.id === user.id)) manifest.users.push({ id: user.id, email: user.email || "" });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
};
const idFromToken = (token) => {
  try { return JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).id; } catch { return null; }
};
recordUser({ id: idFromToken(ann.token), email: `rls-ann-${stamp}@example.invalid` });
recordUser({ id: idFromToken(ben.token), email: `rls-ben-${stamp}@example.invalid` });

// 1. ann writes a run and can read it back
const saved = await post("/api/save-query", {
  prompt: `two-direction probe ${stamp}`,
  synthesis: "s",
  agents: ["market_data"],
  results: [{ agentName: "market_data", result: { ok: true }, status: "DONE" }],
}, ann.auth);
check("ann saves a run", saved.status === 200 && Boolean(saved.json?.queryId), `status ${saved.status}`);
const queryId = saved.json?.queryId;

const annHistory = await get("/api/history", ann.auth);
check("ann sees her own run", Array.isArray(annHistory.json) && annHistory.json.length === 1,
  `count ${Array.isArray(annHistory.json) ? annHistory.json.length : "?"}`);

// 2. ben sees nothing
const benHistory = await get("/api/history", ben.auth);
check("ben sees none of ann's runs", Array.isArray(benHistory.json) && benHistory.json.length === 0,
  `count ${Array.isArray(benHistory.json) ? benHistory.json.length : "?"}`);

// 3. ben cannot delete ann's run, and ann still has it
const del = await fetch(`${BASE}/api/history/${queryId}`, { method: "DELETE", headers: ben.auth });
check("ben cannot delete ann's run", del.status === 404, `status ${del.status}`);
const annAgain = await get("/api/history", ann.auth);
check("ann still has her run", Array.isArray(annAgain.json) && annAgain.json.length === 1);

// 4. no tenant context at all: zero rows, and no error
const prisma = new PrismaClient();
try {
  const rows = await prisma.searchQuery.findMany({ select: { id: true } });
  check("no context returns zero rows without erroring", rows.length === 0, `rows ${rows.length}`);
  const spaces = await prisma.workspace.findMany({ select: { id: true } });
  check("no context sees no workspaces", spaces.length === 0, `rows ${spaces.length}`);
} catch (e) {
  check("no context returns zero rows without erroring", false, String(e.message).slice(0, 90));
} finally {
  await prisma.$disconnect();
}

// 5. anonymous sessions are separate, and the report is only open to its own
const anonA = await post("/api/save-query", { prompt: `anon A ${stamp}`, synthesis: "s", agents: [] });
const anonB = await post("/api/save-query", { prompt: `anon B ${stamp}`, synthesis: "s", agents: [] });
check("anonymous saves get their own session tokens",
  Boolean(anonA.json?.guestToken) && Boolean(anonB.json?.guestToken) && anonA.json.guestToken !== anonB.json.guestToken);
// A caller with no context at all gets "not found": the row exists but is
// invisible to them, and saying so would confirm it exists.
const noToken = await fetch(`${BASE}/api/reports/excel?queryId=${anonA.json?.queryId}`);
check("anonymous report is closed without a token", noToken.status === 403 || noToken.status === 404, `status ${noToken.status}`);
const wrongToken = await fetch(`${BASE}/api/reports/excel?queryId=${anonA.json?.queryId}`, {
  headers: { "X-Guest-Token": anonB.json?.guestToken || "" },
});
check("another session's token does not open it", wrongToken.status === 403 || wrongToken.status === 404, `status ${wrongToken.status}`);
const ownToken = await fetch(`${BASE}/api/reports/excel?queryId=${anonA.json?.queryId}`, {
  headers: { "X-Guest-Token": anonA.json?.guestToken || "" },
});
check("its own token opens it", ownToken.status === 200, `status ${ownToken.status}`);

// 6. the pipeline that carries the product: a run with no sign-in, stored under
// its own session, readable only by that session, and its documents isolated the
// same way. This is the flow the site exists for, so the check has to cover it.
const genA = await post("/api/generate", { contents: `pipeline probe ${stamp}` });
check("an anonymous run is stored under its own session",
  genA.status === 200 && Boolean(genA.json?.queryId) && Boolean(genA.json?.guestToken),
  `status ${genA.status}, queryId ${genA.json?.queryId ? "yes" : "no"}, token ${genA.json?.guestToken ? "yes" : "no"}`);
const genAQuery = genA.json?.queryId;
const genAToken = genA.json?.guestToken || "";

// /api/history answers an anonymous caller with an empty list on purpose: the
// browser keeps its own history, and the shared guest account that used to be
// returned there exposed one visitor's runs to the next. So the run's ownership
// is proved where it lives, in each session's own context.
const guestId = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).guest;
const { withTenant } = await import("../services/prismaClient.js");
const ownerA = { id: guestId(genAToken) };
recordUser({ id: ownerA.id, email: `guest session (pipeline probe ${stamp})` });
const raw = new PrismaClient();

const genB = await post("/api/generate", { contents: `pipeline probe B ${stamp}` });
const genBToken = genB.json?.guestToken || "";
check("a second anonymous run gets a different session", Boolean(genBToken) && genBToken !== genAToken);
const ownerB2 = { id: guestId(genBToken) };
recordUser({ id: ownerB2.id, email: `guest session (pipeline probe B ${stamp})` });

const ownedByA = await withTenant(ownerA, (tx) => tx.searchQuery.count());
const ownedByB = await withTenant(ownerB2, (tx) => tx.searchQuery.count());
const bSeesA = await withTenant(ownerB2, (tx) => tx.searchQuery.findUnique({ where: { id: genAQuery } }));
check("the run belongs to the session that created it", ownedByA === 1, `rows ${ownedByA}`);
check("a second session owns only its own run, not the first", ownedByB === 1 && bSeesA === null,
  `its rows ${ownedByB}, first run visible ${bSeesA ? "yes" : "no"}`);
const ownedByNobody = await raw.searchQuery.count();
check("no context sees neither run", ownedByNobody === 0, `rows ${ownedByNobody}`);

const genAReport = await fetch(`${BASE}/api/reports/excel?queryId=${genAQuery}`, { headers: { "X-Guest-Token": genAToken } });
check("the run's own session can open its report", genAReport.status === 200, `status ${genAReport.status}`);
const genBReport = await fetch(`${BASE}/api/reports/excel?queryId=${genAQuery}`, { headers: { "X-Guest-Token": genBToken } });
check("another session cannot open it", genBReport.status === 403 || genBReport.status === 404, `status ${genBReport.status}`);

// Documents belong to the workspace that holds them, so the chunks a run can
// read are the ones its own owner uploaded.
try {
  await withTenant(ownerA, async (tx) => {
    const ws = await tx.workspace.findFirst({ where: { userId: ownerA.id }, orderBy: { createdAt: "asc" } });
    const file = await tx.uploadedFile.create({
      data: { filename: `probe-${stamp}.txt`, filepath: "/tmp/probe.txt", sizeBytes: 12, filetype: "text/plain", workspaceId: ws.id },
    });
    await tx.documentChunk.create({
      data: { fileId: file.id, chunkText: `chunk ${stamp}`, embedding: "[]" },
    });
  });
  const seenByOwner = await withTenant(ownerA, (tx) => tx.documentChunk.count());
  const seenByOther = await withTenant(ownerB2, (tx) => tx.documentChunk.count());
  const seenByNobodyChunks = await raw.documentChunk.count();
  check("the owner's document chunks are readable in their own context", seenByOwner === 1, `chunks ${seenByOwner}`);
  check("another session sees no document chunks", seenByOther === 0, `chunks ${seenByOther}`);
  check("no context sees no document chunks", seenByNobodyChunks === 0, `chunks ${seenByNobodyChunks}`);
} catch (e) {
  check("the owner's document chunks are readable in their own context", false, String(e.message).slice(0, 110));
}
await raw.$disconnect();

// 7. the collaboration panel's own endpoints, which the policies could break the
// same way: the roster and the team chat both have to answer a signed-in user.
const members = await get("/api/collaboration/members", ann.auth);
check("the team roster answers a signed-in user",
  members.status === 200 && Array.isArray(members.json) && members.json.length >= 1,
  `status ${members.status}, ${Array.isArray(members.json) ? members.json.length : "?"} members`);
const chatPost = await post("/api/collaboration/chat", { content: `chat probe ${stamp}` }, ann.auth);
check("a signed-in user can post to the team chat", chatPost.status === 201, `status ${chatPost.status}`);
const chatRead = await get("/api/collaboration/chat", ann.auth);
check("and read it back",
  chatRead.status === 200 && Array.isArray(chatRead.json) && chatRead.json.some((m) => m.content === `chat probe ${stamp}`),
  `status ${chatRead.status}`);

console.log(`\nrows this run created are recorded in ${manifestPath}; remove them with --cleanup ${stamp}`);
console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
