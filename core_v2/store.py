"""Single-host shadow coordinator. All timestamps are UTC seconds."""

import hashlib
from collections import Counter
import json
import sqlite3
from pathlib import Path
import re
import time
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from automation.motor_d_express import (
    COMMUNES,
    canonical_url,
    job_source_identity,
    normalize,
)

ZONE = ZoneInfo("America/Santiago")
EDGES = {
    "detected": {"extract"},
    "extract": {"validate", "ocr", "restricted", "evidence", "duplicate"},
    "validate": {"approved", "evidence", "rejected", "duplicate"},
    "approved": {"ready"},
    "ready": {"sent", "evidence"},
    "sent": {"received"},
    "received": {"visible"},
    "visible": set(),
    **{
        s: {"extract"} for s in ("ocr", "restricted", "evidence", "quarantine", "retry")
    },
}
FINAL = {"expired", "withdrawn", "rejected", "duplicate", "failed"}


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()


def midnight(day):
    return datetime.combine(date.fromisoformat(day), datetime.min.time(), ZONE)


def deadline(day):
    if day is not None and not isinstance(day, str):
        raise ValueError("invalid deadline")
    if day and "T" in day:
        dt = datetime.fromisoformat(day)
        if not dt.tzinfo:
            raise ValueError("offset required")
        return dt.timestamp()
    return (midnight(day) + timedelta(days=1)).timestamp() if day else None


def identity(item):
    url = canonical_url(item.get("url"))
    if not url:
        raise ValueError("invalid source")
    origin = job_source_identity(url) or url
    if item.get("verified_reference"):
        origin = item["verified_reference"]
    unit = item.get("unit")
    if job_source_identity(url) and unit in (None, job_source_identity(url)):
        unit = "native"
    if not unit:
        unit = [normalize(item.get(k) or "") for k in ("title", "employer", "town")]
    return digest([origin, unit])


