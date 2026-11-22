import { test } from "node:test";
import assert from "node:assert/strict";
import { pfGetTool, pfCreateClientTool } from "../server/tools/pfAdmin.mjs";
import { cibaRunTool } from "../server/tools/cibaRun.mjs";
import { tokenReplayTool } from "../server/tools/tokenReplay.mjs";
import { mcpConformanceTool } from "../server/tools/mcpConformance.mjs";
import { scrub } from "../server/tools/shared.mjs";
import { startServer } from "../server/index.mjs";

test("scrub redacts secret fields recursively", () => {
  const out = scrub({ a: { secret: "x", b: [{ password: "y" }] } });
  assert.equal(out.a.secret, "<redacted>");
  assert.equal(out.a.b[0].password, "<redacted>");
});

test("tools/list shape: every tool has name, description, inputSchema", () => {
  for (const t of [pfGetTool, pfCreateClientTool, cibaRunTool, tokenReplayTool, mcpConformanceTool]) {
    assert.ok(t.name && t.description && t.inputSchema, t.name);
  }
});

test("pf_admin_get without PINGFEDERATE_ADMIN_PASSWORD fails with a clear message", async () => {
  delete process.env.PINGFEDERATE_ADMIN_PASSWORD;
  await assert.rejects(() => pfGetTool.run({ resource: "version" }), /PINGFEDERATE_ADMIN_PASSWORD/);
});

test("token_replay refuses without token or scenario", async () => {
  const res = await tokenReplayTool.run({});
  assert.equal(res.error, true);
});

test("mcp_conformance_run against an unreachable target reports an error", async () => {
  const res = await mcpConformanceTool.run({ target: "http://127.0.0.1:1/mcp" });
  assert.equal(res.error, true);
});

test("server: initialize, tools/list, tools/call over HTTP", async () => {
  process.env.PPMCP_PORT = "0";
  const { url, close } = await startServer();
  try {
    const init = await fetch(`${url}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) }).then((r) => r.json());
    assert.equal(init.result.serverInfo.name, "ping-provisioning-mcp");
    const list = await fetch(`${url}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) }).then((r) => r.json());
    assert.ok(list.result.tools.length >= 5);
    const bad = await fetch(`${url}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope" } }) }).then((r) => r.json());
    assert.equal(bad.error.code, -32602);
    const replay = await fetch(`${url}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "token_replay", arguments: {} } }) }).then((r) => r.json());
    assert.equal(replay.result.isError, true);
  } finally {
    await close();
  }
});
