# ping-provisioning-mcp-LAB

An MCP server that exposes the `ping-postman-packages` flows as **agent-callable tools** —
the same PingFederate / CIBA / stolen-token / MCP-conformance sequences, driven by an AI
agent that can reason mid-flow.

Repo: https://github.com/curtismu7/ping-provisioning-mcp-LAB
Companion collections: https://github.com/curtismu7/ping-postman-packages

## Tools

| Tool | What it does | Real or mock |
|---|---|---|
| `pf_admin_get` | Read-only GET of PingFederate Admin API resources (clients, CIMD, token-exchange policies, CIBA settings, ATMs, scopes). Secrets redacted. | Real PF admin API |
| `pf_admin_create_client` / `pf_admin_delete_client` | Provision / tear down one OAuth client (the pf-admin-config collection, automated) | Real PF admin API |
| `ciba_run` | Drive one full CIBA flow: `bc-authorize` → poll → tokens, with a narrated trace (`authorization_pending`, `slow_down`, denials). The human approval happens out of band while it polls. | Real CIBA-enabled AS |
| `token_replay` | Replay a stolen token against stolen-token-LAB's mock gateway with each defence on/off and report which stop it. | Mock (the lab is offline by design) |
| `mcp_conformance_run` | Score an MCP server against the MCP authorization expectations: 401 challenge, RFC 9728 / 8414 metadata, DCR/CIMD advertisement, authenticated initialize, `insufficient_scope` refusal. Read-only without a token. | Real (read-only probe) or mock |

## Run

```bash
npm install
npm test
npm start                    # http://127.0.0.1:7910/mcp (MCP over streamable HTTP)
```

Docker (OrbStack):

```bash
docker compose -f deploy/docker-compose.yml up --build -d
```

Real-credential tools (`pf_admin_*`, `ciba_run`) refuse to start a call until configured:
set `PINGFEDERATE_ADMIN_PASSWORD` (and optionally `PINGFEDERATE_ADMIN_API_BASE`,
`PINGFEDERATE_ADMIN_USER`) in the `.env` beside the compose file or your shell. Secrets
are never returned by any tool output — every response is scrubbed
(`secret`, `password`, `encryptedSecret`, … → `<redacted>`).

## Connect a client

Any MCP client that speaks streamable HTTP:

```json
{ "ping-provisioning-mcp": { "url": "http://127.0.0.1:7910/mcp" } }
```

Health: `GET http://127.0.0.1:7910/health` lists the tools.

## Tests

```bash
npm test   # node --test: redaction, tool schemas, HTTP initialize/tools/list/tools/call,
           # unreachable-target handling, missing-credential refusal
```