class Store:
    def __init__(self, path, clock=time.time, readonly=False):
        self.now = clock
        self.db = sqlite3.connect(
            Path(path).resolve().as_uri() + "?mode=ro" if readonly else path,
            uri=readonly,
            isolation_level=None,
            timeout=10,
        )
        self.db.row_factory = sqlite3.Row
        self.sql = self.db.execute
        if readonly:
            return
        self.db.executescript("""
        PRAGMA foreign_keys=ON;
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS jobs(
          id TEXT PRIMARY KEY, engine TEXT, source TEXT, town TEXT, item TEXT,
          found REAL, expires REAL, state TEXT, changed REAL, historical INTEGER,
          priority INTEGER, next REAL, lease TEXT, until REAL, attempts INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS events(
          seq INTEGER PRIMARY KEY, id TEXT REFERENCES jobs, at REAL, state TEXT, reason TEXT, proof TEXT, manual INTEGER);
        CREATE INDEX IF NOT EXISTS timeline ON events(id,seq);
        CREATE TABLE IF NOT EXISTS observations(
          key TEXT PRIMARY KEY,id TEXT REFERENCES jobs, engine TEXT, source TEXT, at REAL, evidence TEXT);
        CREATE TABLE IF NOT EXISTS delivery(
          id TEXT PRIMARY KEY REFERENCES jobs, batch TEXT, receipt TEXT UNIQUE, public_id TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS snapshots(version TEXT PRIMARY KEY, captured REAL UNIQUE, proof TEXT);
        CREATE TABLE IF NOT EXISTS checks(
          id TEXT REFERENCES jobs, at REAL, snapshot TEXT, result TEXT, proof TEXT,
          PRIMARY KEY(id,snapshot));
        CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY REFERENCES jobs, link TEXT);
        CREATE TABLE IF NOT EXISTS scans(
          run TEXT, engine TEXT, source TEXT, town TEXT, at REAL, status TEXT,
          PRIMARY KEY(run,engine,source,town));
        CREATE TABLE IF NOT EXISTS inputs(
          key TEXT PRIMARY KEY, historical INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS facts(
          key TEXT PRIMARY KEY, at REAL, engine TEXT, metric TEXT, value REAL, proof TEXT);
        CREATE INDEX IF NOT EXISTS cohort ON jobs(historical,found,id);
        CREATE INDEX IF NOT EXISTS queue_due ON jobs(state,next,until);
        CREATE INDEX IF NOT EXISTS job_observation ON observations(id);
        CREATE INDEX IF NOT EXISTS scan_time ON scans(at);
        CREATE INDEX IF NOT EXISTS fact_time ON facts(at);
        """)

    @contextmanager
    def tx(self):
        self.sql("BEGIN IMMEDIATE")
        try:
            yield
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise

    def job(self, k):
        return self.sql("select * from jobs where id=?", (k,)).fetchone()

    def _event(self, k, state, reason, proof, manual=False):
        self.sql(
            "insert into events values(NULL,?,?,?,?,?,?)",
            (k, self.now(), state, reason, digest(proof), int(manual)),
        )

    def _move(self, k, state, reason, proof, manual=False):
        old = self.job(k)["state"]
        if old in FINAL or (
            state not in EDGES[old]
            and state not in {"expired", "withdrawn", "failed", "quarantine"}
        ):
            raise ValueError((old, state))
        t = self.now()
        self.sql(
            """update jobs set state=?,changed=?,next=?,lease=NULL,until=NULL,
                 attempts=0 where id=?""",
            (state, t, t, k),
        )
        self._event(k, state, reason, proof, manual)

    def add(self, x, engine, source, historical=False):
        k = identity(x)
        t = self.now()
        try:
            end = deadline(x.get("deadline"))
        except ValueError:
            end = None
            x = {**x, "hold": "invalid deadline"}
        with self.tx():
            token = digest([engine, source, x])
            existing = self.job(k)
            if existing and existing["historical"] != historical:
                raise ValueError("separate replay and operational stores")
            if not existing:
                self.sql(
                    """insert into jobs(id,engine,source,town,item,found,expires,state,
                   changed,historical,priority,next) values(?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        k,
                        engine,
                        source,
                        x.get("town"),
                        json.dumps(x),
                        t,
                        end,
                        "detected",
                        t,
                        historical,
                        x.get("priority", 0),
                        t,
                    ),
                )
                self._event(k, "detected", engine, x)
                self._move(k, "extract", "admitted", x)
            if self.sql(
                "insert or ignore into observations values(?,?,?,?,?,?)",
                (token, k, engine, source, t, json.dumps(x)),
            ).rowcount:
                if (
                    self.sql(
                        "select count(*) from observations where id=?", (k,)
                    ).fetchone()[0]
                    > 1
                ):
                    self._event(k, "duplicate_observation", "same identity", x)
        return k

    def expire(self):
        with self.tx():
            for r in self.sql(
                "select id,expires from jobs where expires<=? and state not in ('expired','withdrawn','failed','rejected','duplicate')",
                (self.now(),),
            ).fetchall():
                self._move(r["id"], "expired", "civil deadline", r["expires"])

    def claim(self, states=("extract", "ready", "sent"), ttl=60):
        with self.tx():
            t = self.now()
            while True:
                r = self.sql(
                    """select * from jobs where state in (select value from json_each(?))
                     and next<=? and (until is null or until<=?)
                     order by cast(next/300 as integer),priority desc,expires nulls last,next,id limit 1""",
                    (json.dumps(states), t, t),
                ).fetchone()
                if not r:
                    return None
                k = r["id"]
                if r["expires"] is not None and r["expires"] <= t:
                    self._move(k, "expired", "civil deadline", r["expires"])
                elif r["attempts"] >= 5:
                    self._move(k, "quarantine", "retry limit", r["state"])
                else:
                    token = uuid.uuid4().hex
                    self.sql(
                        "update jobs set lease=?,until=?,attempts=attempts+1 where id=?",
                        (token, t + ttl, k),
                    )
                    self._event(k, "claimed", r["state"], token)
                    return dict(self.job(k))

    def _owned(self, r):
        j = self.job(r["id"])
        if not j["lease"] or j["lease"] != r["lease"] or j["until"] <= self.now():
            raise ValueError("stale worker")
        if j["expires"] is not None and j["expires"] <= self.now():
            self._move(j["id"], "expired", "civil deadline", j["expires"])
            return False
        return True

    def retry(self, r, reason):
        with self.tx():
            if self._owned(r):
                self._wait(r, reason)

    def _wait(self, r, reason):
        self.sql(
            "update jobs set next=?,lease=NULL,until=NULL where id=?",
            (self.now() + min(3600, 15 * 2 ** r["attempts"]), r["id"]),
        )
        self._event(r["id"], "retry", reason, r["state"])

    def process(self, r):
        with self.tx():
            if not self._owned(r):
                return
            k = r["id"]
            x = json.loads(self.job(k)["item"])
            if x.get("restricted") or x.get("ocr"):
                self._move(
                    k, "restricted" if x.get("restricted") else "ocr", "reader", x
                )
                return
            self._move(k, "validate", "parsed", x)
            try:
                dated = midnight(x.get("published") or "").timestamp() <= self.now()
            except (ValueError, TypeError):
                dated = False
            missing = [
                a
                for a in ("title", "employer", "application", "unit", "evidence")
                if not x.get(a)
            ]
            if not dated:
                missing.append("published")
            if x.get("town") not in COMMUNES and not (
                x.get("area") == "complementary"
                and x.get("town") in {"Temuco", "Los Ángeles"}
            ):
                missing.append("worksite")
            if x.get("hold"):
                missing.append(x["hold"])
            if (
                not isinstance(x.get("employer"), str)
                or not normalize(x["employer"])
                or normalize(x["employer"])
                in {"no informado", "desconocido", "sin nombre"}
            ):
                missing.append("employer unverified")
            if missing:
                self._move(k, "evidence", ",".join(missing), x)
                return
            self._event(k, "sufficient", "extracted", x)
            prior_batch = self.sql(
                "select key from observations where id=? and json_extract(evidence,'$.prior_delivery')=1 limit 1",
                (k,),
            ).fetchone()
            if prior_batch:
                self._move(k, "evidence", "prior receipt required", prior_batch["key"])
                return
            if not x.get("verified_reference"):
                # Text similarity can require review but can never prove identity.
                for other in self.sql(
                    "select item from jobs join delivery using(id) where town=? and state not in ('expired','withdrawn','failed')",
                    (x["town"],),
                ):
                    prior = json.loads(other["item"])
                    if (
                        prior["url"] != x["url"]
                        and normalize(prior["employer"]) == normalize(x["employer"])
                        and (
                            normalize(prior["title"]) == normalize(x["title"])
                            or (
                                x.get("body_hash")
                                and prior.get("body_hash") == x["body_hash"]
                            )
                        )
                    ):
                        self._move(k, "evidence", "possible cross-portal duplicate", x)
                        return
            self._move(k, "approved", "complete", x)
            self.sql(
                "insert into delivery(id,batch) values(?,?) on conflict(id) do nothing",
                (k, x.get("batch") or k),
            )
            self._move(k, "ready", "outbox", x)

    def send(self, r, importer):
        k = r["id"]
        with self.tx():
            if not self._owned(r):
                return
            if self.job(k)["historical"] and not getattr(importer, "isolated", False):
                raise ValueError("historical transport disabled")
            if self.job(k)["state"] == "ready":
                from .readers import technical_expiry

                candidate = json.loads(self.job(k)["item"])
                if (
                    technical_expiry(candidate)
                    and candidate.get("employer_deadline") != candidate.get("deadline")
                ) or (
                    candidate.get("confidence")
                    and not candidate.get("checked", 0)
                    <= self.now()
                    < (candidate.get("valid_until") or 0)
                ):
                    self._move(
                        k,
                        "evidence",
                        "reverify original before dispatch",
                        k,
                    )
                    return
                self._move(k, "sent", "dispatch", k)
                self.sql(
                    "update jobs set lease=?,until=?,attempts=? where id=?",
                    (r["lease"], r["until"], r["attempts"], k),
                )
            elif self.job(k)["state"] != "sent":
                raise ValueError("not dispatchable")
        try:
            ack = importer(k, json.loads(self.job(k)["item"]))
        except (TimeoutError, ConnectionError) as err:
            self.retry(r, type(err).__name__)
            return
        with self.tx():
            if not self._owned(r):
                return
            if (
                not isinstance(ack, dict)
                or ack.get("id") != k
                or not isinstance(ack.get("public_id"), str)
                or not re.fullmatch("[A-Za-z0-9_-]{1,128}", ack["public_id"])
                or not isinstance(ack.get("receipt"), str)
                or not ack["receipt"]
            ):
                self._move(k, "quarantine", "invalid receipt", ack)
                return
            try:
                self.sql(
                    "update delivery set receipt=?,public_id=? where id=?",
                    (ack["receipt"], ack["public_id"], k),
                )
            except sqlite3.IntegrityError:
                self._move(k, "quarantine", "receipt collision", ack)
                return
            self._move(k, "received", "import receipt", ack)

    def reconcile(self, pages):
        # Only a complete, consistent snapshot may resolve prior discrepancies.
        rows = {}
        cursor = None
        seen = set()
        version = None
        captured = None
        total = None
        for p in pages:
            if (
                not isinstance(p, dict)
                or not isinstance(p.get("items"), list)
                or not isinstance(p.get("captured"), (int, float))
                or not isinstance(p.get("snapshot"), str)
                or type(p.get("totalItems")) is not int
            ):
                return False
            if total is not None and total != p.get("totalItems"):
                return False
            total = p.get("totalItems")
            if (
                p.get("degraded")
                or p.get("feedRebuilding")
                or not p.get("snapshot")
                or p.get("cursor") != cursor
                or cursor in seen
                or (version and version != p["snapshot"])
            ):
                return False
            seen.add(cursor)
            version = p["snapshot"]
            if captured is not None and p.get("captured") != captured:
                return False
            captured = p.get("captured")
            for row in p["items"]:
                if (
                    not isinstance(row, dict)
                    or not isinstance(row.get("id"), str)
                    or row["id"] in rows
                ):
                    return False
                rows[row["id"]] = row
            cursor = p.get("nextCursor")
            if cursor is not None and not isinstance(cursor, str):
                return False
            if not cursor:
                break
        if (
            not version
            or cursor
            or p.get("totalItems") != len(rows)
            or not p.get("complete")
        ):
            return False
        counts = Counter(
            row.get("identity")
            for row in rows.values()
            if row.get("kind") == "job_offer" and isinstance(row.get("identity"), str)
        )
        with self.tx():
            if not isinstance(captured, (int, float)) or captured > self.now():
                return False
            last = self.sql("select max(captured) from snapshots").fetchone()[0]
            if last is not None and captured <= last:
                return False
            if not self.sql(
                "insert or ignore into snapshots values(?,?,?)",
                (version, captured, digest(rows)),
            ).rowcount:
                return False
            for j in self.sql(
                """select j.*,d.public_id from jobs j join delivery d using(id)
                       where state in ('received','visible')"""
            ).fetchall():
                if j["changed"] > captured:
                    continue
                k = j["id"]
                if self.sql(
                    "select 1 from checks where id=? and snapshot=?", (k, version)
                ).fetchone():
                    continue
                if j["expires"] is not None and j["expires"] <= self.now():
                    self._move(k, "expired", "civil deadline", j["expires"])
                    continue
                row = rows.get(j["public_id"])
                result = "missing"
                if row:
                    if row.get("kind") != "job_offer" or row.get("identity") != k:
                        result = "identity"
                    elif counts[k] > 1:
                        result = "duplicate"
                    elif row.get("workCommunes") != [j["town"]]:
                        result = "territory"
                    elif (
                        row.get("verified") is True
                        and row.get("active") is True
                        and row.get("review") is False
                    ):
                        result = "confirmed"
                    else:
                        result = "inactive"
                self.sql(
                    "insert into checks values(?,?,?,?,?)",
                    (k, self.now(), version, result, digest(row)),
                )
                self._event(k, "checked", result, [version, row])
                if result == "confirmed" and j["state"] == "received":
                    self._move(k, "visible", "catalog", row)
                    if not j["historical"]:
                        self.sql(
                            "insert or ignore into notices values(?,?)",
                            (k, "/?listing=" + j["public_id"]),
                        )
        return True

    def refresh(self, k, x):
        """Re-open an incomplete observation only on stronger, attributed evidence."""
        if not x.get("evidence") or identity(x) != k:
            raise ValueError("identity or proof")
        with self.tx():
            old = self.job(k)
            if old["state"] not in {"evidence", "restricted", "ocr"}:
                raise ValueError("review state")
            prior = json.loads(old["item"])
            if prior.get("published") and prior["published"] != x.get("published"):
                raise ValueError("publication conflict")
            end = deadline(x.get("deadline"))
            from .readers import technical_expiry

            legacy = (
                technical_expiry(prior)
                and prior.get("deadline") == x.get("portal_expiry")
                and not prior.get("employer_deadline")
            )
            if old["expires"] and end != old["expires"] and not legacy:
                raise ValueError("deadline conflict")
            self.sql(
                "update jobs set item=?,town=?,expires=? where id=?",
                (json.dumps(x), x.get("town"), end, k),
            )
            self.sql(
                "insert or ignore into observations values(?,?,?,?,?,?)",
                (
                    digest(["review", k, x]),
                    k,
                    old["engine"],
                    old["source"],
                    self.now(),
                    json.dumps(x),
                ),
            )
            self._move(k, "extract", "fresh evidence", x, not bool(x.get("confidence")))

    def resolve(self, k, decision, proof):
        if not proof or decision not in ("withdrawn", "rejected", "failed", "extract"):
            raise ValueError("decision or evidence")
        with self.tx():
            if decision == "extract" and self.job(k)["state"] == "quarantine":
                raise ValueError("reconcile uncertain deliveries before replay")
            self._move(k, decision, "review", proof, True)
