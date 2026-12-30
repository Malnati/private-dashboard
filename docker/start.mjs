import { configuration, serve } from "./server.mjs";
import { primaryProvider, providerOrigin } from "../src/providers.js";

const env = configuration();
const panel = env("PANEL_ORIGIN");
if (providerOrigin(panel) !== panel) throw new Error("Confira PANEL_ORIGIN.");
const bindings = {
  ADMIN_TOKEN: env("ADMIN_TOKEN"),
  ACCESS_TEAM_DOMAIN: env("ACCESS_TEAM_DOMAIN"),
  ACCESS_AUD: env("ACCESS_AUD"),
  PANEL_TITLE: env("PANEL_TITLE", "Painel administrativo"),
  PROVIDER_NAME: env("PROVIDER_NAME", "Private Topic"),
  TOPIC_ORIGIN: env("TOPIC_ORIGIN"),
  READER_ORIGIN: env("READER_ORIGIN"),
};
const primary = primaryProvider(bindings, panel);
if (!/^[!-~]{32,256}$/.test(bindings.ADMIN_TOKEN))
  throw new Error("Confira ADMIN_TOKEN.");
await serve(
  [
    {
      origin: panel,
      name: "dashboard",
      scriptPath: "bundle/main.js",
      durableObjects: {
        PROVIDERS: { className: "ProviderRegistry", useSQLite: true },
      },
      bindings,
      assets: {
        directory: "./dist",
        binding: "ASSETS",
        run_worker_first: true,
      },
      serviceBindings: {
        // Docker has no Cloudflare service network. Pin the destination, never follow redirects.
        TOPIC: async (request) => {
          const url = new URL(request.url);
          if (
            url.origin !== primary.server ||
            !url.pathname.startsWith("/admin/") ||
            request.method !== "POST"
          )
            return new Response(null, { status: 403 });
          return fetch(url, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(12000),
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + bindings.ADMIN_TOKEN,
            },
            body: await request.arrayBuffer(),
          });
        },
      },
    },
  ],
  ["cf-access-jwt-assertion", "x-provider-revision"],
);
