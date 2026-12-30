import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { primaryProvider } from "../src/providers.js";
import { existsSync } from "node:fs";
let browser;
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
});
after(async () => browser?.close());
const origin = "https://panel.test";
const primary = primaryProvider(
  {
    PROVIDER_NAME: "Portal Central",
    TOPIC_ORIGIN: "https://mensagens.central.test",
    READER_ORIGIN: "https://leitor.central.test",
  },
  origin,
);
const initial = {
  name: "private",
  ttlSeconds: 86400,
  once: false,
  enabled: true,
  publisherIds: [],
};
const example = {
  name: "alertas",
  ttlSeconds: 300,
  once: true,
  enabled: true,
  publisherIds: ["monitoramento", "infraestrutura"],
};
const active = "a".repeat(32),
  pending = "b".repeat(32);
const by = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => by(page, name).click();
async function setup(t) {
  const page = await browser.newPage({
    viewport: { width: 1400, height: 880 },
  });
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  const state = {
    topics: [initial],
    providers: [primary],
    extra: { topics: [initial], devices: [], calls: [] },
    devices: [],
    fail: {},
    calls: [],
    opened: false,
  };
  const errors = [];
  page.on("pageerror", () => errors.push("page"));
  page.on("request", (req) => {
    if (!req.url().startsWith(origin + "/")) errors.push("external");
  });
  t.after(() => assert.deepEqual(errors, []));
  await page.route("**/*", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/cdn-cgi/access/logout")
      return route.fulfill({
        contentType: "text/html",
        body: "Saída do Access",
      });
    if (!path.startsWith("/api/")) {
      const file = resolve("dist", path === "/" ? "index.html" : path.slice(1));
      if (!file.startsWith(resolve("dist") + "/") || !existsSync(file))
        return route.abort();
      return route.fulfill({ path: file });
    }
    const scoped = path.match(/^\/api\/providers\/second\/admin\/(.+)$/);
    const box = scoped ? state.extra : state;
    const action = scoped ? scoped[1] : path.replace(/^\/api\/(admin\/)?/, "");
    const data = req.postDataJSON() ?? {};
    box.calls.push(action);
    const fail = state.fail[scoped ? "second/" + action : action];
    if (fail === "redirect")
      return route.fulfill({
        status: 302,
        headers: { location: "https://example.cloudflareaccess.com/login" },
      });
    if (fail === "offline") return route.abort();
    if (fail)
      return route.fulfill({
        status: fail,
        json: { error: "Operação recusada. Confira os dados." },
      });
    let json = { ok: true };
    const expires =
      (await page.evaluate(() => Math.floor(Date.now() / 1000))) +
      (action === "test" ? 120 : 60);
    switch (action) {
      case "config":
        json = { title: "Painel administrativo" };
        break;
      case "providers":
        if (req.method() === "POST") {
          const { name, server, pwa } = data;
          const provider = { name, server, pwa, id: "second", revision: 1 };
          state.providers.push(provider);
          json = { provider };
        } else json = { providers: state.providers };
        break;
      case "providers/second/update": {
        const { name, server, pwa, revision } = data;
        const provider = {
          id: "second",
          revision: revision + 1,
          name,
          server,
          pwa,
        };
        state.providers = state.providers.map((p) =>
          p.id === provider.id ? provider : p,
        );
        json = { provider };
        break;
      }
      case "providers/second/delete":
        state.providers = state.providers.filter((p) => p.id !== "second");
        break;
      case "topics/list":
        json = { topics: box.topics };
        break;
      case "topics/create":
        box.topics.push(data);
        break;
      case "topics/disable":
      case "topics/update":
        box.topics = box.topics.map((x) =>
          x.name === data.name
            ? {
                ...x,
                ...(action === "topics/disable" ? { enabled: false } : data),
              }
            : x,
        );
        break;
      case "list":
        json = { devices: box.devices };
        break;
      case "pair":
        json = { expires, code: "c".repeat(32) };
        break;
      case "approve":
        box.devices.find((x) => x.id === data.device).pending = null;
        break;
      case "revoke":
        box.devices = box.devices.filter((x) => x.id !== data.device);
        break;
      case "test":
        json = { expires, id: "d".repeat(32) };
        break;
      case "receipt":
        json = { opened: state.opened };
        break;
      default:
        errors.push("invalid route");
        return route.abort();
    }
    return route.fulfill({ json });
  });
  const open = () => page.goto(origin);
  return { page, state, open };
}
async function screenshot(page, name) {
  if (process.env.CAPTURE_DOCS === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "docs/imagens/" + name + ".png",
      fullPage: true,
      animations: "disabled",
    });
  }
}
test("Zero Trust abre o painel sem formulário e Sair usa o Access", async (t) => {
  const { page, state, open } = await setup(t);
  await open();
  await by(page, "Tópicos").waitFor();
  await page.getByText("private", { exact: true }).first().waitFor();
  assert.deepEqual(state.calls.slice().sort(), [
    "config",
    "list",
    "providers",
    "topics/list",
  ]);
  assert.equal(await page.locator("input[type=password]").count(), 0);
  assert.equal(
    await page.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  await click(page, "Sair");
  await page.waitForURL(origin + "/cdn-cgi/access/logout");
  assert.equal(await page.locator(".console").count(), 0);
});
for (const failure of ["offline", 403, "redirect"]) {
  test("falha ao abrir a configuração • " + failure, async (t) => {
    const { page, state, open } = await setup(t);
    state.fail.config = failure;
    await open();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page.locator(".console, input[type=password]").count(),
      0,
    );
    assert.deepEqual(state.calls, ["config"]);
    delete state.fail.config;
    await page.reload();
    await by(page, "Tópicos").waitFor();
  });
}
test("resumo, busca, lista vazia, recuperação de falhas e expiração", async (t) => {
  const { page, state, open } = await setup(t);
  state.topics = [
    example,
    {
      ...initial,
      name: "atendimento",
      ttlSeconds: 1800,
      publisherIds: ["suporte"],
    },
    { ...initial, name: "operacoes", ttlSeconds: 3600, enabled: false },
    initial,
  ];
  state.devices = [
    { id: active, pending: null, confirmed: 1 },
    { id: pending, pending: 2000000000, confirmed: 1 },
  ];
  await open();
  await page.getByText("alertas", { exact: true }).first().waitFor();
  await screenshot(page, "visao-geral");
  await click(page, "Tópicos");
  const search = page.getByLabel("Pesquisar");
  await search.fill("inexistente");
  await page.getByText("Nenhum registro encontrado.").waitFor();
  await search.fill("ALERTAS");
  assert.equal(await page.locator(".listing article").count(), 1);
  await search.fill("");
  for (const name of ["list", "topics/list"]) {
    state.fail[name] = 502;
    await click(page, "Atualizar");
    await page.locator('[aria-busy="false"]').waitFor();
    await page.getByRole("alert").waitFor();
    delete state.fail[name];
  }
  await click(page, "Atualizar");
  await page.getByRole("alert").waitFor({ state: "hidden" });
  state.fail["topics/list"] = 401;
  await click(page, "Atualizar");
  await page.getByText(/Cloudflare Access/).waitFor();
  assert.equal(await page.locator(".console, input[type=password]").count(), 0);
});
test("tópicos, TTL, leitura, permissões, desativação e reativação", async (t) => {
  const { page, state, open } = await setup(t);
  await open();
  await click(page, "Tópicos");
  await click(page, "Novo tópico");
  const name = page.getByLabel("Nome do tópico");
  const ttl = page.getByLabel("Validade em segundos");
  const ids = page.getByLabel("IDs dos publicadores");
  await name.fill("admin");
  await ttl.fill("300");
  await click(page, "Salvar tópico");
  await page.getByRole("alert").waitFor();
  await name.fill("alertas");
  await ttl.fill("0");
  await click(page, "Salvar tópico");
  assert.ok(!state.calls.includes("topics/create"));
  await ttl.fill("300");
  await page.getByLabel("Leitura única").check();
  await ids.fill("infra, infra");
  await click(page, "Salvar tópico");
  assert.ok(!state.calls.includes("topics/create"));
  await ids.fill("monitoramento, infraestrutura");
  for (const status of [400, 409]) {
    state.fail["topics/create"] = status;
    await click(page, "Salvar tópico");
    await page.getByRole("alert").waitFor();
  }
  delete state.fail["topics/create"];
  await click(page, "Salvar tópico");
  await name.waitFor({ state: "hidden" });
  assert.deepEqual(state.topics[1], example);
  await click(page, "Editar alertas");
  assert.ok(await name.evaluate((el) => el.readOnly));
  await screenshot(page, "topico");
  await ids.fill("");
  await ttl.fill("600");
  await page.getByLabel("Leitura única").uncheck();
  for (const status of [400, 502]) {
    state.fail["topics/update"] = status;
    await click(page, "Salvar tópico");
    await page.getByRole("alert").waitFor();
  }
  delete state.fail["topics/update"];
  await click(page, "Salvar tópico");
  await name.waitFor({ state: "hidden" });
  assert.deepEqual(state.topics[1], {
    ...initial,
    name: "alertas",
    ttlSeconds: 600,
  });
  await click(page, "Desativar alertas");
  await click(page, "Cancelar");
  assert.ok(state.topics[1].enabled);
  await click(page, "Desativar alertas");
  await click(page, "Confirmar desativação");
  await click(page, "Reativar alertas");
  await by(page, "Desativar alertas").waitFor();
  assert.ok(state.topics[1].enabled);
});
test("aparelhos, convite, aprovação, recibo e revogação com confirmação", async (t) => {
  const { page, state, open } = await setup(t);
  state.devices = [{ id: pending, pending: 2000000000, confirmed: 1 }];
  await open();
  await click(page, "Aparelhos");
  for (const failure of [502, "offline"]) {
    state.fail.pair = failure;
    await click(page, "Gerar convite");
    await page.getByRole("alert").waitFor();
  }
  delete state.fail.pair;
  await click(page, "Gerar convite");
  await page.getByText("c".repeat(32)).waitFor();
  await click(page, "Ocultar convite");
  await click(page, "Aprovar");
  const confirm = page.getByLabel("Confirmar identificador");
  for (const wrong of [active, "1234"]) {
    await confirm.fill(wrong);
    await click(page, "Confirmar aprovação");
    assert.ok(!state.calls.includes("approve"));
  }
  await confirm.fill(pending);
  await click(page, "Confirmar aprovação");
  await by(page, "Enviar teste").waitFor();
  for (const status of [400, 502]) {
    state.fail.test = status;
    await click(page, "Enviar teste");
    await page.getByRole("alert").waitFor();
  }
  delete state.fail.test;
  state.opened = true;
  await click(page, "Enviar teste");
  await page.getByText(/Leitura confirmada/).waitFor({ timeout: 7000 });
  await click(page, "Revogar");
  await click(page, "Cancelar");
  await click(page, "Revogar");
  await confirm.fill(active);
  await click(page, "Confirmar revogação");
  assert.ok(!state.calls.includes("revoke"));
  await confirm.fill(pending);
  await click(page, "Confirmar revogação");
  await page.getByText("Nenhum registro encontrado.").waitFor();
  assert.equal(state.devices.length, 0);
});
test("tela estreita, aparelho ainda não confirmado e erros de sincronização", async (t) => {
  const { page, state, open } = await setup(t);
  await page.setViewportSize({ width: 375, height: 812 });
  state.devices = [{ id: pending, pending: 2000000000, confirmed: 0 }];
  state.topics = [{ ...initial, name: "a".repeat(64) }];
  await open();
  for (const tab of ["Tópicos", "Aparelhos"]) {
    await click(page, tab);
    await page.locator(".listing article").first().waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.equal(await by(page, "Aprovar").count(), 0);
});

test("convite e recibo expiram, falhas de consulta nunca confirmam leitura", async (t) => {
  const { page, state, open } = await setup(t);
  state.devices = [{ id: active, pending: null, confirmed: 1 }];
  await page.clock.install();
  await open();
  await click(page, "Aparelhos");
  for (const code of [502, "offline"]) {
    state.fail.receipt = code;
    await click(page, "Enviar teste");
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByText(/Leitura confirmada/).count(), 0);
  }
  delete state.fail.receipt;
  await click(page, "Gerar convite");
  const secret = page.getByText("c".repeat(32));
  await secret.waitFor();
  await page.clock.fastForward(65000);
  await secret.waitFor({ state: "hidden" });
  await page.getByText(/Convite expirado/).waitFor();
  await click(page, "Enviar teste");
  await page.getByText(/Aguardando confirmação/).waitFor();
  await page.clock.fastForward(121000);
  await page.getByText(/teste expirou/).waitFor();
});

