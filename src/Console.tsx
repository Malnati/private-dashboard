import { useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  LayoutDashboard,
  Hash,
  Smartphone,
  RefreshCw,
  Plus,
  ChevronRight,
  Search,
  ShieldCheck,
  Clock3,
  SquarePen,
  Check,
  ScanLine,
  UsersRound,
  Radio,
} from "lucide-react";
import {
  ApiError,
  call,
  describe,
  type Device,
  type Topic,
  type Invite,
  type Receipt,
} from "./api";
import "./console.css";

const nav = [
  ["Visão geral", LayoutDashboard],
  ["Tópicos", Hash],
  ["Aparelhos", Smartphone],
] as const;
const group = (id: string) => id.match(/.{4}/g)?.join(" ");
const now = () => Math.floor(Date.now() / 1000);
const duration = (n: number) =>
  n % 3600 === 0 ? n / 3600 + " h" : n % 60 === 0 ? n / 60 + " min" : n + " s";
type Decision = { type: "disable" | "approve" | "revoke"; target: string };
const labels = {
  disable: "desativação",
  approve: "aprovação",
  revoke: "revogação",
};
function TopicEditor({
  topic,
  submit,
  cancel,
}: {
  topic: Topic | null;
  submit: (e: FormEvent<HTMLFormElement>) => void;
  cancel: () => void;
}) {
  return (
    <form className="editor" onSubmit={submit}>
      <h2 className="full">
        <Hash />
        {topic ? "Editar tópico" : "Novo tópico"}
      </h2>
      <label>
        Nome do tópico
        <input
          name="name"
          required
          maxLength={64}
          readOnly={!!topic}
          defaultValue={topic?.name}
          placeholder="ex. alertas"
        />
      </label>
      <label>
        Validade em segundos
        <input
          name="ttl"
          required
          type="number"
          min={1}
          max={86400}
          step={1}
          defaultValue={topic?.ttlSeconds ?? 86400}
        />
      </label>
      <label className="full">
        IDs dos publicadores
        <input
          name="ids"
          placeholder="ex. principal, infraestrutura"
          defaultValue={topic?.publisherIds.join(", ")}
        />
        <small>
          Separe os IDs por vírgulas. Deixe em branco para bloquear todos os
          envios.
        </small>
      </label>
      <label className="check">
        <input name="once" type="checkbox" defaultChecked={topic?.once} />
        Leitura única
      </label>
      <label className="check">
        <input
          name="enabled"
          type="checkbox"
          defaultChecked={topic?.enabled ?? true}
        />
        Tópico ativo
      </label>
      <div className="full actions">
        <button type="button" className="quiet" onClick={cancel}>
          Cancelar
        </button>
        <button>
          <Check size={17} />
          Salvar tópico
        </button>
      </div>
    </form>
  );
}
export default function Console({
  logout,
}: {
  logout: (message: string) => void;
}) {
  const [page, setPage] = useState(0);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Topic | null>();
  const [decision, setDecision] = useState<Decision>();
  const [invite, setInvite] = useState<Invite>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [clock, setClock] = useState(now);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const admin = <T,>(path: string, data: unknown = {}) =>
    call<T>("admin/" + path, data);
  function failed(err: unknown) {
    if (err instanceof ApiError && err.status === 401)
      logout("Sua sessão expirou. Entre novamente.");
    else setError(describe(err));
  }
  async function load() {
    const [t, d] = await Promise.all([
      admin<{ topics: Topic[] }>("topics/list"),
      admin<{ devices: Device[] }>("list"),
    ]);
    setTopics(t.topics);
    setDevices(d.devices);
    setLoaded(true);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNote("");
    setError("");
    try {
      await action();
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(load);
  }, []);
  useEffect(() => {
    if (!invite) return;
    const interval = setInterval(() => {
      setClock(now());
      if (now() >= invite.expires) {
        setInvite(undefined);
        setNote(
          "Convite expirado. Gere outro se precisar vincular um aparelho.",
        );
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [invite]);
  useEffect(() => {
    if (!receipt) return;
    let stopped = false;
    let timer: number;
    async function check(r: Receipt) {
      if (stopped) return;
      if (now() >= r.expires) {
        setReceipt(undefined);
        setError(
          "O teste expirou. Confira o aparelho antes de tentar novamente.",
        );
        return;
      }
      try {
        const result = await admin<{ opened: boolean }>("receipt", {
          device: r.device,
          id: r.id,
        });
        if (stopped) return;
        if (result.opened) {
          setReceipt(undefined);
          setNote("Leitura confirmada no aparelho.");
          return;
        }
        timer = window.setTimeout(() => void check(r), 2500);
      } catch (err) {
        if (!stopped) {
          setReceipt(undefined);
          failed(err);
        }
      }
    }
    void check(receipt);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [receipt]);
  function reset() {
    setEditing(undefined);
    setDecision(undefined);
    setInvite(undefined);
    setError("");
    setNote("");
  }
  function navigate(index: number) {
    reset();
    setReceipt(undefined);
    setPage(index);
    setQuery("");
  }
  function mutate(path: string, data: unknown, message: string) {
    void run(async () => {
      await admin(path, data);
      reset();
      setQuery("");
      setNote(message);
      await load();
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name")).trim();
    const raw = String(form.get("ids")).trim();
    const publisherIds = raw ? raw.split(",").map((x) => x.trim()) : [];
    if (
      !/^[a-z][a-z0-9_-]{0,63}$/.test(name) ||
      ["admin", "vault"].includes(name)
    ) {
      setError(
        "Nome indisponível. Comece com uma letra minúscula e use letras minúsculas, números, hífen ou sublinhado. Evite admin e vault.",
      );
      return;
    }
    if (
      publisherIds.some(
        (id) => !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id),
      ) ||
      new Set(publisherIds).size !== publisherIds.length
    ) {
      setError("Confira os IDs. Remova campos vazios, espaços e duplicatas.");
      return;
    }
    const topic = {
      name,
      ttlSeconds: Number(form.get("ttl")),
      enabled: form.has("enabled"),
      once: form.has("once"),
      publisherIds,
    };
    mutate(
      editing ? "topics/update" : "topics/create",
      topic,
      editing
        ? "Tópico atualizado. As entregas pendentes mantêm a política anterior."
        : "Tópico cadastrado.",
    );
  }
  function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!decision) return;
    const { type, target } = decision;
    if (type === "disable")
      return mutate(
        "topics/disable",
        { name: target },
        "Tópico desativado. As entregas pendentes foram preservadas.",
      );
    if (
      String(new FormData(e.currentTarget).get("confirmation")).replaceAll(
        " ",
        "",
      ) !== target
    ) {
      setError(
        "Os identificadores não coincidem. Confira os oito grupos antes de confirmar.",
      );
      return;
    }
    mutate(
      type,
      { device: target },
      type === "approve" ? "Aparelho aprovado." : "Aparelho revogado.",
    );
  }
  function choose(value: Decision) {
    reset();
    setDecision(value);
  }
  const overview = page === 0;
  const stats = [
    ["Tópicos ativos", topics.filter((t) => t.enabled).length, Hash],
    [
      "Publicadores autorizados",
      new Set(topics.filter((t) => t.enabled).flatMap((t) => t.publisherIds))
        .size,
      UsersRound,
    ],
    ["Aparelhos ativos", devices.filter((d) => !d.pending).length, Smartphone],
    ["Aprovações pendentes", devices.filter((d) => d.pending).length, Clock3],
  ] as const;
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const filtered = topics.filter((t) => matches(t.name, ...t.publisherIds));
  const hardware = devices.filter((d) => matches(d.id, group(d.id) || ""));
  const cancel = (
    <button type="button" className="quiet" onClick={reset}>
      Cancelar
    </button>
  );
  const noRows = <p className="empty">Nenhum registro encontrado.</p>;
  return (
    <main className="console">
      <nav aria-label="Administração">
        {nav.map(([title, Icon], index) => (
          <button
            key={title}
            className="quiet"
            disabled={busy}
            aria-current={page === index ? "page" : undefined}
            onClick={() => navigate(index)}
          >
            <Icon size={18} />
            {title}
          </button>
        ))}
      </nav>
      <div className="desk" aria-busy={busy}>
        <div className="actions">
          <h1>{nav[page][0]}</h1>
          <button
            className="quiet"
            disabled={busy || editing !== undefined || !!decision}
            onClick={() => run(load)}
          >
            <RefreshCw size={16} />
            Atualizar
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {note && <p role="status">{note}</p>}
        {loaded && (
          <fieldset className="surface" disabled={busy}>
            {overview ? (
              <>
                <div className="numbers">
                  {stats.map(([label, value, Icon]) => (
                    <div key={label}>
                      <Icon size={19} />
                      <strong>{value}</strong>
                      {label}
                    </div>
                  ))}
                </div>
                <div className="actions">
                  <h2>Tópicos</h2>
                  <button className="quiet" onClick={() => navigate(1)}>
                    Gerenciar tópicos
                    <ChevronRight size={16} />
                  </button>
                </div>
              </>
            ) : (
              <div className="tools">
                <label className="search">
                  <Search size={16} />
                  <input
                    aria-label="Pesquisar"
                    placeholder={
                      page === 1
                        ? "Pesquisar tópico ou publicador"
                        : "Pesquisar aparelho"
                    }
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                {page === 1
                  ? editing === undefined &&
                    !decision && (
                      <button
                        onClick={() => {
                          reset();
                          setEditing(null);
                        }}
                      >
                        <Plus size={17} />
                        Novo tópico
                      </button>
                    )
                  : !decision &&
                    !invite && (
                      <button
                        onClick={() =>
                          run(async () => {
                            const value = await admin<Invite>("pair");
                            setClock(now());
                            setInvite(value);
                          })
                        }
                      >
                        <ScanLine size={18} />
                        Gerar convite
                      </button>
                    )}
              </div>
            )}
            {editing !== undefined && (
              <TopicEditor topic={editing} submit={submit} cancel={reset} />
            )}
            {decision && (
              <form className="editor" onSubmit={confirm}>
                <div className="full">
                  <strong>Confirmar {labels[decision.type]}</strong>
                  {decision.type === "disable" ? (
                    <p>
                      Suspender novos envios para <b>{decision.target}</b>? As
                      entregas pendentes continuam disponíveis.
                    </p>
                  ) : (
                    <>
                      <p>
                        {decision.type === "approve"
                          ? "Compare os oito grupos com os exibidos no aparelho."
                          : "A revogação apaga as cópias do aparelho e cancela os convites e cadastros pendentes da caixa."}
                      </p>
                      <code>{group(decision.target)}</code>
                      <label>
                        Confirmar identificador
                        <input
                          required
                          name="confirmation"
                          autoComplete="off"
                        />
                      </label>
                    </>
                  )}
                </div>
                <div className="actions full">
                  {cancel}
                  <button>Confirmar {labels[decision.type]}</button>
                </div>
              </form>
            )}
            {invite && (
              <section className="reveal">
                <QRCodeSVG
                  value={invite.code}
                  size={164}
                  marginSize={4}
                  title="Convite privado"
                />
                <div>
                  <strong>
                    Convite privado · {Math.max(0, invite.expires - clock)} s
                  </strong>
                  <p>
                    Leia o código no aparelho. Depois, atualize a lista para
                    conferir o identificador.
                  </p>
                  <code>{invite.code}</code>
                  <button
                    className="quiet"
                    onClick={() => setInvite(undefined)}
                  >
                    Ocultar convite
                  </button>
                </div>
              </section>
            )}
            {receipt && (
              <p role="status">
                Abra o teste no aparelho. Aguardando confirmação de leitura.
              </p>
            )}
            {editing === undefined &&
              !decision &&
              (page !== 2 ? (
                filtered.length ? (
                  <div className="listing">
                    {filtered.slice(0, overview ? 6 : undefined).map((t) => (
                      <article key={t.name}>
                        <div className="subject">
                          <span className="symbol">
                            <Hash size={19} />
                          </span>
                          <div>
                            <strong>{t.name}</strong>
                            <small>
                              {duration(t.ttlSeconds)} ·{" "}
                              {t.once ? "Leitura única" : "Releitura"} ·{" "}
                              {t.publisherIds.length === 0
                                ? "Sem publicadores"
                                : t.publisherIds.join(", ")}
                            </small>
                          </div>
                        </div>
                        <div className="row-actions">
                          <span
                            className={t.enabled ? "badge active" : "badge"}
                          >
                            {t.enabled ? "Ativo" : "Inativo"}
                          </span>
                          {!overview && (
                            <>
                              <button
                                aria-label={"Editar " + t.name}
                                className="quiet"
                                onClick={() => {
                                  reset();
                                  setEditing(t);
                                }}
                              >
                                <SquarePen size={16} />
                                Editar
                              </button>
                              <button
                                className={t.enabled ? "quiet danger" : "quiet"}
                                aria-label={
                                  (t.enabled ? "Desativar " : "Reativar ") +
                                  t.name
                                }
                                onClick={() =>
                                  t.enabled
                                    ? choose({
                                        type: "disable",
                                        target: t.name,
                                      })
                                    : mutate(
                                        "topics/update",
                                        { name: t.name, enabled: true },
                                        "Tópico reativado.",
                                      )
                                }
                              >
                                {t.enabled ? "Desativar" : "Reativar"}
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  noRows
                )
              ) : hardware.length ? (
                <div className="listing">
                  {hardware.map((d) => (
                    <article key={d.id}>
                      <div>
                        <code>{group(d.id)}</code>
                        <small>
                          {d.pending
                            ? d.confirmed
                              ? "Aguardando aprovação"
                              : "Aguardando confirmação no aparelho"
                            : "Aparelho ativo"}
                        </small>
                      </div>
                      <div>
                        {d.pending ? (
                          d.confirmed === 1 && (
                            <button
                              onClick={() =>
                                choose({ type: "approve", target: d.id })
                              }
                            >
                              <ShieldCheck size={17} />
                              Aprovar
                            </button>
                          )
                        ) : (
                          <button
                            className="quiet"
                            disabled={!!receipt}
                            onClick={() =>
                              run(async () =>
                                setReceipt({
                                  ...(await admin<{
                                    id: string;
                                    expires: number;
                                  }>("test", { device: d.id })),
                                  device: d.id,
                                }),
                              )
                            }
                          >
                            <Radio size={17} />
                            Enviar teste
                          </button>
                        )}
                        <button
                          className="quiet danger"
                          onClick={() =>
                            choose({ type: "revoke", target: d.id })
                          }
                        >
                          Revogar
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                noRows
              ))}
          </fieldset>
        )}
      </div>
    </main>
  );
}
