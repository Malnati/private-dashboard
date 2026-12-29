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
    DASHBOARD_PASSWORD: token(),
    SESSION_SECRET: token(),
    ADMIN_TOKEN: token(),
  };
  const bundle = await build({
    entryPoints: ["src/worker.js"],
    bundle: true,
    format: "esm",
    write: false,
    external: ["node:*"],
    logLevel: "silent",
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "private-dashboard",
          modules: true,
          script: bundle.outputFiles[0].text,
          outboundService: async (request) => certs(request.url),
          compatibilityDate: "2026-09-01",
          compatibilityFlags: ["nodejs_compat"],
          bindings,
          ratelimits: {
            LOGIN_LIMIT: {
              namespace_id: "57231",
              simple: { limit: 5, period: 60 },
            },
          },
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
  function post(action, data = {}, cookie = "") {
    return mf.dispatchFetch(origin + "/api/" + action, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: cookie,
        [header]: assertion,
      },
      body: JSON.stringify(data),
    });
  }
  for (const path of ["/", "/api/session", "/api/login"]) {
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
  const login = await post("login", { password: bindings.DASHBOARD_PASSWORD });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  assert.equal((await post("admin/list")).status, 401);
  assert.equal((await post("admin/list", {}, cookie + "x")).status, 401);
  assert.deepEqual(await (await post("admin/topics/list", {}, cookie)).json(), {
    topics: [],
  });
  assert.deepEqual(await (await post("admin/list", {}, cookie)).json(), {
    devices: [],
  });
  assert.equal((await post("admin/pair", {}, cookie)).status, 502);
  assert.equal(
    (await post("admin/test", { device: "a".repeat(32) }, cookie)).status,
    502,
  );
});