test("ações recusadas ou offline preservam a política e a confirmação do aparelho", async (t) => {
  const { page, state, open } = await setup(t);
  state.devices = [{ id: pending, pending: 2000000000, confirmed: 1 }];
  await open();
  await click(page, "Tópicos");
  await click(page, "Desativar private");
  for (const code of [404, "offline"]) {
    state.fail["topics/disable"] = code;
    await click(page, "Confirmar desativação");
    await page.getByRole("alert").waitFor();
    assert.ok(state.topics[0].enabled);
  }
  await click(page, "Cancelar");
  await click(page, "Aparelhos");
  await click(page, "Aprovar");
  await page.getByLabel("Confirmar identificador").fill(pending);
  for (const code of [502, "offline"]) {
    state.fail.approve = code;
    await click(page, "Confirmar aprovação");
    await page.getByRole("alert").waitFor();
    assert.ok(state.devices[0].pending);
  }
  await click(page, "Cancelar");
  await click(page, "Revogar");
  await page.getByLabel("Confirmar identificador").fill(pending);
  for (const code of [502, "offline"]) {
    state.fail.revoke = code;
    await click(page, "Confirmar revogação");
    await page.getByRole("alert").waitFor();
    assert.equal(state.devices.length, 1);
  }
});
for (const failure of [403, "redirect"]) {
  test(
    "perda de acesso oculta os dados sem reenviar a operação • " + failure,
    async (t) => {
      const { page, state, open } = await setup(t);
      await open();
      await page.getByText("private", { exact: true }).first().waitFor();
      state.fail["topics/list"] = failure;
      await click(page, "Atualizar");
      await page.getByText(/Cloudflare Access/).waitFor();
      assert.equal(
        await page.locator(".console, input[type=password]").count(),
        0,
      );
      assert.equal(
        state.calls.filter((action) => action === "topics/list").length,
        2,
      );
    },
  );
}

