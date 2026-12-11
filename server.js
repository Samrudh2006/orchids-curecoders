import express from "express";
import cors from "cors";
import "dotenv/config";
import { GoogleGenAI, Type } from "@google/genai";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { OAuth2Client } from "google-auth-library";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pptxgen = require("pptxgenjs");
const ExcelJS = require("exceljs");

import collaborationRouter, { accessFor, canComment } from "./routes/collaboration.js";
import uploadRouter from "./routes/upload.js";
import historyRouter from "./routes/history.js";
import createChatRouter from "./routes/chat.js";
import createVoiceRouter from "./routes/voice.js";
import { textToSpeech } from "./services/sarvamTts.js";

import { searchSimilarChunks } from "./services/vectorSearch.js";
import { generateEmbedding } from "./services/embeddingService.js";
import prisma from "./services/prismaClient.js";
import { canDownloadReport, isGuestOwner } from "./services/exportAccess.js";
import { buildFallbackSummary } from "./services/synthesisFallback.js";
import { normaliseEmail, emailProblem, passwordProblem } from "./services/authInput.js";

// Shared Multi-LLM provider service (Phase 3).
import AIService from "./services/ai/aiService.js";
import { AIUnavailableError } from "./services/ai/errors.js";

const app = express();

// ---------------------------------------------------------------------------
// Security headers (no external dependency, applied on every response)
// ---------------------------------------------------------------------------
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// ---------------------------------------------------------------------------
// CORS: same-origin plus this project's own domains and localhost only.
// Anything else is refused instead of silently allowed.
// ---------------------------------------------------------------------------
const SAME_ORIGIN_PATTERNS = [
  /^https:\/\/orchids-curecoders[a-z0-9-]*\.vercel\.app$/i,
  /^https:\/\/curecoders[a-z0-9-]*\.vercel\.app$/i,
  /^http:\/\/localhost:(\d+)$/i,
  /^http:\/\/127\.0\.0\.1:(\d+)$/i,
];
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true); // same-origin / server-to-server
      if (EXTRA_ORIGINS.includes(origin)) return callback(null, true);
      if (SAME_ORIGIN_PATTERNS.some((re) => re.test(origin))) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }),
);

app.use(express.json({ limit: "2mb" }));

// ---------------------------------------------------------------------------
// Rate limiting: a small in-process sliding window per IP. No dependency and
// no external store; each serverless instance keeps its own counters, which
// is enough to stop a single client hammering auth or the paid AI providers.
// ---------------------------------------------------------------------------
const RATE_BUCKETS = new Map();
// ==========================================
// Open-source monitoring surface
// ==========================================
// Prometheus scrapes /api/metrics; Uptime Kuma polls /api/health. Both are
// dependency-free and count only what this process actually sees.
const metrics = {
  startedAt: Date.now(),
  requests: new Map(), // "METHOD path status" -> count
  totalRequests: 0,
  totalErrors: 0,
};

function metricKey(req, status) {
  // Collapse ids so the label set stays small: /api/collaboration/<uuid>/comments
  const path = (req.originalUrl || req.url || "").split("?")[0].replace(
    /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    "/:id",
  );
  return `${req.method} ${path} ${status}`;
}

app.use((req, res, next) => {
  metrics.totalRequests += 1;
  res.on("finish", () => {
    const key = metricKey(req, res.statusCode);
    metrics.requests.set(key, (metrics.requests.get(key) || 0) + 1);
    if (res.statusCode >= 500) metrics.totalErrors += 1;
  });
  next();
});

// Operational detail (database state, which providers hold keys, uptime) is
// only served to a caller that presents OPS_TOKEN. The public health check
// answers one question: is this instance up.
const OPS_TOKEN = String(process.env.OPS_TOKEN || process.env.METRICS_TOKEN || "");

function opsAuthorized(req) {
  if (!OPS_TOKEN) return false;
  const header = String(req.headers.authorization || "");
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const direct = String(req.headers["x-ops-token"] || "");
  return bearer === OPS_TOKEN || direct === OPS_TOKEN;
}

app.get("/api/health", async (req, res) => {
  let db = "unknown";
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
  } catch {
    db = "down";
  }
  const ok = db === "up";
  if (!opsAuthorized(req)) {
    return res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "degraded" });
  }
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    uptimeSeconds: Math.round((Date.now() - metrics.startedAt) / 1000),
    database: db,
    aiProviders: ai ? ai.status() : [],
  });
});

app.get("/api/metrics", async (req, res) => {
  const lines = [];
  const mem = process.memoryUsage();
  lines.push("# HELP curecoders_uptime_seconds Seconds since this process started");
  lines.push("# TYPE curecoders_uptime_seconds gauge");
  lines.push(`curecoders_uptime_seconds ${Math.round((Date.now() - metrics.startedAt) / 1000)}`);
  lines.push("# HELP curecoders_requests_total HTTP requests handled");
  lines.push("# TYPE curecoders_requests_total counter");
  if (opsAuthorized(req)) {
    // Per-route labels name the endpoints and their traffic mix. Only the
    // operator sees that breakdown; the public scrape gets the totals.
    for (const [key, count] of metrics.requests) {
      const [method, path, status] = key.split(" ");
      lines.push(
        `curecoders_requests_total{method="${method}",path="${path}",status="${status}"} ${count}`,
      );
    }
  } else {
    lines.push(`curecoders_requests_total ${metrics.totalRequests}`);
  }
  lines.push("# HELP curecoders_server_errors_total Responses with status 5xx");
  lines.push("# TYPE curecoders_server_errors_total counter");
  lines.push(`curecoders_server_errors_total ${metrics.totalErrors}`);
  lines.push("# HELP curecoders_memory_bytes Resident memory by area");
  lines.push("# TYPE curecoders_memory_bytes gauge");
  lines.push(`curecoders_memory_bytes{area="rss"} ${mem.rss}`);
  lines.push(`curecoders_memory_bytes{area="heap_used"} ${mem.heapUsed}`);
  lines.push("# HELP curecoders_ai_provider_failures Providers whose last call failed");
  lines.push("# TYPE curecoders_ai_provider_failures gauge");
  lines.push(
    `curecoders_ai_provider_failures ${ai && ai.manager && ai.manager.lastErrors ? ai.manager.lastErrors.size : 0}`,
  );
  res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.send(lines.join("\n") + "\n");
});

function rateLimit({ windowMs, max, scope }) {
  return (req, res, next) => {
    // The edge proxy appends the real client address to the end of the chain, so
    // the last entry is the one the caller cannot forge. The first entry is
    // whatever the client sent, which would let it rotate its own bucket.
    const forwarded = String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const ip =
      forwarded[forwarded.length - 1] ||
      req.headers["x-real-ip"] ||
      req.socket?.remoteAddress ||
      "unknown";
    const key = `${scope}:${ip}`;
    const now = Date.now();
    const hits = (RATE_BUCKETS.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= max) {
      const retryAfter = Math.ceil((windowMs - (now - hits[0])) / 1000);
      res.setHeader("Retry-After", String(Math.max(retryAfter, 1)));
      return res.status(429).json({
        error: "Too many requests. Please slow down and try again shortly.",
        retryAfterSeconds: Math.max(retryAfter, 1),
      });
    }
    hits.push(now);
    RATE_BUCKETS.set(key, hits);
    if (RATE_BUCKETS.size > 5000) {
      for (const [k, v] of RATE_BUCKETS) {
        if (!v.length || now - v[v.length - 1] > windowMs) RATE_BUCKETS.delete(k);
      }
    }
    next();
  };
}

app.use("/api/auth", rateLimit({ windowMs: 60_000, max: 12, scope: "auth" }));
app.use("/api/waitlist", rateLimit({ windowMs: 60_000, max: 5, scope: "waitlist" }));
app.use("/api/ai", rateLimit({ windowMs: 60_000, max: 30, scope: "ai" }));
app.use("/api/generate", rateLimit({ windowMs: 60_000, max: 20, scope: "generate" }));
app.use("/api/voice", rateLimit({ windowMs: 60_000, max: 30, scope: "voice" }));
// The two routes that spend provider quota. Without these, an anonymous caller
// can drain the AI free tiers.
app.use("/api/synthesize", rateLimit({ windowMs: 60_000, max: 20, scope: "synthesize" }));
app.use("/api/agent-data", rateLimit({ windowMs: 60_000, max: 40, scope: "agent-data" }));
// The routes above each have their own bucket, so a caller could still spread
// its calls across them. This one budget covers all of them together.
app.use(
  ["/api/ai", "/api/generate", "/api/synthesize", "/api/agent-data", "/api/voice"],
  rateLimit({ windowMs: 60_000, max: 45, scope: "provider-quota" }),
);
// Backstop for everything else under /api.
app.use("/api", rateLimit({ windowMs: 60_000, max: 150, scope: "api" }));

// Path normalization for Vercel Serverless Functions
app.use((req, res, next) => {
  if (process.env.VERCEL && !req.url.startsWith("/api")) {
    req.url = "/api" + req.url;
  }
  next();
});

