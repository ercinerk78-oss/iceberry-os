import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { LocalStorageService } from '../src/lib/storage/local-storage.ts';
import { validateMachineFile } from '../src/lib/machines/file-domain.ts';

// Disposable, loopback-only fixture database. Never accepts a database URL.
const runtime = process.env.MACHINE_SANDBOX_RUNTIME;
if (!runtime) throw new Error('MACHINE_SANDBOX_RUNTIME must point to isolated test dependencies.');
const { PGlite } = await import(pathToFileURL(resolve(runtime, '@electric-sql/pglite/dist/index.js')).href);
const { PGLiteSocketServer } = await import(pathToFileURL(resolve(runtime, '@electric-sql/pglite-socket/dist/index.js')).href);
const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 54329, maxConnections: 12 });
let app;
const localFiles = new LocalStorageService();
const fixturePaths = [];
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  app?.kill();
  await socket.stop();
  await db.close();
  for (const file of fixturePaths) await localFiles.remove(file);
}
process.on('SIGINT', () => { void stop(); });
process.on('SIGTERM', () => { void stop(); });
try {
  await db.exec(await readFile('tmp/machine-sandbox/schema.sql', 'utf8'));
  const migration = await readFile('prisma/migrations/20261211100000_consignment_machines/migration.sql', 'utf8');
  const start = migration.indexOf('CREATE SEQUENCE "MachineAssetCodeSequence"');
  if (start < 0) throw new Error('Machine integrity SQL not found.');
  await db.exec(migration.slice(start));
  const faults = await readFile('prisma/migrations/20261211120000_machine_faults/migration.sql', 'utf8');
  const integrity = faults.indexOf('-- Service integrity and default categories');
  if (integrity < 0) throw new Error('Machine service integrity SQL not found.');
  await db.exec(faults.slice(integrity));
  const attachments = await readFile('prisma/migrations/20261211140000_machine_files_alerts/migration.sql', 'utf8');
  const fileIntegrity = attachments.indexOf('-- Machine file and alert integrity');
  if (fileIntegrity < 0) throw new Error('Machine attachment integrity SQL not found.');
  await db.exec(attachments.slice(fileIntegrity));
  await socket.start();
  const url = 'postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable&connection_limit=1&pgbouncer=true';
  const prisma = new PrismaClient({ datasourceUrl: url });
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const passwordHash = `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  try {
    const { loginBudgetStatement, expiredLoginBudgetsStatement } = await import('../src/lib/login-rate-limit.ts');
    await prisma.$executeRaw(expiredLoginBudgetsStatement);
    await prisma.$queryRaw(loginBudgetStatement('sandbox-preflight', 10));
    await prisma.warehouse.create({ data: { id: 'sandbox-warehouse', name: 'Test Merkez Depo', city: 'Antalya' } });
    for (const [id, branchName] of [['sandbox-hotel-a', 'Test Otel A'], ['sandbox-hotel-b', 'Test Otel B']]) {
      await prisma.branch.create({ data: { id, branchName, city: 'Antalya', concept: 'HOTEL', conceptType: 'HOTEL', locationType: 'HOTEL', status: 'ACTIVE' } });
    }
    await prisma.branch.create({ data: { id: 'sandbox-cafe', branchName: 'Test Kafe', city: 'Antalya', concept: 'CAFE', locationType: 'STREET', status: 'ACTIVE' } });
    for (const [id, role] of [['warehouse', 'WAREHOUSE_MANAGER'], ['general', 'GENERAL_MANAGER'], ['assistant', 'GENERAL_MANAGER'], ['branch', 'BRANCH_OWNER']]) {
      await prisma.user.create({ data: { id: `sandbox-${id}`, name: `Test ${id}`, email: `${id}@machine.test`, role, passwordHash } });
    }
    const startedAt = new Date(Date.now() - 86400000);
    await prisma.machineAsset.create({ data: { id: 'sandbox-machine', assetCode: 'ICB-MAK-001', name: 'Test Dondurma Makinesi', brand: 'Test Marka', model: 'Model 1',
      currentLocationType: 'WAREHOUSE', currentWarehouseId: 'sandbox-warehouse', currentLocationLabel: 'Test Merkez Depo', createdAt: startedAt,
      placements: { create: { locationType: 'WAREHOUSE', warehouseId: 'sandbox-warehouse', locationLabel: 'Test Merkez Depo', startedAt } } } });
    const role = await prisma.role.create({ data: { kod: 'TEST_MACHINE_SCOPE', ad: 'Test Otel Sorumlusu', permissions: ['machines.view'] } });
    for (const suffix of ['a', 'b']) {
      await prisma.user.create({ data: { id: `sandbox-manager-${suffix}`, name: `Test Sorumlu ${suffix}`, email: `manager-${suffix}@machine.test`, role: 'FRANCHISE_MANAGER', roleId: role.id, passwordHash } });
      await prisma.branchUser.create({ data: { branchId: `sandbox-hotel-${suffix}`, userId: `sandbox-manager-${suffix}`, role: 'MANAGER' } });
    }
    await prisma.machineAsset.create({ data: { id: 'sandbox-hotel-machine', assetCode: 'ICB-MAK-002', name: 'Test Otel Makinesi', brand: 'Test Marka', model: 'Model 2', currentLocationType: 'HOTEL', currentBranchId: 'sandbox-hotel-a', currentLocationLabel: 'Test Otel A', createdAt: startedAt,
      placements: { create: { locationType: 'HOTEL', branchId: 'sandbox-hotel-a', locationLabel: 'Test Otel A', startedAt } } } });
    await prisma.machineFault.create({ data: { id: 'sandbox-hotel-fault', machineId: 'sandbox-hotel-machine', categoryId: 'machine-cooling', categoryName: 'Soğutma problemi', severity: 'LOW', description: 'Test kapsam arızası', reportedAt: startedAt, lastEventAt: startedAt, stopsOperation: false, locationAtFault: { type: 'HOTEL', label: 'Test Otel A' }, branchIdAtFault: 'sandbox-hotel-a', createdById: 'sandbox-warehouse' } });
    const image = new File([await readFile('public/purchase-order-logo.png')], 'test-photo.png', { type: 'image/png' });
    const metadata = await validateMachineFile(image);
    const stored = await localFiles.save(image); fixturePaths.push(stored.filePath);
    await prisma.machineAttachment.create({ data: { id: 'sandbox-attachment', machineId: 'sandbox-hotel-machine', faultId: 'sandbox-hotel-fault', ...metadata, filePath: stored.filePath, uploadedById: 'sandbox-warehouse' } });
  } finally { await prisma.$disconnect(); }
  // The socket adapter reuses one PostgreSQL session across disconnected clients.
  await db.exec('DEALLOCATE ALL');
  console.log(`LOCAL TEST ONLY http://127.0.0.1:3002/login\nUser: warehouse@machine.test\nPassword: ${password}`);
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3002'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, AUTH_SECRET: randomBytes(48).toString('hex'), CRON_SECRET: 'local-machine-cron-test-only-32-characters', VERCEL: '0', VERCEL_ENV: 'development', BLOB_PRIVATE_STORE_ID: '', BLOB_STORE_ID: '', BLOB_READ_WRITE_TOKEN: '', META_INTEGRATION_ENABLED: 'false' },
  });
  await new Promise((resolveExit, reject) => { app.once('error', reject); app.once('exit', resolveExit); });
} finally { await stop(); }