test("cadastro, QR público e operações separadas em provedores com o mesmo tópico", async (t) => {
  const { page, state, open } = await setup(t);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open();
  await click(page, "Provedores");
  const cards = page.locator(".provider-card");
  const firstLink = primary.pwa + "/?provider=" + primary.server + "/";
  assert.equal(
    await cards.first().locator("a:has(svg[role=img])").getAttribute("href"),
    firstLink,
  );
  await click(page, "Novo provedor");
  const server = "https://topicos.example.org",
    pwa = "https://caixa.example.org";
  const link = pwa + "/?provider=" + server + "/";
  const key = "t".repeat(48);
  for (const [label, value] of [
    ["Nome do provedor", "Operações"],
    ["URL do servidor", server],
    ["URL do PWA", pwa],
    ["Chave administrativa", key],
  ])
    await page.getByLabel(label).fill(value);
  state.fail.providers = 422;
  await click(page, "Cadastrar provedor");
  await page.getByRole("alert").waitFor();
  assert.equal(await cards.count(), 0);
  delete state.fail.providers;
  await click(page, "Cadastrar provedor");
  await page.getByText(/cadastrado.*QR Code/).waitFor();
  await page.locator('[aria-busy="false"]').waitFor();
  assert.equal(await cards.count(), 2);
  const card = cards.filter({ hasText: "Operações" });
  assert.equal(await card.locator('svg[role="img"]').count(), 1);
  for (const a of await card.locator("a").all())
    assert.equal(await a.getAttribute("href"), link);
  assert.ok(!(await page.content()).includes(key));
  await screenshot(page, "provedores");
  await card.getByText("Copiar link").click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
  await page.reload();
  await click(page, "Provedores");
  await card.waitFor();
  assert.equal(await cards.locator('svg[role="img"]').count(), 2);
  await page.setViewportSize({ width: 375, height: 812 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click(page, "Visão geral");
  await page.getByText("Provedor · Operações").waitFor();
  await click(page, "Tópicos");
  await page.getByLabel("Pesquisar").fill("Operações");
  assert.equal(await page.locator(".listing article").count(), 1);
  await click(page, "Editar private");
  await page.getByLabel("Validade em segundos").fill("420");
  await click(page, "Salvar tópico");
  await page.getByText(/Tópico atualizado/).waitFor();
  assert.equal(state.topics[0].ttlSeconds, 86400);
  assert.equal(state.extra.topics[0].ttlSeconds, 420);
  await page
    .locator(".listing article")
    .filter({ hasText: "Operações" })
    .getByRole("button", { name: "Desativar private" })
    .click();
  await click(page, "Confirmar desativação");
  await page.getByText(/Tópico desativado/).waitFor();
  assert.ok(state.topics[0].enabled && !state.extra.topics[0].enabled);
  await click(page, "Novo tópico");
  await page.getByLabel("Provedor").selectOption("second");
  await page.getByLabel("Nome do tópico").fill("urgente");
  await click(page, "Salvar tópico");
  await page.getByText("urgente", { exact: true }).waitFor();
  assert.equal(state.extra.topics.length, 2);
  assert.equal(state.topics.length, 1);
  await click(page, "Aparelhos");
  await page.getByLabel("Provedor").selectOption("second");
  await click(page, "Gerar convite");
  await page.getByText("c".repeat(32)).waitFor();
  assert.ok(
    state.extra.calls.includes("pair") && !state.calls.includes("pair"),
  );
  await page.getByLabel("Provedor").selectOption("default");
  assert.equal(await page.locator(".reveal").count(), 0);
});

test("a indisponibilidade de um provedor preserva as outras caixas e os QR Codes", async (t) => {
  const { page, state, open } = await setup(t);
  state.providers.push({
    id: "second",
    name: "Equipe",
    server: "https://api.example.org",
    pwa: "https://app.example.org",
  });
  state.fail["second/topics/list"] = 502;
  await open();
  await page.getByRole("alert").filter({ hasText: "Equipe" }).waitFor();
  await page.getByText("Provedor · Portal Central").waitFor();
  assert.equal(await page.locator(".listing article").count(), 1);
  await click(page, "Provedores");
  assert.equal(await page.locator('.provider-card svg[role="img"]').count(), 2);
  await click(page, "Aparelhos");
  await page.getByLabel("Provedor").selectOption("second");
  assert.equal(await by(page, "Gerar convite").count(), 0);
  delete state.fail["second/topics/list"];
  await click(page, "Atualizar");
  await by(page, "Gerar convite").waitFor();
});

const external = {
  id: "second",
  name: "Operações",
  server: "https://topicos.example.org",
  pwa: "https://caixa.example.org",
  revision: 1,
};

test("editar atualiza prévia, link, QR Code e tópicos, sem expor a chave", async (t) => {
  const { page, state, open } = await setup(t);
  state.providers.push(external);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open();
  await click(page, "Provedores");
  assert.equal(await by(page, "Editar Portal Central").count(), 0);
  assert.equal(await by(page, "Excluir Portal Central").count(), 0);
  const card = page
    .locator(".provider-card")
    .filter({ hasText: external.name });
  const path = (container) =>
    container.locator("svg[role=img] path").last().getAttribute("d");
  const original = await path(card);
  await click(page, "Editar Operações");
  const server = page.getByLabel("URL do servidor");
  const pwa = page.getByLabel("URL do PWA");
  const secret = page.getByLabel("Chave administrativa");
  assert.equal(await secret.inputValue(), "");
  assert.equal(await server.inputValue(), external.server);
  assert.equal(await pwa.inputValue(), external.pwa);
  assert.ok(!(await secret.evaluate((el) => el.required)));
  const preview = page.locator(".provider-preview");
  assert.equal(await path(preview), original);
  await pwa.fill("https://usuario:chave@pwa.example.org");
  assert.equal(await preview.count(), 0);
  await pwa.fill("http://invalido.example.org");
  assert.equal(await preview.count(), 0);
  const app = "https://pwa.example.org";
  await pwa.fill(app);
  const changed = await path(preview);
  assert.notEqual(changed, original);
  await click(page, "Cancelar");
  assert.equal(await path(card), original);
  await click(page, "Editar Operações");
  await pwa.fill(app);
  const api = "https://api.example.org";
  const link = app + "/?provider=" + api + "/";
  await page.getByLabel("Nome do provedor").fill("Logística");
  await server.fill(api);
  assert.ok(await secret.evaluate((el) => el.required));
  await click(page, "Salvar alterações");
  assert.ok(!state.calls.includes("providers/second/update"));
  const qr = await path(preview);
  assert.notEqual(qr, changed);
  assert.equal(await preview.locator("code").textContent(), link);
  await page.getByLabel("Nome do provedor").focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, "editar-provedor");
  await page.setViewportSize({ width: 375, height: 812 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const key = "k".repeat(48);
  await secret.fill(key);
  state.fail["providers/second/update"] = 422;
  await click(page, "Salvar alterações");
  await page.getByRole("alert").waitFor();
  assert.deepEqual(state.providers[1], external);
  assert.equal(await pwa.inputValue(), app);
  delete state.fail["providers/second/update"];
  await click(page, "Salvar alterações");
  await page.getByText(/Provedor atualizado/).waitFor();
  const updated = page
    .locator(".provider-card")
    .filter({ hasText: "Logística" });
  assert.equal(await path(updated), qr);
  for (const anchor of await updated.locator("a").all())
    assert.equal(await anchor.getAttribute("href"), link);
  await updated.getByText("Copiar link").click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
  assert.ok(!(await page.content()).includes(key));
  await page.reload();
  await page.getByText("Provedor · Logística").waitFor();
  await click(page, "Provedores");
  assert.equal(await path(updated), qr);
  await click(page, "Editar Logística");
  assert.equal(await secret.inputValue(), "");
  assert.equal(await server.inputValue(), api);
  assert.equal(await pwa.inputValue(), app);
});

test("exclusão pede confirmação, mantém o padrão e atualiza o provedor de aparelhos", async (t) => {
  const { page, state, open } = await setup(t);
  state.providers.push(external);
  await open();
  await click(page, "Aparelhos");
  await page.getByLabel("Provedor").selectOption("second");
  await click(page, "Provedores");
  await click(page, "Excluir Operações");
  await page.getByText(external.server, { exact: true }).waitFor();
  await click(page, "Cancelar");
  assert.ok(!state.calls.includes("providers/second/delete"));
  await click(page, "Excluir Operações");
  state.fail["providers/second/delete"] = 409;
  await click(page, "Confirmar exclusão");
  await page.getByRole("alert").waitFor();
  assert.equal(state.providers.length, 2);
  delete state.fail["providers/second/delete"];
  const count = state.extra.calls.length;
  await click(page, "Confirmar exclusão");
  await page.getByText(/excluído do painel/).waitFor();
  assert.equal(await page.locator(".provider-card").count(), 1);
  await click(page, "Aparelhos");
  assert.equal(await page.getByLabel("Provedor").inputValue(), "default");
  await click(page, "Tópicos");
  assert.equal(await page.locator(".listing article").count(), 1);
  await page.reload();
  await click(page, "Provedores");
  assert.equal(await page.locator(".provider-card").count(), 1);
  assert.equal(state.extra.calls.length, count);
});
