export type Topic = {
  name: string;
  ttlSeconds: number;
  once: boolean;
  enabled: boolean;
  publisherIds: string[];
};
export type Device = { id: string; pending: number | null; confirmed: 0 | 1 };
export type Session = { title: string; authenticated: boolean };
export type Invite = { code: string; expires: number };
export type Receipt = { id: string; device: string; expires: number };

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
export async function call<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: data === undefined ? "GET" : "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok)
    throw new ApiError(
      result.error || "Operação recusada. Confira os dados.",
      response.status,
    );
  return result;
}
