import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import { parse } from "jsonc-parser";
import { build } from "esbuild";
import { assertion, certs, config, header } from "./access-fixture.js";
for (const file of ["wrangler.jsonc", "wrangler.aneety.jsonc"]) {
  test("deploy • protege todos os arquivos e o registro em " + file, () => {
    const errors = [];
    const deployment = parse(readFileSync(file, "utf8"), errors, {
      allowTrailingComma: true,
    });
    assert.deepEqual(errors, []);
    assert.equal(deployment.assets.run_worker_first, true);
    assert.equal(deployment.assets.binding, "ASSETS");
    assert.equal(deployment.workers_dev, false);
    assert.equal(deployment.preview_urls, false);
    assert.equal(deployment.vars.ADMIN_TOKEN, undefined);
    assert.equal(deployment.services[0].binding, "TOPIC");
    assert.equal(deployment.services[0].entrypoint, undefined);
    assert.deepEqual(deployment.durable_objects.bindings, [
      { name: "PROVIDERS", class_name: "ProviderRegistry" },
    ]);
    assert.deepEqual(deployment.migrations[0], {
      tag: "v1",
      new_sqlite_classes: ["ProviderRegistry"],
    });
    if (file === "wrangler.aneety.jsonc") {
      assert.equal(deployment.name, "private-dashboard");
      assert.equal(deployment.services[0].service, "private-topic");
      assert.equal(
        deployment.routes[0].pattern,
        "private-dashboard.aneety.com",
      );
      assert.equal(
        deployment.vars.TOPIC_ORIGIN,
        "https://private-topic.aneety.com",
      );
      assert.equal(
        deployment.vars.READER_ORIGIN,
        "https://private-subscriber.aneety.com",
      );
      assert.match(
        deployment.vars.ACCESS_TEAM_DOMAIN,
        /^[a-z0-9-]+\.cloudflareaccess\.com$/,
      );
      assert.match(deployment.vars.ACCESS_AUD, /^[a-f0-9]{64}$/);
    }
  });
}
test("runtime Workers • encaminha pelo binding, filtra erros e impede redirecionamentos", async (t) => {
  const token = () => randomBytes(32).toString("hex");
  const bindings = {
    ...config,
    ADMIN_TOKEN: token(),
  };
  const bundle = await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    format: "esm",
    write: false,
    external: ["node:*", "cloudflare:*"],
    logLevel: "silent",
  });
  const extra = {
    name: "Equipe",
    server: "https://api.example.org",
    pwa: "https://app.example.org",
    token: token(),
  };
  const target = { ...extra };
  let readerServer = extra.server;
  const calls = [];
  async function outbound(request) {
    const url = new URL(request.url);
    if (url.origin === target.pwa && url.pathname === "/reader.json") {
      if (request.headers.has("authorization") || request.headers.has("cookie"))
        return new Response(null, { status: 403 });
      return Response.json(
        { origin: url.origin, rpId: url.hostname, storage: "reader" },
        { headers: { "X-Private-Topic-Server": readerServer } },
      );
    }
    if (url.origin !== target.server) return certs(request.url);
    calls.push(url.pathname);
    if (
      request.headers.get("authorization") !== "Bearer " + target.token ||
      request.headers.has("cookie") ||
      request.headers.has(header)
    )
      return new Response(null, { status: 403 });
    if (url.pathname === "/admin/topics/list")
      return Response.json({ topics: [], token: extra.token });
    if (url.pathname === "/admin/list") return Response.json({ devices: [] });
    if (url.pathname === "/admin/topics/disable")
      return Response.json({ ok: true });
    return Response.redirect("https://other.invalid/", 302);
  }
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "private-dashboard",
          modules: true,
          script: bundle.outputFiles[0].text,
          outboundService: outbound,
          durableObjects: {
            PROVIDERS: { className: "ProviderRegistry", useSQLite: true },
          },
          compatibilityDate: "2026-09-01",
          compatibilityFlags: ["nodejs_compat"],
          bindings,
          serviceBindings: {
            TOPIC: "provider",
            ASSETS: async () => new Response("dashboard"),
          },
        },
        {
          name: "provider",
          modules: true,
          compatibilityDate: "2026-09-01",
          bindings: { ADMIN_TOKEN: bindings.ADMIN_TOKEN },
          script: `export default {async fetch(request,env){
      if(request.headers.has("cookie")||request.headers.get("authorization")!=="Bearer "+env.ADMIN_TOKEN)return new Response(null,{status:403});
      const path=new URL(request.url).pathname;
      if(path==="/admin/topics/list")return Response.json({topics:[]});
      if(path==="/admin/list")return Response.json({devices:[]});
      if(path==="/admin/pair")return Response.redirect("https://other.invalid/",302);
      return new Response(null,{status:500});
    }}`,
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const origin = "https://panel.test";
  function post(action, data = {}, revision) {
    return mf.dispatchFetch(origin + "/api/" + action, {
      method: "POST",
      headers: {
        Origin: origin,
        ...(revision ? { "X-Provider-Revision": String(revision) } : {}),
        "Content-Type": "application/json",
        [header]: assertion,
      },
      body: JSON.stringify(data),
    });
  }
  for (const path of [
    "/",
    "/api/config",
    "/api/admin/list",
    "/api/providers",
  ]) {
    assert.equal((await mf.dispatchFetch(origin + path)).status, 403);
    assert.equal(
      (
        await mf.dispatchFetch(origin + path, {
          headers: { [header]: "invalid" },
        })
      ).status,
      403,
    );
  }
  for (const path of ["/", "/assets/js"]) {
    const response = await mf.dispatchFetch(origin + path, {
      headers: { [header]: assertion },
    });
    assert.equal(await response.text(), "dashboard");
    for (const method of ["POST", "PUT"])
      assert.equal(
        (
          await mf.dispatchFetch(origin + path, {
            method,
            headers: { [header]: assertion },
          })
        ).status,
        405,
      );
  }
  for (const path of ["login", "logout"])
    assert.equal((await post(path)).status, 404);
  assert.deepEqual(await (await post("admin/topics/list")).json(), {
    topics: [],
  });
  assert.deepEqual(await (await post("admin/list")).json(), {
    devices: [],
  });
  assert.equal((await post("admin/pair")).status, 502);
  assert.equal(
    (await post("admin/test", { device: "a".repeat(32) })).status,
    502,
  );

  const listProviders = async () =>
    (
      await mf.dispatchFetch(origin + "/api/providers", {
        headers: { [header]: assertion },
      })
    ).json();
  const first = await listProviders();
  assert.equal(first.providers.length, 1);
  assert.deepEqual(first.providers[0], {
    id: "default",
    name: config.PROVIDER_NAME,
    server: config.TOPIC_ORIGIN,
    pwa: config.READER_ORIGIN,
  });
  for (const patch of [
    { server: config.TOPIC_ORIGIN },
    { pwa: config.READER_ORIGIN },
  ]) {
    assert.equal((await post("providers", { ...extra, ...patch })).status, 409);
  }
  for (const patch of [
    { name: "" },
    { token: "short" },
    { extra: 1 },
    { server: "http://api.example.org" },
    { server: "https://127.0.0.1" },
    { pwa: "https://foo.local" },
    { server: extra.server + "/path" },
    { server: extra.server + "?k=a" },
    { server: "https://user:pass@server.example.org" },
    { server: extra.pwa },
    { server: origin },
    { token: bindings.ADMIN_TOKEN },
  ])
    assert.equal((await post("providers", { ...extra, ...patch })).status, 400);
  readerServer = "https://wrong.example.org";
  assert.equal((await post("providers", extra)).status, 422);
  assert.equal(calls.length, 0);
  readerServer = extra.server;
  assert.equal(
    (await post("providers", { ...extra, token: token() })).status,
    422,
  );
  assert.deepEqual(await listProviders(), first);
  const created = await post("providers", {
    ...extra,
    server: extra.server + "/",
    pwa: extra.pwa + "/",
  });
  assert.equal(created.status, 201);
  const { provider } = await created.json();
  const { id } = provider;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(provider, {
    id,
    revision: 1,
    name: extra.name,
    server: extra.server,
    pwa: extra.pwa,
  });
  assert.deepEqual((await listProviders()).providers, [
    ...first.providers,
    provider,
  ]);
  assert.equal((await post("providers", extra)).status, 409);
  const scoped = "providers/" + id + "/admin/";
  assert.deepEqual(await (await post(scoped + "topics/list")).json(), {
    topics: [],
  });
  assert.equal(
    (await post(scoped + "topics/disable", { name: "private" })).status,
    200,
  );
  assert.equal((await post(scoped + "pair")).status, 502);
  assert.equal((await post(scoped + "test", { id: "fake" })).status, 400);
  assert.equal((await post(scoped + "unknown")).status, 404);
  assert.equal(
    (await post("providers/" + crypto.randomUUID() + "/admin/list")).status,
    404,
  );
  assert.deepEqual(calls, [
    "/admin/topics/list",
    "/admin/topics/list",
    "/admin/list",
    "/admin/topics/list",
    "/admin/topics/disable",
    "/admin/pair",
  ]);

  const update = "providers/" + id + "/update";
  const remove = "providers/" + id + "/delete";
  const fields = {
    revision: 1,
    name: "Produção",
    server: extra.server,
    pwa: extra.pwa,
  };
  for (const action of ["update", "delete"]) {
    assert.equal(
      (await post("providers/default/" + action, fields)).status,
      404,
    );
    const endpoint = origin + "/api/providers/" + id + "/" + action;
    for (const headers of [
      { Origin: origin },
      { Origin: "https://other.test", [header]: assertion },
    ]) {
      assert.equal(
        (
          await mf.dispatchFetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify(fields),
          })
        ).status,
        403,
      );
    }
  }
  for (const data of [
    {},
    { revision: 1, token: extra.token },
    { revision: -1 },
  ]) {
    assert.equal((await post(remove, data)).status, 400);
  }
  for (const patch of [
    { token: "bad" },
    { server: "https://changed.example.org" },
    { pwa: "http://app.example.org" },
    { revision: null },
    { name: extra.token },
  ]) {
    assert.equal((await post(update, { ...fields, ...patch })).status, 400);
  }
  assert.equal(
    (await post(update, { ...fields, name: config.PROVIDER_NAME })).status,
    409,
  );
  assert.equal(
    (await post(update, { ...fields, pwa: "https://wrong.example.org" }))
      .status,
    422,
  );
  assert.equal((await post(update, { ...fields, token: token() })).status, 422);
  assert.deepEqual((await listProviders()).providers[1], provider);
  target.pwa = "https://novo-app.example.org";
  const changed = await post(update, { ...fields, pwa: target.pwa + "/" });
  assert.equal(changed.status, 200);
  assert.deepEqual(await changed.json(), {
    provider: { ...fields, id, revision: 2, pwa: target.pwa },
  });
  assert.equal((await post(remove, { revision: 1 })).status, 409);
  assert.equal((await post(update, fields)).status, 409);
  target.server = readerServer = "https://new-api.example.org";
  target.token = token();
  const before = calls.length;
  const move = {
    ...fields,
    revision: 2,
    server: target.server,
    pwa: target.pwa,
  };
  assert.equal((await post(update, move)).status, 400);
  assert.equal(calls.length, before);
  assert.equal(
    (await post(update, { ...move, token: target.token })).status,
    200,
  );
  assert.deepEqual((await listProviders()).providers, [
    ...first.providers,
    { ...move, id, revision: 3 },
  ]);
  const count = calls.length;
  assert.equal(
    (await post(scoped + "topics/disable", { name: "private" }, 2)).status,
    409,
  );
  assert.equal((await post(scoped + "list")).status, 409);
  assert.equal(calls.length, count);
  assert.equal((await post(scoped + "list", {}, 3)).status, 200);
  const previous = calls.length;
  assert.equal((await post(remove, { revision: 3 })).status, 200);
  assert.equal((await post(remove, { revision: 3 })).status, 404);
  assert.equal((await post(update, move)).status, 404);
  assert.equal((await post(scoped + "list")).status, 404);
  assert.equal(calls.length, previous);
  assert.deepEqual(await listProviders(), first);
});

