// Carried over from the retired Cure.coders repository.
//
// Turns row-level security on for every tenant table. This only flips the
// table flags; the policies that make RLS useful live in
// prisma/migrations/20261211150000_tenant_rls. Apply that migration first
// (scripts/apply-tenant-rls.sh), otherwise tables end up with RLS on and no
// policy, which denies every non-owner read.
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function enableRLS() {
  const tables = [
    'User',
    'Workspace',
    'SearchQuery',
    'DocumentChunk',
    'AgentResult',
    'Bookmark',
    'SharedWorkspace',
    'Comment',
    'TeamChatMessage',
    'UploadedFile'
  ];
  
  for (const table of tables) {
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE public."${table}" ENABLE ROW LEVEL SECURITY;`);
      console.log(`Enabled RLS on ${table}`);
    } catch (e) {
      console.error(`Failed on ${table}:`, e.message);
    }
  }
}

enableRLS().catch(console.error).finally(() => prisma.$disconnect());
