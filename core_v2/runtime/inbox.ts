// Local-only receiver of already committed exports, no SDK connection.
import { DatabaseSync } from "node:sqlite";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { localJournal } from "./sqlite";
import { consume } from "./incremental";
import { hash } from "./port";
import { archive, feeds } from "./v99";

async function main() {
  const [path, dir] = process.argv.slice(2);
  const db = new DatabaseSync(path);
  if (
    !db
      .prepare("select 1 from sqlite_master where name in ('shadow_batches','authority')")
      .get() ||
    (!db.prepare("select 1 from sqlite_master where name='authority'").get() && db.prepare("select 1 from jobs where historical=0").get())
  )
    throw Error("shadow only");
  const journal = localJournal(db);
  db.exec("create table if not exists metric_files(stamp text primary key)");
  const seen = db.prepare("select 1 from metric_files where stamp=?"),
    done = db.prepare("insert or ignore into metric_files values(?)");
  let accepted = 0,
    rejected = 0;
  for (const name of readdirSync(dir)
    .filter((x) => x.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    try {
      const file = join(dir, name),
        st = lstatSync(file, { bigint: true });
      if (!st.isFile() || st.size > 16777216n) throw Error("input");
      const stamp = hash([
        name,
        String(st.ino),
        String(st.ctimeNs),
        String(st.size),
      ]);
      if (seen.get(stamp)) continue;
      const { source, seq, at, records, completeStock } = JSON.parse(
        readFileSync(file, "utf8"),
      );
      if (
        !Number.isFinite(at) ||
        at <= 0 ||
        at > Date.now() / 1000 ||
        !Array.isArray(records)
      )
        throw Error("cut");
      if (source === "authorized_audience") {
        if (completeStock !== true || records.length !== 1)
          throw Error("aggregate");
        const [r] = records;
        if (
          !Number.isSafeInteger(seq) ||
          seq < 1 ||
          !Object.keys(r).length ||
          Object.keys(r).some((k) => !["users", "navigation"].includes(k))
        )
          throw Error("unexpected audience data");
        const values = Object.entries(r).map(([metric, v]) => {
          if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0)
            throw Error("count");
          return {
            engine: "audience",
            metric,
            value: v,
            at,
            key: hash([source, at, metric]),
            source: "authorized_audience" as const,
          };
        });
        await archive(journal, values);
      } else {
        if (!feeds.includes(source)) throw Error("source");
        const status = await consume(
          journal,
          source,
          seq,
          at,
          records,
          completeStock === true,
          true,
        );
        if (status !== "committed" && status !== "replayed")
          throw Error("unconfirmed");
      }
      done.run(stamp);
      accepted++;
    } catch {
      rejected++;
    }
  }
  db.close();
  console.log(JSON.stringify({ accepted, rejected }));
  if (rejected) process.exitCode = 2;
}
main().catch(() => {
  console.error("local inbox unavailable");
  process.exitCode = 1;
});
