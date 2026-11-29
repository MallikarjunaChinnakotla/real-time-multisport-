import os
import secrets
from typing import Any, Dict

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse

try:  # optional: settings in backend/.env
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))
except ImportError:
    pass

import crud
import extras
import guard
import joins
import perms

app = FastAPI(title="SportsHub API")

# Roles & permissions live in perms.py. With AUTH_MODE=open the old behaviour returns:
# everyone can write, unless ORGANISER_PIN is set (then writes need the header "X-Organiser-Pin").
ORGANISER_PIN = perms.ORGANISER_PIN


@app.middleware("http")
async def open_mode_pin(request: Request, call_next):
    if perms.AUTH_MODE == "open" and ORGANISER_PIN and request.method in ("POST", "PUT", "PATCH", "DELETE") \
            and request.url.path.startswith("/api/") and not request.url.path.startswith("/api/auth/"):
        if not secrets.compare_digest(request.headers.get("x-organiser-pin", ""), ORGANISER_PIN):
            return JSONResponse({"detail": "Organiser PIN required"}, status_code=401)
    return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SPORTS = ["cricket", "football", "basketball", "volleyball", "kabaddi", "handball", "table_tennis", "badminton", "hockey", "softball"]

def validate_sport(sport: str):
    if sport not in SPORTS:
        raise HTTPException(status_code=400, detail="Invalid sport")


# ---------- accounts ----------

@app.get("/api/auth/check")
def auth_check(request: Request):
    """Who am I, and is the server checking roles? (Also answers the old organiser-PIN question.)"""
    given = request.headers.get("x-organiser-pin", "")
    u = perms.identity(request)
    return {
        "protected": bool(ORGANISER_PIN) or perms.AUTH_MODE != "open",
        "ok": u is not None or perms.AUTH_MODE == "open" or (bool(ORGANISER_PIN) and secrets.compare_digest(given, ORGANISER_PIN)),
        "mode": perms.AUTH_MODE, "user": u,
    }

@app.post("/api/auth/login")
def auth_login(item: Dict[str, Any]):
    return perms.login(item.get("phone", ""), str(item.get("pin", "")), item.get("name", "") or "")

@app.post("/api/auth/reset")
def auth_reset(item: Dict[str, Any]):
    """Forgot PIN: verify the one-time SMS code, then set a new PIN (signs out other phones)."""
    return perms.reset_pin(str(item.get("phone", "")), str(item.get("code", "")), str(item.get("pin", "")))

@app.post("/api/auth/otp/request")
def otp_request(item: Dict[str, Any]):
    return extras.otp_request(str(item.get("phone", "")))

@app.post("/api/auth/otp/verify")
def otp_verify(item: Dict[str, Any]):
    return extras.otp_verify(str(item.get("phone", "")), str(item.get("code", "")))

@app.get("/api/auth/verified")
def otp_is_verified(phone: str):
    return {"verified": extras.is_verified(phone)}

@app.post("/api/push/register")
def push_register(item: Dict[str, Any], request: Request):
    u = perms.identity(request)
    return extras.push_register(str(item.get("token", "")), str(item.get("sport", "")), (u or {}).get("phone", ""))

@app.post("/api/push/unregister")
def push_unregister(item: Dict[str, Any]):
    return extras.push_unregister(str(item.get("token", "")))

@app.post("/api/{sport}/push")
def push_send(sport: str, item: Dict[str, Any], request: Request):
    """Scorer → everyone following the sport (match highlights)."""
    validate_sport(sport)
    u = perms.check(request, sport, "add", "scores", item.get("match_id"), {})
    if not perms._find(sport, "matches", "match_id", item.get("match_id")):
        raise HTTPException(404, "Match not found")
    guard.limit(f"push:{(u or {}).get('phone') or request.client.host}", 20, 600, "Too many notifications. Slow down.")
    return extras.push_send(sport, str(item.get("title", ""))[:60], str(item.get("body", ""))[:160], {"sport": sport, "match_id": item.get("match_id")})

# ---------- invite links & join requests (owner approves) ----------

@app.get("/join/{sport}/{kind}/{target_id}", response_class=HTMLResponse)
def join_link(sport: str, kind: str, target_id: str, request: Request, app: str = ""):
    validate_sport(sport)
    return joins.link_page(sport, kind, target_id, app, request.url.hostname or "")

