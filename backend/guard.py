"""Server-side rules shared by every sport: what each person may see, which fields the server owns,
squad / tournament caps, safe deletes and simple rate limits."""
import re
import time
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import HTTPException

import crud
from perms import _find, _phones, is_manager, is_organiser, norm_phone

PHONE_FIELDS = {"phone_number", "managers", "organizers", "created_by", "scorer_phone", "umpire1_phone", "umpire2_phone", "decided_by"}
SERVER_FIELDS = {"created_by"}  # never changed through the API (except by an admin)


# ---------- reading ----------

def _member_tournaments(sport: str, u: Optional[Dict[str, Any]]) -> set:
    if not u or not u.get("phone"):
        return set()
    ph = u["phone"]
    out = set()
    for t in crud._all(sport, "teams"):
        if ph in (_phones(t.get("managers")) | _phones(t.get("created_by"))) and t.get("tournament_id") not in (None, ""):
            out.add(str(t["tournament_id"]))
    teams = {str(t.get("team_id")): t for t in crud._all(sport, "teams")}
    for p in crud._all(sport, "players"):
        if norm_phone(p.get("phone_number")) == ph and str(p.get("team_id")) in teams:
            tid = teams[str(p.get("team_id"))].get("tournament_id")
            if tid not in (None, ""):
                out.add(str(tid))
    return out


def tournaments_out(sport: str, rows: List[Dict[str, Any]], u) -> List[Dict[str, Any]]:
    """Private tournaments only for their organisers, their teams' members and admins; phones only for signed-in users."""
    member = _member_tournaments(sport, u)
    out = []
    for t in rows:
        if t.get("visibility") == "private" and not (u and (u.get("admin") or u.get("phone") in (_phones(t.get("organizers")) | _phones(t.get("created_by"))) or str(t.get("tournament_id")) in member)):
            continue
        out.append(t if u else strip_phones(t))
    return out


def strip_phones(row: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in row.items() if k not in PHONE_FIELDS}


def teams_out(sport: str, rows: List[Dict[str, Any]], u) -> List[Dict[str, Any]]:
    """Join codes only for the team's managers / captain / organiser; phones only for signed-in users."""
    out = []
    for t in rows:
        r = dict(t)
        if r.get("join_code") and not (u and (u.get("admin") or is_manager(u, sport, t) or _captain(u, sport, t))):
            r.pop("join_code", None)
            r["join_code_set"] = True
        out.append(r if u else strip_phones(r))
    return out


def _captain(u, sport, team) -> bool:
    cap = team.get("captain_id")
    if cap in (None, "") or not u.get("phone"):
        return False
    p = _find(sport, "players", "player_id", cap)
    return bool(p) and norm_phone(p.get("phone_number")) == u["phone"]


def rows_out(rows: List[Dict[str, Any]], u) -> List[Dict[str, Any]]:
    return rows if u else [strip_phones(r) for r in rows]


def team_by_code(sport: str, code: str) -> Dict[str, Any]:
    code = str(code or "").strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{6}", code):
        raise HTTPException(400, "A team code has 6 letters / digits.")
    t = next((x for x in crud._all(sport, "teams") if str(x.get("join_code") or "").upper() == code), None)
    if not t:
        raise HTTPException(404, "Code not found. Check it with the team admin.")
    keep = ("team_id", "team_name", "tournament_id", "entry_type", "event", "player_ids", "status", "join_code")
    return {k: t.get(k) for k in keep}


# ---------- writing ----------

def strip_server_fields(item: Dict[str, Any], u) -> Dict[str, Any]:
    if u and u.get("admin"):
        return item
    return {k: v for k, v in item.items() if k not in SERVER_FIELDS}


def check_dates(item: Dict[str, Any], current: Optional[Dict[str, Any]] = None):
    merged = {**(current or {}), **item}
    for k in ("start_date", "end_date", "reg_deadline", "match_date"):
        v = merged.get(k)
        if v in (None, ""):
            continue
        try:
            date.fromisoformat(str(v)[:10])
        except ValueError:
            raise HTTPException(400, f"{k.replace('_', ' ')}: use a real date (YYYY-MM-DD).")
    if merged.get("start_date") and merged.get("end_date") and str(merged["end_date"]) < str(merged["start_date"]):
        raise HTTPException(400, "The end date must be on or after the start date.")


def squad_cap(sport: str, team_id: Any) -> int:
    team = _find(sport, "teams", "team_id", team_id) if team_id not in (None, "") else None
    t = _find(sport, "tournaments", "tournament_id", team.get("tournament_id")) if team and team.get("tournament_id") not in (None, "") else None
    try:
        return int(float((t or {}).get("players_per_team") or 0))
    except ValueError:
        return 0


