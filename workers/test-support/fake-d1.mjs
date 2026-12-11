// A tiny stand-in for a Cloudflare D1 binding, for tests only. D1 is
// SQLite, so this runs the real migrations on Node's built-in SQLite
// (node:sqlite) and offers the parts of the D1 API the Workers use:
// prepare().bind().first() / .all() / .run(), and batch().
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function fakeD1(migrationsDir) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(migrationsDir, f), "utf8"));
  }
  const api = {
    broken: false, // set to true to simulate D1 being down
    raw: db,
    prepare(sql) {
      let params = [];
      const check = () => {
        if (api.broken) throw new Error("D1_ERROR: simulated outage");
      };
      // D1 numbers its parameters ?1, ?2…; node:sqlite accepts the same.
      const stmt = {
        bind(...p) {
          params = p.map((v) => (v === undefined ? null : v));
          return stmt;
        },
        async first(col) {
          check();
          const row = db.prepare(sql).get(...params);
          if (!row) return null;
          const plain = { ...row };
          return col ? plain[col] : plain;
        },
        async all() {
          check();
          return { results: db.prepare(sql).all(...params).map((r) => ({ ...r })), success: true };
        },
        async run() {
          check();
          const r = db.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        },
      };
      return stmt;
    },
    async batch(stmts) {
      check();
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      function check() {
        if (api.broken) throw new Error("D1_ERROR: simulated outage");
      }
    },
  };
  return api;
}
