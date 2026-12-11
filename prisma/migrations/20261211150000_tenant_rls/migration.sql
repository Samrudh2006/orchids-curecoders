-- Tenant isolation with row level security.
--
-- Every table that hangs off a user is covered. Two are deliberately not:
--
--   "User" and "Waitlist". Sign-in and registration have to read a user row
--   before any user id exists, so a policy keyed on app.user_id would be
--   circular there, and covering them properly needs a second database role
--   with a narrower grant. Their email and role columns are therefore NOT
--   tenant-isolated by RLS. Everything that belongs to a user is.
--
-- Background jobs: none exist in this repository today. Any job added later
-- must run under an explicit service role that bypasses RLS. It must not rely
-- on app.user_id being set: without it these policies match nothing and the
-- job would silently return zero rows.
--
-- The policies read the caller through current_app_user_id() rather than
-- current_setting('app.user_id', true)::uuid directly. The plain cast is a
-- trap: once a pooled connection has run a transaction with a transaction-local
-- setting, the setting reverts to the empty string, and every later query on
-- that connection dies with 'invalid input syntax for type uuid: ""'. That is a
-- 500 on every route, measured on Postgres 16. The nullif turns the empty
-- string into NULL, so a missing context matches nothing instead of erroring.

-- The id columns are text in this schema (Prisma String @default(uuid())), so
-- the helper returns text rather than uuid; comparing text to uuid fails.
CREATE OR REPLACE FUNCTION current_app_user_id() RETURNS text
  LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('app.user_id', true), '')
  $$;

CREATE OR REPLACE FUNCTION current_app_user_email() RETURNS text
  LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('app.user_email', true), '')
  $$;

-- Workspaces and everything inside them.
ALTER TABLE "Workspace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Workspace" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_tenant ON "Workspace"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

ALTER TABLE "SearchQuery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SearchQuery" FORCE ROW LEVEL SECURITY;
CREATE POLICY search_query_tenant ON "SearchQuery"
  USING (EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "SearchQuery"."workspaceId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "SearchQuery"."workspaceId"));

ALTER TABLE "AgentResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgentResult" FORCE ROW LEVEL SECURITY;
CREATE POLICY agent_result_tenant ON "AgentResult"
  USING (EXISTS (SELECT 1 FROM "SearchQuery" q WHERE q.id = "AgentResult"."queryId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "SearchQuery" q WHERE q.id = "AgentResult"."queryId"));

ALTER TABLE "UploadedFile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UploadedFile" FORCE ROW LEVEL SECURITY;
CREATE POLICY uploaded_file_tenant ON "UploadedFile"
  USING (EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "UploadedFile"."workspaceId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "UploadedFile"."workspaceId"));

ALTER TABLE "DocumentChunk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DocumentChunk" FORCE ROW LEVEL SECURITY;
CREATE POLICY document_chunk_tenant ON "DocumentChunk"
  USING (EXISTS (SELECT 1 FROM "UploadedFile" f WHERE f.id = "DocumentChunk"."fileId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "UploadedFile" f WHERE f.id = "DocumentChunk"."fileId"));

-- Directly owned rows.
ALTER TABLE "Bookmark" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Bookmark" FORCE ROW LEVEL SECURITY;
CREATE POLICY bookmark_tenant ON "Bookmark"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- Sharing is the point of this table: the owner sees it, and so does anyone
-- whose email is in the sharedWith list. Both checks are needed, so a share
-- cannot be used to write to a row the caller does not own.
ALTER TABLE "SharedWorkspace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SharedWorkspace" FORCE ROW LEVEL SECURITY;
CREATE POLICY shared_workspace_read ON "SharedWorkspace"
  FOR SELECT
  USING (
    "ownerId" = current_app_user_id()
    OR (current_app_user_email() IS NOT NULL AND "sharedWith"::jsonb ? current_app_user_email())
  );
CREATE POLICY shared_workspace_write ON "SharedWorkspace"
  FOR ALL
  USING ("ownerId" = current_app_user_id())
  WITH CHECK ("ownerId" = current_app_user_id());

ALTER TABLE "Comment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Comment" FORCE ROW LEVEL SECURITY;
CREATE POLICY comment_tenant ON "Comment"
  USING (EXISTS (SELECT 1 FROM "SharedWorkspace" s WHERE s.id = "Comment"."sharedWorkspaceId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "SharedWorkspace" s WHERE s.id = "Comment"."sharedWorkspaceId"));

-- Team chat is a single shared feed by design: every signed-in user reads all
-- of it, and can only write their own messages. This is the one table where
-- isolation is intentionally weaker than the rest.
ALTER TABLE "TeamChatMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeamChatMessage" FORCE ROW LEVEL SECURITY;
CREATE POLICY team_chat_read ON "TeamChatMessage"
  FOR SELECT
  USING (current_app_user_id() IS NOT NULL);
CREATE POLICY team_chat_write ON "TeamChatMessage"
  FOR ALL
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- Report and export routes are addressed by a query id, so they do not know the
-- owner up front. They do NOT use a SECURITY DEFINER function to find it: such a
-- function runs with the definer's privileges but is still subject to FORCE row
-- level security when the definer owns the table, and granting it widely would
-- let any role map an id to an owner. Instead each route tries the contexts it
-- has in turn (the caller's own account, then the anonymous session that made
-- the row, then the legacy shared guest) and reads the row inside that context.
-- A row that belongs to nobody the caller can prove is simply not found.

-- Legacy note: rows written before per-session anonymous accounts live under the
-- shared address guest@curecoders.com and are deliberately left readable by
-- anyone holding the id (see services/exportAccess.js). New anonymous runs go to
-- their own guest+<random>@curecoders.local account and are not open.
