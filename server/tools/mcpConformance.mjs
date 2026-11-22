// MCP auth conformance runner: walks the authorization expectations against any MCP
// server and returns a scored, narrated result. Mirrors the mcp-auth-conformance
// Postman package and the mcp-auth-conformance-LAB Probe path (read-only steps only).
import { getJson } from "./httpForm.mjs";

export const mcpConformanceTool = {
  name: "mcp_conformance_run",
  description:
    "Score an MCP server against the MCP authorization expectations: 401 challenge with WWW-Authenticate, RFC 9728 protected resource metadata, RFC 8414 authorization server metadata, DCR/CIMD advertisement, and (with a token) authenticated initialize plus insufficient_scope refusal. Read-only unless you pass a token.",
  inputSchema: {
    type: "object",
    properties: {
      target: { type: "string", description: "MCP server URL, e.g. http://127.0.0.1:4930/mcp" },
      token: { type: "string", description: "Optional bearer token to run the authenticated steps" },
    },
    required: ["target"],
  },
  async run({ target, token }) {
    const checks = [];
    const add = (id, rule, status, pass, evidence) => checks.push({ id, rule, status, pass, evidence });

    // 0. Unauthenticated initialize -> 401 + WWW-Authenticate
    const initBody = JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "conformance", version: "1.0" } },
    });
    // JSON-RPC needs a raw JSON body, not urlencoding — use fetch directly.
    let res0;
    try {
      res0 = await fetch(target, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: initBody,
      });
    } catch (e) {
      return { error: true, message: `target unreachable: ${e.cause?.code || e.message}` };
    }
    const wa = res0.headers.get("www-authenticate") || "";
    const m = wa.match(/resource_metadata="([^"]+)"/);
    add("challenge", "401 with WWW-Authenticate naming resource_metadata", res0.status, res0.status === 401 && !!m, wa || "(no header)");

    // 1. Protected resource metadata
    if (m) {
      const prm = await getJson(m[1]);
      const as0 = prm.body?.authorization_servers?.[0];
      add("prm", "Protected Resource Metadata (RFC 9728) lists authorization_servers", prm.status, prm.status === 200 && !!as0, prm.body || "(unreadable)");
      if (as0) {
        const asUrl = new URL(as0);
        const asMeta = await getJson(`${as0.replace(/\/$/, "")}/.well-known/oauth-authorization-server`);
        add(
          "as_metadata",
          "AS metadata (RFC 8414) advertises authorize + token endpoints",
          asMeta.status,
          asMeta.status === 200 && !!asMeta.body?.authorization_endpoint,
          asMeta.body
            ? {
                authorization_endpoint: asMeta.body.authorization_endpoint,
                registration_endpoint: asMeta.body.registration_endpoint,
                cimd: asMeta.body.client_id_metadata_document_supported,
              }
            : "(unreadable)"
        );
        if (asMeta.body?.registration_endpoint) {
          add("dcr", "Dynamic Client Registration advertised (RFC 7591)", 0, true, asMeta.body.registration_endpoint);
        } else {
          add("dcr", "Dynamic Client Registration advertised (RFC 7591)", 0, false, "no registration_endpoint — DCR absent (informational, CIMD may be the path)");
        }
      }
    } else {
      add("prm", "Protected Resource Metadata (RFC 9728)", 0, false, "skipped — no resource_metadata in challenge");
    }

    // 4. Authenticated steps
    if (token) {
      const auth = await fetch(target, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
        body: initBody,
      });
      add("initialize", "Authenticated initialize returns 200", auth.status, auth.status === 200, auth.status === 200 ? "server capabilities returned" : `status ${auth.status}`);
      const tool = await fetch(target, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "admin_delete_user", arguments: {} } }),
      });
      add(
        "least_privilege",
        "Unauthorized tool call refused with 403 / -32005 insufficient_scope",
        tool.status,
        tool.status === 403,
        (await tool.text()).slice(0, 200)
      );
    } else {
      add("initialize", "Authenticated initialize", 0, null, "NOT TESTED — no token supplied (read-only run)");
    }

    const tested = checks.filter((c) => c.pass !== null);
    const passed = tested.filter((c) => c.pass).length;
    return {
      target,
      summary: `${passed}/${tested.length} checks passed${tested.length < checks.length ? ` (+${checks.length - tested.length} not tested)` : ""}`,
      checks,
      note: "Scorecard mirrors mcp-auth-conformance-LAB: MUST/SHOULD rules, evidence per check, nothing guessed.",
    };
  },
};