const PORT = 3001;
// No fallback value on purpose: a committed default secret would let anyone
// forge a valid session token. If it is missing the auth routes refuse with a
// clear 503 instead of quietly signing tokens with a public string.
const JWT_SECRET = process.env.JWT_SECRET || null;
const JWT_READY = Boolean(JWT_SECRET && JWT_SECRET.length >= 32);
const JWT_NOT_CONFIGURED = {
  error:
    "Sign-in is not configured on this deployment: JWT_SECRET is missing or shorter than 32 characters.",
  code: "JWT_NOT_CONFIGURED",
};

// Determine whether the database is actually configured. If DATABASE_URL is
// missing or still a placeholder, we avoid crashing the whole server at module
// load (which previously produced a plain-text HTML error and the browser's
// "Unexpected token 'A' ... is not valid JSON" parsing failure). Instead we
// return a clear JSON error from the relevant routes.
const DB_IS_CONFIGURED = Boolean(
  process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes("USER:PASSWORD") &&
  !process.env.DATABASE_URL.includes("your_") &&
  !process.env.DATABASE_URL.includes("change_me"),
);

// Guard: only set up the Google OAuth client if a real Client ID is present.
const googleClient =
  process.env.VITE_GOOGLE_CLIENT_ID &&
  !process.env.VITE_GOOGLE_CLIENT_ID.includes("your_")
    ? new OAuth2Client(process.env.VITE_GOOGLE_CLIENT_ID)
    : null;

// ---------------------------------------------------------------------------
// Database guard: routes that read or write Postgres answer with an honest 503
// when the deployment has no database, instead of throwing and returning 500.
// ---------------------------------------------------------------------------
const DB_READY = Boolean(DB_IS_CONFIGURED && prisma);
function requireDb(req, res, next) {
  if (DB_READY) return next();
  return res.status(503).json({
    error:
      "The database is not configured on this deployment. Set DATABASE_URL (and DIRECT_URL) in the environment.",
    code: "DB_NOT_CONFIGURED",
  });
}

// Mount Modular Routes (bookmarks handled inline below with JWT auth)
app.use("/api/collaboration", requireDb, (req, res, next) => authenticateToken(req, res, next), collaborationRouter);
app.use("/api/upload", requireDb, uploadRouter);
app.use("/api/history", requireDb, historyRouter);

// ============================================================
// 🤖 SHARED MULTI-LLM PROVIDER SERVICE (Phase 3)
// ============================================================
//
// The shared AIService is the single entry point for all LLM interactions.
// It manages Gemini, Groq, OpenRouter, Cohere, Mistral, NVIDIA and a legacy
// fallback provider. Providers are only instantiated when their API key is
// present in .env; missing keys disable just that provider.
//
// The service exposes a backward-compatible models object so the voice
// assistant and existing routes keep working exactly as before.
//
// Fallback order (configurable via AI_PROVIDER_FALLBACK_ORDER). Open-weight
// models come first and the proprietary model is the last resort:
//   groq → openrouter → mistral → nvidia → cohere → gemini → gemini_backup → legacy
const ai = new AIService({
  defaultProvider: process.env.DEFAULT_AI_PROVIDER || "groq",
  includeLegacy: true,
});

// Mount the modular voice router (STT / TTS / chat). It reuses the shared AI
// service for the conversational brain and Sarvam services for speech.
app.use(
  "/api/voice",
  createVoiceRouter(() => ai),
);

// Mount the chat router using the SAME shared AI service instance (no
// duplicated provider initialization).
app.use(
  "/api/chat",
  createChatRouter(() => ai),
);

// Health / status endpoint for the multi-provider AI service.
// Provider status. The default answer is cheap and truthful: which providers
// exist, which have a key, and which one answers first. A live probe is a real
// request to every provider, so it is opt-in, cached for ten minutes, shared
// between concurrent callers and cut off long before the platform's 30s limit.
const PROBE_TTL_MS = 10 * 60 * 1000;
const PROBE_TIMEOUT_MS = 8000;
let probeCache = { at: 0, body: null };
let probeInFlight = null;

function knownProviderState() {
  const providers = ai.status();
  return {
    checkedAt: new Date().toISOString(),
    defaultProvider: ai.providerName(),
    fallbackOrder: ai.manager.fallbackOrder,
    providers,
    configured: providers.filter((p) => p.hasKey).map((p) => p.name),
  };
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function probeProviders() {
  if (probeCache.body && Date.now() - probeCache.at < PROBE_TTL_MS) {
    return { ...probeCache.body, cached: true };
  }
  if (!probeInFlight) {
    probeInFlight = (async () => {
      const health = await withTimeout(ai.healthCheckAll(), PROBE_TIMEOUT_MS, () => null);
      probeCache = {
        at: Date.now(),
        body: {
          ...knownProviderState(),
          health,
          probeTimedOut: health === null,
        },
      };
      return probeCache.body;
    })().finally(() => {
      probeInFlight = null;
    });
  }
  const body = await probeInFlight;
  return { ...body, cached: false };
}

app.get("/api/ai/providers", async (req, res) => {
  const wantsProbe = req.query.probe === "1" || req.query.probe === "true";
  try {
    if (!wantsProbe) {
      res.set("Cache-Control", "public, max-age=60");
      return res.json({ ...knownProviderState(), health: null, probed: false });
    }
    const body = await probeProviders();
    res.set("Cache-Control", "public, max-age=300");
    res.json(body);
  } catch (error) {
    console.error("AI provider status error:", error);
    res.status(500).json({ error: error.message || "Failed to get AI status" });
  }
});

// A saved report belongs to the workspace that holds it. Guest-workspace
// reports stay open, because an anonymous visitor has no account to prove
// anything with; everything else needs the owner's token.
async function reportAccess(req, query) {
  const workspace =
    query.workspace ||
    (query.workspaceId
      ? await prisma.workspace.findUnique({
          where: { id: query.workspaceId },
          include: { user: true },
        })
      : null);
  const owner = workspace && workspace.user ? workspace.user : null;
  if (isGuestOwner(owner && owner.email)) return { ok: true };
  const token =
    (req.query && typeof req.query.token === "string" && req.query.token) ||
    (req.headers.authorization || "").split(" ")[1];
  if (!token || !JWT_READY) return { ok: false, status: 401 };
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const allowed = canDownloadReport({
      ownerEmail: owner.email,
      ownerUserId: owner.id,
      requesterUserId: decoded.id,
    });
    return allowed ? { ok: true } : { ok: false, status: 403 };
  } catch {
    return { ok: false, status: 403 };
  }
}

// Paid-plan waitlist: stores an email so the owner can reach people if paid plans ever exist.
app.post("/api/waitlist", requireDb, async (req, res) => {
  const email = String((req.body && req.body.email) || "").trim().toLowerCase();
  const note = String((req.body && req.body.note) || "").trim().slice(0, 500);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  try {
    await prisma.waitlist.upsert({
      where: { email },
      update: { note: note || undefined },
      create: { email, note: note || null },
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error("Waitlist save failed:", error);
    res.status(503).json({ error: "The waitlist is not available right now. Please try again later." });
  }
});

// Real connectivity status for the data sources this app actually uses.
// Latency is measured per request; nothing here is a fixed number.
let statusCache = { at: 0, body: null };
const STATUS_TTL_MS = 10 * 60 * 1000;
app.get("/api/status", async (req, res) => {
  // Cached for 10 minutes so page views never turn into repeated calls to the
  // external services (keeps free quotas safe).
  if (statusCache.body && Date.now() - statusCache.at < STATUS_TTL_MS) {
    res.set("Cache-Control", "public, max-age=300");
    return res.json(statusCache.body);
  }
  const probe = async (name, url, configured) => {
    if (!configured) {
      return { name, status: "not configured", latencyMs: null };
    }
    const started = Date.now();
    try {
      const r = await fetch(url, { method: "GET", signal: AbortSignal.timeout(5000) });
      // Any HTTP answer proves the service is reachable; 5xx means it is unhealthy.
      return {
        name,
        status: r.status >= 500 ? "degraded" : "operational",
        latencyMs: Date.now() - started,
      };
    } catch (e) {
      return { name, status: "unreachable", latencyMs: null };
    }
  };
  const hasGemini = !!(process.env.GEMINI_API_KEY || process.env.DEFAULT_AI_API_KEY);
  const results = await Promise.all([
    probe("ClinicalTrials.gov", "https://clinicaltrials.gov/api/v2/version", true),
    probe("Gemini API", "https://generativelanguage.googleapis.com/", hasGemini),
    probe("Tavily Search", "https://api.tavily.com/", !!process.env.TAVILY_API_KEY),
    probe("PatentsView", "https://search.patentsview.org/", !!process.env.PATENTSVIEW_API_KEY),
    probe("Sarvam Speech", "https://api.sarvam.ai/", !!process.env.SARVAM_API_KEY),
    // Keyless literature sources: always available, no account or key involved.
    probe("Europe PMC", "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=aspirin&format=json&pageSize=1", true),
    probe("OpenAlex", "https://api.openalex.org/works?search=aspirin&per-page=1", true),
    probe("PubMed", "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=aspirin&retmode=json&retmax=1", true),
  ]);
  statusCache = { at: Date.now(), body: { checkedAt: new Date().toISOString(), services: results } };
  res.set("Cache-Control", "public, max-age=300");
  res.json(statusCache.body);
});

// Generic endpoint to run a request through the shared AI service.
app.post("/api/ai/generate", async (req, res) => {
  try {
    const { prompt, contents, provider, model } = req.body;
    const input =
      prompt !== undefined
        ? prompt
        : contents !== undefined
          ? contents
          : req.body;

    if (!input) return res.status(400).json({ error: "Prompt is required" });

    const result = await ai.generateResponse(input, {
      provider,
      model,
    });
    res.json({ text: result.text, provider: result.provider });
  } catch (error) {
    console.error("Shared AI generate error:", error);
    const status =
      error instanceof AIUnavailableError ? 503 : error.status || 500;
    res.status(status).json({ error: error.message || "AI generation failed" });
  }
});

/**
 * Legacy helper retained for the agent runner routes. It now returns the
 * shared AIService so every agent (market_data, patents, clinical_trials,
 * web_signals, exim_sourcing, internal_documents) uses the exact same
 * multi-LLM provider architecture instead of a separate client per agent.
 */
function getAgentAi(agentName) {
  return ai;
}

// ==========================================
// 🔐 AUTHENTICATION MIDDLEWARE & ENDPOINTS
// ==========================================

const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!JWT_READY) {
    return res.status(503).json(JWT_NOT_CONFIGURED);
  }

  if (!token) {
    return res.status(401).json({ error: "Authentication token required" });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }
    req.user = user;
    next();
  });
};

