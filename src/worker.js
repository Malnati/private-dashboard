import { primaryProvider, parseProvider } from "./providers.js";
import { hasAccess } from "./access.js";
import { Buffer } from "node:buffer";

export function reply(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
const errors = {
  400: "Dados inválidos. Confira os campos e os IDs dos publicadores.",
  403: "Origem não autorizada. Abra o painel pelo endereço oficial.",
  404: "Registro ou rota indisponível. Atualize a lista.",
  405: "Método inválido. Recarregue a página.",
  409: "Tópico já cadastrado. Escolha outro nome.",
  413: "Dados muito extensos. Reduza o conteúdo e tente novamente.",
  415: "Formato inválido. Envie os dados em JSON.",
  502: "O serviço não confirmou a operação. Atualize a lista e confira as credenciais do serviço.",
  503: "Painel indisponível. Peça ao operador que confira a configuração do Worker.",
};
export const failure = (status) => reply({ error: errors[status] }, status);
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const only = (x, keys) =>
  object(x) && Object.keys(x).every((k) => keys.includes(k));
const empty = (x) => only(x, []);
const validId = (x) => typeof x === "string" && /^[a-f0-9]{32}$/.test(x);
const device = (x) => only(x, ["device"]) && validId(x.device);
const name = (x) =>
  typeof x === "string" &&
  /^[a-z][a-z0-9_-]{0,63}$/.test(x) &&
  !["admin", "vault"].includes(x);
const fields = ["name", "ttlSeconds", "once", "enabled", "publisherIds"];
function policy(x, complete) {
  if (
    !only(x, fields) ||
    !name(x.name) ||
    Object.keys(x).length < (complete ? 5 : 2)
  )
    return false;
  if (
    "ttlSeconds" in x &&
    !(
      Number.isInteger(x.ttlSeconds) &&
      x.ttlSeconds >= 1 &&
      x.ttlSeconds <= 86400
    )
  )
    return false;
  for (const f of ["enabled", "once"])
    if (f in x && typeof x[f] !== "boolean") return false;
  const ids = x.publisherIds;
  return (
    !("publisherIds" in x) ||
    (Array.isArray(ids) &&
      ids.every(
        (id) =>
          typeof id === "string" &&
          /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id),
      ) &&
      new Set(ids).size === ids.length)
  );
}
const saved = (x) => x.ok === true && { ok: true };
const expiry = (x) => Number.isSafeInteger(x.expires) && x.expires > 0;
// Allowlist both directions. In particular, never relay arbitrary paths,
// client headers, upstream errors, or additional response properties.
const routes = new Map([
  [
    "topics/list",
    [
      empty,
      (x) =>
        Array.isArray(x.topics) &&
        x.topics.every((t) => policy(t, true)) && { topics: x.topics },
    ],
  ],
  ["topics/create", [(x) => policy(x, true), saved]],
  ["topics/update", [(x) => policy(x, false), saved]],
  ["topics/disable", [(x) => only(x, ["name"]) && name(x.name), saved]],
  [
    "list",
    [
      empty,
      (x) =>
        Array.isArray(x.devices) &&
        x.devices.every(
          (d) =>
            only(d, ["id", "pending", "confirmed"]) &&
            validId(d.id) &&
            (d.pending === null || Number.isSafeInteger(d.pending)) &&
            [0, 1].includes(d.confirmed),
        ) && { devices: x.devices },
    ],
  ],
  [
    "pair",
    [
      empty,
      (x) =>
        expiry(x) &&
        typeof x.code === "string" &&
        /^[a-zA-Z0-9_-]{32}$/.test(x.code) && {
          code: x.code,
          expires: x.expires,
        },
    ],
  ],
  ["approve", [device, saved]],
  ["revoke", [device, saved]],
  [
    "test",
    [
      device,
      (x) => expiry(x) && validId(x.id) && { id: x.id, expires: x.expires },
    ],
  ],
  [
    "receipt",
    [
      (x) => only(x, ["device", "id"]) && validId(x.device) && validId(x.id),
      (x) => typeof x.opened === "boolean" && { opened: x.opened },
    ],
  ],
]);

