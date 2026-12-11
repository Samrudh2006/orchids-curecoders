import express from "express";
import prisma, { withTenant } from "../services/prismaClient.js";

const router = express.Router();


// Everything this router touches is tenant data, so each query runs inside the
// caller's own context. `db(req)` wraps a model call in the transaction that
// sets app.user_id and app.user_email first, which is what the row level
// security policies read. User itself is outside RLS, so ownerEmails() can keep
// using prisma directly.
function db(req) {
  return new Proxy(
    {},
    {
      get: (_t, model) => new Proxy(
        {},
        {
          get: (_t2, method) => (...args) =>
            withTenant(req.user, (tx) => tx[model][method](...args)),
        },
      ),
    },
  );
}

// The three access levels a shared result can carry. Owner is not stored: it is
// whoever created the share, and it always has full access.
const PERMISSIONS = ["Viewer", "Commenter", "Editor"];

// sharedWith is stored as a JSON string array of emails. Older rows may hold a
// plain comma separated string, so accept both.
export function parseSharedWith(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // fall through to the comma separated form
  }
  return raw.split(/[,;]/);
}

function normaliseEmails(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || "").split(/[,;\s]+/);
  const seen = new Set();
  const emails = [];
  for (const item of list) {
    const email = String(item || "").trim().toLowerCase();
    if (!email) continue;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
      return { error: `"${email}" is not a valid email address.` };
    }
    if (seen.has(email)) continue;
    seen.add(email);
    emails.push(email);
  }
  return { emails };
}

// Owner, or the stored permission for a listed recipient. Anything else gets null.
export function accessFor(workspace, userId, userEmail) {
  if (workspace.ownerId === userId) return "Owner";
  const email = String(userEmail || "").toLowerCase();
  if (!email) return null;
  const recipients = parseSharedWith(workspace.sharedWith).map((e) =>
    String(e || "").trim().toLowerCase(),
  );
  if (!recipients.includes(email)) return null;
  return PERMISSIONS.includes(workspace.permission)
    ? workspace.permission
    : "Viewer";
}

export const canComment = (access) =>
  access === "Owner" || access === "Editor" || access === "Commenter";

async function ownerEmails() {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  return new Map(users.map((u) => [u.id, u.email]));
}

function present(workspace, access, ownerEmail) {
  const comments = workspace.comments || [];
  return {
    id: workspace.id,
    queryId: workspace.id,
    query: workspace.query,
    sharedBy: ownerEmail || "Unknown user",
    isOwner: access === "Owner",
    permission: access,
    sharedWith: parseSharedWith(workspace.sharedWith),
    timestamp: workspace.createdAt.toLocaleString(),
    comments: comments.length,
    canComment: canComment(access),
  };
}

