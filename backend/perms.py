"""
Accounts, roles and permissions for the SportsHub API.

Accounts: a mobile number + a personal PIN (hashed with PBKDF2). Signing in returns a token the app sends as
"X-User-Token". The first account created (or any number in ADMIN_PHONES) is a platform admin. Holding the old
ORGANISER_PIN also counts as admin.

Roles come from the data, so one person can have different roles in different teams and tournaments:
  Player      a player record with your mobile number           -> edit your own profile
  Captain     captain of a team                                  -> squad and Playing XI of that team
  Manager     created the team / listed in team.managers         -> team details and memberships
  Organiser   created the tournament / tournament.organizers     -> tournament, its teams, fixtures and matches
  Scorer      match.scorer_phone (or the match's scorer code)    -> record and correct that match's score
  Umpire      match.umpire1_phone / umpire2_phone                -> approve that match's result
  Spectator   not signed in                                      -> read only
  Admin       platform operations: users, disputes, anything
Records made before accounts existed have no owner: any signed-in user may edit them.
AUTH_MODE=open in backend/.env switches the checks off (everything allowed).
"""
import hashlib
import json
import os
import re
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import HTTPException, Request

import crud

AUTH_MODE = os.environ.get("AUTH_MODE", "roles").strip().lower()
ORGANISER_PIN = os.environ.get("ORGANISER_PIN", "").strip()
ADMIN_PHONES = {p for p in (re.sub(r"\D", "", x)[-10:] for x in os.environ.get("ADMIN_PHONES", "").split(",")) if p}
# New accounts must verify their number by SMS code first (default: on when an SMS gateway is configured).
REQUIRE_OTP = os.environ.get("REQUIRE_OTP", "1" if os.environ.get("SMS_WEBHOOK_URL") else "0").strip() in ("1", "true", "yes")
SESSION_DAYS = int(os.environ.get("SESSION_DAYS", "60") or 60)

_fails: Dict[str, list] = {}  # phone -> recent failed sign-in times (simple lock-out)


def norm_phone(v: Any) -> str:
    """Last 10 digits, so +91 98765 43210 and 9876543210 are the same person."""
    return re.sub(r"\D", "", str(v or ""))[-10:]


def _init(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, salt TEXT, pin_hash TEXT, admin INTEGER DEFAULT 0, blocked INTEGER DEFAULT 0, created_at REAL)")
    conn.execute("CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, phone TEXT, created_at REAL)")
    conn.execute("CREATE TABLE IF NOT EXISTS disputes (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT)")


def _hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 120_000).hex()


def _user_row(r) -> Dict[str, Any]:
    return {"phone": r[0], "name": r[1], "admin": bool(r[4]), "blocked": bool(r[5])}


# ---------- accounts ----------

def login(phone: str, pin: str, name: str = "") -> Dict[str, Any]:
    ph = norm_phone(phone)
    if len(ph) < 8:
        raise HTTPException(400, "Enter a valid mobile number.")
    if not re.fullmatch(r"\d{4,6}", str(pin or "")):
        raise HTTPException(400, "PIN must be 4 to 6 digits.")
    recent = [t for t in _fails.get(ph, []) if time.time() - t < 300]
    if len(recent) >= 5:
        raise HTTPException(429, "Too many wrong PINs. Try again in 5 minutes.")
    with crud._tx() as conn:
        _init(conn)
        r = conn.execute("SELECT * FROM users WHERE phone=?", (ph,)).fetchone()
        if r is None:
            if not name.strip():
                raise HTTPException(404, "No account for this number yet. Enter your name to create one.")
            if REQUIRE_OTP:
                import extras
                if not extras.is_verified(ph):
                    raise HTTPException(428, "Verify your mobile number first: request a code, enter it, then create the account.")
            # admin: the numbers in ADMIN_PHONES; only on a server without ADMIN_PHONES does the first account become admin
            first = not ADMIN_PHONES and conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
            salt = secrets.token_hex(16)
            conn.execute("INSERT INTO users VALUES (?,?,?,?,?,?,?)", (ph, name.strip(), salt, _hash(pin, salt), 1 if (first or ph in ADMIN_PHONES) else 0, 0, time.time()))
            r = conn.execute("SELECT * FROM users WHERE phone=?", (ph,)).fetchone()
        elif not secrets.compare_digest(_hash(pin, r[2]), r[3]):
            _fails[ph] = recent + [time.time()]
            raise HTTPException(401, "Wrong PIN.")
        if r[5]:
            raise HTTPException(403, "This account is blocked. Contact the platform admin.")
        token = secrets.token_urlsafe(32)
        conn.execute("INSERT INTO sessions VALUES (?,?,?)", (token, ph, time.time()))
    _fails.pop(ph, None)
    return {"token": token, "user": _user_row(r)}


