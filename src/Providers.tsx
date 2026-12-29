import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  Server,
  SquarePen,
  Trash2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { providerOrigin } from "./providers.js";
import type { Provider } from "./api";

export type ProviderAction =
  { type: "create" } | { type: "edit" | "delete"; provider: Provider };
type Start = (action: ProviderAction) => void;
const setupLink = (pwa: string, server: string) =>
  pwa + "/?provider=" + server + "/";

function ProviderCard({
  provider,
  start,
}: {
  provider: Provider;
  start: Start;
}) {
  const { name, server, pwa } = provider;
  const link = setupLink(pwa, server);
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setFeedback("Link copiado.");
    } catch {
      setFeedback("Use a opção de copiar endereço no link acima.");
    }
  }
  return (
    <article className="provider-card">
      <div>
        <h2>
          <Server />
          {name}
          {provider.id === "default" && (
            <span className="badge" title="Gerenciado pela Cloudflare">
              Padrão
            </span>
          )}
        </h2>
        <dl>
          <dt>Servidor</dt>
          <dd>{server}</dd>
          <dt>PWA</dt>
          <dd>{pwa}</dd>
        </dl>
        <div className="provider-links">
          <a href={link} target="_blank" rel="noreferrer">
            Configurar no PWA <ExternalLink size={15} />
          </a>
          <button type="button" className="quiet" onClick={copy}>
            <Copy size={16} />
            Copiar link
          </button>
          {provider.id !== "default" && (
            <>
              <button
                type="button"
                className="quiet"
                aria-label={"Editar " + name}
                onClick={() => start({ type: "edit", provider })}
              >
                <SquarePen size={16} />
                Editar
              </button>
              <button
                type="button"
                className="quiet danger"
                aria-label={"Excluir " + name}
                onClick={() => start({ type: "delete", provider })}
              >
                <Trash2 size={16} />
                Excluir
              </button>
            </>
          )}
        </div>
        <small aria-live="polite">{feedback}</small>
      </div>
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        aria-label={"Configurar " + name + " no PWA"}
      >
        <QRCodeSVG
          value={link}
          size={180}
          level="M"
          marginSize={4}
          title={"QR Code de " + name}
        />
      </a>
    </article>
  );
}

export function ProviderSelect({
  providers,
  value,
  onChange,
}: {
  providers: Provider[];
  value: string;
  onChange?: (id: string) => void;
}) {
  return (
    <label className="provider-select full">
      Provedor
      <select
        name="provider"
        value={onChange ? value : undefined}
        defaultValue={onChange ? undefined : value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      >
        {providers.map((p) => (
          <option value={p.id} key={p.id}>
            {p.name} · {new URL(p.server).hostname}
          </option>
        ))}
      </select>
    </label>
  );
}

type Props = {
  providers: Provider[];
  action?: ProviderAction;
  start: Start;
  cancel: () => void;
  save: (data: FormData, provider?: Provider) => void;
  remove: (provider: Provider) => void;
  busy: boolean;
};

function ProviderEditor({
  provider,
  cancel,
  save,
  busy,
}: Pick<Props, "cancel" | "save" | "busy"> & { provider?: Provider }) {
  const [server, setServer] = useState(provider?.server ?? "");
  const [pwa, setPwa] = useState(provider?.pwa ?? "");
  const serverOrigin = providerOrigin(server);
  const pwaOrigin = providerOrigin(pwa);
  const keepKey = !!provider && provider.server === serverOrigin;
  const preview =
    serverOrigin && pwaOrigin && serverOrigin !== pwaOrigin
      ? setupLink(pwaOrigin, serverOrigin)
      : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(new FormData(event.currentTarget), provider);
  }
  return (
    <form className="editor" autoComplete="off" onSubmit={submit}>
      <h2 className="full">
        <Server />
        {provider ? "Editar provedor" : "Novo provedor"}
      </h2>
      <label className="full">
        Nome do provedor
        <input
          required
          name="name"
          defaultValue={provider?.name}
          maxLength={64}
          placeholder="Ex. Operações"
        />
      </label>
      <label>
        URL do servidor
        <input
          type="url"
          required
          name="server"
          value={server}
          onChange={(e) => setServer(e.target.value)}
          placeholder="https://topicos.example.org"
        />
      </label>
      <label>
        URL do PWA
        <input
          type="url"
          required
          name="pwa"
          value={pwa}
          onChange={(e) => setPwa(e.target.value)}
          placeholder="https://caixa.example.org"
        />
      </label>
      <label className="full">
        Chave administrativa
        <input
          key={serverOrigin}
          required={!keepKey}
          type="password"
          name="token"
          autoComplete="new-password"
          minLength={32}
          maxLength={256}
        />
        <small>
          {keepKey
            ? "Deixe em branco para manter a chave atual."
            : provider
              ? "Informe a chave do novo servidor. A chave salva não será enviada a outro domínio."
              : "Confira o domínio antes de enviar a chave exclusiva deste provedor."}
        </small>
      </label>
      {preview && (
        <div className="full provider-preview">
          <QRCodeSVG
            value={preview}
            size={180}
            level="M"
            marginSize={4}
            title="Prévia do QR Code"
          />
          <div>
            <strong>Prévia do QR Code</strong>
            <code>{preview}</code>
            <small>Salve para validar o endereço antes de compartilhar.</small>
          </div>
        </div>
      )}
      <div className="full actions">
        <button type="button" className="quiet" onClick={cancel}>
          Cancelar
        </button>
        <button>
          <Check size={17} />
          {busy
            ? "Verificando…"
            : provider
              ? "Salvar alterações"
              : "Cadastrar provedor"}
        </button>
      </div>
    </form>
  );
}

export function Providers({
  providers,
  action,
  start,
  cancel,
  save,
  remove,
  busy,
}: Props) {
  if (action?.type === "delete") {
    const { provider } = action;
    return (
      <section className="provider-delete" aria-labelledby="delete-title">
        <h2 id="delete-title">Excluir {provider.name} do painel?</h2>
        <code>{provider.server}</code>
        <p>
          O painel removerá o cadastro e a chave salva. Os tópicos, as mensagens
          e os aparelhos continuarão no servidor. Para voltar a administrá-lo,
          cadastre o provedor novamente.
        </p>
        <div className="actions">
          <button type="button" className="quiet" onClick={cancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="confirm-delete"
            onClick={() => remove(provider)}
          >
            <Trash2 size={16} />
            Confirmar exclusão
          </button>
        </div>
      </section>
    );
  }
  if (action)
    return (
      <ProviderEditor
        provider={action.type === "edit" ? action.provider : undefined}
        cancel={cancel}
        save={save}
        busy={busy}
      />
    );
  return (
    <>
      <div className="tools">
        <p className="provider-intro">
          Leia o QR Code para configurar o servidor no PWA. Para vincular o
          aparelho, gere um convite em <b>Aparelhos</b>.
        </p>
        <button onClick={() => start({ type: "create" })}>
          <Plus size={17} />
          Novo provedor
        </button>
      </div>
      {providers.map((p) => (
        <ProviderCard key={p.id} provider={p} start={start} />
      ))}
    </>
  );
}
