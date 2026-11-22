import http from "node:http";

const PORT = Number(process.env.PPMCP_PORT || 7910);
const HOST = process.env.PPMCP_BIND || "127.0.0.1";

// --- tool registry ---------------------------------------------------------
import { pfGetTool, pfCreateClientTool, pfDeleteClientTool } from "./tools/pfAdmin.mjs";
import { cibaRunTool } from "./tools/cibaRun.mjs";
import { tokenReplayTool } from "./tools/tokenReplay.mjs";
import { mcpConformanceTool } from "./tools/mcpConformance.mjs";

const tools = [pfGetTool, pfCreateClientTool, pfDeleteClientTool, cibaRunTool, tokenReplayTool, mcpConformanceTool];

const TOOLS_LIST = {
  tools: tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  })),
};

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}
function jsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

async function handle(body) {
  const { id, method, params } = body;
  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "ping-provisioning-mcp", version: "0.1.0" },
    });
  }
  if (method === "notifications/initialized" || method === "ping") {
    return jsonRpcResult(id ?? null, {});
  }
  if (method === "tools/list") {
    return jsonRpcResult(id, TOOLS_LIST);
  }
  if (method === "tools/call") {
    const name = params?.name;
    const tool = tools.find((t) => t.name === name);
    if (!tool) return jsonRpcError(id, -32602, `unknown tool: ${name}`);
    try {
      const result = await tool.run(params?.arguments ?? {});
      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: result?.error === true,
      });
    } catch (err) {
      return jsonRpcResult(id, {
        content: [{ type: "text", text: `tool failed: ${err.message}` }],
        isError: true,
      });
    }
  }
  if (method?.startsWith("notifications/")) return null;
  return jsonRpcError(id ?? null, -32601, `method not found: ${method}`);
}

function createServer() {
  return http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, server: "ping-provisioning-mcp", tools: tools.map((t) => t.name) }));
      return;
    }
    if (req.method !== "POST" || req.url !== "/mcp") {
      res.writeHead(404).end();
      return;
    }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify(jsonRpcError(null, -32700, "parse error")));
      return;
    }
    const out = await handle(body);
    if (out === null) {
      res.writeHead(202).end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(out));
  });
}

export async function startServer() {
  const app = createServer();
  await new Promise((resolve) => app.listen(0, HOST, resolve));
  const port = app.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => app.close(resolve)),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = createServer();
  app.listen(PORT, HOST, () => {
    console.log(`ping-provisioning-mcp listening on http://${HOST}:${PORT}/mcp (${tools.length} tools)`);
  });
}
