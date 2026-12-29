import "./style.css";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BellRing, LogOut } from "lucide-react";
import Console from "./Console";
import { call, describe } from "./api";

function App() {
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    call<{ title: string }>("config")
      .then(({ title }) => {
        setTitle(title);
        document.title = title;
      })
      .catch((err) => setError(describe(err)));
  }, []);
  return (
    <div className="nt">
      <header>
        <div className="bar">
          <strong>
            <span className="logo">
              <BellRing size={21} />
            </span>
            {title || "Painel administrativo"}
          </strong>
          <button
            className="quiet"
            onClick={() => window.location.replace("/cdn-cgi/access/logout")}
          >
            <LogOut size={17} />
            Sair
          </button>
        </div>
      </header>
      {error ? (
        <main>
          <p role="alert">{error}</p>
        </main>
      ) : (
        title && <Console onAccessDenied={setError} />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
