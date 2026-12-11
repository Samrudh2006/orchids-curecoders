import { PrismaClient } from "@prisma/client";

/**
 * Shared, guarded PrismaClient.
 *
 * If DATABASE_URL is missing or invalid, constructing PrismaClient can throw
 * at module load — which previously crashed the whole server (and produced a
 * plain-text HTML error that broke the frontend's JSON parsing). This module
 * guards against that so the server can still boot and return a clear JSON
 * error from the routes that need the database.
 *
 * All route files and server.js should import Prisma from here so there is a
 * single instance and a single guard.
 */
let prisma;

try {
  prisma = new PrismaClient();
} catch (e) {
  console.error("Failed to initialize PrismaClient:", e?.message || e);
  prisma = null;
}

/**
 * Run database work as a given user, with row level security able to see who is
 * asking. See prisma/migrations/20261211150000_tenant_rls/migration.sql.
 *
 * Everything inside `fn` receives the transaction client, so every statement
 * runs on one connection in one transaction, after app.user_id is set for that
 * transaction only. Reads and writes both go through this.
 *
 * A Prisma client extension that wrapped each operation in a batched
 * transaction was measured against a real Postgres 16 and found unreliable for
 * writes: the read path saw the right user, but the INSERT was still rejected
 * by the policy. The context is explicit here instead.
 *
 * There is no background job in this repository today. Any job added later
 * must run under a service role that bypasses RLS, and must not rely on
 * app.user_id being set: without it these policies match nothing.
 */
export function withTenant(user, fn) {
  if (!prisma) {
    return Promise.reject(new Error("The database is not configured on this deployment."));
  }
  const id = user && user.id ? String(user.id) : "";
  if (!id) {
    return Promise.reject(new Error("No tenant context: this query needs a signed-in user."));
  }
  const email = (user && user.email) || "";
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${id}, true), set_config('app.user_email', ${email}, true)`;
    return fn(tx);
  });
}

export default prisma;