def reset_pin(phone: str, code: str, pin: str) -> Dict[str, Any]:
    ph = norm_phone(phone)
    if not re.fullmatch(r"\d{4,6}", str(pin or "")):
        raise HTTPException(400, "PIN must be 4 to 6 digits.")
    import extras
    extras.otp_verify(ph, code)  # raises if the code is wrong / expired
    with crud._tx() as conn:
        _init(conn)
        if not conn.execute("SELECT 1 FROM users WHERE phone=?", (ph,)).fetchone():
            raise HTTPException(404, "No account for this number.")
        salt = secrets.token_hex(16)
        conn.execute("UPDATE users SET salt=?, pin_hash=? WHERE phone=?", (salt, _hash(pin, salt), ph))
        conn.execute("DELETE FROM sessions WHERE phone=?", (ph,))
    return login(ph, pin)


def logout(request: Request):
    tok = request.headers.get("x-user-token", "")
    if tok:
        with crud._tx() as conn:
            _init(conn)
            conn.execute("DELETE FROM sessions WHERE token=?", (tok,))
    return {"status": "signed out"}


def identity(request: Request) -> Optional[Dict[str, Any]]:
    """The signed-in user (or None). The organiser PIN acts as a platform admin."""
    if ORGANISER_PIN and secrets.compare_digest(request.headers.get("x-organiser-pin", ""), ORGANISER_PIN):
        return {"phone": "", "name": "Organiser PIN", "admin": True, "blocked": False}
    tok = request.headers.get("x-user-token", "")
    if not tok:
        return None
    with crud._tx() as conn:
        _init(conn)
        r = conn.execute("SELECT u.* FROM sessions s JOIN users u ON u.phone = s.phone WHERE s.token=? AND s.created_at > ?", (tok, time.time() - SESSION_DAYS * 86400)).fetchone()
    return _user_row(r) if r else None


def require_user(request: Request) -> Dict[str, Any]:
    u = identity(request)
    if AUTH_MODE == "open":
        return u or {"phone": "", "name": "", "admin": True, "blocked": False}
    if u is None:
        raise HTTPException(401, "Sign in to make changes (Profile → Account). Spectators can only view.")
    if u["blocked"]:
        raise HTTPException(403, "This account is blocked.")
    return u


def require_admin(request: Request) -> Dict[str, Any]:
    u = require_user(request)
    if not u["admin"]:
        raise HTTPException(403, "Platform admins only.")
    return u


def list_users():
    with crud._tx() as conn:
        _init(conn)
        return [_user_row(r) for r in conn.execute("SELECT * FROM users ORDER BY created_at")]


def set_user(phone: str, data: Dict[str, Any]):
    ph = norm_phone(phone)
    with crud._tx() as conn:
        _init(conn)
        for k in ("admin", "blocked"):
            if k in data:
                conn.execute(f"UPDATE users SET {k}=? WHERE phone=?", (1 if data[k] else 0, ph))
        if data.get("blocked"):
            conn.execute("DELETE FROM sessions WHERE phone=?", (ph,))
        r = conn.execute("SELECT * FROM users WHERE phone=?", (ph,)).fetchone()
    if not r:
        raise HTTPException(404, "No such user")
    return _user_row(r)