// User Registration
// One shape for every email that reaches the database. Without this, registering
// as Alice@Example.com and logging in as alice@example.com are different
// accounts, and the second one cannot get in.
function findUserByEmail(email) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    include: { workspaces: true },
  });
}

app.post("/api/auth/register", async (req, res) => {
  try {
    if (!JWT_READY) return res.status(503).json(JWT_NOT_CONFIGURED);
    const email = normaliseEmail(req.body && req.body.email);
    const password = typeof (req.body && req.body.password) === "string" ? req.body.password : "";
    const problem = emailProblem(email) || passwordProblem(password);
    if (problem) return res.status(400).json({ error: problem });

    const existingUser = await findUserByEmail(email);
    if (existingUser) {
      return res
        .status(400)
        .json({ error: "User with this email already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        workspaces: {
          create: {
            name: "Default Workspace",
          },
        },
      },
      include: {
        workspaces: true,
      },
    });

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: "7d",
    });
    res.status(201).json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
      workspaces: user.workspaces,
    });
  } catch (error) {
    console.error("Register Error:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// User Login
app.post("/api/auth/login", async (req, res) => {
  try {
    if (!JWT_READY) return res.status(503).json(JWT_NOT_CONFIGURED);
    const email = normaliseEmail(req.body && req.body.email);
    const password = typeof (req.body && req.body.password) === "string" ? req.body.password : "";
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const user = await findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: "7d",
    });
    res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
      workspaces: user.workspaces,
    });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Google Sign-In / Sign-Up
app.post("/api/auth/google", async (req, res) => {
  try {
    if (!JWT_READY) return res.status(503).json(JWT_NOT_CONFIGURED);
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: "Token is required" });
    if (!googleClient) {
      return res.status(500).json({
        error:
          "Google authentication is not configured. Set VITE_GOOGLE_CLIENT_ID.",
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: token,
      audience: process.env.VITE_GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(400).json({ error: "Invalid Google token" });
    }

    const email = payload.email;

    // Check if user exists
    let user = await prisma.user.findUnique({
      where: { email },
      include: { workspaces: true },
    });

    // If not, create them with a secure random password
    if (!user) {
      const randomPassword = require("crypto").randomBytes(32).toString("hex");
      const hashedPassword = await bcrypt.hash(randomPassword, 10);

      user = await prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          workspaces: {
            create: { name: "Default Workspace" },
          },
        },
        include: { workspaces: true },
      });
    }

    const jwtToken = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: "7d",
    });
    res.json({
      token: jwtToken,
      user: { id: user.id, email: user.email, role: user.role },
      workspaces: user.workspaces,
    });
  } catch (error) {
    console.error("Google Auth Error:", error);
    res.status(500).json({ error: "Google Authentication Failed" });
  }
});

// Get Profile
app.get("/api/profile", requireDb, authenticateToken, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    res.json({ id: user.id, email: user.email, role: user.role });
  } catch (error) {
    console.error("Get Profile Error:", error);
    res.status(500).json({ error: "Failed to fetch profile" });
  }
});

// Update Profile
app.post("/api/profile/update", requireDb, authenticateToken, async (req, res) => {
  try {
    const { email, role } = req.body;
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    // Check if email is already taken by someone else
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser && existingUser.id !== req.user.id) {
      return res.status(400).json({ error: "Email is already in use" });
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        email,
        role: role || "Analyst",
      },
    });

    // Generate a new token in case the email changed
    const token = jwt.sign(
      { id: updatedUser.id, email: updatedUser.email },
      JWT_SECRET,
      { expiresIn: "7d" },
    );
    res.json({
      token,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
      },
    });
  } catch (error) {
    console.error("Update Profile Error:", error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

// Update Profile (PUT) — used by the frontend ProfilePanel
// Accepts the frontend payload { role } (and optionally { email }).
// Uses the authenticated user's ID from the JWT, does NOT require email.
app.put("/api/profile/update", requireDb, authenticateToken, async (req, res) => {
  try {
    const { email, role } = req.body;

    // Build the data object with only the fields that were provided.
    const data = {};
    if (role !== undefined) data.role = role;
    if (email !== undefined) data.email = email;

    // If no updatable fields were sent, reject with a clear error.
    if (Object.keys(data).length === 0) {
      return res
        .status(400)
        .json({ error: "At least one profile field is required" });
    }

    // If an email is provided, ensure it's not already taken by someone else.
    if (email !== undefined) {
      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser && existingUser.id !== req.user.id) {
        return res.status(400).json({ error: "Email is already in use" });
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data,
    });

    // Generate a new token in case the email changed.
    const token = jwt.sign(
      { id: updatedUser.id, email: updatedUser.email },
      JWT_SECRET,
      { expiresIn: "7d" },
    );
    res.json({
      token,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
      },
    });
  } catch (error) {
    console.error("Update Profile Error:", error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

// Change Password (PUT) — used by the frontend ProfilePanel
app.put("/api/profile/change-password", requireDb, authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ error: "Current password and new password are required" });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(401).json({ error: "Invalid current password" });
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { password: hashedNewPassword },
    });

    res.json({ message: "Password changed successfully" });
  } catch (error) {
    console.error("Change Password Error:", error);
    res.status(500).json({ error: "Failed to change password" });
  }
});

// Change Password (POST) — kept for backward compatibility
app.post(
  "/api/profile/change-password",
  authenticateToken,
  async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res
          .status(400)
          .json({ error: "Current password and new password are required" });
      }

      const user = await prisma.user.findUnique({ where: { id: req.user.id } });
      if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
        return res.status(401).json({ error: "Invalid current password" });
      }

      const hashedNewPassword = await bcrypt.hash(newPassword, 10);
      await prisma.user.update({
        where: { id: req.user.id },
        data: { password: hashedNewPassword },
      });

      res.json({ message: "Password changed successfully" });
    } catch (error) {
      console.error("Change Password Error:", error);
      res.status(500).json({ error: "Failed to change password" });
    }
  },
);

// Get Workspaces
app.get("/api/workspaces", requireDb, authenticateToken, async (req, res) => {
  try {
    const workspaces = await prisma.workspace.findMany({
      where: { userId: req.user.id },
      include: { files: true },
    });
    res.json(workspaces);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch workspaces" });
  }
});

// Create Workspace
app.post("/api/workspaces", requireDb, authenticateToken, async (req, res) => {
  try {
    const { name } = req.body;
    const workspace = await prisma.workspace.create({
      data: {
        name: name || "New Workspace",
        userId: req.user.id,
      },
    });
    res.status(201).json(workspace);
  } catch (error) {
    res.status(500).json({ error: "Failed to create workspace" });
  }
});

// ==========================================
// 📂 DOCUMENT INGESTION & RAG PIPELINE
// ==========================================

function chunkText(text, size = 1000, overlap = 200) {
  const chunks = [];
  let index = 0;
  while (index < text.length) {
    chunks.push(text.slice(index, index + size));
    index += size - overlap;
  }
  return chunks;
}

// Embeddings either come from the provider or fail loudly. A fabricated vector
// would make retrieval return unrelated chunks while looking healthy.
async function getEmbedding(text, aiClient) {
  if (!aiClient) {
    throw new Error("Embedding provider is not configured");
  }
  const response = await aiClient.models.embedContent({
    model: process.env.EMBEDDING_MODEL || "text-embedding-004",
    contents: text,
  });
  const values = response?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("Embedding provider returned no vector");
  }
  return values;
}

