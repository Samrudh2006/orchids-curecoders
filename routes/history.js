import express from "express";
import jwt from "jsonwebtoken";
import prisma, { withTenant } from "../services/prismaClient.js";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || null;

/** The signed-in account behind the bearer token, or null. */
function callerId(req) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return null;
  try {
    const user = jwt.verify(token, JWT_SECRET);
    return user.id || null;
  } catch {
    // Invalid or expired token.
    return null;
  }
}

/**
 * The workspace POST /api/save-query writes into. Both routes use the same one,
 * so a run saved by the app is the run this router lists and deletes.
 */
async function callerWorkspace(userId) {
  // Tenant rows: the workspace lookup has to run with the caller's context or
  // row level security hides it.
  return withTenant({ id: userId }, (tx) =>
    tx.workspace.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } }),
  );
}

router.get("/", async (req, res) => {
  try {
    const userId = callerId(req);

    if (!userId && !process.env.DATABASE_URL) {
      // No database on this deployment: an empty history is the honest answer.
      return res.json([]);
    }

    // Anonymous or invalid-token callers get no server history. The shared guest
    // account used to be returned here, which exposed one visitor's saved queries
    // to every other anonymous visitor. Guests keep their own history in the browser.
    if (!userId) return res.json([]);

    const workspace = await callerWorkspace(userId);

    if (!workspace) return res.json([]);

    const queries = await withTenant({ id: userId }, (tx) => tx.searchQuery.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
      include: { results: true },
    }));

    res.json(queries);
  } catch (error) {
    console.error("Failed to fetch history:", error);
    res.status(500).json({ error: "Failed to fetch search history" });
  }
});

// Delete every saved run in the caller's own history. The History page offers
// "Clear All", and until now it only cleared the browser, so the list came back
// on the next load for anyone signed in.
router.delete("/", async (req, res) => {
  try {
    const userId = callerId(req);
    if (!userId) {
      return res.status(401).json({ error: "Sign in to clear your saved history." });
    }

    const workspace = await callerWorkspace(userId);
    if (!workspace) return res.json({ deleted: 0 });

    const result = await withTenant({ id: userId }, (tx) => tx.searchQuery.deleteMany({
      where: { workspaceId: workspace.id },
    }));

    res.json({ deleted: result.count });
  } catch (error) {
    console.error("Failed to clear history:", error);
    res.status(500).json({ error: "Failed to clear search history" });
  }
});

// Delete one saved run. Agent results and bookmarks on it cascade with it.
router.delete("/:id", async (req, res) => {
  try {
    const userId = callerId(req);
    if (!userId) {
      return res.status(401).json({ error: "Sign in to delete a saved run." });
    }

    const workspace = await callerWorkspace(userId);
    if (!workspace) {
      return res.status(404).json({ error: "That run is not in this account's history." });
    }

    const query = await withTenant({ id: userId }, async (tx) => {
      const found = await tx.searchQuery.findFirst({
        where: { id: req.params.id, workspaceId: workspace.id },
      });
      if (!found) return null;
      await tx.searchQuery.delete({ where: { id: found.id } });
      return found;
    });
    if (!query) {
      return res.status(404).json({ error: "That run is not in this account's history." });
    }

    res.json({ deleted: query.id });
  } catch (error) {
    console.error("Failed to delete a saved run:", error);
    res.status(500).json({ error: "Failed to delete the run" });
  }
});

export default router;
