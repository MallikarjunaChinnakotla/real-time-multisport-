"""
Storage for the SportsHub API — SQLite.

Every record (tournament, team, player, match, score event) is stored as a JSON document in one table,
so new fields (role, captain_id, toss_winner, fielder…) need no schema changes. All writes run inside a
transaction behind a lock, so two phones scoring at the same moment can't overwrite each other.

On first use of each sport/table, the old CSV files are imported once (they are left untouched as a backup).
The function names and return shapes are the same as the old CSV version, so the API didn't change.
"""
import csv
import json
import os
import re
import sqlite3
import threading
from contextlib import contextmanager

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BACKEND_DIR)
DB_PATH = os.environ.get("SPORTSHUB_DB", os.path.join(BACKEND_DIR, "sportshub.db"))

ID_COL = {"tournaments": "tournament_id", "teams": "team_id", "players": "player_id", "matches": "match_id", "scores": None}

# CSV columns that must stay text even when they look like numbers (names, phones, dates, id lists).
TEXT_COLS = {
    "tournament_name", "team_name", "player_name", "phone_number", "location", "venue", "playing_xi",
    "start_date", "end_date", "match_date", "created_at", "timestamp", "profile_image", "role",
}

_lock = threading.RLock()  # re-entrant: a check + insert can share one lock
_imported = set()  # (sport, module) already checked this process


# ---------- low level ----------

def _connect():
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS records ("
        " sport TEXT NOT NULL, module TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL,"
        " PRIMARY KEY (sport, module, id))"
    )
    conn.execute("CREATE TABLE IF NOT EXISTS imported (sport TEXT NOT NULL, module TEXT NOT NULL, PRIMARY KEY (sport, module))")
    return conn


@contextmanager
def _tx():
    """One locked transaction: commits on success, rolls back on error, always closes."""
    with _lock:
        conn = _connect()
        try:
            with conn:
                yield conn
        finally:
            conn.close()


def _num(v):
    """Loose number for id comparisons: 1, 1.0 and "1" are all 1. Non-numbers return None."""
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return None


def _same(a, b):
    na, nb = _num(a), _num(b)
    return na is not None and na == nb


def _csv_value(col, raw):
    """CSV text -> JSON value: blanks become None, numbers become numbers (except text columns)."""
    if raw is None:
        return None
    v = raw.strip()
    if v == "" or v.lower() == "nan":
        return None
    if col in TEXT_COLS:
        return v
    if re.fullmatch(r"-?\d+", v):
        return int(v)
    if re.fullmatch(r"-?\d+\.\d+", v):
        f = float(v)
        return int(f) if f.is_integer() else f
    return v


def _csv_path(sport, module):
    prefix = "tt" if sport == "table_tennis" else sport
    for p in (
        os.path.join(PROJECT_DIR, "sports_dashboard", "data", f"{prefix}_{module}.csv"),
        os.path.join(PROJECT_DIR, "sports_dashboard", "data", sport, f"{prefix}_{module}.csv"),
        os.path.join(PROJECT_DIR, "sports_data", f"{prefix}_{module}.csv"),
        os.path.join(PROJECT_DIR, "sports_data", sport, f"{prefix}_{module}.csv"),
    ):
        if os.path.exists(p):
            return p
    return None


def _ensure_imported(conn, sport, module):
    """One-time import of the old CSV for this sport/table."""
    key = (sport, module)
    if key in _imported:
        return
    done = conn.execute("SELECT 1 FROM imported WHERE sport=? AND module=?", key).fetchone()
    if not done:
        path = _csv_path(sport, module)
        rows = []
        if path:
            with open(path, newline="", encoding="utf-8-sig") as f:
                for r in csv.DictReader(f):
                    rows.append({(k or "").strip(): _csv_value((k or "").strip(), v) for k, v in r.items() if k})
        id_col = ID_COL[module]
        used = set()
        next_id = 1
        for row in rows:
            rid = _num(row.get(id_col)) if id_col else None
            if not isinstance(rid, int) or rid in used:
                while next_id in used:
                    next_id += 1
                rid = next_id
                if id_col:
                    row[id_col] = rid
            used.add(rid)
            conn.execute("INSERT INTO records (sport, module, id, data) VALUES (?,?,?,?)", (sport, module, rid, json.dumps(row)))
        conn.execute("INSERT INTO imported (sport, module) VALUES (?,?)", key)
    _imported.add(key)


def _all(sport, module):
    with _tx() as conn:
        _ensure_imported(conn, sport, module)
        return [json.loads(d) for (d,) in conn.execute(
            "SELECT data FROM records WHERE sport=? AND module=? ORDER BY id", (sport, module))]


def _insert(sport, module, data):
    id_col = ID_COL[module]
    with _tx() as conn:
        _ensure_imported(conn, sport, module)
        # ids are never reused after a delete (a new team must not inherit an old team's squad, scores or requests)
        conn.execute("CREATE TABLE IF NOT EXISTS id_seq (sport TEXT, module TEXT, last INTEGER, PRIMARY KEY (sport, module))")
        (max_id,) = conn.execute("SELECT COALESCE(MAX(id), 0) FROM records WHERE sport=? AND module=?", (sport, module)).fetchone()
        seq = conn.execute("SELECT last FROM id_seq WHERE sport=? AND module=?", (sport, module)).fetchone()
        new_id = max(max_id, seq[0] if seq else 0) + 1
        conn.execute("INSERT OR REPLACE INTO id_seq VALUES (?,?,?)", (sport, module, new_id))
        row = dict(data)
        if id_col:
            row = {id_col: new_id, **{k: v for k, v in data.items() if k != id_col}}
        conn.execute("INSERT INTO records (sport, module, id, data) VALUES (?,?,?,?)", (sport, module, new_id, json.dumps(row)))
        return row