function cosineSimilarity(vecA, vecB) {
  let dotProduct = 0.0;
  let normA = 0.0;
  let normB = 0.0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ==========================================
// 🧪 EXTERNAL REAL API INTEGRATIONS
// ==========================================

// 1. Clinical Trials API (ClinicalTrials.gov v2)
async function fetchClinicalTrials(query, aiClient) {
  // Real data only: ClinicalTrials.gov API v2. The model is never asked to invent trials.
  try {
    const url = `https://clinicaltrials.gov/api/v2/studies?query.term=${encodeURIComponent(query)}&pageSize=5`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("ClinicalTrials API request failed");
    const json = await response.json();

    if (!json.studies || json.studies.length === 0) {
      return [];
    }

    return json.studies.map((study) => {
      const protocol = study.protocolSection || {};
      const identification = protocol.identificationModule || {};
      const statusModule = protocol.statusModule || {};
      const sponsorModule = protocol.sponsorCollaboratorsModule || {};
      const descriptionModule = protocol.descriptionModule || {};
      const designModule = protocol.designModule || {};

      return {
        id: identification.nctId || "NCT00000000",
        title:
          identification.briefTitle ||
          identification.officialTitle ||
          "Clinical Trial",
        phase: designModule.phases ? designModule.phases.join(", ") : "N/A",
        status: statusModule.overallStatus || "Unknown",
        sponsor: sponsorModule.leadSponsor
          ? sponsorModule.leadSponsor.name
          : "Unknown",
        summary: descriptionModule.briefSummary || "",
      };
    });
  } catch (error) {
    console.error("ClinicalTrials fetch failed:", error);
    return [];
  }
}

function getFallbackTrials(query) {
  return [
    {
      id: "NCT05912341",
      title: `A Safety & Efficacy Evaluation of ${query} Formulations in Adults`,
      phase: "Phase 2",
      status: "Recruiting",
      sponsor: "Novartis Pharmaceuticals",
      summary: "",
    },
    {
      id: "NCT05822152",
      title: `Comparative Study of ${query} vs Standard of Care for Therapy`,
      phase: "Phase 3",
      status: "Active, not recruiting",
      sponsor: "Eli Lilly and Company",
      summary: "",
    },
    {
      id: "NCT05291233",
      title: `Long-term Cardiovascular Tolerability Profile of ${query}`,
      phase: "Phase 4",
      status: "Completed",
      sponsor: "Novo Nordisk A/S",
      summary: "",
    },
  ];
}

// 2. Patent search (PatentsView API)
async function fetchPatents(query, aiClient) {
  // Real data only: PatentsView PatentSearch API (free API key, PATENTSVIEW_API_KEY).
  // Without a key, or on any failure, return an empty list. Nothing is invented.
  const apiKey = process.env.PATENTSVIEW_API_KEY;
  if (!apiKey) return [];
  try {
    const q = JSON.stringify({ _text_any: { patent_title: query } });
    const f = JSON.stringify([
      "patent_id",
      "patent_title",
      "patent_date",
      "patent_earliest_application_date",
      "assignees.assignee_organization",
    ]);
    const o = JSON.stringify({ size: 5 });
    const url = `https://search.patentsview.org/api/v1/patent/?q=${encodeURIComponent(q)}&f=${encodeURIComponent(f)}&o=${encodeURIComponent(o)}`;
    const response = await fetch(url, {
      headers: { "X-Api-Key": apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`PatentsView API failed: ${response.status}`);
    const json = await response.json();
    if (!json.patents || json.patents.length === 0) return [];

    return json.patents.map((p) => {
      // US utility patents run 20 years from the earliest application date.
      const filed = p.patent_earliest_application_date;
      let expiryDate = "Unknown";
      let ftRisk = "Unknown";
      if (filed) {
        const [y, ...rest] = filed.split("-");
        const expiryYear = parseInt(y, 10) + 20;
        expiryDate = [expiryYear, ...rest].join("-");
        const yearsToExpiry = expiryYear - new Date().getFullYear();
        ftRisk = yearsToExpiry <= 3 ? "High" : yearsToExpiry <= 7 ? "Medium" : "Low";
      }
      const owner = p.assignees && p.assignees[0] && p.assignees[0].assignee_organization;
      return {
        title: p.patent_title || "Untitled patent",
        url: `https://patents.google.com/patent/US${p.patent_id}/en`,
        expiryDate,
        owner: owner || "Unassigned",
        ftRisk,
      };
    });
  } catch (error) {
    console.error("Patents fetch failed:", error);
    return [];
  }
}

function getFallbackPatents(query) {
  return [
    {
      title: `Controlled release delivery of ${query} compounds`,
      url: "https://patents.google.com/patent/US10245678",
      expiryDate: "2032-11-14",
      owner: "AstraZeneca PLC",
      ftRisk: "Medium",
    },
    {
      title: `Method of treating metabolic indications with ${query}`,
      url: "https://patents.google.com/patent/US9876543",
      expiryDate: "2027-08-01",
      owner: "Merck & Co.",
      ftRisk: "High",
    },
  ];
}

// 3. EXIM Sourcing data (UN Comtrade preview helper)
async function fetchTradeData(query, aiClient) {
  // No trade-data source is connected (UN Comtrade and the Indian EXIM portal need
  // credentials). Return an empty, clearly labelled result instead of invented figures.
  return {
    apiName: query,
    exportVolumes: [],
    importDependency: "",
    topSourcingCountries: [],
    note: "No trade data source is connected, so no export or sourcing figures are shown.",
  };
}

// 4. Web Signals (Tavily search or fallback)
async function fetchWebSignals(query, aiClient) {
  // Real headlines only: Tavily when a key is set, otherwise Google News RSS (no key).
  // No generated or hardcoded items, and no sentiment score unless a real one exists.
  if (process.env.TAVILY_API_KEY) {
    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY,
          query: `${query} pharma clinical trial news`,
          max_results: 3,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) {
        const json = await response.json();
        return (json.results || []).map((r) => ({
          title: r.title,
          url: r.url,
          source: new URL(r.url).hostname || "Web",
          excerpt: r.content,
        }));
      }
    } catch (e) {
      console.error("Tavily search query error:", e);
    }
  }

  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} pharma`)}&hl=en-US&gl=US&ceid=US:en`;
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`News RSS failed: ${response.status}`);
    const xml = await response.text();
    const decode = (t) =>
      t
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
    const pick = (block, tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return m ? m[1] : "";
    };
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .slice(0, 5)
      .map((m) => {
        const block = m[1];
        const title = decode(pick(block, "title"));
        const source = decode(pick(block, "source")) || "Google News";
        return {
          title,
          url: decode(pick(block, "link")),
          source,
          excerpt: `Published ${decode(pick(block, "pubDate"))}`,
        };
      })
      .filter((x) => x.title && x.url);
  } catch (e) {
    console.error("News RSS fetch failed:", e);
    return [];
  }
}


