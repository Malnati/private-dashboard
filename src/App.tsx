import "./style.css";
import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, BellRing, LockKeyhole, LogOut } from "lucide-react";
import Console from "./Console";
import { call, describe, type Session } from "./api";

function App() {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call<Session>("session")
      .then((s) => {
        setSession(s);
        document.title = s.title;
      })
      .catch(() =>
        setError(
          "Não foi possível abrir o painel. Confira a conexão e recarregue a página.",
        ),
      );
  }, []);
  function close(message: string) {
    setSession((prev) => prev && { ...prev, authenticated: false });
    setError(message);
  }
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      await call("login", { password: new FormData(form).get("password") });
      form.reset();
      setSession((prev) => prev && { ...prev, authenticated: true });
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    try {
      await call("logout", {});
      close("");
    } catch {
      close(
        "Saída não confirmada. Apague os cookies deste site antes de deixar o aparelho.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="nt">
      <header>
        <div className="bar">
          <strong>
            <span className="logo">
              <BellRing size={21} />
            </span>
            {session?.title || "Painel administrativo"}
          </strong>
          {session?.authenticated && (
            <button className="quiet" disabled={busy} onClick={logout}>
              <LogOut size={17} />
              Sair
            </button>
          )}
        </div>
      </header>
      {session?.authenticated ? (
        <Console logout={close} />
      ) : (
        <main className="login">
          <form onSubmit={login}>
            <div className="signal">
              <LockKeyhole size={31} />
            </div>
            <h1>Acesso administrativo</h1>
            <p>Entre para gerenciar tópicos e aparelhos.</p>
            {error && <p role="alert">{error}</p>}
            <label>
              Senha
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                maxLength={256}
              />
            </label>
            <button disabled={busy || !session}>
              Entrar
              <ArrowRight size={18} />
            </button>
          </form>
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
