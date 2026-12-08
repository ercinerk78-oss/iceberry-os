import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import config from "../../next.config";

test("tracing only excludes temporary Prisma copies, not runtime assets", () => {
  assert.deepEqual(config.outputFileTracingExcludes, {
    "/*": ["./node_modules/.prisma/client/*.tmp*"],
  });
  const ignores = readFileSync(new URL("../../.vercelignore", import.meta.url), "utf8");
  for (const entry of ["tmp/", "output/", "outputs/", ".next/", ".env", ".env.*"]) {
    assert.ok(ignores.split(/\r?\n/).includes(entry));
  }
  assert.ok(!ignores.split(/\r?\n/).some(line => /^(public|prisma|scripts|src)\//.test(line)));
});

test("storage audit separates cache, unique trace bytes and repeated references", () => {
  const root = mkdtempSync(path.join(tmpdir(), "iceberry-build-audit-"));
  try {
    mkdirSync(path.join(root, "cache"));
    mkdirSync(path.join(root, "dev"));
    writeFileSync(path.join(root, "cache", "test.bin"), Buffer.alloc(20));
    writeFileSync(path.join(root, "dev", "local.bin"), Buffer.alloc(30));
    writeFileSync(path.join(root, "shared.bin"), Buffer.alloc(10));
    for (const file of ["a.nft.json", "b.nft.json"]) {
      writeFileSync(path.join(root, file), JSON.stringify({ files: ["shared.bin", "shared.bin", "missing.bin"] }));
    }
    const result = spawnSync(process.execPath, ["scripts/audit-build-storage.mjs", root], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.traceCount, 2);
    assert.equal(report.build.cacheBytes, 20);
    assert.equal(report.build.developmentBytes, 30);
    assert.equal(report.uniqueTracedBytes, 10);
    assert.equal(report.summedTraceBytes, 20);
    assert.equal(report.missingFiles.length, 1);
    assert.match(report.warning, /NOT Vercel billed/);
    const checked = spawnSync(process.execPath, ["scripts/audit-build-storage.mjs", root, path.join(root, "report.json"), "--check"], { encoding: "utf8" });
    assert.equal(checked.status, 1);
    assert.ok(JSON.parse(checked.stdout).checks.failures.includes("Traced runtime files are missing."));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("quality workflow is read-only and cannot migrate or deploy production", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/quality-checks.yml", import.meta.url), "utf8");
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /node-version: "24"/);
  assert.match(workflow, /VERCEL: "0"/);
  assert.match(workflow, /VERCEL_ENV: development/);
  assert.match(workflow, /audit-build-storage\.mjs .*--check/);
  assert.doesNotMatch(workflow, /\bsecrets\.|pull_request_target:|\bpush:|git push|vercel deploy|migrate deploy/);
});