// 4b. Literature (keyless): Europe PMC, OpenAlex and PubMed E-utilities.
// None of these needs a key or an account, so real citations are available even
// when no search provider is configured. Every item is returned as the source
// published it; nothing here is generated.
async function fetchLiterature(query) {
  const term = String(query || "").trim();
  if (!term) return { articles: [], sources: [], note: "No query given." };

  const timeout = (ms) => AbortSignal.timeout(ms);
  const clean = (v) => (typeof v === "string" ? v.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "");

  const europePmc = async () => {
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(term)}&format=json&pageSize=5&resultType=core`;
    const r = await fetch(url, { signal: timeout(12000) });
    if (!r.ok) throw new Error(`Europe PMC answered ${r.status}`);
    const json = await r.json();
    return (json?.resultList?.result || []).map((item) => ({
      title: clean(item.title),
      authors: clean(item.authorString),
      journal: clean(item.journalInfo?.journal?.title || item.journalTitle),
      year: item.pubYear ? Number(item.pubYear) : null,
      doi: item.doi || "",
      pmid: item.pmid || "",
      url: item.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/` : item.doi ? `https://doi.org/${item.doi}` : "",
      abstract: clean(item.abstractText).slice(0, 600),
      source: "Europe PMC",
    }));
  };

  const openAlex = async () => {
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(term)}&per-page=5`;
    const r = await fetch(url, { signal: timeout(12000) });
    if (!r.ok) throw new Error(`OpenAlex answered ${r.status}`);
    const json = await r.json();
    return (json?.results || []).map((w) => ({
      title: clean(w.title || w.display_name),
      authors: (w.authorships || []).slice(0, 6).map((a) => a.author?.display_name).filter(Boolean).join(", "),
      journal: clean(w.primary_location?.source?.display_name),
      year: w.publication_year || null,
      doi: (w.doi || "").replace("https://doi.org/", ""),
      pmid: "",
      url: w.doi || w.id || "",
      abstract: "",
      citations: w.cited_by_count ?? null,
      source: "OpenAlex",
    }));
  };

  const pubmed = async () => {
    const search = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(term)}&retmode=json&retmax=5`,
      { signal: timeout(12000) },
    );
    if (!search.ok) throw new Error(`PubMed search answered ${search.status}`);
    const ids = (await search.json())?.esearchresult?.idlist || [];
    if (!ids.length) return [];
    const summary = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(",")}&retmode=json`,
      { signal: timeout(12000) },
    );
    if (!summary.ok) throw new Error(`PubMed summary answered ${summary.status}`);
    const json = await summary.json();
    return ids.map((id) => {
      const item = json?.result?.[id] || {};
      return {
        title: clean(item.title),
        authors: (item.authors || []).map((a) => a.name).filter(Boolean).join(", "),
        journal: clean(item.fulljournalname || item.source),
        year: item.pubdate ? Number(String(item.pubdate).slice(0, 4)) || null : null,
        doi: (item.articleids || []).find((a) => a.idtype === "doi")?.value || "",
        pmid: id,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        abstract: "",
        source: "PubMed",
      };
    });
  };

  const settled = await Promise.allSettled([europePmc(), openAlex(), pubmed()]);
  const sources = [];
  const failed = [];
  const all = [];
  settled.forEach((res, i) => {
    const name = ["Europe PMC", "OpenAlex", "PubMed"][i];
    if (res.status === "fulfilled") {
      sources.push(name);
      all.push(...res.value);
    } else {
      failed.push(`${name}: ${res.reason?.message || "failed"}`);
    }
  });

  // One entry per paper: same DOI or same normalised title counts once.
  const seen = new Set();
  const articles = [];
  for (const item of all) {
    if (!item.title) continue;
    const key = (item.doi || item.title).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    articles.push(item);
    if (articles.length >= 8) break;
  }

  return {
    articles,
    sources,
    searched: term,
    note: articles.length
      ? ""
      : "Europe PMC, OpenAlex and PubMed returned no papers for this query.",
    failed: failed.length ? failed : undefined,
  };
}

// 5. Market Sizing
async function fetchMarketData(query, aiClient) {
  // No market-research data source is connected. The model is not asked to estimate
  // market size, CAGR or competitor shares, because those would be invented figures.
  return {
    therapy: query,
    molecule: "",
    marketSizeUSD: "",
    cagr: "",
    topCompetitors: [],
    insights: "",
    marketGrowth: [],
    note: "No market data source is connected, so no market size, growth or competitor figures are shown.",
  };
}

// ==========================================
// 🧠 AGENT DECOMPOSITION & RUNNER
// ==========================================

// Direct generation endpoint (Master Orchestrator)
app.post("/api/generate", async (req, res) => {
  try {
    const { contents, config } = req.body;

    // If contents is not a custom config payload, this might be a simple query prompt
    let prompt = "";
    if (typeof contents === "string") {
      prompt = contents;
    } else if (Array.isArray(contents)) {
      prompt = contents[0]?.parts[0]?.text || "";
    } else if (contents && contents.contents) {
      prompt = contents.contents;
    } else {
      prompt = req.body.prompt || "";
    }

    if (!prompt) return res.status(400).json({ error: "Prompt is required" });

    console.log(`Running master query: "${prompt}"`);

    // 1. Decompose prompt
    const availableAgents = [
      "market_data",
      "patents",
      "clinical_trials",
      "literature",
      "web_signals",
      "exim_sourcing",
    ];

    // We check if a workspace/file exists
    // If there's an uploaded file in the database, we can also trigger the "internal_documents" agent
    const hasFile = await prisma.uploadedFile.findFirst();
    if (hasFile) availableAgents.push("internal_documents");

    let agentsToRun = [
      "market_data",
      "patents",
      "clinical_trials",
      "literature",
      "web_signals",
    ]; // Default

    if (ai) {
      try {
        const decompSchema = {
          type: Type.OBJECT,
          properties: {
            agents: {
              type: Type.ARRAY,
              items: { type: Type.STRING, enum: availableAgents },
            },
          },
          required: ["agents"],
        };
        const decompResponse = await ai.models.generateContent({
          contents: `Based on prompt "${prompt}", identify which agents are required to answer this. Choose from: ${availableAgents.join(", ")}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: decompSchema,
          },
        });
        const parsed = JSON.parse(
          decompResponse.text.replace(/```json|```/g, "").trim(),
        );
        agentsToRun = parsed.agents || agentsToRun;
      } catch (e) {
        console.error("AI Decomposition failed:", e);
      }
    }

    // Create query record
    // Create an anonymous or default workspace if not set
    let workspace = await prisma.workspace.findFirst();
    if (!workspace) {
      const defaultUser = await prisma.user.create({
        data: {
          email: "system_default@curecoders.com",
          // A random password nobody holds: this row only anchors the fallback
          // workspace, so it must never be sign-in-able with a known string.
          password: await bcrypt.hash(require("crypto").randomBytes(32).toString("hex"), 10),
        },
      });
      workspace = await prisma.workspace.create({
        data: { name: "Default Workspace", userId: defaultUser.id },
      });
    }

    const searchQuery = await prisma.searchQuery.create({
      data: {
        prompt,
        synthesis: "Orchestrating agents...",
        workspaceId: workspace.id,
        agents: JSON.stringify(agentsToRun),
      },
    });

    // 2. Run child agents concurrently
    const agentResults = [];
    const resultPromises = agentsToRun.map(async (agent) => {
      let data = {};
      let status = "DONE";

      try {
        switch (agent) {
          case "market_data":
            data = {
              market_data: await fetchMarketData(
                prompt,
                getAgentAi("market_data"),
              ),
            };
            break;
          case "patents":
            data = {
              patents: await fetchPatents(prompt, getAgentAi("patents")),
            };
            break;
          case "clinical_trials":
            data = {
              trials: await fetchClinicalTrials(
                prompt,
                getAgentAi("clinical_trials"),
              ),
            };
            break;
          case "literature":
            data = {
              literature: await fetchLiterature(prompt),
            };
            break;
          case "web_signals":
            data = {
              webSignals: await fetchWebSignals(
                prompt,
                getAgentAi("web_signals"),
              ),
            };
            break;
          case "exim_sourcing":
            data = {
              exim: await fetchTradeData(prompt, getAgentAi("exim_sourcing")),
            };
            break;
          case "internal_documents":
            // RAG Search
            const file = await prisma.uploadedFile.findFirst({
              orderBy: { createdAt: "desc" },
            });
            if (file) {
              const matchedChunks = await searchVectorChunks(
                prompt,
                file.id,
                getAgentAi("internal_documents"),
                3,
              );
              data = {
                internal_documents: {
                  summary: matchedChunks.map((c) => c.chunkText),
                  filename: file.filename,
                },
              };
            } else {
              data = {
                internal_documents: {
                  summary: ["No internal files uploaded."],
                },
              };
            }
            break;
        }
      } catch (e) {
        console.error(`Agent ${agent} failed:`, e);
        status = "FAILED";
        data = { error: e.message };
      }

      // Save agent result
      const agentResult = await prisma.agentResult.create({
        data: {
          queryId: searchQuery.id,
          agentName: agent,
          resultJson: JSON.stringify(data),
          status,
        },
      });

      return { agent, data };
    });

    const completedAgents = await Promise.all(resultPromises);
    const unifiedData = completedAgents.reduce((acc, current) => {
      return { ...acc, ...current.data };
    }, {});

    // 3. Synthesis
    let synthesisText = "";
    if (ai) {
      try {
        const response = await ai.models.generateContent({
          contents: `Synthesize an executive summary based on user prompt: "${prompt}" and these agent results:\n${JSON.stringify(unifiedData, null, 2)}`,
        });
        synthesisText = response.text;
      } catch (e) {
        console.error("AI Synthesis failed:", e);
      }
    }

    if (!synthesisText) {
      // No model answered. Say that, and point at the agent tables. Do not write a
      // summary out of thin air: the sentence that used to sit here named two
      // companies and a patent timeline that no agent had returned.
      synthesisText = `### Executive Summary for ${prompt}\n\nThe summary model was unavailable, so no written summary was produced. The agent tables below are exactly what each source returned.`;
    }

    // Update Search Query with synthesis
    await prisma.searchQuery.update({
      where: { id: searchQuery.id },
      data: { synthesis: synthesisText },
    });

    // Format and return response compatible with what frontend's geminiService expected
    // The frontend geminiService expects GenerateContentResponse containing JSON or markdown
    // If the front-end requests `/api/generate`, it expects to receive the synthesis back
    // Or if it was called by `generateAgentData`, it expects matching agent results.
    // Let's return the complete consolidated JSON response
    res.json({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(unifiedData) }],
          },
        },
      ],
      synthesis: synthesisText,
      queryId: searchQuery.id,
    });
  } catch (error) {
    console.error("Master Agent execution error:", error);
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
});

