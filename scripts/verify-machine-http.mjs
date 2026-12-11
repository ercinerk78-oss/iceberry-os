import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { LocalStorageService } from '../src/lib/storage/local-storage.ts';
const require = createRequire(import.meta.url);
const { encodeReply } = require('next/dist/compiled/react-server-dom-webpack/client.node');
const origin = 'http://127.0.0.1:3002';
const password = process.env.MACHINE_SANDBOX_PASSWORD;
if (!password) throw new Error('Local sandbox fixture password required. Production is not supported.');
const manifest = JSON.parse(await readFile('.next/server/server-reference-manifest.json', 'utf8'));
function actionId(name, filename) {
  const entry = Object.entries(manifest.node).find(([, value]) => value.exportedName === name && value.filename === filename);
  assert.ok(entry, `Built action ${name} missing`); return entry[0];
}
const loginId = actionId('login', 'src/app/login/actions.ts');
const uploadId = actionId('machineFileAction', 'src/app/warehouse/machines/actions.ts');
const grantId = actionId('updateMachineManagementAccess', 'src/app/settings/users/actions.ts');
async function login(email) {
  const form = new FormData(); form.set('email', email); form.set('password', password);
  const response = await fetch(`${origin}/login`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, 'Next-Action': loginId }, body: await encodeReply([{ error: '' }, form]) });
  const cookies = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  assert.ok(cookies, `Fixture login failed (${response.status})`);
  await response.text(); return cookies;
}
async function upload(cookie, files, faultId = '') {
  const form = new FormData(); form.set('machineId', 'sandbox-machine'); form.set('faultId', faultId);
  for (const file of files) form.append('files', file);
  const response = await fetch(`${origin}/warehouse/machines?id=sandbox-machine`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: cookie, 'Next-Action': uploadId }, body: await encodeReply([form]) });
  const body = await response.text();
  const result = body.split('\n').map(line => line.slice(line.indexOf(':') + 1)).find(line => line.startsWith('{"ok":'));
  assert.ok(result, `Action returned no result (${response.status})`); return JSON.parse(result);
}
const prisma = new PrismaClient({ datasourceUrl: 'postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable&connection_limit=1&pgbouncer=true' });
const ownFiles = [];
try {
  const cookie = await login('warehouse@machine.test');
  const png = await readFile('public/purchase-order-logo.png');
  const book = await PDFDocument.create(); book.addPage().drawText('Iceberry isolated upload test'); const pdf = Buffer.from(await book.save());
  const result = await upload(cookie, [new File([png], 'machine-test-photo.png', { type: 'image/png' }), new File([pdf], 'machine-test-document.pdf', { type: 'application/pdf' })]);
  assert.equal(result.ok, true, result.message);
  const files = await prisma.machineAttachment.findMany({ where: { machineId: 'sandbox-machine', uploadedById: 'sandbox-warehouse' } });
  ownFiles.push(...files.map(file => file.filePath)); assert.equal(files.length, 2);
  for (const file of files) {
    const response = await fetch(`${origin}/api/machines/attachments/${file.id}`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200); assert.match(response.headers.get('content-disposition'), /^attachment/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
    assert.ok(bytes.equals(file.mimeType === 'image/png' ? png : pdf));
    const anonymous = await fetch(`${origin}/api/machines/attachments/${file.id}`, { redirect: 'manual' });
    assert.equal(anonymous.status, 307);
  }
  const fake = await upload(cookie, [new File(['<script>bad</script>'], 'fake.png', { type: 'image/png' })]);
  assert.equal(fake.ok, false); assert.match(fake.message, /uyumlu/);
  const mismatch = await upload(cookie, [new File([png], 'wrong-machine.png', { type: 'image/png' })], 'sandbox-hotel-fault');
  assert.equal(mismatch.ok, false); assert.match(mismatch.message, /ait değil/);
  const scopedCookie = await login('manager-a@machine.test');
  const denied = await upload(scopedCookie, [new File([png], 'denied.png', { type: 'image/png' })]);
  assert.equal(denied.ok, false);
  assert.equal(await prisma.machineAttachment.count({ where: { machineId: 'sandbox-machine' } }), 2);
  const general = await login('general@machine.test');
  const assistant = await login('assistant@machine.test');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: 'sandbox-general' } })).machineManagementAccess, false);
  const grant = new FormData(); grant.set('machineManagementAccess', 'on'); grant.set('expected', 'false');
  const granted = await fetch(`${origin}/settings/users`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: general, 'Next-Action': grantId }, body: await encodeReply(['sandbox-general', grant]) });
  await granted.text(); assert.ok(granted.status < 400);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: 'sandbox-general' } })).machineManagementAccess, true);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: 'sandbox-assistant' } })).machineManagementAccess, false);
  assert.ok(await prisma.auditLog.findFirst({ where: { entityId: 'sandbox-general', action: 'MACHINE_ACCESS_CHANGED' } }));
  const renewed = await login('general@machine.test');
  const generalUpload = await upload(renewed, [new File([png], 'general-manager-test.png', { type: 'image/png' })]);
  assert.equal(generalUpload.ok, true, generalUpload.message);
  const generalFiles = await prisma.machineAttachment.findMany({ where: { machineId: 'sandbox-machine', uploadedById: 'sandbox-general' } });
  ownFiles.push(...generalFiles.map(file => file.filePath)); assert.equal(generalFiles.length, 1);
  assert.equal((await upload(assistant, [new File([png], 'assistant-denied.png', { type: 'image/png' })])).ok, false);
  console.log('PASS: account-specific General Manager grant, audit, renewed login and authorized upload; second General Manager stays read-only.');
  console.log('PASS: real fixture login, multipart PDF+PNG action, metadata persistence, byte-identical protected download, anonymous denial, forged content rejection, cross-machine fault rejection and unauthorized mutation denial. Loopback sandbox only.');
} finally {
  const storage = new LocalStorageService();
  for (const path of ownFiles) await storage.remove(path);
  await prisma.$disconnect();
}
