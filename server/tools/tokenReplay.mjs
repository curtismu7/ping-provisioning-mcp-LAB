// Stolen-token replay tool: mirrors the stolen-token-replay Postman package against
// stolen-token-LAB (mock, offline by design).
import { postForm, getJson } from "./httpForm.mjs";

export const tokenReplayTool = {
  name: "token_replay",
  description:
    "Replay a captured access token against the stolen-token-LAB mock gateway and report which defences stop it (none / audience / DPoP / mTLS). Pass an existing token and optional DPoP proof, or give a stolen-token-LAB scenario id and the tool fetches the stolen material itself.",
  inputSchema: {
    type: "object",
    properties: {
      labBase: { type: "string", description: "stolen-token-LAB base URL, default http://127.0.0.1:4950" },
      scenario: { type: "string", description: "Scenario id such as S01 when no token is supplied" },
      token: { type: "string", description: "The stolen access token (overrides scenario fetch)" },
      dpop: { type: "string", description: "A captured DPoP proof, if the attacker has one" },
      tool: { type: "string", description: "Tool name to call, default accounts.list" },
    },
  },
  async run(args) {
    const base = (args.labBase || "http://127.0.0.1:4950").replace(/\/$/, "");
    const toolName = args.tool || "accounts.list";
    let token = args.token;
    let dpop = args.dpop;

    if (!token) {
      if (!args.scenario) return { error: true, message: "supply a token or a scenario id" };
      const mat = await postForm(`${base}/api/attack`, { scenario: args.scenario }, { "content-type": "application/json" });
      token = mat.body?.token || mat.body?.accessToken;
      dpop = dpop || mat.body?.dpop || mat.body?.proof;
      if (!token) return { error: true, message: `scenario ${args.scenario} yielded no token: ${JSON.stringify(mat.body).slice(0, 200)}` };
    }

    const attempts = [];
    for (const [label, defences, headers] of [
      ["plain bearer (no defences)", [], { Authorization: `Bearer ${token}`, ...(dpop ? { DPoP: dpop } : {}) }],
      ["audience binding", ["audience"], { Authorization: `Bearer ${token}`, ...(dpop ? { DPoP: dpop } : {}) }],
      ["DPoP", ["dpop"], { Authorization: `Bearer ${token}`, ...(dpop ? { DPoP: dpop } : {}) }],
      ["mTLS binding (simulated)", ["mtls"], { Authorization: `Bearer ${token}` }],
    ]) {
      const res = await postForm(
        `${base}/api/live/call`,
        { tool: toolName, ...(defences.length ? { defences } : {}) },
        { ...headers, "content-type": "application/json" }
      );
      attempts.push({
        defence: label,
        status: res.status,
        blocked: res.status === 401 || res.status === 403,
        detail: JSON.stringify(res.body).slice(0, 200),
      });
    }
    return {
      note: "Simulated lab only — every token here is a mock. 1.1 succeeding IS the lesson when defences are off.",
      tokenShape: token.split(".").length === 3 ? "JWT" : "opaque",
      attempts,
    };
  },
};
