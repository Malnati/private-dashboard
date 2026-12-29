import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
test("runtime Workers • encaminha pelo binding, filtra erros e impede redirecionamentos", async (t) => {
  const token = () => randomBytes(32).toString("hex");
  const bindings = {
    DASHBOARD_PASSWORD: token(),
    SESSION_SECRET: token(),
    ADMIN_TOKEN: token(),
  };
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "private-dashboard",
          modules: true,
          scriptPath: "src/worker.js",
          compatibilityDate: "2026-09-01",
          compatibilityFlags: ["nodejs_compat"],
          bindings,
          ratelimits: {
            LOGIN_LIMIT: {
              namespace_id: "57231",
              simple: { limit: 5, period: 60 },
            },
          },
          serviceBindings: { TOPIC: "provider" },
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
      },
      body: JSON.stringify(data),
    });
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
