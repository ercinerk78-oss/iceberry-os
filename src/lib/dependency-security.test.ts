import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { PassThrough, Readable } from "node:stream";
import ExcelJS from "exceljs";
import * as blob from "@vercel/blob";
import * as blobClient from "@vercel/blob/client";
import { loadConfigFromFile } from "@prisma/config";

const require = createRequire(new URL("../../package.json", import.meta.url));
function installedVersion(loader: NodeJS.Require, name: string) {
  let directory = dirname(loader.resolve(name));
  while (directory !== dirname(directory)) {
    const file = join(directory, "package.json");
    if (existsSync(file)) {
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      if (manifest.name === name) return String(manifest.version);
    }
    directory = dirname(directory);
  }
  throw new Error(`Package manifest not found: ${name}`);
}

test("security overrides resolve patched helpers without replacing the main database, storage or Excel APIs", () => {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const patched = { semver: new Set(["6.3.2", "7.8.6"]), effect: new Set(["3.22.6"]), zod: new Set(["4.6.7"]), unzipper: new Set(["0.12.5"]), "deepmerge-ts": new Set(["8.0.0"]) };
  for (const [path, record] of Object.entries(lock.packages) as [string, { version?: string }][]) {
    const name = path.split("/node_modules/").at(-1)?.replace(/^node_modules\//, "");
    if (name && name in patched) assert.ok(patched[name as keyof typeof patched].has(record.version!), `${path}: ${record.version}`);
  }
  const configRequire = createRequire(require.resolve("@prisma/config"));
  const excelRequire = createRequire(require.resolve("exceljs"));
  const oidcRequire = createRequire(require.resolve("@vercel/oidc"));
  const cliRequire = createRequire(oidcRequire.resolve("@vercel/cli-config"));
  assert.equal(installedVersion(configRequire, "effect"), "3.22.6");
  assert.equal(installedVersion(configRequire, "deepmerge-ts"), "8.0.0");
  assert.equal(installedVersion(excelRequire, "unzipper"), "0.12.5");
  assert.equal(installedVersion(excelRequire, "uuid"), "11.1.1");
  assert.equal(installedVersion(cliRequire, "zod"), "4.6.7");
  assert.equal(lock.packages["node_modules/prisma"].version, "6.19.0");
  assert.equal(installedVersion(require, "@prisma/client"), "6.19.0");
  assert.equal(installedVersion(require, "@vercel/blob"), "2.9.0");
  assert.equal(installedVersion(require, "exceljs"), "4.4.0");
  assert.match(readFileSync("next.config.ts", "utf8"), /serverExternalPackages: \["unzipper"\]/);
  assert.equal(lock.packages["node_modules/@aws-sdk/client-s3"], undefined);
});

test("Excel conditional formatting retains valid unique extension IDs with patched UUID", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Marj");
  sheet.addRows([["Marj"], [20], [30], [40]]);
  for (const ref of ["A2:A3", "A4"]) {
    sheet.addConditionalFormatting({ ref, rules: [{ type: "iconSet", iconSet: "3Stars", priority: 1,
      cfvo: [{ type: "percent", value: 0 }, { type: "percent", value: 33 }, { type: "percent", value: 67 }] }] });
  }
  const buffer = await book.xlsx.writeBuffer();
  const excelRequire = createRequire(require.resolve("exceljs"));
  const zip = await excelRequire("unzipper").Open.buffer(Buffer.from(buffer));
  const entry = zip.files.find((file: { path: string }) => file.path === "xl/worksheets/sheet1.xml");
  assert.ok(entry);
  const xml = (await entry.buffer()).toString("utf8");
  const ids = [...xml.matchAll(/<x14:cfRule[^>]*id="(\{[^\"]+\})"/g)].map(match => match[1]);
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^\{[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}$/i);
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(buffer);
  assert.equal(restored.getWorksheet("Marj")!.getCell("A3").value, 30);
});

test("Excel's patched UUID rejects undersized output buffers without partial writes", () => {
  const excelRequire = createRequire(require.resolve("exceljs"));
  const uuid = excelRequire("uuid");
  for (const method of ["v3", "v5", "v6"]) {
    const buffer = new Uint8Array(8).fill(170);
    const before = buffer.slice();
    assert.throws(() => method === "v6" ? uuid[method]({}, buffer, 4) : uuid[method]("test", uuid[method].DNS, buffer, 4), RangeError);
    assert.deepEqual(buffer, before);
  }
});

