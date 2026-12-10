-- Indexes for the two collaboration tables. Both are additive: no column,
-- row or table is dropped, and every statement is safe to re-run.

-- /api/collaboration/chat reads the newest 50 messages ordered by time.
CREATE INDEX IF NOT EXISTS "TeamChatMessage_createdAt_idx"
  ON "TeamChatMessage" ("createdAt");

-- /api/collaboration/shared lists shared results newest first.
CREATE INDEX IF NOT EXISTS "SharedWorkspace_createdAt_idx"
  ON "SharedWorkspace" ("createdAt");

-- Sharing the same question twice updates the existing row instead of adding one.
CREATE INDEX IF NOT EXISTS "SharedWorkspace_ownerId_query_idx"
  ON "SharedWorkspace" ("ownerId", "query");
