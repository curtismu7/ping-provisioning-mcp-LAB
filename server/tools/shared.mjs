// Shared helpers: PingFederate Admin REST call + secret redaction.
import https from "node:https";
import http from "node:http";

const SECRET_FIELDS = new Set(["secret", "encryptedSecret", "password", "encryptedPassword", "clientSecret"]);

export function scrub(v) {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_FIELDS.has(k) ? "<redacted>" : scrub(x)]));
  }
  return v;
}

export function env(name, fallback) {
  return process.env[name] ?? fallback;
}

export function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name} — set it in the environment or the run's .env beside the compose file`);
  return v;
}

export function pfFetch(method, path, body) {
  const base = env("PINGFEDERATE_ADMIN_API_BASE", "https://local.ping-devops.com:9999/pf-admin-api/v1");
  const user = env("PINGFEDERATE_ADMIN_USER", "Administrator");
  const pass = requireEnv("PINGFEDERATE_ADMIN_PASSWORD");
  const url = new URL(`${base.replace(/\/$/, "")}/${path}`);
  const mod = url.protocol === "http:" ? http : https;
  const auth = Buffer.from(`${user}:${pass}`).toString("base64");
  const payload = body === undefined ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = mod.request(url, { method, rejectUnauthorized: env("PINGFEDERATE_ADMIN_TLS_INSECURE", "1") === "1" }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, body: scrub(parsed) });
      });
    });
    req.on("error", reject);
    req.setHeader("Authorization", `Basic ${auth}`);
    req.setHeader("X-XSRF-Header", "PingFederate");
    if (payload !== null) {
      req.setHeader("Content-Type", "application/json");
      req.write(payload);
    }
    req.end();
  });
}
