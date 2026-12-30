import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const [operation, ...options] = process.argv.slice(2);
const dryRun = options.includes("--dry-run");
const aneety = options.includes("--aneety");
if (
  options.some(
    (arg) => operation !== "deploy" || !["--dry-run", "--aneety"].includes(arg),
  )
) {
  console.error(
    "ERRO — Opção inválida. Use npm run deploy ou npm run deploy:aneety com -- --dry-run para simular.",
  );
  process.exit(1);
}
const binary = (name) => resolve("node_modules/.bin", name);
function run(file, args, help, report = false) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
  if (file !== binary("wrangler")) {
    for (const key of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_KEY", "ADMIN_TOKEN"])
      delete env[key];
  }
  const result = spawnSync(file, args, { encoding: "utf8", env });
  if (report && result.stdout?.match(/^(OK|ERRO) —/))
    process.stdout.write(result.stdout);
  if (result.status !== 0) {
    if (report && result.stdout?.startsWith("ERRO —")) process.exit(1);
    const location =
      result.stdout?.match(/[\w/.-]+\.tsx?\(\d+,\d+\): error TS\d+/)?.[0] || "";
    console.error("ERRO —", help, location);
    process.exit(1);
  }
}
function build() {
  run(
    binary("tsc"),
    ["--noEmit"],
    "Revise os tipos em src e execute npm run build novamente.",
  );
  run(
    binary("vite"),
    ["build"],
    "Confira as dependências com npm ci e revise os arquivos da interface.",
  );
}
if (operation === "test" || operation === "ui") {
  if (operation === "ui") build();
  run(
    process.execPath,
    [
      "--test",
      "--test-reporter=./tests/summary.js",
      ...(operation === "ui"
        ? ["tests/panel.test.js"]
        : [
            "tests/access.test.js",
            "tests/worker.test.js",
            "tests/binding.test.js",
          ]),
    ],
    "Confira a instalação do Node e o caminho CHROMIUM.",
    true,
  );
} else if (operation === "build" || operation === "deploy") {
  build();
  if (operation === "deploy")
    run(
      binary("wrangler"),
      [
        "deploy",
        "--keep-vars",
        "--config",
        aneety ? "wrangler.aneety.jsonc" : "wrangler.jsonc",
        ...(dryRun ? ["--dry-run"] : []),
      ],
      "Confira a conta e as permissões do Wrangler antes de repetir o deploy.",
    );
  console.log(
    operation === "build"
      ? "OK — Interface compilada. Execute npm run test:ui antes de publicar."
      : dryRun
        ? "OK — Simulação concluída. Confira os bindings e o domínio antes de publicar."
        : "OK — Painel publicado. Confira a entrada e a lista de tópicos no domínio configurado.",
  );
} else {
  console.error(
    "ERRO — Comando ausente ou inválido. Use npm test, npm run build, npm run test:ui ou npm run deploy.",
  );
  process.exitCode = 1;
}
