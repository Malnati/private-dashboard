import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { build } from "esbuild";
import { assertion, certs, config, header } from "./access-fixture.js";
test("deploy • o Worker protege todos os arquivos, sem subdomínio ou prévias", () => {
  const { config: deployment, error } = ts.parseConfigFileTextToJson(
    "wrangler.jsonc",
    readFileSync("wrangler.jsonc", "utf8"),
  );
  assert.ok(!error);
  assert.equal(deployment.assets.run_worker_first, true);
  assert.equal(deployment.assets.binding, "ASSETS");
  assert.equal(deployment.ratelimits, undefined);
  assert.equal(deployment.workers_dev, false);
  assert.equal(deployment.preview_urls, false);
  assert.match(
    deployment.vars.ACCESS_TEAM_DOMAIN,
    /^[a-z0-9-]+\.cloudflareaccess\.com$/,
  );
  assert.match(deployment.vars.ACCESS_AUD, /^[a-f0-9]{64}$/);
});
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
  let readerServer = extra.server;
  const calls = [];
  async function outbound(request) {
    const url = new URL(request.url);
    if (url.origin === extra.pwa && url.pathname === "/reader.json") {
      if (request.headers.has("authorization") || request.headers.has("cookie"))
        return new Response(null, { status: 403 });
      return Response.json(
        { origin: url.origin, rpId: url.hostname, storage: "reader" },
        { headers: { "X-Private-Topic-Server": readerServer } },
      );
    }
    if (url.origin !== extra.server) return certs(request.url);
    calls.push(url.pathname);
    if (
      request.headers.get("authorization") !== "Bearer " + extra.token ||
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
  function post(action, data = {}) {
    return mf.dispatchFetch(origin + "/api/" + action, {
      method: "POST",
      headers: {
        Origin: origin,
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
  assert.equal(first.providers[0].id, "default");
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
});
