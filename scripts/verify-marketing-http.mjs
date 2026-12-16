import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
const require = createRequire(import.meta.url);
const { encodeReply } = require('next/dist/compiled/react-server-dom-webpack/client.node');
const origin = 'http://127.0.0.1:3003';
const password = process.env.MARKETING_SANDBOX_PASSWORD;
if (!password) throw new Error('Only isolated fixture credentials supported.');
const manifest = JSON.parse(await readFile('.next/server/server-reference-manifest.json', 'utf8'));
const actionId = name => { const row = Object.entries(manifest.node).find(([,value]) => value.exportedName === name); assert.ok(row); return row[0]; };
async function login(email) {
  const form = new FormData(); form.set('email', email); form.set('password', password);
  const response = await fetch(`${origin}/login`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, 'Next-Action': actionId('login') }, body: await encodeReply([{error:''},form]) });
  const cookies = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  await response.text(); assert.ok(cookies); return cookies;
}
async function save(cookie, data) {
  const response = await fetch(`${origin}/marketing-plan`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: cookie, 'Next-Action': actionId('saveMarketingEntry') }, body: await encodeReply([data]) });
  const body = await response.text();
  const json = body.split('\n').map(line=>line.slice(line.indexOf(':')+1)).find(line=>line.startsWith('{"success":'));
  assert.ok(json, `No result: ${response.status}`); return JSON.parse(json);
}
const prisma = new PrismaClient({ datasourceUrl: 'postgresql://postgres:postgres@127.0.0.1:54330/postgres?sslmode=disable&connection_limit=1&pgbouncer=true' });
try {
  const book = new ExcelJS.Workbook(); await book.xlsx.readFile(process.argv[2]);
  const imported = await prisma.marketingPlanEntry.findMany({ where: { sourceKey: { not: null } } });
  assert.equal(imported.length,47);
  for (let r=2;r<=36;r++) { const source=book.worksheets[0].getRow(r); const item=imported.find(v=>v.sourceKey===`iceberry-marketing-2027:event:${r}`); assert.ok(item); assert.equal(item.date.toISOString().slice(0,10),source.getCell(1).value.toISOString().slice(0,10)); for (const [field,col] of [['title',3],['category',4],['featuredProduct',5],['campaignIdea',6],['notes',7]]) assert.equal(item[field],source.getCell(col).value); }
  for (let r=2;r<=13;r++) { const source=book.worksheets[1].getRow(r); const item=imported.find(v=>v.sourceKey===`iceberry-marketing-2027:monthly:${r-1}`); assert.ok(item); for (const [field,col] of [['title',1],['season',2],['featuredProduct',3],['campaignIdea',4],['notes',5]]) assert.equal(item[field],source.getCell(col).value); }
  const general = await login('general@marketing.test');
  const branch = await login('branch@marketing.test');
  const data = { year:2027,month:4,kind:'EVENT',date:'2027-04-10',title:'HTTP isolated marketing test',category:'Test',featuredProduct:'Waffle',campaignIdea:'Test',notes:'Test',season:'',priority:'HIGH' };
  assert.equal((await save(branch,data)).success,false);
  assert.equal((await save(general,{...data,date:'2027-04-31'})).success,false);
  assert.equal((await save(general,data)).success,true);
  const record=await prisma.marketingPlanEntry.findFirstOrThrow({where:{title:data.title}});
  assert.equal((await save(general,{...data,id:record.id,version:0,title:'Updated isolated marketing test'})).success,true);
  assert.equal((await save(general,{...data,id:record.id,version:0,title:'Stale edit'})).success,false);
  assert.equal((await prisma.marketingPlanEntry.findUniqueOrThrow({where:{id:record.id}})).title,'Updated isolated marketing test');
  assert.equal(await prisma.auditLog.count({where:{entityId:record.id}}),2);
  assert.equal((await save(general,{...data,kind:'MONTHLY',date:'',title:'HTTP isolated monthly test'})).success,true);
  const anonymous=await fetch(`${origin}/marketing-plan`,{redirect:'manual'}); assert.ok([302,303,307,308].includes(anonymous.status));
  console.log('PASS: all 47 source rows match Excel, real login/create/update/monthly save, stale rejection, invalid date rejection, branch mutation denial, anonymous redirect and atomic audit. Isolated local PostgreSQL only.');
} finally { await prisma.$disconnect(); }
