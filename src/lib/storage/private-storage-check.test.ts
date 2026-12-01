import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { checkPrivateStorage } from "./private-storage-check";

function fixture(anonymousStatus = 403, corrupt = false) {
  let removed = false;
  let content: Buffer = Buffer.alloc(0);
  const client = {
    put: async (pathname: string, bytes: Buffer) => {
      assert.ok(pathname.startsWith("security-checks/"));
      content = bytes;
      return { url: `https://test.private.blob.vercel-storage.com/${pathname}` };
    },
    get: async () => ({ statusCode: 200, stream: new Response(corrupt ? "wrong content" : new Uint8Array(content)).body }),
    del: async () => { removed = true; },
    fetch: async () => new Response(null, { status: anonymousStatus }),
    issueSignedToken: async (options: { operations: string[]; pathname: string; validUntil: number }) => {
      assert.deepEqual(options.operations, ["put"]);
      assert.ok(options.pathname.startsWith("security-checks/"));
      assert.ok(options.validUntil <= Date.now() + 60_000);
      return {};
    },
  } as unknown as NonNullable<Parameters<typeof checkPrivateStorage>[1]>;
  return { client, removed: () => removed };
}

test("storage diagnostics verify actual bytes and always remove their temporary object", async () => {
  const f = fixture();
  const result = await checkPrivateStorage("store_test", f.client);
  assert.equal(result.anonymousStatus, 403);
  assert.equal(result.bytesMatch, true);
  assert.equal(f.removed(), true);
});

test("public access and content corruption fail diagnostics without leaving the check file", async () => {
  for (const f of [fixture(200), fixture(403, true)]) {
    await assert.rejects(() => checkPrivateStorage("store_test", f.client));
    assert.equal(f.removed(), true);
  }
});

test("diagnostics require both settings and user administration permission", () => {
  const action = readFileSync(new URL("../../app/settings/storage/actions.ts", import.meta.url), "utf8");
  const call = action.indexOf("await checkPrivateStorage(");
  for (const permission of ["settings", "users"]) {
    const guard = action.indexOf(`await requirePermission("${permission}")`);
    assert.ok(guard >= 0 && guard < call);
  }
});
