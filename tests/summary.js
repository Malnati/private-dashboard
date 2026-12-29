// Report case names and source locations only. Never print assertions or requests.
export default async function* summary(events) {
  let passed = 0;
  const failures = [];
  for await (const { type, data } of events) {
    if (type === "test:pass") passed++;
    if (type !== "test:fail") continue;
    const location = data.details?.error?.cause?.stack?.match(
      /(?:tests|src)\/[\w.-]+:\d+:\d+/,
    )?.[0];
    failures.push(
      (location || data.file?.split("/").pop()) + " — " + data.name,
    );
  }
  if (failures.length || !passed) {
    yield (
      "ERRO — " +
      passed +
      " aprovados. Confira as dependências e corrija os casos abaixo antes de publicar.\n" +
      failures.join("\n") +
      "\n"
    );
  } else {
    yield (
      "OK — " +
      passed +
      " testes aprovados. Revise o resultado antes de publicar.\n"
    );
  }
}