export async function admin(action, data, { server, token, binding }) {
  const [validate, project] = routes.get(action);
  if (!validate(data)) return failure(400);
  try {
    const request = new Request(server + "/admin/" + action, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(data),
    });
    const response = binding
      ? await binding.fetch(request)
      : await fetch(request);
    if (!response.ok)
      return failure(
        [400, 404, 409].includes(response.status) ? response.status : 502,
      );
    const value = await response.json();
    const result = object(value) && project(value);
    return result ? reply(result, response.status) : failure(502);
  } catch {
    return failure(502);
  }
}

async function handle(request, env) {
  const url = new URL(request.url);
  const primary = primaryProvider(env, url.origin);
  if (!url.pathname.startsWith("/api/")) {
    if (!["GET", "HEAD"].includes(request.method)) return failure(405);
    return env.ASSETS.fetch(request);
  }
  if (url.search) return failure(404);
  const path = url.pathname.slice(5);
  if (path === "config" && request.method === "GET")
    return reply({ title: env.PANEL_TITLE || "Painel administrativo" });
  const registry = () => env.PROVIDERS.getByName("dashboard");
  if (path === "providers" && request.method === "GET")
    return reply({ providers: [primary, ...(await registry().list())] });
  const change = path.match(/^providers\/([a-f0-9-]{36})\/(update|delete)$/);
  const scoped = path.match(/^providers\/([a-f0-9-]{36})\/admin\/(.+)$/);
  const action = scoped
    ? scoped[2]
    : path.startsWith("admin/")
      ? path.slice(6)
      : "";
  if (path !== "providers" && !change && !routes.has(action))
    return failure(404);
  if (request.method !== "POST") return failure(405);
  if (request.headers.get("Origin") !== url.origin) return failure(403);
  if (
    !scoped &&
    !change &&
    path !== "providers" &&
    (!env.TOPIC ||
      typeof env.ADMIN_TOKEN !== "string" ||
      env.ADMIN_TOKEN.length < 32)
  )
    return failure(503);
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return failure(415);
  if (!request.body) return failure(400);
  let length = 0;
  const chunks = [];
  for await (const chunk of request.body) {
    length += chunk.byteLength;
    if (length > 16384) return failure(413);
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    return failure(400);
  }
  if (!object(data)) return failure(400);
  const revision = data.revision;
  if (change) {
    if (!Number.isSafeInteger(revision) || revision < 1) return failure(400);
    if (change[2] === "delete")
      return only(data, ["revision"])
        ? registry().remove(change[1], revision)
        : failure(400);
    delete data.revision;
  }
  if (path === "providers" || change) {
    const provider = parseProvider(data, url.origin, !!change);
    if (!provider)
      return reply(
        {
          error:
            "Confira o nome, a chave e os dois endereços HTTPS. Use domínios distintos, sem caminhos ou parâmetros.",
        },
        400,
      );
    return registry().save(provider, change?.[1], revision);
  }
  if (scoped) {
    // Clients loaded before provider editing was introduced only know revision 1.
    const expected = Number(request.headers.get("X-Provider-Revision") ?? 1);
    return registry().run(scoped[1], action, data, expected);
  }
  return admin(action, data, {
    server: primary.server,
    token: env.ADMIN_TOKEN,
    binding: env.TOPIC,
  });
}
export default {
  async fetch(request, env) {
    try {
      if (!(await hasAccess(request, env)))
        return reply(
          {
            error:
              "Acesso recusado. Reabra o painel e autentique-se no Cloudflare Access.",
          },
          403,
        );
      return await handle(request, env);
    } catch {
      return failure(503);
    }
  },
};