test("Prisma's patched merger preserves nested configuration and safely merges cycles", () => {
  const configRequire = createRequire(require.resolve("@prisma/config"));
  const { deepmerge } = configRequire("deepmerge-ts");
  assert.deepEqual(deepmerge({ migrations: { path: "prisma/migrations" }, flags: [1] }, { migrations: { seed: "tsx prisma/seed.ts" }, flags: [2] }), {
    migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" }, flags: [1, 2],
  });
  const left: { self?: unknown } = {};
  const right: { self?: unknown } = {};
  left.self = left;
  right.self = right;
  const merged = deepmerge(left, right);
  assert.equal(merged.self, merged);
});

test("Prisma loads the real project configuration without connecting to a database", async () => {
  const keys = ["DATABASE_URL", "DIRECT_URL", "DATABASE_DIRECT_URL"] as const;
  const previous = keys.map(key => process.env[key]);
  try {
    process.env.DATABASE_URL = "postgresql://validation:validation@127.0.0.1:1/validation";
    process.env.DIRECT_URL = process.env.DATABASE_URL;
    delete process.env.DATABASE_DIRECT_URL;
    const result = await loadConfigFromFile({ configRoot: process.cwd() });
    assert.equal(result.error, undefined);
    assert.ok(result.config);
    assert.match(result.config.schema!, /prisma[\\/]schema\.prisma$/);
    assert.match(result.config.migrations!.path!, /prisma[\\/]migrations$/);
    assert.equal(result.config.migrations!.seed, "tsx prisma/seed.ts");
    // Prisma 6 resolves URLs from the schema when no engine is explicitly set.
    assert.equal(result.config.engine, undefined);
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});

test("Excel buffer roundtrip preserves Turkish names, leading-zero SKU, prices, formula and formatting", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Ürünler");
  sheet.addRow(["SKU", "Ürün", "Miktar", "Fiyat", "Toplam"]);
  sheet.addRow(["001", "Çilek Yoğurt Karışımı", 12, 99.9, { formula: "C2*D2", result: 1198.8 }]);
  sheet.getCell("A2").numFmt = "@";
  sheet.getCell("D2").numFmt = "#,##0.00";
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(await book.xlsx.writeBuffer());
  const row = restored.getWorksheet("Ürünler")!.getRow(2);
  assert.equal(row.getCell(1).value, "001");
  assert.equal(row.getCell(2).value, "Çilek Yoğurt Karışımı");
  assert.equal(row.getCell(3).value, 12);
  assert.equal(row.getCell(4).value, 99.9);
  assert.equal(row.getCell(4).numFmt, "#,##0.00");
  assert.deepEqual(row.getCell(5).value, { formula: "C2*D2", result: 1198.8 });
});

test("Excel streaming writer and reader remain compatible with the scoped ZIP-reader update", async () => {
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on("data", chunk => chunks.push(Buffer.from(chunk)));
  const writer = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: output, useSharedStrings: false });
  const sheet = writer.addWorksheet("Sayım");
  for (const row of [["SKU", "Miktar"], ["001", 12], ["049", 50]]) sheet.addRow(row).commit();
  sheet.commit();
  await writer.commit();
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([Buffer.concat(chunks)]), { sharedStrings: "cache", worksheets: "emit" });
  const rows: unknown[][] = [];
  for await (const sheet of reader) for await (const row of sheet) rows.push([row.getCell(1).value, row.getCell(2).value]);
  assert.deepEqual(rows, [["SKU", "Miktar"], ["001", 12], ["049", 50]]);
});

test("private Blob and presigned upload interfaces remain available with the patched validation helper", () => {
  for (const name of ["get", "put", "del", "list", "issueSignedToken"] as const) assert.equal(typeof blob[name], "function");
  assert.equal(typeof blobClient.handleUploadPresigned, "function");
  assert.equal(typeof blobClient.uploadPresigned, "function");
  const oidcRequire = createRequire(require.resolve("@vercel/oidc"));
  const config = oidcRequire("@vercel/cli-config") as { telemetryConfigSchema: { safeParse(value: unknown): { success: boolean } } };
  assert.equal(config.telemetryConfigSchema.safeParse({ enabled: false }).success, true);
  assert.equal(config.telemetryConfigSchema.safeParse({ enabled: "invalid" }).success, false);
});