def _update(sport, module, row_id, data):
    id_col = ID_COL[module]
    with _tx() as conn:
        _ensure_imported(conn, sport, module)
        found = conn.execute("SELECT data FROM records WHERE sport=? AND module=? AND id=?", (sport, module, row_id)).fetchone()
        if not found:
            return None
        row = json.loads(found[0])
        row.update({k: v for k, v in data.items() if k != id_col})  # never change the id
        conn.execute("UPDATE records SET data=? WHERE sport=? AND module=? AND id=?", (json.dumps(row), sport, module, row_id))
        return row


def _delete(sport, module, row_id):
    with _tx() as conn:
        _ensure_imported(conn, sport, module)
        conn.execute("DELETE FROM records WHERE sport=? AND module=? AND id=?", (sport, module, row_id))
    return {"status": "deleted"}


def _filter(rows, field, value):
    return rows if value is None else [r for r in rows if _same(r.get(field), value)]


# ---------- tournaments ----------

def get_tournaments(sport):
    return _all(sport, "tournaments")

def add_tournament(sport, data):
    return _insert(sport, "tournaments", data)

def update_tournament(sport, tournament_id, data):
    return _update(sport, "tournaments", tournament_id, data)

def delete_tournament(sport, tournament_id):
    return _delete(sport, "tournaments", tournament_id)


# ---------- teams ----------

def get_teams(sport, tournament_id=None):
    return _filter(_all(sport, "teams"), "tournament_id", tournament_id)

def add_team(sport, data):
    return _insert(sport, "teams", data)

def update_team(sport, team_id, data):
    return _update(sport, "teams", team_id, data)

def delete_team(sport, team_id):
    return _delete(sport, "teams", team_id)


# ---------- players ----------

def get_players(sport, team_id=None):
    return _filter(_all(sport, "players"), "team_id", team_id)

def add_player(sport, data):
    return _insert(sport, "players", data)

def update_player_row(sport, player_id, data):
    return _update(sport, "players", player_id, data)

update_player = update_player_row  # old name

def delete_player(sport, player_id):
    return _delete(sport, "players", player_id)


# ---------- matches ----------

def get_matches(sport, tournament_id=None):
    return _filter(_all(sport, "matches"), "tournament_id", tournament_id)

def add_match(sport, data):
    return _insert(sport, "matches", data)

def update_match(sport, match_id, data):
    return _update(sport, "matches", match_id, data)

def delete_match(sport, match_id):
    return _delete(sport, "matches", match_id)


# ---------- scores (ball / event log, kept in the order recorded) ----------

def get_scores(sport, match_id=None):
    return _filter(_all(sport, "scores"), "match_id", match_id)

def add_score(sport, data):
    """Append one event. If the phone retries a ball it already sent (same ball_uid), the first copy is kept."""
    uid = data.get("ball_uid")
    if uid:
        # check and insert under the same lock, per match, so a retried ball is never stored twice
        with _lock:
            with _tx() as conn:
                _ensure_imported(conn, sport, "scores")
                hit = conn.execute(
                    "SELECT data FROM records WHERE sport=? AND module='scores' AND json_extract(data, '$.ball_uid')=? AND json_extract(data, '$.match_id')=?",
                    (sport, uid, data.get("match_id")),
                ).fetchone()
                if hit:
                    return json.loads(hit[0])
            return _insert(sport, "scores", data)
    return _insert(sport, "scores", data)

def delete_last_score(sport, match_id):
    """Remove the most recent event for a match (Undo). Returns the removed row, or None."""
    with _tx() as conn:
        _ensure_imported(conn, sport, "scores")
        rows = conn.execute("SELECT id, data FROM records WHERE sport=? AND module='scores' ORDER BY id DESC", (sport,)).fetchall()
        for rid, d in rows:
            row = json.loads(d)
            if _same(row.get("match_id"), match_id):
                conn.execute("DELETE FROM records WHERE sport=? AND module='scores' AND id=?", (sport, rid))
                return row
    return None


def _score_row(conn, sport, match_id, uid):
    _ensure_imported(conn, sport, "scores")
    for rid, d in conn.execute("SELECT id, data FROM records WHERE sport=? AND module='scores' AND json_extract(data, '$.ball_uid')=?", (sport, uid)).fetchall():
        row = json.loads(d)
        if _same(row.get("match_id"), match_id):
            return rid, row
    return None, None

def update_score(sport, match_id, uid, data):
    """Edit one event (found by its ball_uid); match_id and ball_uid never change."""
    with _tx() as conn:
        rid, row = _score_row(conn, sport, match_id, uid)
        if row is None:
            return None
        row.update({k: v for k, v in data.items() if k not in ("match_id", "ball_uid")})
        conn.execute("UPDATE records SET data=? WHERE sport=? AND module='scores' AND id=?", (json.dumps(row), sport, rid))
        return row

def delete_score(sport, match_id, uid):
    with _tx() as conn:
        rid, row = _score_row(conn, sport, match_id, uid)
        if row is None:
            return None
        conn.execute("DELETE FROM records WHERE sport=? AND module='scores' AND id=?", (sport, rid))
        return row


# ---------- combined ----------

def get_stats(sport, tournament_id=None):
    matches = get_matches(sport, tournament_id)
    ids = {_num(m.get("match_id")) for m in matches}
    return {
        "matches": matches,
        "scores": [s for s in get_scores(sport) if _num(s.get("match_id")) in ids],
        "players": get_players(sport),
        "teams": get_teams(sport),
        "tournaments": get_tournaments(sport),
    }
