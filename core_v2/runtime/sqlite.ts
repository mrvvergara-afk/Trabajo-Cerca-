import { DatabaseSync } from "node:sqlite";
import { encode, hash, replay, type Journal } from "./port";
export function localJournal(db: DatabaseSync): Journal {
  db.exec(
    "CREATE TABLE IF NOT EXISTS tc_v2_events(stream TEXT,revision INTEGER,kind TEXT,event TEXT,request TEXT UNIQUE,receipt TEXT,PRIMARY KEY(stream,revision))",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS tc_v2_unique(id TEXT PRIMARY KEY,event TEXT NOT NULL)",
  );
  const head = db.prepare(
    "SELECT revision,kind FROM tc_v2_events WHERE stream=? ORDER BY revision DESC LIMIT 1",
  );
  return {
    async event(stream, revision) {
      const row = db
        .prepare("select event from tc_v2_events where stream=? and revision=?")
        .get(hash(stream), revision);
      return row ? JSON.parse(String(row.event)) : null;
    },
    async read(stream) {
      return (
        (head.get(hash(stream)) as
          { revision: number; kind: string } | undefined) ?? null
      );
    },
    async append(cmd) {
      const { event, receipt, guards } = encode(cmd);
      db.exec("BEGIN IMMEDIATE");
      try {
        const prior = db
          .prepare("SELECT receipt FROM tc_v2_events WHERE request=?")
          .get(receipt.id);
        if (prior) {
          const r = replay(receipt, JSON.parse(String(prior.receipt)));
          db.exec("COMMIT");
          return r;
        }
        if ((head.get(event.stream)?.revision ?? 0) !== cmd.revision) {
          db.exec("ROLLBACK");
          return "conflict";
        }
        for (const id of guards) {
          if (
            !db
              .prepare("INSERT OR IGNORE INTO tc_v2_unique VALUES(?,?)")
              .run(id, event.id).changes
          ) {
            db.exec("ROLLBACK");
            return "conflict";
          }
        }
        db.prepare("INSERT INTO tc_v2_events VALUES(?,?,?,?,?,?)").run(
          event.stream,
          event.revision,
          event.kind,
          JSON.stringify(event),
          receipt.id,
          JSON.stringify(receipt),
        );
        db.exec("COMMIT");
        return "committed";
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
