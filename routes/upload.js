import express from "express";
import multer from "multer";
import prisma, { withTenant } from "../services/prismaClient.js";
import fs from "fs";
import path from "path";
import jwt from "jsonwebtoken";
import { parseDocument } from "../services/parserService.js";
import { chunkText } from "../services/chunkService.js";
import { generateEmbedding } from "../services/embeddingService.js";
import { fileURLToPath } from "url";
import os from "os";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

const uploadDir = os.tmpdir();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname),
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
});

// The token is checked before multer runs. Multer writes the upload to disk
// first, so without this an anonymous caller could fill the server's temp
// directory with 50 MB files and never be turned away.
function requireToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    return res.status(503).json({
      error: "Sign-in is not configured on this deployment: JWT_SECRET is missing.",
      code: "JWT_NOT_CONFIGURED",
    });
  }
  try {
    req.uploadUser = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(403).json({ error: "Invalid or expired token" });
  }
}

router.post("/", requireToken, upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];
    if (!token) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      return res.status(503).json({
        error: "Sign-in is not configured on this deployment: JWT_SECRET is missing.",
        code: "JWT_NOT_CONFIGURED",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }

    const userId = decoded.id; // From server.js token sign
    // Tenant rows: the workspace, the file and its chunks all run with the
    // uploading user's context.
    let workspace = await withTenant({ id: userId }, (tx) => tx.workspace.findFirst({ where: { userId } }));

    if (!workspace) {
      return res
        .status(400)
        .json({ error: "No workspace found to attach file" });
    }

    const {
      path: filePath,
      originalname: filename,
      size: sizeBytes,
      mimetype: filetype,
    } = req.file;

    // 1. Create UploadedFile record
    const uploadedFile = await withTenant({ id: userId }, (tx) => tx.uploadedFile.create({
      data: {
        filename,
        filepath: filePath,
        sizeBytes,
        filetype,
        workspaceId: workspace.id,
      },
    }));

    // 2. Parse text
    const extractedText = await parseDocument(filePath, filetype, filename);

    // 3. Chunk text (500 tokens, 75 overlap)
    const chunks = chunkText(extractedText, 500, 75);

    // 4. Generate Embeddings & Save
    for (const chunk of chunks) {
      const embeddingVector = await generateEmbedding(chunk);

      await withTenant({ id: userId }, (tx) => tx.documentChunk.create({
        data: {
          fileId: uploadedFile.id,
          chunkText: chunk,
          embedding: JSON.stringify(embeddingVector),
        },
      }));
    }

    res.status(201).json({
      message: "File processed successfully",
      fileId: uploadedFile.id,
      chunksProcessed: chunks.length,
    });
  } catch (error) {
    console.error("Upload/Parsing Error:", error);
    res
      .status(500)
      .json({ error: "Failed to process document: " + error.message });
  }
});

export default router;