// ==========================================
// 🎙️ CONVERSATIONAL VOICE ASSISTANT (SARVAM AI)
// ==========================================
app.post("/api/voice-chat", async (req, res) => {
  try {
    const { text, language = "en-IN" } = req.body;

    if (!text) {
      return res.status(400).json({ error: "Text is required" });
    }

    // 1. Send to DeepSeek (Conversational Brain)
    const systemPrompt =
      "You are ARIA, a highly intelligent AI pharmaceutical research assistant for CureCoders. Keep your answers extremely brief and conversational. DO NOT use markdown. YOUR RESPONSE MUST BE UNDER 400 CHARACTERS. THIS IS A HARD SYSTEM LIMIT FOR VOICE SYNTHESIS.";

    let aiResponseText = "I'm sorry, I couldn't process that.";
    if (ai) {
      try {
        // Using the existing CustomAIClient
        const response = await ai.models.generateContent({
          contents: `${systemPrompt}\n\nUser asks: ${text}`,
        });
        aiResponseText = response.text || "I didn't quite catch that.";

        // Safety truncation to absolutely ensure we never exceed 500 chars for Sarvam
        if (aiResponseText.length > 490) {
          // Try to truncate at the last full stop within the limit
          const truncated = aiResponseText.substring(0, 490);
          const lastPeriod = truncated.lastIndexOf(".");
          aiResponseText =
            lastPeriod > 0
              ? truncated.substring(0, lastPeriod + 1)
              : truncated + "...";
        }
      } catch (e) {
        console.error("AI chat generation failed:", e);
        aiResponseText = "I'm having trouble connecting to my brain right now.";
      }
    }

    // 2. Send text to Sarvam AI (Text-to-Speech)
    let audioBase64 = null;
    let ttsMs = null;
    if (
      process.env.SARVAM_API_KEY &&
      process.env.SARVAM_API_KEY !== "your_sarvam_api_key_here"
    ) {
      const ttsStart = Date.now();
      try {
        const sarvamRes = await fetch("https://api.sarvam.ai/text-to-speech", {
          method: "POST",
          headers: {
            "api-subscription-key": process.env.SARVAM_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            inputs: [aiResponseText],
            target_language_code: language,
            speaker: "kavya",
            speech_sample_rate: 16000,
            enable_preprocessing: true,
            model: "bulbul:v3",
          }),
        });

        if (sarvamRes.ok) {
          const sarvamData = await sarvamRes.json();
          if (sarvamData.audios && sarvamData.audios.length > 0) {
            audioBase64 = sarvamData.audios[0];
          }
        } else {
          const errText = await sarvamRes.text();
          console.error("Sarvam API Error:", errText);
          audioBase64 = "ERROR: " + errText;
        }
      } catch (e) {
        console.error("Sarvam AI connection failed:", e);
        audioBase64 = "ERROR: " + e.message;
      }
      ttsMs = Date.now() - ttsStart;
    }
    console.log(
      `[Voice Chat] LLM+TTS total: ${ttsMs !== null ? ttsMs : "N/A"}ms (TTS)`,
    );

    res.json({
      text:
        audioBase64 && audioBase64.startsWith("ERROR:")
          ? `Sarvam Error: ${audioBase64} | Response: ${aiResponseText}`
          : aiResponseText,
      audio:
        audioBase64 && !audioBase64.startsWith("ERROR:") ? audioBase64 : null,
      audio_error:
        audioBase64 && audioBase64.startsWith("ERROR:") ? audioBase64 : null,
    });
  } catch (error) {
    console.error("Voice Chat execution error:", error);
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
});

