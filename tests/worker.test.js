import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import worker from "../src/worker.js";

import { assertion, certs, config, header } from "./access-fixture.js";
mock.method(globalThis, "fetch", async (url) => certs(url));

const origin = "https://example.test";
const token = () => randomBytes(32).toString("hex");
const device = "a".repeat(32),
  id = "b".repeat(32),
  code = "c".repeat(32);
const expires = 2000000000;
const topic = {
  name: "noticias-1",
  ttlSeconds: 86400,
  enabled: true,
  once: false,
  publisherIds: ["principal"],
};
const ok = { ok: true };
const cases = [
  ["topics/list", {}, 200, { topics: [topic] }],
  ["topics/create", topic, 201, ok],
  ["topics/update", { name: topic.name, once: true }, 200, ok],
  ["topics/disable", { name: topic.name }, 200, ok],
  ["list", {}, 200, { devices: [{ id: device, pending: null, confirmed: 1 }] }],
  ["pair", {}, 200, { code, expires }],
  ["approve", { device }, 200, ok],
  ["revoke", { device }, 200, ok],
  ["test", { device }, 201, { id, expires }],
  ["receipt", { device, id }, 200, { opened: true }],
];
function setup() {
  const env = {
    ...config,
    PANEL_TITLE: "Central",
    DASHBOARD_PASSWORD: token(),
    ADMIN_TOKEN: token(),
    SESSION_SECRET: token(),
    LOGIN_LIMIT: { limit: mock.fn(async () => ({ success: true })) },
    TOPIC: { fetch: mock.fn(async () => Response.json(ok)) },
  };
  function request(path, data = {}, cookie = "", options = {}) {
    const method = options.method || "POST";
    return worker.fetch(
      new Request(origin + "/api/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          [header]: assertion,
          Cookie: cookie,
          "CF-Connecting-IP": "192.0.2.1",
          ...options.headers,
        },
        body:
          method === "GET" ? undefined : (options.raw ?? JSON.stringify(data)),
      }),
      env,
    );
  }
  async function login() {
    const r = await request("login", { password: env.DASHBOARD_PASSWORD });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie");
    for (const attr of [
      "__Host-",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Path=/",
      "Max-Age=1800",
    ])
      assert.ok(cookie.includes(attr));
    return cookie.split(";")[0];
  }
  return { env, request, login };
}
test("sessão, identidade visual e saída", async () => {
  const { env, request, login } = setup();
  const get = async (cookie) =>
    (await request("session", {}, cookie, { method: "GET" })).json();
  assert.deepEqual(await get(""), { title: "Central", authenticated: false });
  const cookie = await login();
  assert.equal((await get(cookie)).authenticated, true);
  for (const invalid of ["", "fake", cookie + "x", cookie.slice(0, -3)])
    assert.equal((await get(invalid)).authenticated, false);
  const r = await request("logout", {}, cookie);
  assert.match(r.headers.get("set-cookie"), /Max-Age=0/);
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.equal(
    (await request("logout", {}, cookie, { method: "GET" })).status,
    405,
  );
  assert.equal(
    (
      await request("logout", {}, cookie, {
        headers: { Origin: "https://outsider.test" },
      })
    ).status,
    403,
  );
  env.SESSION_SECRET = token();
  assert.equal((await get(cookie)).authenticated, false);
});
test("validade de 30 minutos e rotação da senha", async (t) => {
  const { env, request, login } = setup();
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const cookie = await login();
  const valid = async () =>
    (await (await request("session", {}, cookie, { method: "GET" })).json())
      .authenticated;
  assert.ok(await valid());
  const prev = env.DASHBOARD_PASSWORD;
  env.DASHBOARD_PASSWORD = token();
  assert.equal(await valid(), false);
  env.DASHBOARD_PASSWORD = prev;
  t.mock.timers.tick(1800000);
  assert.equal(await valid(), false);
});
test("autenticação recusa senha incorreta, abuso e configuração incompleta", async () => {
  const { env, request } = setup();
  for (const password of ["", token(), env.ADMIN_TOKEN, null]) {
    const r = await request("login", { password });
    assert.equal(r.status, 401);
    assert.ok(!r.headers.has("set-cookie"));
  }
  env.LOGIN_LIMIT.limit = async () => ({ success: false });
  assert.equal(
    (await request("login", { password: env.DASHBOARD_PASSWORD })).status,
    429,
  );
  for (const field of [
    "DASHBOARD_PASSWORD",
    "SESSION_SECRET",
    "ADMIN_TOKEN",
    "LOGIN_LIMIT",
    "TOPIC",
  ]) {
    const ctx = setup();
    delete ctx.env[field];
    assert.equal(
      (await ctx.request("login", { password: ctx.env.DASHBOARD_PASSWORD }))
        .status,
      503,
    );
  }
});
test("as rotas aceitam somente JSON local, sem redirecionamento ou proxy aberto", async () => {
  const { env, request, login } = setup(),
    cookie = await login();
  for (const path of [
    "admin/topics/delete",
    "vault/read",
    "admin/publish",
    "private",
    "admin/topics/create?token=abc",
  ])
    assert.equal((await request(path, {}, cookie)).status, 404);
  for (const [options, status] of [
    [{ headers: { "Content-Type": "text/plain" } }, 415],
    [{ headers: { Origin: "null" } }, 403],
    [{ raw: "[]" }, 400],
    [{ raw: "null" }, 400],
    [{ raw: "{" }, 400],
    [{ raw: "x".repeat(16385) }, 413],
    [{ method: "GET" }, 405],
  ]) {
    assert.equal(
      (await request("admin/list", {}, cookie, options)).status,
      status,
    );
  }
  assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
});
for (const [action, body, status, reply] of cases) {
  test(
    action +
      " • sucesso, sessão ausente, origem incorreta, corpo inválido e falhas do provedor",
    async () => {
      const { env, request, login } = setup(),
        cookie = await login();
      const send = (data = body, key = cookie, opts) =>
        request("admin/" + action, data, key, opts);
      assert.equal((await send(body, "")).status, 401);
      assert.equal((await send(body, cookie + "x")).status, 401);
      assert.equal(
        (
          await send(body, cookie, {
            headers: { Origin: "https://other.test" },
          })
        ).status,
        403,
      );
      assert.equal((await send({ ...body, extra: "x" })).status, 400);
      assert.equal((await send({ ...body, token: "x" })).status, 400);
      assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
      const secret = token();
      env.TOPIC.fetch = mock.fn(async () =>
        Response.json({ ...reply, secret }, { status }),
      );
      const r = await send();
      assert.equal(r.status, status);
      assert.deepEqual(await r.json(), reply);
      assert.match(r.headers.get("cache-control"), /no-store/);
      const [req] = env.TOPIC.fetch.mock.calls[0].arguments;
      assert.equal(new URL(req.url).pathname, "/admin/" + action);
      assert.equal(req.method, "POST");
      assert.equal(req.redirect, "manual");
      assert.ok(
        req.headers.get("Authorization") === "Bearer " + env.ADMIN_TOKEN,
      );
      assert.equal(req.headers.has("Cookie"), false);
      assert.deepEqual(await req.json(), body);
      for (const code of [400, 403, 404, 409, 500]) {
        env.TOPIC.fetch = async () =>
          Response.json({ error: secret }, { status: code });
        const response = await send();
        assert.equal(
          response.status,
          [400, 404, 409].includes(code) ? code : 502,
        );
        assert.ok(!(await response.text()).includes(secret));
      }
      for (const fail of [
        () => Response.json({ secret }),
        () => new Response("bad"),
        () => {
          throw Error(secret);
        },
      ]) {
        env.TOPIC.fetch = fail;
        const response = await send();
        assert.equal(response.status, 502);
        assert.ok(!(await response.text()).includes(secret));
      }
    },
  );
}
test("tópicos validam nomes, políticas, substituição de IDs e limites inclusivos", async () => {
  const { env, request, login } = setup(),
    cookie = await login();
  const send = (data, path = "update") =>
    request("admin/topics/" + path, data, cookie);
  for (const ttlSeconds of [1, 86400])
    assert.equal((await send({ ...topic, ttlSeconds })).status, 200);
  for (const patch of [
    { publisherIds: [] },
    { enabled: false },
    { enabled: true },
    { once: true },
    { once: false },
  ]) {
    assert.equal((await send({ name: "private", ...patch })).status, 200);
  }
  for (const patch of [
    { name: "admin" },
    { name: "vault" },
    { name: "9a" },
    { name: "A" },
    { name: "a".repeat(65) },
    { ttlSeconds: 0 },
    { ttlSeconds: 86401 },
    { ttlSeconds: 1.5 },
    { ttlSeconds: "60" },
    { once: 1 },
    { enabled: "false" },
    { publisherIds: ["abc", "abc"] },
    { publisherIds: ["/"] },
    { publisherIds: [null] },
    { publisherIds: "x" },
  ]) {
    for (const op of ["create", "update"])
      assert.equal((await send({ ...topic, ...patch }, op)).status, 400);
  }
  assert.equal((await send({ name: "private" })).status, 400);
  for (const k of Object.keys(topic)) {
    const data = { ...topic };
    delete data[k];
    assert.equal((await send(data, "create")).status, 400);
  }
  for (const op of ["approve", "revoke", "test", "receipt"]) {
    for (const invalid of ["bad", "", null])
      assert.equal(
        (await request("admin/" + op, { device: invalid }, cookie)).status,
        400,
      );
  }
  assert.equal(env.TOPIC.fetch.mock.callCount(), 7);
});
test("identidade visual configurável, campos confidenciais e falha do limitador", async () => {
  const { env, request, login } = setup();
  const session = async () =>
    (await request("session", {}, null, { method: "GET" })).json();
  env.PANEL_TITLE = "Meu painel";
  assert.equal((await session()).title, "Meu painel");
  delete env.PANEL_TITLE;
  assert.equal((await session()).title, "Painel administrativo");
  const cookie = await login();
  for (const data of [
    { topics: [{ ...topic, token: token() }] },
    { topics: [{ ...topic, publisherIds: [null] }] },
  ]) {
    env.TOPIC.fetch = () => Response.json(data);
    assert.equal((await request("admin/topics/list", {}, cookie)).status, 502);
  }
  env.LOGIN_LIMIT.limit = () => {
    throw Error(env.SESSION_SECRET);
  };
  const res = await request("login", { password: env.DASHBOARD_PASSWORD });
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes(env.SESSION_SECRET));
});