test("migração mantém o provedor anterior e a chave e permite editar sem recadastro", async (t) => {
  const id = crypto.randomUUID();
  const secret = randomBytes(32).toString("hex");
  const server = "https://api.example.org",
    pwa = "https://pwa.example.org";
  const options = (script) =>
    convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "private-dashboard",
          modules: true,
          script,
          compatibilityDate: "2026-09-01",
          compatibilityFlags: ["nodejs_compat"],
          durableObjects: {
            PROVIDERS: { className: "ProviderRegistry", useSQLite: true },
          },
          bindings: { ...config, ADMIN_TOKEN: randomBytes(32).toString("hex") },
          outboundService: async (req) => {
            const url = new URL(req.url);
            if (url.origin === pwa && url.pathname === "/reader.json")
              return Response.json(
                { origin: pwa, rpId: url.hostname, storage: "reader" },
                { headers: { "X-Private-Topic-Server": server } },
              );
            if (
              url.origin === server &&
              req.headers.get("Authorization") === "Bearer " + secret
            )
              return Response.json(
                url.pathname === "/admin/list"
                  ? { devices: [] }
                  : { topics: [] },
              );
            return certs(req.url);
          },
        },
      ],
    });
  const mf = new Miniflare(
    options(`
    import {DurableObject} from "cloudflare:workers";
    export class ProviderRegistry extends DurableObject {
      seed(values){
        const sql=this.ctx.storage.sql;
        sql.exec("CREATE TABLE providers (id TEXT PRIMARY KEY, name TEXT NOT NULL, server TEXT UNIQUE NOT NULL, pwa TEXT UNIQUE NOT NULL, token TEXT NOT NULL)");
        sql.exec("INSERT INTO providers VALUES (?,?,?,?,?)",...values);
      }
    }
    export default {async fetch(req,env){
      await env.PROVIDERS.getByName("dashboard").seed(await req.json());
      return new Response("OK");
    }};
  `),
  );
  t.after(() => mf.dispose());
  const origin = "https://panel.test";
  assert.equal(
    (
      await mf.dispatchFetch(origin, {
        method: "POST",
        body: JSON.stringify([id, "Equipe", server, pwa, secret]),
      })
    ).status,
    200,
  );
  const bundle = await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    format: "esm",
    write: false,
    external: ["node:*", "cloudflare:*"],
  });
  await mf.setOptions(options(bundle.outputFiles[0].text));
  const headers = {
    [header]: assertion,
    Origin: origin,
    "Content-Type": "application/json",
  };
  const path = origin + "/api/providers";
  const list = async () =>
    (await (await mf.dispatchFetch(path, { headers })).json()).providers[1];
  assert.deepEqual(await list(), {
    id,
    name: "Equipe",
    server,
    pwa,
    revision: 1,
  });
  const changes = { name: "Operações", server, pwa, revision: 1 };
  const response = await mf.dispatchFetch(path + "/" + id + "/update", {
    headers,
    method: "POST",
    body: JSON.stringify(changes),
  });
  assert.equal(response.status, 200);
  await mf.setOptions(options(bundle.outputFiles[0].text));
  assert.deepEqual(await list(), { ...changes, id, revision: 2 });
});