# ---------- disputes (fraud / wrong scores / conduct) ----------

def add_dispute(user, data: Dict[str, Any]):
    row = {
        "sport": data.get("sport", "cricket"), "match_id": data.get("match_id"), "kind": data.get("kind", "score"),
        "text": str(data.get("text", ""))[:2000], "status": "open", "by_phone": user["phone"], "by_name": user["name"],
        "created_at": time.time(), "resolution": "",
    }
    with crud._tx() as conn:
        _init(conn)
        cur = conn.execute("INSERT INTO disputes (data) VALUES (?)", (json.dumps(row),))
        row["id"] = cur.lastrowid
    return row


def list_disputes(user):
    with crud._tx() as conn:
        _init(conn)
        rows = [{**json.loads(d), "id": i} for i, d in conn.execute("SELECT id, data FROM disputes ORDER BY id DESC")]
    return rows if user["admin"] else [r for r in rows if r["by_phone"] == user["phone"]]


def update_dispute(dispute_id: int, data: Dict[str, Any], user):
    with crud._tx() as conn:
        _init(conn)
        r = conn.execute("SELECT data FROM disputes WHERE id=?", (dispute_id,)).fetchone()
        if not r:
            raise HTTPException(404, "No such dispute")
        row = json.loads(r[0])
        for k in ("status", "resolution"):
            if k in data:
                row[k] = data[k]
        row["handled_by"] = user["name"]
        conn.execute("UPDATE disputes SET data=? WHERE id=?", (json.dumps(row), dispute_id))
    return {**row, "id": dispute_id}


# ---------- roles from the data ----------

def _phones(v) -> set:
    return {norm_phone(x) for x in str(v or "").split(",") if norm_phone(x)}


def _find(sport, module, id_col, rid):
    return next((r for r in crud._all(sport, module) if crud._same(r.get(id_col), rid)), None)


def _player_phone(sport, player_id) -> str:
    p = _find(sport, "players", "player_id", player_id) if player_id not in (None, "") else None
    return norm_phone(p.get("phone_number")) if p else ""


def is_organiser(u, sport, tournament) -> bool:
    if not tournament:
        return False
    owners = _phones(tournament.get("organizers")) | _phones(tournament.get("created_by"))
    return bool(u.get("admin")) or (bool(u.get("phone")) and u["phone"] in owners)  # unowned (older) tournaments: admin only


def is_manager(u, sport, team) -> bool:
    if not team:
        return False
    owners = _phones(team.get("managers")) | _phones(team.get("created_by"))
    if u.get("admin") or (u.get("phone") and u["phone"] in owners):
        return True
    t = _find(sport, "tournaments", "tournament_id", team.get("tournament_id")) if team.get("tournament_id") not in (None, "") else None
    return bool(t) and bool(_phones(t.get("organizers")) | _phones(t.get("created_by"))) and is_organiser(u, sport, t)


def is_captain(u, sport, team) -> bool:
    return bool(team) and bool(u["phone"]) and _player_phone(sport, team.get("captain_id")) == u["phone"]


def is_scorer(u, sport, match, request: Request) -> bool:
    if not match:
        return False
    if u["phone"] and u["phone"] in _phones(match.get("scorer_phone")):
        return True
    code = str(match.get("scorer_pin") or "")
    sent = request.headers.get("x-scorer-code", "")
    if sent and code and not secrets.compare_digest(sent, code):
        import guard
        guard.limit(f"pinhdr:{request.client.host if request.client else ''}:{match.get('match_id')}", 8, 600, "Too many wrong scorer codes. Try again in 10 minutes.")
    if code and secrets.compare_digest(sent, code):
        return True
    return False


