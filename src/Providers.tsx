import { useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, Plus, Server } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { Provider } from "./api";

function ProviderCard({ provider }: { provider: Provider }) {
  const { name, server, pwa } = provider;
  const link = pwa + "/?provider=" + server + "/";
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

export function Providers({
  providers,
  adding,
  start,
  cancel,
  save,
  busy,
}: {
  providers: Provider[];
  adding: boolean;
  start: () => void;
  cancel: () => void;
  save: (data: FormData) => void;
  busy: boolean;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(new FormData(event.currentTarget));
  }
  if (adding)
    return (
      <form className="editor" autoComplete="off" onSubmit={submit}>
        <h2 className="full">
          <Server />
          Novo provedor
        </h2>
        <label className="full">
          Nome do provedor
          <input
            required
            name="name"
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
            placeholder="https://topicos.example.org"
          />
        </label>
        <label>
          URL do PWA
          <input
            type="url"
            required
            name="pwa"
            placeholder="https://caixa.example.org"
          />
        </label>
        <label className="full">
          Chave administrativa
          <input
            required
            type="password"
            name="token"
            autoComplete="new-password"
            minLength={32}
            maxLength={256}
          />
          <small>
            Confira o domínio do servidor antes de enviar. Use a chave exclusiva
            desse provedor. Ela não aparece no link nem no QR Code.
          </small>
        </label>
        <div className="full actions">
          <button type="button" className="quiet" onClick={cancel}>
            Cancelar
          </button>
          <button>
            <Check size={17} />
            {busy ? "Verificando…" : "Cadastrar provedor"}
          </button>
        </div>
      </form>
    );
  return (
    <>
      <div className="tools">
        <p className="provider-intro">
          Leia o QR Code para configurar o servidor no PWA. Para vincular o
          aparelho, gere um convite em <b>Aparelhos</b>.
        </p>
        <button onClick={start}>
          <Plus size={17} />
          Novo provedor
        </button>
      </div>
      {providers.map((p) => (
        <ProviderCard key={p.id} provider={p} />
      ))}
    </>
  );
}