def check_squad_room(sport: str, team_id: Any, moving_player: Any = None):
    cap = squad_cap(sport, team_id)
    if not cap:
        return
    n = sum(1 for p in crud._all(sport, "players") if crud._same(p.get("team_id"), team_id) and not crud._same(p.get("player_id"), moving_player))
    if n >= cap:
        raise HTTPException(400, f"The squad is full ({cap} players, tournament limit).")


def reg_problem(sport: str, t: Dict[str, Any]) -> str:
    import joins  # local import: joins imports guard-free helpers only
    return joins._reg_problem(sport, t)


def check_team_create(sport: str, u, item: Dict[str, Any]) -> Dict[str, Any]:
    """Registering into a tournament: organisers decide status / group / fee; others get 'pending' and must respect the rules."""
    tid = item.get("tournament_id")
    if tid in (None, ""):
        return {k: v for k, v in item.items() if k not in ("group", "fee_paid")}
    t = _find(sport, "tournaments", "tournament_id", tid)
    if not t:
        raise HTTPException(404, "Tournament not found.")
    if u and (u.get("admin") or is_organiser(u, sport, t)):
        return item
    prob = reg_problem(sport, t)
    if prob:
        raise HTTPException(400, prob)
    return {**{k: v for k, v in item.items() if k not in ("group", "fee_paid")}, "status": "pending"}


def check_team_update(sport: str, u, team: Dict[str, Any], item: Dict[str, Any]):
    if u and u.get("admin"):
        return
    if "tournament_id" in item and not crud._same(item.get("tournament_id"), team.get("tournament_id")):
        new = item.get("tournament_id")
        if new in (None, ""):
            if item.get("status") not in (None, "", "withdrawn"):
                raise HTTPException(403, "Withdrawing a team clears its registration status.")
        else:
            t = _find(sport, "tournaments", "tournament_id", new)
            if not t or not is_organiser(u, sport, t):
                raise HTTPException(403, "Register for another tournament with a new registration (or ask its organiser).")
    for k in ("managers",):
        if k in item and not _phones(item.get(k)):
            raise HTTPException(400, "A team needs at least one manager.")


def check_tournament_update(item: Dict[str, Any]):
    if "organizers" in item and not _phones(item.get("organizers")):
        raise HTTPException(400, "A tournament needs at least one organiser.")


def check_player_move(sport: str, u, player: Optional[Dict[str, Any]], item: Dict[str, Any]):
    """Moving a player into a team: you must manage the destination team, and it must have room."""
    if "team_id" not in item or item.get("team_id") in (None, ""):
        return
    if player and crud._same(player.get("team_id"), item.get("team_id")):
        return
    dest = _find(sport, "teams", "team_id", item["team_id"])
    if not dest:
        raise HTTPException(404, "Team not found.")
    if u and not u.get("admin") and not is_manager(u, sport, dest) and not item.get("join_code"):
        raise HTTPException(403, "Only that team's manager can add players to it.")
    check_squad_room(sport, item["team_id"], (player or {}).get("player_id"))


def check_delete_team(sport: str, u, team_id: Any):
    if any(crud._same(m.get("team1_id"), team_id) or crud._same(m.get("team2_id"), team_id) for m in crud._all(sport, "matches")):
        raise HTTPException(400, "This team has matches. Withdraw it from the tournament instead (the organiser sets it to withdrawn); results stay in the records.")


def check_delete_tournament(sport: str, u, tournament_id: Any):
    if any(crud._same(m.get("tournament_id"), tournament_id) for m in crud._all(sport, "matches")) and not (u and u.get("admin")):
        raise HTTPException(400, "This tournament has matches. Delete its matches first (or ask the platform admin).")


def cascade_delete(sport: str, module: str, rid: Any):
    """Remove what belonged to the deleted record so nothing is left dangling."""
    if module == "teams":
        for p in crud._all(sport, "players"):
            if crud._same(p.get("team_id"), rid):
                crud._update(sport, "players", p.get("player_id"), {"team_id": ""})
    elif module == "tournaments":
        for t in crud._all(sport, "teams"):
            if crud._same(t.get("tournament_id"), rid):
                crud._update(sport, "teams", t.get("team_id"), {"tournament_id": "", "status": "", "group": ""})
    elif module == "matches":
        with crud._tx() as conn:
            conn.execute("DELETE FROM records WHERE sport=? AND module='scores' AND json_extract(data, '$.match_id')=?", (sport, int(rid)))


# ---------- rate limits ----------

_hits: Dict[str, list] = {}


def limit(key: str, n: int, seconds: int, msg: str = "Too many attempts. Try again in a few minutes."):
    now = time.time()
    recent = [t for t in _hits.get(key, []) if now - t < seconds]
    if len(recent) >= n:
        raise HTTPException(429, msg)
    recent.append(now)
    _hits[key] = recent