// Results shared by you and results shared with you.
router.get("/shared", async (req, res) => {
  try {
    const userId = req.user && req.user.id;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized: Missing user ID" });
    }

    const workspaces = await db(req).sharedWorkspace.findMany({
      orderBy: { createdAt: "desc" },
      include: { comments: true },
    });
    const emails = await ownerEmails();

    const visible = [];
    for (const workspace of workspaces) {
      const access = accessFor(workspace, userId, req.user.email);
      if (!access) continue;
      visible.push(present(workspace, access, emails.get(workspace.ownerId)));
    }

    res.json(visible);
  } catch (error) {
    console.error("Error fetching shared workspaces:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Share a result with one or more registered teammates.
router.post("/share", async (req, res) => {
  try {
    const ownerId = req.user && req.user.id;
    const { query, result, permission } = req.body;
    if (!ownerId || !query) {
      return res.status(400).json({ error: "A query to share is required." });
    }

    const level = PERMISSIONS.includes(permission) ? permission : "Viewer";
    const { emails, error } = normaliseEmails(req.body.sharedWith);
    if (error) return res.status(400).json({ error });
    if (emails.includes(String(req.user.email || "").toLowerCase())) {
      return res
        .status(400)
        .json({ error: "You already own this result, so sharing it with yourself does nothing." });
    }

    const payload = {
      sharedWith: JSON.stringify(emails),
      permission: level,
      result: typeof result === "string" ? result : JSON.stringify(result || {}),
    };

    // Sharing the same result twice updates who can see it instead of piling up rows.
    const existing = await db(req).sharedWorkspace.findFirst({
      where: { ownerId, query },
    });

    const workspace = existing
      ? await db(req).sharedWorkspace.update({ where: { id: existing.id }, data: payload })
      : await db(req).sharedWorkspace.create({
          data: { ownerId, query, ...payload },
        });

    res.status(existing ? 200 : 201).json({
      id: workspace.id,
      queryId: workspace.id,
      query: workspace.query,
      sharedBy: req.user.email,
      isOwner: true,
      permission: workspace.permission,
      sharedWith: emails,
      timestamp: workspace.createdAt.toLocaleString(),
      comments: 0,
      canComment: true,
    });
  } catch (error) {
    console.error("Error creating shared workspace:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// The roster the collaboration panel lists. User is outside row level security,
// so it is read directly; addresses are masked because the panel only shows who
// is in the room. This sits ahead of "/:id" for the same reason chat does: the
// path was being read as a shared result id and answering 404.
router.get("/members", async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, email: true, role: true, createdAt: true },
    });
    res.json(users.map((u) => {
      const namePart = String(u.email || "").split("@")[0];
      const name = namePart.charAt(0).toUpperCase() + namePart.slice(1);
      return {
        id: u.id,
        name,
        email: String(u.email || "").replace(/^(.{2}).*(@.*)$/, "$1***$2"),
        avatar: namePart.slice(0, 2).toUpperCase(),
        role: u.role,
        joinedAt: u.createdAt,
      };
    }));
  } catch (error) {
    console.error("Fetch Members Error:", error);
    res.status(500).json({ error: "Failed to fetch members" });
  }
});

// Team chat. One feed for the signed-in team: any authenticated user reads the
// newest 50 messages, and a message is written by its author and owned by them.
// These routes belong here, ahead of "/:id", because a request to /chat would
// otherwise be read as a shared result id, and because the copy that used to
// serve this path sat in server.js on the bare client: with the policies applied
// the write there is refused, which is exactly what happened before this moved.
router.get("/chat", async (req, res) => {
  try {
    const messages = await db(req).teamChatMessage.findMany({
      take: 50,
      orderBy: { createdAt: "asc" },
    });
    res.json(messages);
  } catch (error) {
    console.error("Fetch Chat Error:", error);
    res.status(500).json({ error: "Failed to fetch chat" });
  }
});

router.post("/chat", async (req, res) => {
  try {
    const content = String(req.body.content || "").trim();
    if (!content) return res.status(400).json({ error: "A message is required." });
    if (content.length > 2000) {
      return res.status(400).json({ error: "Messages are limited to 2000 characters." });
    }
    const namePart = String(req.user.email || "").split("@")[0] || "Member";
    const userName = namePart.charAt(0).toUpperCase() + namePart.slice(1);

    const message = await db(req).teamChatMessage.create({
      data: {
        userId: req.user.id,
        userEmail: req.user.email,
        userName,
        content,
      },
    });
    res.status(201).json(message);
  } catch (error) {
    console.error("Send Chat Error:", error);
    res.status(500).json({ error: "Failed to send message" });
  }
});

// One shared result, for anyone it was shared with.
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const workspace = await db(req).sharedWorkspace.findUnique({ where: { id } });
    if (!workspace) return res.status(404).json({ error: "That shared result no longer exists." });

    const access = accessFor(workspace, userId, req.user.email);
    if (!access) return res.status(403).json({ error: "You do not have access to this result." });

    const emails = await ownerEmails();
    res.json({
      ...present(workspace, access, emails.get(workspace.ownerId)),
      result: workspace.result,
    });
  } catch (error) {
    console.error("Error fetching shared workspace:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Comments on a shared result. View-only recipients cannot write here.
router.post("/:id/comments", async (req, res) => {
  try {
    const { id } = req.params;
    const content = String(req.body.content || "").trim();
    const userId = req.user && req.user.id;

    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    if (!content) return res.status(400).json({ error: "A comment is required." });
    if (content.length > 2000) {
      return res.status(400).json({ error: "Comments are limited to 2000 characters." });
    }

    const workspace = await db(req).sharedWorkspace.findUnique({ where: { id } });
    if (!workspace) return res.status(404).json({ error: "That shared result no longer exists." });

    const access = accessFor(workspace, userId, req.user.email);
    if (!access) return res.status(403).json({ error: "You do not have access to this result." });
    if (!canComment(access)) {
      return res
        .status(403)
        .json({ error: "You have view-only access to this result, so you cannot comment." });
    }

    const comment = await db(req).comment.create({
      data: {
        sharedWorkspaceId: id,
        userId,
        userEmail: req.user.email,
        content,
      },
    });

    res.status(201).json(comment);
  } catch (error) {
    console.error("Error adding comment:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Comments for one shared result, for anyone it was shared with.
router.get("/:id/comments", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const workspace = await db(req).sharedWorkspace.findUnique({ where: { id } });
    if (!workspace) return res.status(404).json({ error: "That shared result no longer exists." });

    const access = accessFor(workspace, userId, req.user.email);
    if (!access) return res.status(403).json({ error: "You do not have access to this result." });

    const comments = await db(req).comment.findMany({
      where: { sharedWorkspaceId: id },
      orderBy: { createdAt: "asc" },
    });
    res.json(comments);
  } catch (error) {
    console.error("Error fetching comments:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Stop sharing a result. Only the person who shared it can do this.
router.delete("/share/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const workspace = await db(req).sharedWorkspace.findUnique({ where: { id } });
    if (!workspace) return res.status(404).json({ error: "That shared result no longer exists." });
    if (workspace.ownerId !== userId) {
      return res
        .status(403)
        .json({ error: "Only the person who shared this result can stop sharing it." });
    }

    await db(req).sharedWorkspace.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting shared workspace:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