def is_umpire(u, match) -> bool:
    return bool(match) and bool(u["phone"]) and u["phone"] in (_phones(match.get("umpire1_phone")) | _phones(match.get("umpire2_phone")))


def match_owner(u, sport, match) -> bool:
    """Organiser of the match's tournament, or whoever created a one-off match (older matches: anyone)."""
    if not match:
        return False
    t = _find(sport, "tournaments", "tournament_id", match.get("tournament_id")) if match.get("tournament_id") not in (None, "") else None
    if t:
        return is_organiser(u, sport, t)
    owners = _phones(match.get("created_by"))
    return bool(u.get("admin")) or (bool(u.get("phone")) and u["phone"] in owners)


def deny(msg: str):
    raise HTTPException(403, msg)


# Fields only the tournament organiser may change on a team (registration decisions).
ORGANISER_TEAM_FIELDS = {"status", "group", "fee_paid"}
# Fields a captain may change on their team.
CAPTAIN_TEAM_FIELDS = {"playing_xi", "batting_order", "join_code", "starting_seven", "formation", "substitutes"}
# Match fields an umpire may set.
UMPIRE_MATCH_FIELDS = {"umpire_approved", "umpire_note", "approved_by", "approved_at", "potm_id"}
# Match fields only the organiser / creator may set (assignments).
OWNER_MATCH_FIELDS = {"scorer", "scorer_phone", "scorer_pin", "umpire1", "umpire2", "umpire1_phone", "umpire2_phone", "tournament_id", "team1_id", "team2_id", "under_review", "first_leg_id", "stage"}


