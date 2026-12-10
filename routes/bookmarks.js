import express from "express";
import jwt from "jsonwebtoken";
import prisma from "../services/prismaClient.js";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || null;
const JWT_READY = Boolean(JWT_SECRET && JWT_SECRET.length >= 32);

/**
 * Identity comes from the signed token and nothing else.
 *
 * This router used to take a user id from an `x-user-id` header or a `userId`
 * query parameter, and its DELETE and PATCH took any bookmark id and acted on
 * it without checking who was asking. That is an account takeover of someone
 * else's saved work by anyone who knows an id. The mounted bookmark routes in
 * server.js already require a token, so this router now matches them: no token,
 * no answer.
 */
function authenticate(req, res, next) {
  if (!JWT_READY) {
    return res
      .status(503)
      .json({ error: "Accounts are not configured on this deployment." });
  }
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: "Sign in to manage bookmarks." });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = { id: decoded.id, email: decoded.email };
    return next();
  } catch {
    return res
      .status(401)
      .json({ error: "Your session is no longer valid. Sign in again." });
  }
}

router.use(authenticate);

// Get all bookmarks for the signed-in user
router.get("/", async (req, res) => {
  try {
    const bookmarks = await prisma.bookmark.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
    });

    res.json(bookmarks);
  } catch (error) {
    console.error("Error fetching bookmarks:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Create a bookmark for the signed-in user
router.post("/", async (req, res) => {
  try {
    const { queryId, title, summary, agentResults, tags } = req.body || {};

    if (!queryId || typeof queryId !== "string") {
      return res.status(400).json({ error: "queryId is required" });
    }

    const bookmark = await prisma.bookmark.create({
      data: {
        userId: req.user.id,
        queryId,
        title: typeof title === "string" && title.trim() ? title.trim() : "Untitled Research",
        summary: typeof summary === "string" ? summary : "",
        agentResults:
          typeof agentResults === "string"
            ? agentResults
            : JSON.stringify(agentResults || {}),
        tags: typeof tags === "string" ? tags : JSON.stringify(tags || []),
      },
    });

    res.status(201).json(bookmark);
  } catch (error) {
    console.error("Error creating bookmark:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Delete one of the signed-in user's own bookmarks
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const bookmark = await prisma.bookmark.findUnique({ where: { id } });
    if (!bookmark) return res.status(404).json({ error: "Bookmark not found" });

    if (bookmark.userId !== req.user.id) {
      return res.status(403).json({ error: "This bookmark belongs to another account." });
    }

    await prisma.bookmark.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting bookmark:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Update one of the signed-in user's own bookmarks
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { title, tags } = req.body || {};

    const bookmark = await prisma.bookmark.findUnique({ where: { id } });
    if (!bookmark) return res.status(404).json({ error: "Bookmark not found" });

    if (bookmark.userId !== req.user.id) {
      return res.status(403).json({ error: "This bookmark belongs to another account." });
    }

    const updateData = {};
    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ error: "title must be a non-empty string" });
      }
      updateData.title = title.trim();
    }
    if (tags !== undefined) {
      if (!Array.isArray(tags) && typeof tags !== "string") {
        return res.status(400).json({ error: "tags must be an array" });
      }
      updateData.tags = typeof tags === "string" ? tags : JSON.stringify(tags);
    }
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ error: "Nothing to update" });
    }

    const updated = await prisma.bookmark.update({
      where: { id },
      data: updateData,
    });

    res.json(updated);
  } catch (error) {
    console.error("Error updating bookmark:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
