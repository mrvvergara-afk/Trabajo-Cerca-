const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");
(async () => {
  for (const file of [
    "appdeploy_staging/index.ts",
    "appdeploy_staging_backend/index.ts",
  ]) {
    const raw = fs.readFileSync(file, "utf8");
    const route = raw.match(
      /  'GET \/api\/admin\/core-v2\/metrics':[\s\S]*?\n  }\],/,
    )[0];
    const ctx = {
      requireAuth: () => 1,
      requireAdminEmailAllowlist: () => 2,
      ADMIN_EMAILS: [],
      error: (_, code) => ({ code }),
      json: (data) => ({ data }),
      URL,
      URLSearchParams,
      AbortSignal,
      secrets: {
        readSecret: async (name) =>
          name.endsWith("ORIGIN") ? "https://example.org" : "a".repeat(32),
      },
    };
    const [auth, allow, run] = vm.runInNewContext(
      stripTypeScriptTypes("Object.values({" + route + "})[0]"),
      ctx,
    );
    assert.equal(auth, 1);
    assert.equal(allow, 2);
    assert.equal((await run({ query: { window: "bad" } })).code, 400);
    assert.equal((await run({ query: {} })).code, 503);
    ctx.fetch = async () => ({
      ok: true,
      json: async () => ({ schema: 2, generated: 0 }),
    });
    assert.equal((await run({ query: {} })).code, 503);
    ctx.fetch = async (url, options) => {
      assert.equal(options.redirect, "error");
      assert.equal(
        url,
        "https://example.org/api/admin/core-v2/metrics?window=7d&history=1",
      );
      return {
        ok: true,
        json: async () => ({
          schema: 2,
          history: true,
          window: "7d",
          generated: Date.now() / 1000,
          metrics: {},
          details: [],
        }),
      };
    };
    const result = await run({ query: { window: "7d", history: "1" } });
    assert.equal(result.headers["Cache-Control"], "private, no-store");
    console.log(file, "contract OK");
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
