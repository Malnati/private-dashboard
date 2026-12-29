import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
let browser;
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
});
after(async () => browser?.close());
const origin = "https://panel.test";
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
    const action = path.replace(/^\/api\/(admin\/)?/, "");
    const data = req.postDataJSON() ?? {};
    state.calls.push(action);
    const fail = state.fail[action];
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
      case "topics/list":
        json = { topics: state.topics };
        break;
      case "topics/create":
        state.topics.push(data);
        break;
      case "topics/disable":
      case "topics/update":
        state.topics = state.topics.map((x) =>
          x.name === data.name
            ? {
                ...x,
                ...(action === "topics/disable" ? { enabled: false } : data),
              }
            : x,
        );
        break;
      case "list":
        json = { devices: state.devices };
        break;
      case "pair":
        json = { expires, code: "c".repeat(32) };
        break;
      case "approve":
        state.devices.find((x) => x.id === data.device).pending = null;
        break;
      case "revoke":
        state.devices = state.devices.filter((x) => x.id !== data.device);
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
