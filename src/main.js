import { DurableObject } from "cloudflare:workers";
import { admin, failure, reply } from "./worker.js";
import { primary, matchesReader } from "./providers.js";
export { default } from "./worker.js";

// One registry per dashboard. Only public fields cross the list/create API.
// Provider credentials stay in the object's encrypted storage.
export class ProviderRegistry extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, server TEXT UNIQUE NOT NULL,
      pwa TEXT UNIQUE NOT NULL, token TEXT NOT NULL
    )`);
  }
  list() {
    return this.sql
      .exec("SELECT id,name,server,pwa FROM providers ORDER BY rowid DESC")
      .toArray();
  }
  async register(data) {
    const { name, server, pwa, token } = data;
    const duplicate = () =>
      [primary, ...this.list()].some(
        (p) =>
          p.name.toLowerCase() === name.toLowerCase() ||
          [p.server, p.pwa].some((url) => url === server || url === pwa),
      );
    const conflict = () =>
      reply(
        {
          error:
            "Nome, servidor ou PWA já cadastrado. Confira a lista de provedores.",
        },
        409,
      );
    const keyInUse = () =>
      token === this.env.ADMIN_TOKEN ||
      this.sql.exec("SELECT 1 FROM providers WHERE token = ?", token).toArray()
        .length;
    if (duplicate()) return conflict();
    if (keyInUse())
      return reply(
        { error: "Use uma chave administrativa exclusiva para este provedor." },
        400,
      );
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
      const check = await admin(action, {}, data);
      if (!check.ok)
        return reply(
          {
            error:
              "O provedor não confirmou o acesso aos tópicos e aparelhos. Confira o servidor e a chave administrativa.",
          },
          422,
        );
    }
    // Another registration may have finished during the network checks.
    if (duplicate() || keyInUse()) return conflict();
    const id = crypto.randomUUID();
    this.sql.exec(
      "INSERT INTO providers (id,name,server,pwa,token) VALUES (?,?,?,?,?)",
      id,
      name,
      server,
      pwa,
      token,
    );
    return reply({ provider: { id, name, server, pwa } }, 201);
  }
  async run(id, action, data) {
    const [provider] = this.sql.exec(
      "SELECT server,token FROM providers WHERE id = ?",
      id,
    );
    return provider ? admin(action, data, provider) : failure(404);
  }
}
