import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

// Isolated, disposable database: no external connection string is accepted.
const runtime = process.env.MACHINE_SANDBOX_RUNTIME;
if (!runtime) throw new Error('Isolated PostgreSQL runtime required.');
const { PGlite } = await import(pathToFileURL(resolve(runtime, '@electric-sql/pglite/dist/index.js')).href);
const { PGLiteSocketServer } = await import(pathToFileURL(resolve(runtime, '@electric-sql/pglite-socket/dist/index.js')).href);
const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 54330, maxConnections: 8 });
let app;
let stopping = false;
async function stop() { if (stopping) return; stopping = true; app?.kill(); await socket.stop(); await db.close(); }
process.on('SIGINT', () => { void stop(); });
process.on('SIGTERM', () => { void stop(); });
try {
  await db.exec(await readFile('tmp/machine-sandbox/schema.sql', 'utf8'));
  await db.exec('DROP TABLE "MarketingPlanEntry"');
  await db.exec(await readFile('prisma/migrations/20261216150000_marketing_plan/migration.sql', 'utf8'));
  await socket.start();
  const url = 'postgresql://postgres:postgres@127.0.0.1:54330/postgres?sslmode=disable&connection_limit=1&pgbouncer=true';
  const prisma = new PrismaClient({ datasourceUrl: url });
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const passwordHash = `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  try {
    const { loginBudgetStatement, expiredLoginBudgetsStatement } = await import('../src/lib/login-rate-limit.ts');
    await prisma.$executeRaw(expiredLoginBudgetsStatement);
    await prisma.$queryRaw(loginBudgetStatement('marketing-preflight', 10));
    for (const [id, role] of [['general', 'GENERAL_MANAGER'], ['branch', 'BRANCH_OWNER'], ['warehouse', 'WAREHOUSE_MANAGER']]) await prisma.user.create({ data: { id: `marketing-${id}`, name: `Test ${id}`, email: `${id}@marketing.test`, role, passwordHash } });
    console.log(`LOCAL TEST ONLY http://127.0.0.1:3003/marketing-plan\nUser: general@marketing.test\nPassword: ${password}\nImported: ${await prisma.marketingPlanEntry.count()} entries`);
  } finally { await prisma.$disconnect(); }
  await db.exec('DEALLOCATE ALL');
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3003'], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, AUTH_SECRET: randomBytes(48).toString('hex'), VERCEL: '0', VERCEL_ENV: 'development', META_INTEGRATION_ENABLED: 'false' } });
  await new Promise((done, reject) => { app.once('error', reject); app.once('exit', done); });
} finally { await stop(); }
