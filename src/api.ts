export type Topic = {
  name: string;
  ttlSeconds: number;
  once: boolean;
  enabled: boolean;
  publisherIds: string[];
};
export type Device = { id: string; pending: number | null; confirmed: 0 | 1 };
export type Invite = { code: string; expires: number };
export type Receipt = {
  id: string;
  device: string;
  expires: number;
  provider: Provider;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export const describe = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Sem conexão com o serviço. Confira a rede e tente novamente.";
export async function call<T>(
  path: string,
  data?: unknown,
  revision?: number,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: data === undefined ? "GET" : "POST",
    cache: "no-store",
    redirect: "manual",
    headers: {
      "Content-Type": "application/json",
      ...(revision ? { "X-Provider-Revision": String(revision) } : {}),
    },
    body: JSON.stringify(data),
  });
  if (
    response.type === "opaqueredirect" ||
    response.status === 401 ||
    response.status === 403
  )
    throw new ApiError(
      "Acesso interrompido. Recarregue a página para entrar pelo Cloudflare Access.",
      403,
    );
  const result = await response.json();
  if (!response.ok)
    throw new ApiError(
      result.error || "Operação recusada. Confira os dados.",
      response.status,
    );
  return result;
}

export type Provider = {
  revision?: number;
  id: string;
  name: string;
  server: string;
  pwa: string;
};

export function admin<T>(
  provider: Provider,
  action: string,
  data: unknown = {},
) {
  const prefix =
    provider.id === "default" ? "" : "providers/" + provider.id + "/";
  return call<T>(prefix + "admin/" + action, data, provider.revision);
}
