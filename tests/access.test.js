import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair } from "jose";
import { assertion, certs, config, header, issue } from "./access-fixture.js";
import worker from "../src/worker.js";

const origin = "https://panel.test";
const jwks = mock.method(globalThis, "fetch", async (url) => certs(url));
function setup() {
  const env = {
    ...config,
    PANEL_TITLE: "Local",
    ADMIN_TOKEN: "t".repeat(48),
    SESSION_SECRET: "s".repeat(48),
    DASHBOARD_PASSWORD: "p".repeat(48),
    LOGIN_LIMIT: { limit: mock.fn(async () => ({ success: true })) },
    ASSETS: { fetch: mock.fn(async () => new Response("static")) },
    TOPIC: { fetch: mock.fn(async () => Response.json({ devices: [] })) },
  };
  function send(path, jwt, cookie = "") {
    const body =
      path === "/api/login"
        ? { password: env.DASHBOARD_PASSWORD }
        : path.startsWith("/api/admin/")
          ? {}
          : null;
    return worker.fetch(
      new Request(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          Cookie: cookie,
          "Cf-Access-Authenticated-User-Email": "user@example.test",
          ...(jwt ? { [header]: jwt } : {}),
        },
        body: body && JSON.stringify(body),
      }),
      env,
    );
  }
  return { env, send };
}
test("Access • página, recursos e API exigem a asserção antes de qualquer operação", async () => {
  const { env, send } = setup();
  for (const path of [
    "/",
    "/index.html",
    "/assets/app.js",
    "/api/session",
    "/api/login",
    "/api/admin/list",
  ]) {
    for (const jwt of [undefined, "invalid", await issue({ aud: ["other"] })]) {
      const response = await send(path, jwt, "CF_Authorization=" + assertion);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.ok(!response.headers.has("Set-Cookie"));
      assert.ok(!(await response.text()).includes(assertion));
    }
  }
  for (const fn of [env.LOGIN_LIMIT.limit, env.ASSETS.fetch, env.TOPIC.fetch])
    assert.equal(fn.mock.callCount(), 0);
});
test("Access • serve os arquivos e a sessão com assinatura válida e reutiliza o JWKS", async () => {
  const { send } = setup();
  const previous = jwks.mock.callCount();
  for (const path of ["/", "/assets/app.js"]) {
    assert.equal(await (await send(path, assertion)).text(), "static");
  }
  assert.deepEqual(await (await send("/api/session", assertion)).json(), {
    title: "Local",
    authenticated: false,
  });
  assert.ok(jwks.mock.callCount() - previous <= 1);
});
test("Access • rejeita assinatura, emissor, audiência, validade, tipo e identidade inválidos", async () => {
  const { send } = setup();
  const bad = await generateKeyPair("RS256");
  const now = Math.floor(Date.now() / 1000);
  const refused = [await issue({}, bad.privateKey)];
  for (const patch of [
    { iss: "https://other.cloudflareaccess.com" },
    { aud: undefined },
    { exp: now - 1 },
    { exp: undefined },
    { nbf: now + 3600 },
    { type: "org" },
    { sub: undefined },
    { sub: "" },
  ])
    refused.push(await issue(patch));
  for (const token of refused)
    assert.equal((await send("/api/session", token)).status, 403);
});
test("Access • configuração ausente ou inválida e falha do serviço de chaves bloqueiam a entrada", async () => {
  const { env, send } = setup();
  for (const patch of [
    { ACCESS_TEAM_DOMAIN: undefined },
    { ACCESS_AUD: "" },
    { ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com.evil.test" },
  ]) {
    Object.assign(env, config, patch);
    assert.equal((await send("/", assertion)).status, 503);
  }
  Object.assign(env, config, {
    ACCESS_TEAM_DOMAIN: "unavailable.cloudflareaccess.com",
  });
  assert.equal((await send("/", assertion)).status, 503);
  assert.equal(env.ASSETS.fetch.mock.callCount(), 0);
});
test("Access • sessão local permanece vinculada ao titular mesmo após renovar o JWT", async () => {
  const { send, env } = setup();
  const login = await send("/api/login", assertion);
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await send("/api/admin/list", undefined, cookie)).status, 403);
  assert.equal(
    (await send("/api/admin/list", await issue({ sub: "other" }), cookie))
      .status,
    401,
  );
  assert.equal(
    (await send("/api/admin/list", await issue({ exp: 0 }), cookie)).status,
    403,
  );
  assert.equal(
    (await send("/api/admin/list", await issue({ jti: "renewed" }), cookie))
      .status,
    200,
  );
  assert.equal(env.TOPIC.fetch.mock.callCount(), 1);
  const [request] = env.TOPIC.fetch.mock.calls[0].arguments;
  for (const key of [header, "cookie", "Cf-Access-Authenticated-User-Email"])
    assert.ok(!request.headers.has(key));
});
