// Small form-POST helper shared by the CIBA tool.
import { env } from "./shared.mjs";

export async function postForm(rawUrl, params, headers = {}) {
  const { default: httpsMod } = await import("node:https");
  const { default: httpMod } = await import("node:http");
  const url = new URL(rawUrl);
  const mod = url.protocol === "http:" ? httpMod : httpsMod;
  const body = new URLSearchParams(params).toString();
  return new Promise((resolve, reject) => {
    const req = mod.request(url, { method: "POST", rejectUnauthorized: env("CIBA_TLS_INSECURE", "1") === "1" }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on("error", reject);
    req.setHeader("Content-Type", "application/x-www-form-urlencoded");
    req.setHeader("Content-Length", Buffer.byteLength(body));
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    req.write(body);
    req.end();
  });
}

export async function getJson(rawUrl, headers = {}) {
  const { default: httpsMod } = await import("node:https");
  const { default: httpMod } = await import("node:http");
  const url = new URL(rawUrl);
  const mod = url.protocol === "http:" ? httpMod : httpsMod;
  return new Promise((resolve, reject) => {
    const req = mod.request(url, { method: "GET" }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on("error", reject);
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    req.end();
  });
}
