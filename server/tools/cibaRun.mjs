// CIBA run tool: drives one full backchannel authentication against a real CIBA-capable
// authorization server and narrates each hop (bc-authorize -> poll -> tokens).
import { env } from "./shared.mjs";
import { postForm } from "./httpForm.mjs";

export const cibaRunTool = {
  name: "ciba_run",
  description:
    "Drive one CIBA (Client-Initiated Backchannel Authentication) flow end to end: bc-authorize with login_hint_token and binding_message, then poll the token endpoint. Returns a narrated trace of every hop including pending/slow_down/denied outcomes. The human approval happens out of band while the tool polls.",
  inputSchema: {
    type: "object",
    properties: {
      issuer: { type: "string", description: "Issuer base URL, e.g. https://host:9031" },
      clientId: { type: "string" },
      clientSecret: { type: "string" },
      scope: { type: "string" },
      bindingMessage: { type: "string", description: "2-20 chars shown to the user on the approval device" },
      loginHintToken: { type: "string", description: "JSON string, e.g. {\"sub\":\"demouser\"}" },
      pollSeconds: { type: "number", description: "Total polling budget, default 120" },
      interval: { type: "number", description: "Poll interval seconds, default 5" },
    },
    required: ["issuer", "clientId", "clientSecret", "scope"],
  },
  async run(args) {
    const { issuer, clientId, clientSecret, scope } = args;
    const bindingMessage = args.bindingMessage || "APPROVE-4821";
    const loginHintToken = args.loginHintToken || JSON.stringify({ sub: "demouser" });
    let interval = Math.max(2, args.interval || 5);
    const deadline = Date.now() + (args.pollSeconds || 120) * 1000;
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const trace = [];
    const base = issuer.replace(/\/$/, "");

    const bc = await postForm(
      `${base}/as/bc-authorize.oauth2`,
      { scope, client_id: clientId, binding_message: bindingMessage, login_hint_token: loginHintToken },
      { Authorization: `Basic ${basic}` }
    );
    trace.push({
      hop: "bc-authorize",
      status: bc.status,
      note: bc.body?.auth_req_id ? "auth_req_id issued" : `refused: ${JSON.stringify(bc.body).slice(0, 200)}`,
    });
    if (!bc.body?.auth_req_id) return { error: true, trace };
    const authReqId = bc.body.auth_req_id;
    if (bc.body.interval) interval = Math.max(interval, bc.body.interval);

    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, interval * 1000));
      const tok = await postForm(
        `${base}/as/token.oauth2`,
        { grant_type: "urn:openid:params:grant-type:ciba", auth_req_id: authReqId },
        { Authorization: `Basic ${basic}` }
      );
      if (tok.status === 200) {
        trace.push({ hop: "token", status: 200, note: "approved — tokens issued", token_type: tok.body.token_type });
        return { approved: true, bindingMessage, trace, id_token: tok.body.id_token, access_token: tok.body.access_token };
      }
      const err = tok.body?.error || "unknown";
      if (err === "slow_down") {
        interval += 5;
        trace.push({ hop: "token", status: tok.status, note: `slow_down — backing off to ${interval}s` });
      } else if (err === "authorization_pending") {
        trace.push({ hop: "token", status: tok.status, note: "authorization_pending — waiting for the user" });
      } else {
        trace.push({ hop: "token", status: tok.status, note: `terminal: ${err}` });
        return { error: true, approved: false, refusal: err, trace };
      }
    }
    return { error: true, approved: false, refusal: "timeout", trace };
  },
};