def check(request: Request, sport: str, action: str, module: str, rid=None, data: Optional[Dict[str, Any]] = None):
    """Raise 401/403 unless the signed-in user may do `action` on this record. Returns the user."""
    u = require_user(request)
    if AUTH_MODE == "open" or u["admin"]:
        return u
    data = data or {}
    if module == "tournaments":
        if action == "add":
            return u
        if not is_organiser(u, sport, _find(sport, "tournaments", "tournament_id", rid)):
            deny("Only the tournament organiser can change this tournament.")
        return u
    if module == "teams":
        if action == "add":
            tid = data.get("tournament_id")
            if tid not in (None, ""):
                t = _find(sport, "tournaments", "tournament_id", tid)
                if t and not is_organiser(u, sport, t) and data.get("status") not in (None, "", "pending"):
                    deny("Only the organiser approves tournament registrations.")
            return u
        team = _find(sport, "teams", "team_id", rid)
        t = _find(sport, "tournaments", "tournament_id", team.get("tournament_id")) if team and team.get("tournament_id") not in (None, "") else None
        org = bool(t) and is_organiser(u, sport, t)
        if action == "update" and set(data) & ORGANISER_TEAM_FIELDS and not org:
            deny("Only the tournament organiser can approve teams, set groups or record fees.")
        if is_manager(u, sport, team) or org:
            return u
        if action == "update" and is_captain(u, sport, team) and set(data) <= CAPTAIN_TEAM_FIELDS:
            return u
        if action == "update" and team and data.get("join_code") and set(data) <= {"player_ids", "join_code", "team_name"}:
            # Joining an entry that lists its players (badminton pair / team) with its code: only yourself, only if there's room.
            if str(team.get("join_code") or "").upper() != str(data["join_code"]).upper():
                deny("Wrong team code.")
            ids_of = lambda v: [x.strip() for x in str(v or "").split(",") if x.strip()]
            old, new = ids_of(team.get("player_ids")), ids_of(data.get("player_ids"))
            added = [x for x in new if x not in old]
            if [x for x in old if x not in new] or len(added) != 1:
                deny("A team code only lets you add yourself.")
            if not u["phone"] or _player_phone(sport, added[0]) != u["phone"]:
                deny("You can only add yourself with a team code (the player's mobile must be yours).")
            if team.get("entry_type") == "singles" or (team.get("entry_type") == "doubles" and len(new) > 2):
                deny("This entry is already full.")
            if "team_name" in data:  # only the automatic "Player 1 / Player 2" name of a pair
                joiner = _find(sport, "players", "player_id", added[0]) or {}
                if data["team_name"] != f"{team.get('team_name')} / {joiner.get('player_name')}":
                    deny("Only the team manager can rename this team.")
            return u
        deny("Only the team manager (or the captain, for the Playing XI) can change this team.")
    if module == "players":
        player = _find(sport, "players", "player_id", rid) if rid is not None else None
        team_id = data.get("team_id") if action == "add" else (player or {}).get("team_id")
        team = _find(sport, "teams", "team_id", team_id) if team_id not in (None, "") else None
        if action == "add" and team and data.get("join_code"):
            # Joining with the team code: only yourself, and only with the right code.
            if str(team.get("join_code") or "").upper() == str(data["join_code"]).upper() and norm_phone(data.get("phone_number")) == u["phone"]:
                return u
            deny("Wrong team code, or the mobile number isn't yours.")
        if action == "update" and player and u["phone"] and norm_phone(player.get("phone_number")) == u["phone"] and "team_id" not in data:
            return u  # your own profile
        if team is None and action != "add":
            mine = u.get("admin") or (u["phone"] and (u["phone"] in _phones((player or {}).get("created_by")) or norm_phone((player or {}).get("phone_number")) == u["phone"]))
            if not mine:
                deny("Only the player, whoever added them, or the admin can change this player.")
            if action == "update" and "phone_number" in data and norm_phone(data["phone_number"]) != norm_phone((player or {}).get("phone_number")) and not u.get("admin") and u["phone"] not in _phones((player or {}).get("created_by")):
                deny("Only whoever added the player can change their mobile number.")
            return u
        if team is None or is_manager(u, sport, team) or is_captain(u, sport, team):
            if action == "update" and "team_id" in data and player and not is_manager(u, sport, team):
                deny("Only the team manager can move a player to another team.")
            return u
        deny("Only the team manager or captain can change this squad.")
    if module == "matches":
        if action == "add":
            tid = data.get("tournament_id")
            if tid not in (None, "") and not is_organiser(u, sport, _find(sport, "tournaments", "tournament_id", tid)):
                deny("Only the tournament organiser can schedule tournament matches.")
            return u
        match = _find(sport, "matches", "match_id", rid)
        if match_owner(u, sport, match):
            return u
        if action == "update":
            keys = set(data)
            if is_umpire(u, match) and keys <= UMPIRE_MATCH_FIELDS:
                return u
            if is_scorer(u, sport, match, request) and not (keys & (OWNER_MATCH_FIELDS | UMPIRE_MATCH_FIELDS)):
                if match.get("umpire_approved") == "Yes":
                    deny("The umpire has approved this result. Ask the organiser to reopen it.")
                return u
        deny("Only the organiser, the assigned scorer or umpire can change this match.")
    if module == "scores":
        match = _find(sport, "matches", "match_id", rid)
        if match and match.get("umpire_approved") == "Yes" and not match_owner(u, sport, match):
            deny("This result is approved by the umpire and locked.")
        if match_owner(u, sport, match) or is_scorer(u, sport, match, request):
            return u
        deny("Only the assigned scorer can score this match.")
    return u


def stamp_owner(u, module: str, data: Dict[str, Any]) -> Dict[str, Any]:
    """New tournaments / teams / matches / players remember who created them."""
    if u and u.get("phone") and module in ("tournaments", "teams", "matches", "players"):
        data = {**data, "created_by": u["phone"]}
        if module == "tournaments" and not data.get("organizers"):
            data["organizers"] = u["phone"]
        if module == "teams" and not data.get("managers"):
            data["managers"] = u["phone"]
    data.pop("join_code", None) if module == "players" else None
    return data
