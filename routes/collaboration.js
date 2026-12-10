import express from "express";
import prisma from "../services/prismaClient.js";

const router = express.Router();

// Get all shared workspaces for a user
// The token-authenticated, queryId-based handlers in server.js own GET /shared and POST /share (the UI uses them).
router.get("/shared", (req, res, next) => next("router"));
router.get("/shared-workspaces", async (req, res) => {
  try {
    const userId = req.user && req.user.id;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized: Missing user ID" });
    }

    const shared = await prisma.sharedWorkspace.findMany({
      where: { ownerId: userId }, // Note: In a real app we'd also search where sharedWith contains user email
      orderBy: { createdAt: "desc" },
      include: { comments: true },
    });

    res.json(shared);
  } catch (error) {
    console.error("Error fetching shared workspaces:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Share a workspace/query
router.post("/share", (req, res, next) => next("router"));
router.post("/share-workspace", async (req, res) => {
  try {
    const { sharedWith, permission, query, result } = req.body;
    const ownerId = req.user && req.user.id;

    if (!ownerId || !query) {
      return res.status(400).json({ error: "ownerId and query are required" });
    }

    const sharedWorkspace = await prisma.sharedWorkspace.create({
      data: {
        ownerId,
        sharedWith:
          typeof sharedWith === "string"
            ? sharedWith
            : JSON.stringify(sharedWith || []),
        permission: permission || "Viewer",
        query,
        result:
          typeof result === "string" ? result : JSON.stringify(result || {}),
      },
    });

    res.status(201).json(sharedWorkspace);
  } catch (error) {
    console.error("Error creating shared workspace:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Add a comment to a shared workspace
router.post("/:id/comments", async (req, res) => {
  try {
    const { id } = req.params;
    const { userEmail, content } = req.body;
    const userId = req.user && req.user.id;

    if (!userId || !content) {
      return res.status(400).json({ error: "userId and content are required" });
    }

    const comment = await prisma.comment.create({
      data: {
        sharedWorkspaceId: id,
        userId,
        userEmail: userEmail || "unknown@example.com",
        content,
      },
    });

    res.status(201).json(comment);
  } catch (error) {
    console.error("Error adding comment:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Delete a shared workspace
router.delete("/share/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.sharedWorkspace.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting shared workspace:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
