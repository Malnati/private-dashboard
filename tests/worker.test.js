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
    ADMIN_TOKEN: token(),
    TOPIC: { fetch: mock.fn(async () => Response.json(ok)) },
  };
  function request(path, data = {}, options = {}) {
    const method = options.method || "POST";
    return worker.fetch(
      new Request(origin + "/api/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          [header]: assertion,
          ...options.headers,
        },
        body:
          method === "GET" ? undefined : (options.raw ?? JSON.stringify(data)),
      }),
      env,
    );
  }
  return { env, request };
}
test("Access • abre a configuração diretamente e não cria cookies", async () => {
  const { env, request } = setup();
  const get = () => request("config", {}, { method: "GET" });
  const response = await get();
  assert.deepEqual(await response.json(), { title: "Central" });
  assert.ok(!response.headers.has("set-cookie"));
  assert.equal(response.headers.get("cache-control"), "no-store");
  delete env.PANEL_TITLE;
  assert.deepEqual(await (await get()).json(), {
    title: "Painel administrativo",
  });
  assert.equal((await request("config")).status, 404);
  assert.equal(
    (await request("config?token=123", {}, { method: "GET" })).status,
    404,
  );
  assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
});
test("rotas de autenticação própria foram removidas", async () => {
  const { env, request } = setup();
  for (const path of ["login", "logout", "session"]) {
    for (const method of ["GET", "POST"]) {
      const r = await request(path, {}, { method });
      assert.equal(r.status, 404);
      assert.ok(!r.headers.has("set-cookie"));
    }
  }
  assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
});
test("a integração administrativa exige o binding e a chave interna", async () => {
  for (const patch of [
    { ADMIN_TOKEN: undefined },
    { ADMIN_TOKEN: "short" },
    { TOPIC: undefined },
  ]) {
    const { env, request } = setup();
    Object.assign(env, patch);
    assert.equal((await request("admin/list")).status, 503);
  }
});
test("as rotas aceitam somente JSON local, sem redirecionamento ou proxy aberto", async () => {
  const { env, request } = setup();
  for (const path of [
    "admin/topics/delete",
    "vault/read",
    "admin/publish",
    "private",
    "admin/topics/create?token=abc",
  ])
    assert.equal((await request(path, {})).status, 404);
  for (const [options, status] of [
    [{ headers: { "Content-Type": "text/plain" } }, 415],
    [{ headers: { Origin: "null" } }, 403],
    [{ raw: "[]" }, 400],
    [{ raw: "null" }, 400],
    [{ raw: "{" }, 400],
    [{ raw: "x".repeat(16385) }, 413],
    [{ method: "GET" }, 405],
  ]) {
    assert.equal((await request("admin/list", {}, options)).status, status);
  }
  assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
});
for (const [action, body, status, reply] of cases) {
  test(
    action +
      " • sucesso, JWT ausente ou inválido, origem incorreta, corpo inválido e falhas do provedor",
    async () => {
      const { env, request } = setup();
      const send = (data = body, headers = {}) =>
        request("admin/" + action, data, { headers });
      for (const invalid of ["", "invalid"]) {
        const denied = await send(body, {
          [header]: invalid,
          Cookie: "__Host-dashboard=obsolete",
        });
        assert.equal(denied.status, 403);
      }
      assert.equal(
        (await send(body, { Origin: "https://other.test" })).status,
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
      assert.ok(!r.headers.has("set-cookie"));
      assert.deepEqual(await r.json(), reply);
      assert.match(r.headers.get("cache-control"), /no-store/);
      const [req] = env.TOPIC.fetch.mock.calls[0].arguments;
      assert.equal(new URL(req.url).origin, config.TOPIC_ORIGIN);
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
  const { env, request } = setup();
  const send = (data, path = "update") => request("admin/topics/" + path, data);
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
        (await request("admin/" + op, { device: invalid })).status,
        400,
      );
  }
  assert.equal(env.TOPIC.fetch.mock.callCount(), 7);
});
test("respostas do provedor não podem expor campos confidenciais", async () => {
  const { env, request } = setup();
  for (const data of [
    { topics: [{ ...topic, token: token() }] },
    { topics: [{ ...topic, publisherIds: [null] }] },
  ]) {
    env.TOPIC.fetch = () => Response.json(data);
    assert.equal((await request("admin/topics/list", {})).status, 502);
  }
});

test("configuração inválida do provedor bloqueia o acesso sem enviar a chave", async () => {
  for (const patch of [
    { PROVIDER_NAME: " " },
    { TOPIC_ORIGIN: undefined },
    { TOPIC_ORIGIN: "http://api.example.org" },
    { READER_ORIGIN: config.TOPIC_ORIGIN },
    { READER_ORIGIN: origin },
    { TOPIC_ORIGIN: "https://user@api.example.org" },
    { READER_ORIGIN: "https://reader.example.org/path" },
  ]) {
    const { env, request } = setup();
    Object.assign(env, patch);
    assert.equal((await request("admin/list")).status, 503);
    assert.equal(env.TOPIC.fetch.mock.callCount(), 0);
  }
});
