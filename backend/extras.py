"""Mobile-number verification (one-time SMS codes) and push notifications (Expo push service).

SMS: set SMS_WEBHOOK_URL in backend/.env to a gateway that accepts POST JSON {"phone": "...", "message": "..."}
(MSG91 / Twilio / your own relay). Without it the code is printed in this backend window, which is fine for
testing on your own Wi-Fi. Set OTP_DEV_ECHO=1 to also return it to the app (testing only).
"""
import hashlib
import json
import os
import secrets
import threading
import time
import urllib.request
from typing import Any, Dict, List

from fastapi import HTTPException

import crud
from perms import norm_phone

OTP_TTL = 600          # 10 minutes
OTP_MAX_TRIES = 5
OTP_RESEND_GAP = 30    # seconds between codes for the same number
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def _init(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS otps (phone TEXT PRIMARY KEY, code_hash TEXT, salt TEXT, expires REAL, tries INTEGER, sent_at REAL)")
    conn.execute("CREATE TABLE IF NOT EXISTS verified_phones (phone TEXT PRIMARY KEY, at REAL)")
    conn.execute("CREATE TABLE IF NOT EXISTS push_tokens (token TEXT, phone TEXT, sport TEXT, created_at REAL, PRIMARY KEY (token, sport))")
    # older servers keyed tokens by token only (one sport per phone): move them to (token, sport)
    pk = [r[1] for r in conn.execute("PRAGMA table_info(push_tokens)") if r[5]]
    if pk == ["token"]:
        conn.execute("ALTER TABLE push_tokens RENAME TO push_tokens_old")
        conn.execute("CREATE TABLE push_tokens (token TEXT, phone TEXT, sport TEXT, created_at REAL, PRIMARY KEY (token, sport))")
        conn.execute("INSERT OR REPLACE INTO push_tokens SELECT token, phone, sport, created_at FROM push_tokens_old")
        conn.execute("DROP TABLE push_tokens_old")


def _h(code: str, salt: str) -> str:
    return hashlib.sha256((salt + code).encode()).hexdigest()


def _send_sms(phone: str, message: str) -> bool:
    url = os.environ.get("SMS_WEBHOOK_URL", "").strip()
    if not url:
        return False
    try:
        req = urllib.request.Request(url, data=json.dumps({"phone": phone, "message": message}).encode(), headers={"Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=10).read()
        return True
    except Exception as e:  # noqa: BLE001 - report as not sent
        print(f"[otp] SMS gateway failed: {e}")
        return False


def otp_request(phone_raw: str) -> Dict[str, Any]:
    phone = norm_phone(phone_raw)
    if len(phone) != 10:
        raise HTTPException(status_code=400, detail="Enter a 10-digit mobile number.")
    now = time.time()
    with crud._tx() as conn:
        _init(conn)
        row = conn.execute("SELECT sent_at FROM otps WHERE phone=?", (phone,)).fetchone()
        if row and now - (row[0] or 0) < OTP_RESEND_GAP:
            raise HTTPException(status_code=429, detail=f"Wait {int(OTP_RESEND_GAP - (now - row[0]))} seconds before asking for a new code.")
        code = f"{secrets.randbelow(1_000_000):06d}"
        salt = secrets.token_hex(8)
        conn.execute("INSERT OR REPLACE INTO otps VALUES (?,?,?,?,?,?)", (phone, _h(code, salt), salt, now + OTP_TTL, 0, now))
    sent = _send_sms(phone, f"Your SportsHub verification code is {code}. It expires in 10 minutes.")
    if not sent:
        print(f"[otp] code for {phone}: {code}  (no SMS gateway set: SMS_WEBHOOK_URL)")
    out: Dict[str, Any] = {"sent": sent, "via": "sms" if sent else "server"}
    if os.environ.get("OTP_DEV_ECHO") == "1":
        out["dev_code"] = code
    return out


def otp_verify(phone_raw: str, code: str) -> Dict[str, Any]:
    phone = norm_phone(phone_raw)
    now = time.time()
    with crud._tx() as conn:
        _init(conn)
        row = conn.execute("SELECT code_hash, salt, expires, tries FROM otps WHERE phone=?", (phone,)).fetchone()
        if not row:
            raise HTTPException(status_code=400, detail="Ask for a code first.")
        code_hash, salt, expires, tries = row
        if now > expires:
            raise HTTPException(status_code=400, detail="The code has expired. Ask for a new one.")
        if tries >= OTP_MAX_TRIES:
            raise HTTPException(status_code=429, detail="Too many wrong tries. Ask for a new code.")
        wrong = not secrets.compare_digest(code_hash, _h(str(code).strip(), salt))
        if wrong:
            conn.execute("UPDATE otps SET tries=tries+1 WHERE phone=?", (phone,))  # kept: raised after the commit
        else:
            conn.execute("DELETE FROM otps WHERE phone=?", (phone,))
            conn.execute("INSERT OR REPLACE INTO verified_phones VALUES (?,?)", (phone, now))
    if wrong:
        raise HTTPException(status_code=400, detail="Wrong code.")
    return {"ok": True, "phone": phone}


def is_verified(phone_raw: Any) -> bool:
    phone = norm_phone(phone_raw)
    if not phone:
        return False
    with crud._tx() as conn:
        _init(conn)
        return conn.execute("SELECT 1 FROM verified_phones WHERE phone=?", (phone,)).fetchone() is not None


def stamp_verified(data: Dict[str, Any]) -> Dict[str, Any]:
    """The server decides phone_verified (the app can't just claim it)."""
    if "phone_number" in data:
        return {**data, "phone_verified": "Yes" if is_verified(data.get("phone_number")) else ""}
    return {k: v for k, v in data.items() if k != "phone_verified"}


# ---------- push ----------

def push_register(token: str, sport: str, phone: str = "") -> Dict[str, Any]:
    if not token.startswith("ExponentPushToken[") and not token.startswith("ExpoPushToken["):
        raise HTTPException(status_code=400, detail="Not an Expo push token.")
    with crud._tx() as conn:
        _init(conn)
        conn.execute("INSERT OR REPLACE INTO push_tokens VALUES (?,?,?,?)", (token, norm_phone(phone), sport, time.time()))
        # the phone's owner may have changed (sign in / out): keep every row of this device on the current person
        conn.execute("UPDATE push_tokens SET phone=? WHERE token=?", (norm_phone(phone), token))
    return {"ok": True}


def push_unregister(token: str) -> Dict[str, Any]:
    with crud._tx() as conn:
        _init(conn)
        conn.execute("DELETE FROM push_tokens WHERE token=?", (token,))
    return {"ok": True}


def _post_expo(messages: List[Dict[str, Any]]):
    for i in range(0, len(messages), 100):  # Expo accepts up to 100 per request
        try:
            req = urllib.request.Request(EXPO_PUSH_URL, data=json.dumps(messages[i:i + 100]).encode(), headers={"Content-Type": "application/json", "Accept": "application/json"})
            urllib.request.urlopen(req, timeout=15).read()
        except Exception as e:  # noqa: BLE001
            print(f"[push] send failed: {e}")


def push_send(sport: str, title: str, body: str, data: Dict[str, Any]) -> Dict[str, Any]:
    with crud._tx() as conn:
        _init(conn)
        tokens = [t for (t,) in conn.execute("SELECT token FROM push_tokens WHERE sport=?", (sport,))]
    msgs = [{"to": t, "title": title[:120], "body": body[:240], "data": data, "sound": "default"} for t in tokens]
    if msgs:
        threading.Thread(target=_post_expo, args=(msgs,), daemon=True).start()
    return {"queued": len(msgs)}
