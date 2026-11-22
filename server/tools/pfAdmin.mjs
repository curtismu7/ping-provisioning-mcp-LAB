// PingFederate Admin API tools: read-only GET + scoped client create/delete.
// Mirrors the pf-admin-config Postman package and dev_mcp pfGet precedent.
import { pfFetch } from "./shared.mjs";

const RESOURCES = {
  version: "version",
  clients: "oauth/clients",
  cimdPolicies: "oauth/cimd/policies",
  cimdSettings: "oauth/cimd/settings",
  jwtBearerGrantProcessors: "oauth/jwtBearerGrantProcessors",
  tokenExchangeProcessorPolicies: "oauth/tokenExchange/processor/policies",
  cibaSettings: "oauth/cibaServerPolicy/settings",
  cibaRequestPolicies: "oauth/cibaServerPolicy/requestPolicies",
  outOfBandAuthPlugins: "oauth/outOfBandAuthPlugins",
  scopes: "oauth/authServerSettings/scopes/commonScopes",
  accessTokenManagers: "oauth/accessTokenManagers",
};

export const pfGetTool = {
  name: "pf_admin_get",
  description:
    "Read-only GET of a PingFederate Admin API resource: version, clients, CIMD policies/settings, JWT bearer grant processors, token-exchange processor policies, CIBA settings/policies, out-of-band auth plugins, scopes, access token managers. Secrets are redacted.",
  inputSchema: {
    type: "object",
    properties: {
      resource: { type: "string", enum: Object.keys(RESOURCES) },
      id: { type: "string", pattern: "^[\\w.-]+$", description: "Fetch one item by id instead of the list" },
    },
    required: ["resource"],
  },
  async run({ resource, id }) {
    const data = await pfFetch("GET", RESOURCES[resource] + (id ? `/${id}` : ""));
    return { resource, status: data.status, data: data.body };
  },
};

export const pfCreateClientTool = {
  name: "pf_admin_create_client",
  description:
    "Create an OAuth client in PingFederate (auth code + client_credentials + refresh by default, Postman callback). Secrets are never returned.",
  inputSchema: {
    type: "object",
    properties: {
      clientId: { type: "string", pattern: "^[\\w-]+$" },
      secret: { type: "string" },
      redirectUris: { type: "array", items: { type: "string" } },
      grantTypes: { type: "array", items: { type: "string" } },
    },
    required: ["clientId", "secret"],
  },
  async run({ clientId, secret, redirectUris, grantTypes }) {
    const body = {
      clientId,
      name: `${clientId}`,
      secret,
      grantTypes: grantTypes ?? ["authorization_code", "client_credentials", "refresh_token"],
      redirectUris: redirectUris ?? ["https://oauth.pstmn.io/v1/callback"],
      restrictToDefaultAccessTokenManager: true,
      enabled: true,
      clientAuthentication: "SECRET_BASIC",
    };
    const res = await pfFetch("POST", "oauth/clients", body);
    if (res.status === 409 || res.status === 400 || res.status === 422) {
      return { created: false, note: "client may already exist", status: res.status, body: res.body };
    }
    return { created: res.status === 201, status: res.status, clientId };
  },
};

export const pfDeleteClientTool = {
  name: "pf_admin_delete_client",
  description: "Delete an OAuth client from PingFederate by id (teardown).",
  inputSchema: {
    type: "object",
    properties: { clientId: { type: "string", pattern: "^[\\w.-]+$" } },
    required: ["clientId"],
  },
  async run({ clientId }) {
    const res = await pfFetch("DELETE", `oauth/clients/${clientId}`);
    return { deleted: res.status === 204, status: res.status };
  },
};
