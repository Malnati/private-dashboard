import { accessSubject } from "./access.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

const cookieName = "__Host-dashboard";
const lifetime = 1800;
const now = () => Math.floor(Date.now() / 1000);
const equal = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
function sign(expires, env, subject) {
  return createHmac("sha256", env.SESSION_SECRET)
    .update(JSON.stringify([env.DASHBOARD_PASSWORD, subject, String(expires)]))
    .digest("base64url");
}
function authenticated(request, env, subject) {
  const cookie = request.headers
    .get("Cookie")
    ?.split(/;\s*/)
    .find((s) => s.startsWith(cookieName + "="));
  if (!cookie || !env.SESSION_SECRET || !env.DASHBOARD_PASSWORD) return false;
  const [expires, signature, extra] = cookie
    .slice(cookieName.length + 1)
    .split(".");
  return (
    extra === undefined &&
    /^\d+$/.test(expires) &&
    Number(expires) > now() &&
    equal(signature, sign(expires, env, subject))
  );
}
function reply(data, status = 200, cookie) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (cookie !== undefined)
    headers["Set-Cookie"] =
      cookieName +
      "=" +
      cookie +
      "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
      (cookie ? lifetime : 0);
  return Response.json(data, { status, headers });
}
const errors = {
  400: "Dados inválidos. Confira os campos e os IDs dos publicadores.",
  401: "Acesso recusado. Confira a senha e entre novamente.",
  403: "Origem não autorizada. Abra o painel pelo endereço oficial.",
  404: "Registro ou rota indisponível. Atualize a lista.",
  405: "Método inválido. Recarregue a página.",
  409: "Tópico já cadastrado. Escolha outro nome.",
  413: "Dados muito extensos. Reduza o conteúdo e tente novamente.",
  415: "Formato inválido. Envie os dados em JSON.",
  429: "Muitas tentativas. Aguarde um minuto antes de entrar.",
  502: "O serviço não confirmou a operação. Atualize a lista e confira as credenciais do serviço.",
  503: "Painel indisponível. Peça ao operador que confira a configuração do Worker.",
};
const failure = (status) => reply({ error: errors[status] }, status);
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

async function admin(action, data, env) {
  const [validate, project] = routes.get(action);
  if (!validate(data)) return failure(400);
  try {
    const response = await env.TOPIC.fetch(
      new Request("https://private-topic/admin/" + action, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(12000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + env.ADMIN_TOKEN,
        },
        body: JSON.stringify(data),
      }),
    );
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

async function handle(request, env, subject) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) {
    if (!["GET", "HEAD"].includes(request.method)) return failure(405);
    return env.ASSETS.fetch(request);
  }
  if (url.search) return failure(404);
  const path = url.pathname.slice(5);
  if (path === "session" && request.method === "GET")
    return reply({
      title: env.PANEL_TITLE || "Painel administrativo",
      authenticated: authenticated(request, env, subject),
    });
  if (request.method !== "POST") return failure(405);
  if (request.headers.get("Origin") !== url.origin) return failure(403);
  const action = path.startsWith("admin/") ? path.slice(6) : "";
  if (!routes.has(action) && path !== "login" && path !== "logout")
    return failure(404);
  if (path === "logout") return reply({ ok: true }, 200, "");
  if (
    !env.TOPIC ||
    !env.LOGIN_LIMIT ||
    ![env.DASHBOARD_PASSWORD, env.SESSION_SECRET, env.ADMIN_TOKEN].every(
      (k) => typeof k === "string" && k.length >= 32,
    )
  )
    return failure(503);
  if (path === "login") {
    const key = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await env.LOGIN_LIMIT.limit({ key })).success) return failure(429);
  } else if (!authenticated(request, env, subject)) return failure(401);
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
  if (path === "login") {
    if (
      !only(data, ["password"]) ||
      !equal(data.password, env.DASHBOARD_PASSWORD)
    )
      return failure(401);
    const expires = now() + lifetime;
    return reply(
      { ok: true },
      200,
      expires + "." + sign(expires, env, subject),
    );
  }
  return admin(action, data, env);
}
export default {
  async fetch(request, env) {
    try {
      const subject = await accessSubject(request, env);
      if (!subject)
        return reply(
          {
            error:
              "Acesso recusado. Reabra o painel e autentique-se no Cloudflare Access.",
          },
          403,
        );
      return await handle(request, env, subject);
    } catch {
      return failure(503);
    }
  },
};