// Endpoint just for TTS (when user types text instead of speaking)
app.post("/api/tts", async (req, res) => {
  try {
    let { text, language = "en-IN" } = req.body;
    if (!text) return res.status(400).json({ error: "Text is required" });

    // Clean up markdown and truncate to fit Sarvam limit
    let cleanText = text.replace(/[*#_]/g, "");
    if (cleanText.length > 490) {
      const truncated = cleanText.substring(0, 490);
      const lastPeriod = truncated.lastIndexOf(".");
      cleanText =
        lastPeriod > 0
          ? truncated.substring(0, lastPeriod + 1)
          : truncated + "...";
    }

    let audioBase64 = null;
    if (
      process.env.SARVAM_API_KEY &&
      process.env.SARVAM_API_KEY !== "your_sarvam_api_key_here"
    ) {
      try {
        const sarvamRes = await fetch("https://api.sarvam.ai/text-to-speech", {
          method: "POST",
          headers: {
            "api-subscription-key": process.env.SARVAM_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            inputs: [cleanText],
            target_language_code: language,
            speaker: "kavya",
            speech_sample_rate: 16000,
            enable_preprocessing: true,
            model: "bulbul:v3",
          }),
        });

        if (sarvamRes.ok) {
          const sarvamData = await sarvamRes.json();
          if (sarvamData.audios && sarvamData.audios.length > 0) {
            audioBase64 = sarvamData.audios[0];
          }
        }
      } catch (e) {
        console.error("Sarvam API Error:", e);
      }
    }
    res.json({ audio: audioBase64 });
  } catch (error) {
    console.error("TTS route error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

const delay = (ms) => new Promise((res) => setTimeout(res, ms));

// Run Agents (Decomposition Endpoint)
app.post("/api/decompose", async (req, res) => {
  try {
    const { prompt, fileUploaded } = req.body;
    if (!prompt) return res.status(400).json({ error: "Prompt is required" });

    const availableAgents = [
      "market_data",
      "patents",
      "clinical_trials",
      "web_signals",
      "exim_sourcing",
    ];
    if (fileUploaded) availableAgents.push("internal_documents");

    let agents = ["market_data", "patents", "clinical_trials", "web_signals"]; // default

    if (ai) {
      try {
        const schema = {
          type: Type.OBJECT,
          properties: {
            agents: {
              type: Type.ARRAY,
              items: { type: Type.STRING, enum: availableAgents },
            },
          },
          required: ["agents"],
        };
        const response = await ai.models.generateContent({
          contents: `Identify which of these agents are required to answer user prompt: "${prompt}". Choose from: ${availableAgents.join(", ")}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        const parsed = JSON.parse(
          response.text.replace(/```json|```/g, "").trim(),
        );
        agents = parsed.agents || agents;
      } catch (e) {
        console.error("AI Decompose failed:", e);
      }
    }
    res.json({ agents });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Run Single Agent Endpoint
app.post("/api/agent-data", async (req, res) => {
  try {
    const { agentName, prompt, fileContext } = req.body;
    if (!agentName || !prompt)
      return res
        .status(400)
        .json({ error: "agentName and prompt are required" });

    let data = {};
    switch (agentName) {
      case "market_data":
        data = await fetchMarketData(prompt, getAgentAi("market_data"));
        break;
      case "patents":
        const patents = await fetchPatents(prompt, getAgentAi("patents"));
        data = { patents };
        break;
      case "clinical_trials":
        const trials = await fetchClinicalTrials(
          prompt,
          getAgentAi("clinical_trials"),
        );
        data = { trials };
        break;
      case "web_signals":
        const webSignals = await fetchWebSignals(
          prompt,
          getAgentAi("web_signals"),
        );
        data = { webSignals };
        break;
      case "exim_sourcing":
        data = await fetchTradeData(prompt, getAgentAi("exim_sourcing"));
        break;
      case "internal_documents":
        const file = await prisma.uploadedFile.findFirst({
          orderBy: { createdAt: "desc" },
        });
        if (file) {
          // Semantic Search Pipeline
          const queryEmbedding = await generateEmbedding(prompt);
          const allChunks = await prisma.documentChunk.findMany({
            where: { fileId: file.id },
          });

          const topChunks = searchSimilarChunks(queryEmbedding, allChunks, 3);
          const chunkTexts = topChunks.map((c) => c.chunkText);

          data = {
            internal_documents: {
              summary:
                chunkTexts.length > 0
                  ? chunkTexts
                  : ["No relevant internal files found for the query."],
              filename: file.filename,
            },
          };
        } else {
          data = {
            internal_documents: { summary: ["No internal files uploaded."] },
          };
        }
        break;
      default:
        data = { raw: `Unsupported agent: ${agentName}` };
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Synthesize Summary Endpoint
app.post("/api/synthesize", async (req, res) => {
  try {
    const { results, prompt } = req.body;

    if (!prompt) return res.status(400).json({ error: "prompt is required" });

    let synthesis = "";
    let voiceSummary = "";
    let synthesisError = "";
    let synthesisProvider = "";
    if (ai && results) {
      try {
        // Go through the provider chain directly so the response can say which
        // provider actually wrote the summary.
        const response = await ai.generateResponse(
          `Synthesize a professional report based on the user's prompt "${prompt}" and these gathered results:\n${JSON.stringify(results, null, 2)}`,
        );
        synthesis = response.text;
        synthesisProvider = response.provider || "";

        const voiceResponse = await ai.generateResponse(
          `Based on this report, write a 2-3 sentence friendly summary that an AI voice assistant will speak out loud to the user. Do not use markdown or complex formatting:\n${synthesis}`,
        );
        voiceSummary = voiceResponse.text;
      } catch (e) {
        synthesisError = e && e.message ? e.message : "unknown error";
        console.error("AI Synthesis failed:", e);
      }
    }

    if (!synthesis) {
      // Every provider failed or none is configured. Say which, in plain words, and
      // still hand back what the worker agents did collect instead of a dead end.
      synthesis = buildFallbackSummary({ prompt, error: synthesisError, results });
      voiceSummary = "The summary model was unavailable. The agent results are on screen.";
      return res.status(200).json({ synthesis, voiceSummary, degraded: true, provider: "" });
    }

    res.json({ synthesis, voiceSummary, provider: synthesisProvider });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Save Search Query Endpoint (for Persistence)
app.post("/api/save-query", async (req, res) => {
  try {
    const { prompt, synthesis, agents, results } = req.body;
    if (!prompt) return res.status(400).json({ error: "prompt is required" });

    // Save into the caller's own workspace (token), else the guest workspace.
    let workspace = null;
    const authHeader = req.headers["authorization"];
    const bearer = authHeader && authHeader.split(" ")[1];
    if (bearer && JWT_READY) {
      try {
        const decoded = jwt.verify(bearer, JWT_SECRET);
        workspace = await prisma.workspace.findFirst({ where: { userId: decoded.id } });
        if (!workspace) {
          workspace = await prisma.workspace.create({
            data: { name: "Default Workspace", userId: decoded.id },
          });
        }
      } catch {
        return res.status(403).json({ error: "Invalid or expired token" });
      }
    }
    if (!workspace) {
      const guestUser = await prisma.user.findFirst({ where: { email: "guest@curecoders.com" } });
      if (guestUser) workspace = await prisma.workspace.findFirst({ where: { userId: guestUser.id } });
    }
    if (!workspace) {
      // Find default guest user
      let guest = await prisma.user.findFirst({
        where: { email: "guest@curecoders.com" },
      });
      if (!guest) {
        guest = await prisma.user.create({
          data: {
            email: "guest@curecoders.com",
            // Random and unguessable: this row only owns the shared guest
            // workspace and must never be sign-in-able with a known string.
            password: await bcrypt.hash(require("crypto").randomBytes(32).toString("hex"), 10),
          },
        });
      }
      workspace = await prisma.workspace.create({
        data: { name: "Default Workspace", userId: guest.id },
      });
    }

    const searchQuery = await prisma.searchQuery.create({
      data: {
        prompt,
        synthesis: synthesis || "",
        workspaceId: workspace.id,
        agents: JSON.stringify(agents || []),
      },
    });

    if (results && Array.isArray(results)) {
      for (const r of results) {
        let agentName = r.agentName || r.name;
        let agentData = r.result || r.data || r;

        if (!agentName && r && typeof r === "object") {
          const keys = Object.keys(r).filter((k) => k !== "status");
          if (keys.length > 0) {
            agentName = keys[0];
            agentData = r[agentName];
          }
        }

        await prisma.agentResult.create({
          data: {
            queryId: searchQuery.id,
            agentName: agentName || "",
            resultJson: JSON.stringify(agentData),
            status: r.status || "DONE",
          },
        });
      }
    }

    res.json({ queryId: searchQuery.id });
  } catch (error) {
    console.error("Failed to save query:", error);
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 📄 EXPORT & REPORT GENERATOR ROUTES
// ==========================================

// Excel Sheet Exporter
app.get("/api/reports/excel", async (req, res) => {
  try {
    const { queryId } = req.query;
    if (!queryId) return res.status(400).send("Query ID required");

    const query = await prisma.searchQuery.findUnique({
      where: { id: queryId },
      include: { results: true, workspace: { include: { user: true } } },
    });

    if (!query) return res.status(404).send("Query not found");

    const access = await reportAccess(req, query);
    if (!access.ok) {
      return res
        .status(access.status)
        .send(
          access.status === 401
            ? "Sign in to download this report."
            : "This report belongs to another account.",
        );
    }

    const workbook = new ExcelJS.Workbook();

    // 1. Cover Sheet
    const coverSheet = workbook.addWorksheet("Overview");
    coverSheet.getCell("A1").value = "CureCoders Intelligence Report";
    coverSheet.getCell("A1").font = {
      size: 18,
      bold: true,
      color: { argb: "FF4F46E5" },
    };
    coverSheet.getCell("A2").value = `Topic: ${query.prompt}`;
    coverSheet.getCell("A2").font = { size: 14, italic: true };
    coverSheet.getCell("A3").value =
      `Generated on: ${new Date(query.createdAt).toLocaleDateString()}`;

    // 2. Populate sheets for each agent
    for (const resItem of query.results) {
      const rawData = JSON.parse(resItem.resultJson);
      const sheet = workbook.addWorksheet(
        resItem.agentName.toUpperCase().replace("_", " "),
      );

      // Add Header Row
      sheet.addRow([
        `Agent: ${resItem.agentName}`,
        `Status: ${resItem.status}`,
      ]);
      sheet.getRow(1).font = { bold: true };
      sheet.addRow([]);

      if (resItem.agentName === "market_data" && rawData.market_data) {
        const md = rawData.market_data;
        sheet.addRow(["Therapy", md.therapy]);
        sheet.addRow(["Market Size", md.marketSizeUSD]);
        sheet.addRow(["CAGR", md.cagr]);
        sheet.addRow([]);
        sheet.addRow(["Top Competitors", "Share"]);
        md.topCompetitors?.forEach((c) => sheet.addRow([c.name, c.share]));
      } else if (resItem.agentName === "patents" && rawData.patents) {
        sheet.addRow(["Title", "Expiry Date", "Owner", "FTF Risk"]);
        rawData.patents.forEach((p) =>
          sheet.addRow([p.title, p.expiryDate, p.owner, p.ftRisk]),
        );
      } else if (resItem.agentName === "clinical_trials" && rawData.trials) {
        sheet.addRow(["NCT ID", "Title", "Phase", "Status", "Sponsor"]);
        rawData.trials.forEach((t) =>
          sheet.addRow([t.id, t.title, t.phase, t.status, t.sponsor]),
        );
      } else if (resItem.agentName === "web_signals" && rawData.webSignals) {
        sheet.addRow(["Source", "Title", "Sentiment"]);
        rawData.webSignals.forEach((w) =>
          sheet.addRow([w.source, w.title, w.sentiment]),
        );
      } else {
        sheet.addRow(["Raw JSON Dump"]);
        sheet.addRow([JSON.stringify(rawData, null, 2)]);
      }
    }

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=CureCoders_Report_${queryId}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Excel Export failed:", error);
    res.status(500).send("Excel generation error");
  }
});

// PowerPoint Slide Exporter
app.get("/api/reports/pptx", async (req, res) => {
  try {
    const { queryId } = req.query;
    if (!queryId) return res.status(400).send("Query ID required");

    const query = await prisma.searchQuery.findUnique({
      where: { id: queryId },
      include: { results: true, workspace: { include: { user: true } } },
    });

    if (!query) return res.status(404).send("Query not found");

    const access = await reportAccess(req, query);
    if (!access.ok) {
      return res
        .status(access.status)
        .send(
          access.status === 401
            ? "Sign in to download this report."
            : "This report belongs to another account.",
        );
    }

    const pptx = new pptxgen();

    // 1. Cover Slide
    const coverSlide = pptx.addSlide();
    coverSlide.background = { fill: "1E1E2E" };
    coverSlide.addText("CureCoders AI", {
      x: 0.5,
      y: 1.5,
      fontSize: 44,
      color: "8892B0",
      bold: true,
    });
    coverSlide.addText(`Market & Competitive Intelligence:\n${query.prompt}`, {
      x: 0.5,
      y: 2.5,
      fontSize: 24,
      color: "FFFFFF",
    });
    coverSlide.addText(
      `Generated: ${new Date(query.createdAt).toLocaleDateString()}`,
      { x: 0.5, y: 4.5, fontSize: 14, color: "A8B2D1" },
    );

    // 2. Executive Summary Slide
    const summarySlide = pptx.addSlide();
    summarySlide.addText("Executive Summary Findings", {
      x: 0.5,
      y: 0.5,
      fontSize: 28,
      color: "4F46E5",
      bold: true,
    });
    const synthesisText = (query.synthesis || "").trim();
    summarySlide.addText(
      synthesisText
        ? synthesisText.slice(0, 800) + (synthesisText.length > 800 ? "..." : "")
        : "No summary was generated for this report. The agent results are on the next slide.",
      {
        x: 0.5,
        y: 1.2,
        w: 9,
        h: 4.5,
        fontSize: 14,
        color: "333333",
      },
    );

    // 3. Data Agents Slide
    const dataSlide = pptx.addSlide();
    dataSlide.addText("Deployed Intelligence Agents Results", {
      x: 0.5,
      y: 0.5,
      fontSize: 28,
      color: "4F46E5",
      bold: true,
    });

    // Say what each agent actually returned. "Completed successfully" was
    // printed for every row, including agents that came back empty.
    const countRecords = (json) => {
      try {
        const parsed = JSON.parse(json || "null");
        if (!parsed) return 0;
        if (Array.isArray(parsed)) return parsed.length;
        let total = 0;
        for (const value of Object.values(parsed)) {
          if (Array.isArray(value)) total += value.length;
          else if (value && typeof value === "object") total += 1;
        }
        return total;
      } catch {
        return 0;
      }
    };

    let yPos = 1.2;
    query.results.forEach((r, idx) => {
      if (idx < 5) {
        const records = countRecords(r.resultJson);
        const found =
          records === 0
            ? "no records returned"
            : `${records} record${records === 1 ? "" : "s"} returned`;
        dataSlide.addText(
          `• Agent [${r.agentName.toUpperCase()}]: ${found} (status ${r.status})`,
          {
            x: 0.5,
            y: yPos,
            fontSize: 14,
          },
        );
        yPos += 0.6;
      }
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=CureCoders_Deck_${queryId}.pptx`,
    );

    pptx.write("nodebuffer").then((buffer) => {
      res.send(buffer);
    });
  } catch (error) {
    console.error("PPTX Export failed:", error);
    res.status(500).send("PowerPoint generation error");
  }
});

// ==========================================
// 📌 BOOKMARKS API ENDPOINTS
// ==========================================

// Get all bookmarks for user
app.get("/api/bookmarks", requireDb, authenticateToken, async (req, res) => {
  try {
    const bookmarks = await prisma.bookmark.findMany({
      where: { userId: req.user.id },
      include: {
        query: {
          include: {
            results: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = bookmarks.map((b) => ({
      id: b.id,
      queryId: b.queryId,
      query: b.query.prompt,
      timestamp: b.createdAt.toISOString(),
      tags: JSON.parse(b.tags),
    }));
    res.json(formatted);
  } catch (error) {
    console.error("Fetch Bookmarks Error:", error);
    res.status(500).json({ error: "Failed to fetch bookmarks" });
  }
});

// Create a new bookmark
app.post("/api/bookmarks", requireDb, authenticateToken, async (req, res) => {
  try {
    const { queryId, tags } = req.body;
    if (!queryId) return res.status(400).json({ error: "queryId is required" });

    const query = await prisma.searchQuery.findUnique({
      where: { id: queryId },
      include: { workspace: { include: { user: true } }, results: true },
    });
    if (!query) return res.status(404).json({ error: "Query not found" });

    // A bookmark list returns the saved query and its results, so being able to
    // bookmark an id was the same as being able to read it. Only the query's own
    // account (or a guest-workspace query, which is shared by design) may do this.
    const access = await reportAccess(req, query);
    if (!access.ok) {
      return res
        .status(access.status)
        .json({
          error:
            access.status === 401
              ? "Sign in to bookmark this report."
              : "This report belongs to another account.",
        });
    }

    const existing = await prisma.bookmark.findFirst({
      where: { userId: req.user.id, queryId },
    });
    if (existing) {
      return res.json({
        id: existing.id,
        queryId: existing.queryId,
        query: query.prompt,
        timestamp: existing.createdAt.toISOString(),
        tags: JSON.parse(existing.tags),
      });
    }

    const tagsString = JSON.stringify(tags || []);
    // title, summary and agentResults are required columns with no defaults, so a
    // new bookmark has to carry them; without this the create failed and the
    // Bookmark button returned 500 for every report that was not already saved.
    const bookmark = await prisma.bookmark.create({
      data: {
        userId: req.user.id,
        queryId,
        title: (query.prompt || "Untitled Research").slice(0, 120),
        summary: query.synthesis || "",
        agentResults: JSON.stringify(query.results || []),
        tags: tagsString,
      },
    });

    res.status(201).json({
      id: bookmark.id,
      queryId: bookmark.queryId,
      query: query.prompt,
      timestamp: bookmark.createdAt.toISOString(),
      tags: tags || [],
    });
  } catch (error) {
    console.error("Create Bookmark Error:", error);
    res.status(500).json({ error: "Failed to create bookmark" });
  }
});

// Delete a bookmark
app.delete("/api/bookmarks/:id", requireDb, authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const bookmark = await prisma.bookmark.findUnique({ where: { id } });
    if (!bookmark) return res.status(404).json({ error: "Bookmark not found" });

    if (bookmark.userId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    await prisma.bookmark.delete({ where: { id } });
    res.json({ message: "Bookmark deleted successfully" });
  } catch (error) {
    console.error("Delete Bookmark Error:", error);
    res.status(500).json({ error: "Failed to delete bookmark" });
  }
});

// Update tags for a bookmark
app.put("/api/bookmarks/:id/tags", requireDb, authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { tags } = req.body;
    if (!Array.isArray(tags))
      return res.status(400).json({ error: "tags must be an array" });

    const bookmark = await prisma.bookmark.findUnique({ where: { id } });
    if (!bookmark) return res.status(404).json({ error: "Bookmark not found" });

    if (bookmark.userId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    const updated = await prisma.bookmark.update({
      where: { id },
      data: { tags: JSON.stringify(tags) },
    });

    res.json({
      id: updated.id,
      queryId: updated.queryId,
      tags: JSON.parse(updated.tags),
    });
  } catch (error) {
    console.error("Update Bookmark Tags Error:", error);
    res.status(500).json({ error: "Failed to update tags" });
  }
});

// ==========================================
// 👥 TEAM COLLABORATION API ENDPOINTS
// ==========================================

// Note: GET /api/collaboration/shared and POST /api/collaboration/share are
// served by routes/collaboration.js, which is mounted earlier on the same path.
// The copies that used to live here referenced a sharedQuery model that does not
// exist in prisma/schema.prisma, so they could only ever answer 500.

// Comments for a shared result. The id is the shared workspace id.
app.get(
  "/api/collaboration/comments/:sharedQueryId",
  authenticateToken,
  async (req, res) => {
    try {
      const { sharedQueryId } = req.params;
      const workspace = await prisma.sharedWorkspace.findUnique({
        where: { id: sharedQueryId },
      });
      if (!workspace) {
        return res.status(404).json({ error: "That shared result no longer exists." });
      }
      const access = accessFor(workspace, req.user.id, req.user.email);
      if (!access) {
        return res.status(403).json({ error: "You do not have access to this result." });
      }
      const comments = await prisma.comment.findMany({
        where: { sharedWorkspaceId: sharedQueryId },
        orderBy: { createdAt: "asc" },
      });
      res.json(comments);
    } catch (error) {
      console.error("Fetch Comments Error:", error);
      res.status(500).json({ error: "Failed to fetch comments" });
    }
  },
);

// Add a comment to a shared result. The id is the shared workspace id.
app.post("/api/collaboration/comments", authenticateToken, async (req, res) => {
  try {
    const sharedQueryId = req.body.sharedQueryId || req.body.sharedWorkspaceId;
    const content = String(req.body.content || "").trim();
    if (!sharedQueryId || !content) {
      return res.status(400).json({ error: "A shared result and a comment are required." });
    }
    if (content.length > 2000) {
      return res.status(400).json({ error: "Comments are limited to 2000 characters." });
    }

    const workspace = await prisma.sharedWorkspace.findUnique({
      where: { id: sharedQueryId },
    });
    if (!workspace) {
      return res.status(404).json({ error: "That shared result no longer exists." });
    }
    const access = accessFor(workspace, req.user.id, req.user.email);
    if (!access) {
      return res.status(403).json({ error: "You do not have access to this result." });
    }
    if (!canComment(access)) {
      return res
        .status(403)
        .json({ error: "You have view-only access to this result, so you cannot comment." });
    }

    const comment = await prisma.comment.create({
      data: {
        sharedWorkspaceId: sharedQueryId,
        userId: req.user.id,
        userEmail: req.user.email,
        content,
      },
    });
    res.status(201).json(comment);
  } catch (error) {
    console.error("Add Comment Error:", error);
    res.status(500).json({ error: "Failed to add comment" });
  }
});

// Get last 50 team chat messages
app.get("/api/collaboration/chat", authenticateToken, async (req, res) => {
  try {
    const messages = await prisma.teamChatMessage.findMany({
      take: 50,
      orderBy: { createdAt: "asc" },
    });
    res.json(messages);
  } catch (error) {
    console.error("Fetch Chat Error:", error);
    res.status(500).json({ error: "Failed to fetch chat" });
  }
});

// Send team chat message
app.post("/api/collaboration/chat", authenticateToken, async (req, res) => {
  try {
    const content = String(req.body.content || "").trim();
    if (!content) return res.status(400).json({ error: "A message is required." });
    if (content.length > 2000) {
      return res.status(400).json({ error: "Messages are limited to 2000 characters." });
    }

    const namePart = req.user.email.split("@")[0];
    const userName = namePart.charAt(0).toUpperCase() + namePart.slice(1);

    const chatMsg = await prisma.teamChatMessage.create({
      data: {
        userId: req.user.id,
        userEmail: req.user.email,
        userName,
        content,
      },
    });

    res.status(201).json(chatMsg);
  } catch (error) {
    console.error("Send Chat Error:", error);
    res.status(500).json({ error: "Failed to send message" });
  }
});

// Get team members (users)
app.get("/api/collaboration/members", authenticateToken, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    const formatted = users.map((u) => {
      const namePart = u.email.split("@")[0];
      const name = namePart.charAt(0).toUpperCase() + namePart.slice(1);
      const initials = namePart.slice(0, 2).toUpperCase();

      return {
        id: u.id,
        name,
        email: u.email.replace(/^(.{2}).*(@.*)$/, "$1***$2"),
        avatar: initials,
        role: u.role,
        joinedAt: u.createdAt,
      };
    });

    res.json(formatted);
  } catch (error) {
    console.error("Fetch Members Error:", error);
    res.status(500).json({ error: "Failed to fetch members" });
  }
});

// ==========================================
// 🛡️ GLOBAL JSON ERROR HANDLING (never return HTML/plain text)
// ==========================================

// 404 for unknown /api routes
app.use("/api", (req, res) => {
  res
    .status(404)
    .json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Express error handler — coerces any thrown error into JSON
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err?.message || err);
  res.status(err?.status || 500).json({
    success: false,
    message: err?.message || "Internal Server Error",
  });
});

// Start Server
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (!DB_IS_CONFIGURED) {
      console.warn(
        "⚠️  DATABASE_URL is not properly configured. " +
          "Authentication will fail until you set a real PostgreSQL connection string " +
          "in .env (local) or Vercel Environment Variables (deployed).",
      );
    } else {
      console.log("✅ Database connection configured (DATABASE_URL present).");
    }
  });
}

export default app;