@app.post("/api/{sport}/requests")
def create_request(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    return joins.create(sport, perms.require_user(request), item)

@app.get("/api/requests")
def list_requests(request: Request, scope: str = "inbox", sport: str = ""):
    return joins.listing(perms.require_user(request), scope, sport or None)

@app.post("/api/requests/{rid}/approve")
def approve_request(rid: int, request: Request):
    return joins.decide(rid, perms.require_user(request), True)

@app.post("/api/requests/{rid}/reject")
def reject_request(rid: int, item: Dict[str, Any], request: Request):
    return joins.decide(rid, perms.require_user(request), False, str((item or {}).get("note", ""))[:200])

@app.post("/api/requests/{rid}/cancel")
def cancel_request(rid: int, request: Request):
    return joins.cancel(rid, perms.require_user(request))


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    return perms.logout(request)

@app.get("/api/admin/users")
def admin_users(request: Request):
    perms.require_admin(request)
    return perms.list_users()

@app.put("/api/admin/users/{phone}")
def admin_set_user(phone: str, item: Dict[str, Any], request: Request):
    perms.require_admin(request)
    return perms.set_user(phone, item)

@app.get("/api/disputes")
def get_disputes(request: Request):
    return perms.list_disputes(perms.require_user(request))

@app.post("/api/disputes")
def create_dispute(item: Dict[str, Any], request: Request):
    return perms.add_dispute(perms.require_user(request), item)

@app.put("/api/disputes/{did}")
def set_dispute(did: int, item: Dict[str, Any], request: Request):
    return perms.update_dispute(did, item, perms.require_admin(request))


def _public_match(m: Dict[str, Any]) -> Dict[str, Any]:
    """Never send a match's scorer code to phones; just say whether one is set."""
    if m.get("scorer_pin"):
        m = {k: v for k, v in m.items() if k != "scorer_pin"}
        m["scorer_code_set"] = True
    return m


# ---------- tournaments ----------

@app.get("/api/{sport}/tournaments")
def get_tournaments(sport: str, request: Request):
    validate_sport(sport)
    return guard.tournaments_out(sport, crud.get_tournaments(sport), perms.identity(request))

@app.post("/api/{sport}/tournaments")
def create_tournament(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "add", "tournaments", data=item)
    guard.check_dates(item)
    return crud.add_tournament(sport, perms.stamp_owner(u, "tournaments", guard.strip_server_fields(item, u)))

@app.put("/api/{sport}/tournaments/{tid}")
def update_tournament(sport: str, tid: int, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "update", "tournaments", tid, item)
    item = guard.strip_server_fields(item, u)
    guard.check_dates(item, perms._find(sport, "tournaments", "tournament_id", tid))
    guard.check_tournament_update(item)
    row = crud.update_tournament(sport, tid, item)
    if row is None:
        raise HTTPException(status_code=404, detail="Tournament not found")
    return row

@app.delete("/api/{sport}/tournaments/{tid}")
def delete_tournament(sport: str, tid: int, request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "delete", "tournaments", tid)
    guard.check_delete_tournament(sport, u, tid)
    out = crud.delete_tournament(sport, tid)
    guard.cascade_delete(sport, "tournaments", tid)
    return out


# ---------- teams ----------

@app.get("/api/{sport}/teams")
def get_teams(sport: str, request: Request, tournament_id: int = None):
    validate_sport(sport)
    return guard.teams_out(sport, crud.get_teams(sport, tournament_id), perms.identity(request))

@app.get("/api/{sport}/teams/by-code/{code}")
def team_by_code(sport: str, code: str, request: Request):
    """Look up a team by its join code (signed-in users only, rate limited) without exposing every code."""
    validate_sport(sport)
    u = perms.require_user(request)
    guard.limit(f"code:{u.get('phone') or request.client.host}", 20, 600)
    return guard.team_by_code(sport, code)

@app.post("/api/{sport}/teams")
def create_team(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "add", "teams", data=item)
    item = guard.check_team_create(sport, u, guard.strip_server_fields(item, u))
    return crud.add_team(sport, perms.stamp_owner(u, "teams", item))

@app.put("/api/{sport}/teams/{tid}")
def update_team(sport: str, tid: int, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "update", "teams", tid, item)
    item = guard.strip_server_fields(item, u)
    team = perms._find(sport, "teams", "team_id", tid)
    if team:
        guard.check_team_update(sport, u, team, item)
    row = crud.update_team(sport, tid, item)
    if row is None:
        raise HTTPException(status_code=404, detail="Team not found")
    return row

@app.delete("/api/{sport}/teams/{tid}")
def delete_team(sport: str, tid: int, request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "delete", "teams", tid)
    guard.check_delete_team(sport, u, tid)
    out = crud.delete_team(sport, tid)
    guard.cascade_delete(sport, "teams", tid)
    return out


# ---------- players ----------

@app.get("/api/{sport}/players")
def get_players(sport: str, request: Request, team_id: int = None):
    validate_sport(sport)
    return guard.rows_out(crud.get_players(sport, team_id), perms.identity(request))

@app.post("/api/{sport}/players")
def create_player(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "add", "players", data=item)
    if item.get("team_id") not in (None, ""):
        guard.check_squad_room(sport, item["team_id"])
    return crud.add_player(sport, extras.stamp_verified(perms.stamp_owner(u, "players", guard.strip_server_fields(item, u))))

@app.put("/api/{sport}/players/{pid}")
def update_player(sport: str, pid: int, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "update", "players", pid, item)
    item = guard.strip_server_fields(item, u)
    guard.check_player_move(sport, u, perms._find(sport, "players", "player_id", pid), item)
    row = crud.update_player_row(sport, pid, extras.stamp_verified(item))
    if row is None:
        raise HTTPException(status_code=404, detail="Player not found")
    return row

@app.delete("/api/{sport}/players/{pid}")
def delete_player(sport: str, pid: int, request: Request):
    validate_sport(sport)
    perms.check(request, sport, "delete", "players", pid)
    return crud.delete_player(sport, pid)


# ---------- matches ----------

def _check_pin(item: Dict[str, Any]):
    pin = item.get("scorer_pin")
    if pin not in (None, "") and not (str(pin).isdigit() and 4 <= len(str(pin)) <= 6):
        raise HTTPException(400, "Scorer code: 4 to 6 digits.")

@app.get("/api/{sport}/matches")
def get_matches(sport: str, request: Request, tournament_id: int = None):
    validate_sport(sport)
    return guard.rows_out([_public_match(m) for m in crud.get_matches(sport, tournament_id)], perms.identity(request))

@app.post("/api/{sport}/matches")
def create_match(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    u = perms.check(request, sport, "add", "matches", data=item)
    guard.check_dates(item); _check_pin(item)
    return _public_match(crud.add_match(sport, perms.stamp_owner(u, "matches", guard.strip_server_fields(item, u))))

@app.put("/api/{sport}/matches/{mid}")
def update_match(sport: str, mid: int, item: Dict[str, Any], request: Request):
    """Toss, innings closed, abandoned, super over, approvals… stored on the match."""
    validate_sport(sport)
    u = perms.check(request, sport, "update", "matches", mid, item)
    item = guard.strip_server_fields(item, u)
    guard.check_dates(item); _check_pin(item)
    row = crud.update_match(sport, mid, item)
    if row is None:
        raise HTTPException(status_code=404, detail="Match not found")
    return _public_match(row)

@app.post("/api/{sport}/matches/{mid}/scorer-check")
def scorer_check(sport: str, mid: int, item: Dict[str, Any], request: Request):
    """Is this the right scorer code for the match? (The code itself never leaves the server.) Rate limited."""
    validate_sport(sport)
    guard.limit(f"pin:{request.client.host if request.client else ''}:{sport}:{mid}", 8, 600, "Too many wrong codes. Try again in 10 minutes.")
    m = next((x for x in crud.get_matches(sport) if crud._same(x.get("match_id"), mid)), None)
    code = str((m or {}).get("scorer_pin") or "")
    return {"ok": bool(code) and secrets.compare_digest(str(item.get("code", "")), code)}

@app.delete("/api/{sport}/matches/{mid}")
def delete_match(sport: str, mid: int, request: Request):
    validate_sport(sport)
    perms.check(request, sport, "delete", "matches", mid)
    out = crud.delete_match(sport, mid)
    guard.cascade_delete(sport, "matches", mid)
    return out


# ---------- scores ----------

@app.get("/api/{sport}/scores")
def get_scores(sport: str, match_id: int = None):
    validate_sport(sport)
    return crud.get_scores(sport, match_id)

@app.post("/api/{sport}/scores")
def create_score(sport: str, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    perms.check(request, sport, "add", "scores", item.get("match_id"), item)
    return crud.add_score(sport, item)

@app.delete("/api/{sport}/scores/last")
def undo_score(sport: str, match_id: int, request: Request):
    validate_sport(sport)
    perms.check(request, sport, "delete", "scores", match_id)
    removed = crud.delete_last_score(sport, match_id)
    if removed is None:
        raise HTTPException(status_code=404, detail="Nothing to undo")
    return removed

@app.put("/api/{sport}/scores/{uid}")
def edit_score(sport: str, uid: str, match_id: int, item: Dict[str, Any], request: Request):
    validate_sport(sport)
    perms.check(request, sport, "update", "scores", match_id, item)
    row = crud.update_score(sport, match_id, uid, item)
    if row is None:
        raise HTTPException(status_code=404, detail="Event not found")
    return row

@app.delete("/api/{sport}/scores/{uid}")
def remove_score(sport: str, uid: str, match_id: int, request: Request):
    validate_sport(sport)
    perms.check(request, sport, "delete", "scores", match_id)
    row = crud.delete_score(sport, match_id, uid)
    if row is None:
        raise HTTPException(status_code=404, detail="Event not found")
    return row

@app.get("/api/{sport}/stats")
def get_stats(sport: str, request: Request, tournament_id: int = None):
    validate_sport(sport)
    u = perms.identity(request)
    out = crud.get_stats(sport, tournament_id)
    out["matches"] = guard.rows_out([_public_match(m) for m in out["matches"]], u)
    for k in ("players", "teams", "tournaments"):
        if isinstance(out.get(k), list):
            out[k] = guard.teams_out(sport, out[k], u) if k == "teams" else guard.tournaments_out(sport, out[k], u) if k == "tournaments" else guard.rows_out(out[k], u)
    return out

__all__ = ["app"]
