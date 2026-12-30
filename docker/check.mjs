import { request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

function send(host, path, payload, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      "http://127.0.0.1:8080" + path,
      {
        method: payload ? "POST" : "GET",
        headers: { host, "content-type": "application/json", ...headers },
        signal: AbortSignal.timeout(5000),
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    req.end(payload && JSON.stringify(payload));
  });
}
for (let retry = 0; ; retry++) {
  try {
    assert.equal((await send("unknown.invalid", "/")).status, 421);
    break;
  } catch (e) {
    if (retry >= 50 || e.code !== "ECONNREFUSED") throw e;
    await delay(200);
  }
}
for (const path of [
  "/",
  "/index.html",
  "/assets/test.js",
  "/api/config",
  "/api/providers",
]) {
  const result = await send("panel.example.org", path);
  assert.equal(result.status, 403);
  assert.ok(result.headers["content-type"].startsWith("application/json"));
  assert.ok(!result.body.includes(process.env.ADMIN_TOKEN));
}
console.log("OK — Cloudflare Access obrigatório para painel e API.");
