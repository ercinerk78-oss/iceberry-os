import test from "node:test";
import assert from "node:assert/strict";
import { ParasutClient } from "./client";

test("Paraşüt invoice uses JSON API and accepts provider identifiers only from the real response", async () => {
  const before = process.env.PARASUT_COMPANY_ID; const token = process.env.PARASUT_ACCESS_TOKEN;
  process.env.PARASUT_COMPANY_ID = "company"; process.env.PARASUT_ACCESS_TOKEN = "test-only";
  let body: { data: { relationships: { details: { data: {attributes:{quantity:number}}[] } }; attributes:{currency:string} } } | undefined;
  try {
    const client = new ParasutClient(async (_url, init) => { body = JSON.parse(String(init?.body)); return Response.json({data:{id:"invoice1",attributes:{invoice_no:"INV1",net_total:"120",currency:"TRL"}}}); });
    const result = await client.createSalesInvoice({orderId:"order",orderNumber:"S1",contactExternalId:"contact",currency:"TRY",total:120,lines:[{name:"Bardak",quantity:2,unit:"Adet",unitPrice:50,vatRate:20}]});
    assert.equal(result.id,"invoice1"); assert.equal(body!.data.attributes.currency,"TRL"); assert.equal(body!.data.relationships.details.data[0].attributes.quantity,2);
    await assert.rejects(new ParasutClient(async()=>Response.json({})).createSalesInvoice({orderId:"order",orderNumber:"S1",contactExternalId:"contact",currency:"TRY",total:0,lines:[]}));
  } finally { if(before===undefined)delete process.env.PARASUT_COMPANY_ID; else process.env.PARASUT_COMPANY_ID=before; if(token===undefined)delete process.env.PARASUT_ACCESS_TOKEN; else process.env.PARASUT_ACCESS_TOKEN=token; }
});
