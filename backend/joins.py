"""Invite links and join requests (all sports).

A team owner shares a link → a player taps it → a *player* request goes to the team's owners.
A tournament organiser shares a link → a team captain taps it → a *team* request goes to the organisers.
Nothing is added until an owner approves; then the server adds the player / registers the team itself.
Owners get a push notification for every request; the requester gets one when it is decided.
"""
import html
import json
import secrets
import time
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import HTTPException

import crud
import extras
from perms import _find, _phones, is_manager, is_organiser, norm_phone

PLAYER_FIELDS = {"player_name", "role", "position", "gender", "batting_style", "bowling_type", "bowling_arm", "jersey_number", "date_of_birth", "foot", "handedness", "club", "email"}
TEAM_FIELDS = {"team_name", "short_name", "city", "state", "description", "entry_type", "event", "club"}


def _init(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS join_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT, sport TEXT, kind TEXT, target_id TEXT, requester_phone TEXT, requester_name TEXT,
        payload TEXT, status TEXT, created_at REAL, decided_by TEXT, decided_at REAL, result_id TEXT, note TEXT)""")


def _row(r) -> Dict[str, Any]:
    keys = ["id", "sport", "kind", "target_id", "requester_phone", "requester_name", "payload", "status", "created_at", "decided_by", "decided_at", "result_id", "note"]
    d = dict(zip(keys, r))
    d["payload"] = json.loads(d["payload"] or "{}")
    return d


def _target(sport: str, kind: str, target_id: Any):
    return _find(sport, "teams", "team_id", target_id) if kind == "player" else _find(sport, "tournaments", "tournament_id", target_id)


def _owners(target: Dict[str, Any], kind: str) -> set:
    return (_phones(target.get("managers")) | _phones(target.get("created_by"))) if kind == "player" else (_phones(target.get("organizers")) | _phones(target.get("created_by")))


def _is_owner(u: Dict[str, Any], sport: str, kind: str, target) -> bool:
    if u.get("admin"):
        return True
    return is_manager(u, sport, target) if kind == "player" else is_organiser(u, sport, target)


def _push_phones(phones: set, title: str, body: str, data: Dict[str, Any]):
    if not phones:
        return 0
    with crud._tx() as conn:
        extras._init(conn)
        q = ",".join("?" * len(phones))
        tokens = [t for (t,) in conn.execute(f"SELECT DISTINCT token FROM push_tokens WHERE phone IN ({q})", tuple(phones))]
    msgs = [{"to": t, "title": title[:120], "body": body[:240], "data": data, "sound": "default"} for t in tokens]
    if msgs:
        import threading
        threading.Thread(target=extras._post_expo, args=(msgs,), daemon=True).start()
    return len(msgs)


def _reg_problem(sport: str, t: Dict[str, Any]) -> str:
    today = date.today().isoformat()
    if t.get("reg_closed") == "Yes":
        return "The organiser has closed registration."
    if t.get("end_date") and str(t["end_date"]) < today:
        return "The tournament is over."
    if t.get("reg_deadline") and str(t["reg_deadline"]) < today:
        return f"Registration closed on {t['reg_deadline']}."
    cap = int(float(t.get("team_count") or 0) or 0)
    if cap:
        n = sum(1 for x in crud._all(sport, "teams") if crud._same(x.get("tournament_id"), t.get("tournament_id")) and x.get("status") not in ("rejected", "withdrawn"))
        if n >= cap:
            return f"Full: {cap} teams registered."
    return ""


def _other_team_in_tournament(sport: str, team: Dict[str, Any], phone: str) -> str:
    """Name of another team in the same tournament that already has this player, else ''."""
    tid = team.get("tournament_id")
    if tid in (None, ""):
        return ""
    teams = {str(t.get("team_id")): t for t in crud._all(sport, "teams") if crud._same(t.get("tournament_id"), tid) and not crud._same(t.get("team_id"), team.get("team_id")) and t.get("status") not in ("rejected", "withdrawn")}
    for p in crud._all(sport, "players"):
        if str(p.get("team_id")) in teams and norm_phone(p.get("phone_number")) == phone:
            return str(teams[str(p.get("team_id"))].get("team_name"))
    return ""


def _cap_problem(sport: str, t: Dict[str, Any]) -> str:
    cap = int(float(t.get("team_count") or 0) or 0)
    if cap:
        n = sum(1 for x in crud._all(sport, "teams") if crud._same(x.get("tournament_id"), t.get("tournament_id")) and x.get("status") not in ("rejected", "withdrawn", "pending"))
        if n >= cap:
            return f"The tournament is full ({cap} teams). Raise the number of teams in its settings to add more."
    return ""


def _ids(v) -> List[str]:
    return [x.strip() for x in str(v or "").split(",") if x.strip()]


# ---------- create / list / decide ----------

def create(sport: str, u: Dict[str, Any], item: Dict[str, Any]) -> Dict[str, Any]:
    kind = str(item.get("kind") or "")
    if kind not in ("player", "team"):
        raise HTTPException(400, "kind must be player or team")
    target_id = item.get("target_id")
    target = _target(sport, kind, target_id)
    if not target:
        raise HTTPException(404, "This team or tournament no longer exists.")
    phone = u.get("phone")
    if not phone:
        raise HTTPException(401, "Sign in first so the owner knows who is asking.")
    raw = item.get("payload") or {}
    allowed = PLAYER_FIELDS if kind == "player" else TEAM_FIELDS
    payload = {k: v for k, v in raw.items() if k in allowed and v not in (None, "")}
    if kind == "team":
        if raw.get("copy_from") not in (None, ""):
            src = _find(sport, "teams", "team_id", raw["copy_from"])
            if not src or not is_manager(u, sport, src):
                raise HTTPException(403, "You can only bring a team you manage.")
            payload["copy_from"] = str(src.get("team_id"))
            payload.setdefault("team_name", src.get("team_name"))
            for k in ("short_name", "city", "state", "entry_type", "event", "club"):
                if src.get(k) not in (None, "") and k not in payload:
                    payload[k] = src[k]
        if not str(payload.get("team_name") or "").strip():
            raise HTTPException(400, "Enter the team name.")
        prob = _reg_problem(sport, target)
        if prob:
            raise HTTPException(400, prob)
    else:
        if not str(payload.get("player_name") or u.get("name") or "").strip():
            raise HTTPException(400, "Enter your name.")
        payload.setdefault("player_name", u.get("name"))
        if sport == "badminton":
            if target.get("entry_type") == "singles":
                raise HTTPException(400, "A singles entry has one player: it can't be joined.")
            if target.get("entry_type") == "doubles" and len(_ids(target.get("player_ids"))) >= 2:
                raise HTTPException(400, "This pair is already complete.")
            if any(norm_phone((_find(sport, "players", "player_id", pid) or {}).get("phone_number")) == phone for pid in _ids(target.get("player_ids"))):
                raise HTTPException(400, "You are already in this pair / team.")
        elif any(crud._same(p.get("team_id"), target.get("team_id")) and norm_phone(p.get("phone_number")) == phone for p in crud._all(sport, "players")):
            raise HTTPException(400, "You are already in this team.")
        clash = _other_team_in_tournament(sport, target, phone)
        if clash:
            raise HTTPException(400, f"You already play for {clash} in this tournament.")
    with crud._tx() as conn:
        _init(conn)
        dup = conn.execute("SELECT id FROM join_requests WHERE sport=? AND kind=? AND target_id=? AND requester_phone=? AND status='pending'", (sport, kind, str(target_id), phone)).fetchone()
        if dup:
            raise HTTPException(400, "You already have a request waiting for approval.")
        cur = conn.execute("INSERT INTO join_requests (sport, kind, target_id, requester_phone, requester_name, payload, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
                           (sport, kind, str(target_id), phone, str(u.get("name") or payload.get("player_name") or ""), json.dumps(payload), "pending", time.time()))
        rid = cur.lastrowid
    name = target.get("team_name") if kind == "player" else target.get("tournament_name")
    who = payload.get("player_name") if kind == "player" else payload.get("team_name")
    _push_phones(_owners(target, kind), "Join request" if kind == "player" else "Team registration request",
                 f"{who} wants to join {name}. Tap to approve or reject.", {"type": "join_request", "sport": sport, "id": rid})
    return get(rid)


def get(rid: int) -> Dict[str, Any]:
    with crud._tx() as conn:
        _init(conn)
        r = conn.execute("SELECT * FROM join_requests WHERE id=?", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "Request not found")
    return _row(r)


def _decorate(d: Dict[str, Any]) -> Dict[str, Any]:
    t = _target(d["sport"], d["kind"], d["target_id"]) or {}
    d["target_name"] = t.get("team_name") if d["kind"] == "player" else t.get("tournament_name")
    return d


def listing(u: Dict[str, Any], scope: str, sport: Optional[str] = None) -> List[Dict[str, Any]]:
    with crud._tx() as conn:
        _init(conn)
        if scope == "mine":
            rows = [_row(r) for r in conn.execute("SELECT * FROM join_requests WHERE requester_phone=? ORDER BY id DESC LIMIT 200", (u.get("phone") or "-",))]
        else:
            rows = [_row(r) for r in conn.execute("SELECT * FROM join_requests WHERE status='pending' ORDER BY id DESC")]
    if sport:
        rows = [r for r in rows if r["sport"] == sport]
    if scope == "mine":
        return [_decorate(r) for r in rows if r["requester_phone"] == u.get("phone")][:100]
    out = []
    for r in rows:
        if r["status"] != "pending":
            continue
        t = _target(r["sport"], r["kind"], r["target_id"])
        if t and u.get("phone") and (_owners(t, r["kind"]) and u["phone"] in _owners(t, r["kind"]) or u.get("admin")):
            out.append(_decorate(r))
    return out


def _copy_players(sport: str, src_team: Any, new_team: Any):
    for p in [p for p in crud._all(sport, "players") if crud._same(p.get("team_id"), src_team)]:
        rec = {k: v for k, v in p.items() if k not in ("player_id", "team_id", "id")}
        crud.add_player(sport, {**rec, "team_id": new_team})


def decide(rid: int, u: Dict[str, Any], approve: bool, note: str = "") -> Dict[str, Any]:
    d = get(rid)
    if d["status"] != "pending":
        raise HTTPException(400, f"This request was already {d['status']}.")
    sport, kind, p = d["sport"], d["kind"], d["payload"]
    target = _target(sport, kind, d["target_id"])
    if not target:
        raise HTTPException(404, "The team or tournament no longer exists.")
    if not _is_owner(u, sport, kind, target):
        raise HTTPException(403, "Only the team owner (players) or the tournament organiser (teams) can decide.")
    if d["requester_phone"] == u.get("phone") and not u.get("admin"):
        raise HTTPException(403, "You can't approve your own request.")
    with crud._tx() as conn:
        _init(conn)
        if conn.execute("UPDATE join_requests SET status='processing' WHERE id=? AND status='pending'", (rid,)).rowcount != 1:
            raise HTTPException(409, "Someone else is deciding this request right now.")
    try:
        return _decide(d, u, approve, note, target)
    except Exception:
        with crud._tx() as conn:
            conn.execute("UPDATE join_requests SET status='pending' WHERE id=? AND status='processing'", (rid,))
        raise


def _decide(d: Dict[str, Any], u: Dict[str, Any], approve: bool, note: str, target: Dict[str, Any]) -> Dict[str, Any]:
    rid, sport, kind, p = d["id"], d["sport"], d["kind"], d["payload"]
    result_id = ""
    if approve:
        phone = d["requester_phone"]
        if kind == "player":
            if sport == "badminton":
                ids = _ids(target.get("player_ids"))
                if target.get("entry_type") == "doubles" and len(ids) >= 2:
                    raise HTTPException(400, "This pair is already complete.")
                me = next((x for x in crud._all(sport, "players") if norm_phone(x.get("phone_number")) == phone), None)
                if not me:
                    me = crud.add_player(sport, {**{k: v for k, v in p.items() if k in PLAYER_FIELDS}, "phone_number": phone, "created_by": phone, "created_at": date.today().isoformat()})
                pid = str(me.get("player_id"))
                if pid not in ids:
                    ids.append(pid)
                patch = {"player_ids": ",".join(ids)}
                if target.get("entry_type") == "doubles" and len(ids) == 2 and target.get("team_name") == (_find(sport, "players", "player_id", ids[0]) or {}).get("player_name"):
                    patch["team_name"] = f"{target.get('team_name')} / {me.get('player_name')}"
                crud.update_team(sport, target.get("team_id"), patch)
                result_id = pid
            else:
                clash = _other_team_in_tournament(sport, target, phone)
                if clash:
                    raise HTTPException(400, f"This player already plays for {clash} in this tournament.")
                t = _find(sport, "tournaments", "tournament_id", target.get("tournament_id")) if target.get("tournament_id") not in (None, "") else None
                cap = int(float((t or {}).get("players_per_team") or 0) or 0)
                if cap and sum(1 for x in crud._all(sport, "players") if crud._same(x.get("team_id"), target.get("team_id"))) >= cap:
                    raise HTTPException(400, f"The squad is full ({cap} players).")
                row = crud.add_player(sport, extras.stamp_verified({**{k: v for k, v in p.items() if k in PLAYER_FIELDS}, "phone_number": phone, "team_id": target.get("team_id"), "created_by": phone, "profile_image": ""}))
                result_id = str(row.get("player_id"))
        else:
            prob = _cap_problem(sport, target)
            if prob:
                raise HTTPException(400, prob)
            if p.get("copy_from"):
                src = _find(sport, "teams", "team_id", p["copy_from"])
                if not src or not is_manager({"phone": phone, "admin": False}, sport, src):
                    raise HTTPException(400, "The requester no longer manages the team they wanted to bring.")
            rec = {k: v for k, v in p.items() if k in TEAM_FIELDS}
            rec.update({"tournament_id": target.get("tournament_id"), "status": "approved", "managers": phone, "created_by": phone,
                        "created_at": date.today().isoformat(), "join_code": "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))})
            if sport == "badminton":
                src = _find(sport, "teams", "team_id", p.get("copy_from")) if p.get("copy_from") else None
                if src:
                    rec["player_ids"] = src.get("player_ids", "")
                else:
                    me = next((x for x in crud._all(sport, "players") if norm_phone(x.get("phone_number")) == phone), None)
                    if not me:
                        me = crud.add_player(sport, {"player_name": d["requester_name"] or rec.get("team_name"), "phone_number": phone, "created_by": phone})
                    rec["player_ids"] = str(me.get("player_id"))
                    rec.setdefault("entry_type", "singles")
            row = crud.add_team(sport, rec)
            result_id = str(row.get("team_id"))
            if sport != "badminton" and p.get("copy_from"):
                _copy_players(sport, p["copy_from"], row.get("team_id"))
    with crud._tx() as conn:
        _init(conn)
        conn.execute("UPDATE join_requests SET status=?, decided_by=?, decided_at=?, result_id=?, note=? WHERE id=? AND status='processing'",
                     ("approved" if approve else "rejected", u.get("phone", ""), time.time(), result_id, note, rid))
    name = target.get("team_name") if kind == "player" else target.get("tournament_name")
    _push_phones({d["requester_phone"]}, "Request approved" if approve else "Request declined",
                 f"{'You are now in' if approve and kind == 'player' else 'Your team is registered for' if approve else 'Your request to join'} {name}{'' if approve else ' was declined'}{f': {note}' if note and not approve else '.'}",
                 {"type": "join_result", "sport": sport, "id": rid})
    return get(rid)


def cancel(rid: int, u: Dict[str, Any]) -> Dict[str, Any]:
    d = get(rid)
    if d["requester_phone"] != u.get("phone") and not u.get("admin"):
        raise HTTPException(403, "Only the person who asked can cancel the request.")
    if d["status"] != "pending":
        raise HTTPException(400, f"This request was already {d['status']}.")
    with crud._tx() as conn:
        _init(conn)
        conn.execute("UPDATE join_requests SET status='cancelled', decided_at=? WHERE id=?", (time.time(), rid))
    return get(rid)


# ---------- the page a shared link opens ----------

def link_page(sport: str, kind: str, target_id: Any, app_url: str, host: str = "") -> str:
    t = _target(sport, kind, target_id) if kind in ("player", "team") else None
    name = html.escape(str((t or {}).get("team_name") if kind == "player" else (t or {}).get("tournament_name") or ""))
    what = f"join the team <b>{name}</b>" if kind == "player" else f"register your team for <b>{name}</b>"
    sp = html.escape(sport.replace("_", " ").title())
    from urllib.parse import urlparse
    try:
        u0 = urlparse(app_url)
    except ValueError:
        u0 = None
    ok = bool(u0) and (u0.scheme == "sportshub" or (u0.scheme in ("exp", "exps") and host and u0.hostname == host))
    safe_url = html.escape(app_url, quote=True) if ok else ""
    open_btn = f'<a class="btn" href="{safe_url}">Open in SportsHub</a><script>setTimeout(function(){{location.href="{safe_url}";}},300);</script>' if safe_url else ""
    missing = "" if t else "<p class='warn'>This invite is no longer valid.</p>"
    return f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SportsHub invite</title><style>body{{font-family:system-ui,sans-serif;background:#0C1422;color:#fff;margin:0;padding:32px 20px;text-align:center}}
.card{{max-width:420px;margin:auto;background:#16213A;border-radius:18px;padding:28px}}h1{{font-size:22px;margin:0 0 6px}}p{{color:#C9D3E6;line-height:1.5}}
.btn{{display:inline-block;margin-top:16px;background:#C4F354;color:#0C1422;font-weight:800;padding:14px 22px;border-radius:12px;text-decoration:none}}.warn{{color:#FCA5A5}}</style></head>
<body><div class="card"><h1>SportsHub · {sp}</h1><p>You've been invited to {what}.</p>{missing}{open_btn}
<p style="font-size:13px;margin-top:22px">The owner approves every request. Don't have the app? Install SportsHub, then tap this link again.</p></div></body></html>"""
