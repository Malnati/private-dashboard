// Keep the public provider description separate from the administrative token.
export function primaryProvider(env, panel) {
  const provider = parseProvider(
    {
      name: env.PROVIDER_NAME,
      server: env.TOPIC_ORIGIN,
      pwa: env.READER_ORIGIN,
    },
    panel,
    true,
  );
  if (!provider) throw new Error("Confira as variáveis do provedor padrão.");
  const { name, server, pwa } = provider;
  return { id: "default", name, server, pwa };
}

// Accept HTTPS DNS origins only. Construct API paths on the Worker.
export function providerOrigin(value) {
  if (
    typeof value !== "string" ||
    value.length > 262 ||
    !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\/?$/i.test(
      value,
    ) ||
    !URL.canParse(value)
  )
    return;
  const url = new URL(value);
  if (
    url.hostname.length > 253 ||
    /\.(localhost|internal|local|lan|home|arpa)$/.test(url.hostname)
  )
    return;
  return url.origin;
}

export function parseProvider(data, panel, editing = false) {
  if (
    Object.keys(data).some(
      (k) => !["name", "server", "pwa", "token"].includes(k),
    )
  )
    return;
  const { name, token } = data;
  const server = providerOrigin(data.server),
    pwa = providerOrigin(data.pwa);
  if (
    !server ||
    !pwa ||
    server === pwa ||
    panel === server ||
    panel === pwa ||
    typeof name !== "string" ||
    !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()-]{0,63}$/u.test(name.trim()) ||
    (!(editing && token === undefined) &&
      (typeof token !== "string" || !/^[!-~]{32,256}$/.test(token)))
  )
    return;
  return { name: name.trim().normalize("NFC"), server, pwa, token };
}

export async function matchesReader({ server, pwa }) {
  const response = await fetch(pwa + "/reader.json", {
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok || response.headers.get("X-Private-Topic-Server") !== server)
    return false;
  const reader = await response.json();
  return (
    reader.origin === pwa &&
    reader.rpId === new URL(pwa).hostname &&
    typeof reader.storage === "string" &&
    reader.storage.length > 0
  );
}
