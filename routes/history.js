import express from "express";
import jwt from "jsonwebtoken";
import prisma from "../services/prismaClient.js";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || null;

router.get("/", async (req, res) => {
  try {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];

    let userId = null;
    if (token) {
      try {
        const user = jwt.verify(token, JWT_SECRET);
        userId = user.id;
      } catch (err) {
        // Invalid token
      }
    }

    if (!userId && !process.env.DATABASE_URL) {
      // No database on this deployment: an empty history is the honest answer.
      return res.json([]);
    }

    // Anonymous or invalid-token callers get no server history. The shared guest
    // account used to be returned here, which exposed one visitor's saved queries
    // to every other anonymous visitor. Guests keep their own history in the browser.
    if (!userId) return res.json([]);

    const workspace = await prisma.workspace.findFirst({
      where: { userId: userId },
      orderBy: { createdAt: "asc" },
    });

    if (!workspace) return res.json([]);

    const queries = await prisma.searchQuery.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
      include: { results: true },
    });

    res.json(queries);
  } catch (error) {
    console.error("Failed to fetch history:", error);
    res.status(500).json({ error: "Failed to fetch search history" });
  }
});

export default router;
