import { DurableObject } from "cloudflare:workers";
import { admin, failure, reply } from "./worker.js";
import { primaryProvider, matchesReader } from "./providers.js";
export { default } from "./worker.js";

const stale = () =>
  reply(
    {
      error:
        "O cadastro mudou durante a operação. Atualize a lista antes de tentar novamente.",
    },
    409,
  );

// Only public fields cross the API. The built-in provider has no editable row.
export class ProviderRegistry extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, server TEXT UNIQUE NOT NULL,
      pwa TEXT UNIQUE NOT NULL, token TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
    )`);
    if (
      !this.sql
        .exec("PRAGMA table_info(providers)")
        .toArray()
        .some((c) => c.name === "revision")
    )
      this.sql.exec(
        "ALTER TABLE providers ADD COLUMN revision INTEGER NOT NULL DEFAULT 1",
      );
  }
  list() {
    return this.sql
      .exec(
        "SELECT id,name,server,pwa,revision FROM providers ORDER BY rowid DESC",
      )
      .toArray();
  }

  remove(id, revision) {
    const result = this.sql.exec(
      "DELETE FROM providers WHERE id=? AND revision=?",
      id,
      revision,
    );
    if (result.rowsWritten) return reply({ ok: true });
    return this.list().some((p) => p.id === id) ? stale() : failure(404);
  }

  async save(data, id, revision) {
    const { name, server, pwa } = data;
    const [current] = id
      ? this.sql.exec("SELECT * FROM providers WHERE id=?", id)
      : [];
    if (id && !current) return failure(404);
    if (current && current.revision !== revision) return stale();
    if (!data.token && server !== current?.server)
      return reply(
        { error: "Informe a chave administrativa do novo servidor." },
        400,
      );
    const token = data.token ?? current.token;
    if (
      [name, server, pwa].some((field) =>
        field.toLowerCase().includes(token.toLowerCase()),
      )
    )
      return failure(400);

    // Check again after the network requests, without yielding before the write.
    const primary = primaryProvider(this.env);
    const conflict = () => {
      if (
        [primary, ...this.list()].some(
          (p) =>
            p.id !== id &&
            (p.name.toLowerCase() === name.toLowerCase() ||
              [p.server, p.pwa].some((url) => url === server || url === pwa)),
        )
      )
        return reply(
          {
            error:
              "Nome, servidor ou PWA já cadastrado. Confira a lista de provedores.",
          },
          409,
        );
      if (
        token === this.env.ADMIN_TOKEN ||
        this.sql
          .exec(
            "SELECT 1 FROM providers WHERE token=? AND id<>?",
            token,
            id ?? "",
          )
          .toArray().length
      )
        return reply(
          {
            error: "Use uma chave administrativa exclusiva para este provedor.",
          },
          400,
        );
    };
    const invalid = conflict();
    if (invalid) return invalid;
    try {
      if (!(await matchesReader(data))) throw Error();
    } catch {
      return reply(
        {
          error:
            "O PWA não confirmou este provedor. Confira os endereços e a configuração de /reader.json.",
        },
        422,
      );
    }
    for (const action of ["topics/list", "list"]) {
      const check = await admin(action, {}, { server, token });
      if (!check.ok)
        return reply(
          {
            error:
              "O provedor não confirmou o acesso aos tópicos e aparelhos. Confira o servidor e a chave administrativa.",
          },
          422,
        );
    }
    const collision = conflict();
    if (collision) return collision;
    const provider = {
      id: id ?? crypto.randomUUID(),
      name,
      server,
      pwa,
      revision: current ? revision + 1 : 1,
    };
    if (current) {
      const result = this.sql.exec(
        "UPDATE providers SET name=?,server=?,pwa=?,token=?,revision=revision+1 WHERE id=? AND revision=?",
        name,
        server,
        pwa,
        token,
        id,
        revision,
      );
      if (!result.rowsWritten) return stale();
    } else {
      this.sql.exec(
        "INSERT INTO providers (id,name,server,pwa,token) VALUES (?,?,?,?,?)",
        provider.id,
        name,
        server,
        pwa,
        token,
      );
    }
    return reply({ provider }, current ? 200 : 201);
  }
  async run(id, action, data, expected) {
    const [provider] = this.sql.exec(
      "SELECT server,token,revision FROM providers WHERE id = ?",
      id,
    );
    if (!provider) return failure(404);
    if (provider.revision !== expected) return stale();
    return admin(action, data, provider);
  }
}
