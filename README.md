# SportsHub — Every Sport. One Platform.

SportsHub is a multi-sport scoring and tournament app. Organisers run tournaments, teams manage squads, scorers record matches ball by ball or point by point, and everyone else follows live scores, tables and leaderboards.

It has three parts:

| Part | Folder | What it is |
|------|--------|------------|
| **Mobile app** (main client) | `mobile/` | React Native / Expo app for Android and iOS |
| **Backend** | `backend/` | FastAPI + SQLite REST API used by every client |
| Web app (older) | `frontend/` | React + Vite web dashboard |
| Streamlit app (legacy) | `app.py`, `sports/` | The original prototype; reads the old CSV files only |

---

## Contents

- [Sports](#sports)
- [Features](#features)
- [Quick start](#quick-start)
- [Accounts and roles](#accounts-and-roles)
- [Invite links and join requests](#invite-links-and-join-requests)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Data](#data)
- [Troubleshooting](#troubleshooting)

---

## Sports

Each sport follows its governing body's rules, and each has its own rules engine and live-scoring screen.

| Sport | Rules | Highlights |
|-------|-------|------------|
| Cricket | MCC Laws, ICC playing conditions | Ball-by-ball scoring, extras, all 10 dismissals, free hits, Super Overs, rain-reduced targets (DLS estimate), NRR, Playing XI, concussion / impact-player replacements, wagon wheel |
| Kabaddi | PKL / AKFI | Raids, bonus line, tackles, super tackles, all outs, revival order, do-or-die raids, tie-breaker raids and golden raid, cards |
| Badminton | BWF Laws | Rally scoring to 21 (deuce to 30), correct server and court in singles and doubles, intervals, change of ends, challenges, cards, team ties (Thomas / Uber / Sudirman Cup formats) |
| Football | IFAB Laws | Running clock with added time, cards, substitution windows, concussion subs, VAR, extra time, penalty shoot-out, two-legged ties, fair-play tie-breaks, bans |
| Hockey | FIH | Quarters, penalty corners and strokes, green / yellow / red cards with timed suspensions, rolling subs, video referral, shoot-out |
| Handball | IHF | Running clock, 7-m throws, progressive punishment, 2-minute suspensions, passive play, two extra times, 7-m shoot-out |
| Basketball | FIBA (NBA option) | Fouls and foul-outs, team-foul penalty, free throws, timeouts with late-game limits, possession arrow, shot clock, overtime |
| Volleyball | FIVB | Rally scoring, rotation and court positions, libero, substitution pairs, sanctions, video challenge, golden set |
| Softball | WBSC fastpitch | Ball/strike count, runners on base, earned runs, pitching lines, re-entry and DP/FLEX substitutions, run-ahead rule, international tie-breaker |

---

## Features

**Tournaments (all sports)**
- League, knockout, or league + knockout, with groups.
- Fixture generator: no team plays twice in a day, no ground or time clashes, balanced home and away games.
- Seeded knockout brackets with byes, an optional third-place match, and two-legged ties where the sport allows them.
- Each sport's own points system and tie-break rules.
- Registration deadlines, team and squad limits, and organiser approval of entries.

**Teams and players**
- Squads, captains, line-ups and player profiles with career statistics.
- Join a team with a 6-character code, or request to join through an invite link.
- Suspensions (red cards, ejections, disqualifications) carry over to the team's next match.

**Live scoring**
- Each sport has its own scoring screen and match clock.
- A timeline of every event; any event can be deleted, or undone.
- Works offline: events are kept on the phone and sent when the connection comes back.
- A scorer code lets an assigned scorer score from any phone.

**Results and insights**
- Match summaries, box scores, team stats and leaderboards.
- PDF and CSV reports.
- Live notifications: goals, results and join requests.

---

## Quick start

### Requirements

- Python 3.11+
- Node.js 18+ and npm
- For the mobile app: the **Expo Go** app on your phone, with the phone on the same Wi-Fi as your PC.

### 1. Install

```bash
pip install -r requirements.txt
cd mobile && npm install
```

### 2. Run the backend and the mobile app (Windows)

Double-click **`start_mobile.bat`**. It starts the backend on port 8000 and the Expo dev server.

Then scan the QR code shown in the terminal: on Android, scan it inside Expo Go; on iPhone, use the Camera app.

Or start them yourself:

```bash
# terminal 1: backend
cd backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000

# terminal 2: mobile app
cd mobile
npx expo start
```

The app finds the backend on your PC automatically. If the home screen says **"Backend not reachable"**, try either of these:
- Allow Python through Windows Firewall on **Private** networks.
- Set the address in `mobile/.env`:

  ```
  EXPO_PUBLIC_API_URL=http://192.168.x.x:8000/api
  ```

| Service | URL |
|---------|-----|
| Backend API | http://localhost:8000 |
| Interactive API docs | http://localhost:8000/docs |

### Web app (optional)

`start.bat` starts the backend and the web app (http://localhost:5173).

The web app has no sign-in, so it can only make changes when the backend runs with `AUTH_MODE=open` (see [Configuration](#configuration)).

---

## Accounts and roles

Anyone can view scores, tables and statistics without signing in. To create or change anything, sign in with a **mobile number and a personal PIN** (in any sport, **Profile → Account**).

There's a **Forgot PIN?** option, which resets the PIN with a one-time SMS code. Once an SMS gateway is configured, new accounts must verify their number with an SMS code.

Roles come from the data, so the same person can have different roles in different teams and tournaments:

| Role | Who | Can |
|------|-----|-----|
| Organiser | Created the tournament, or is listed as an organiser | Manage the tournament, approve teams, create fixtures and matches |
| Team manager | Created the team, or is listed as a manager | Manage the team and its squad, approve join requests |
| Captain | Captain of a team | Squad and line-up |
| Scorer | Assigned to a match (mobile number or scorer code) | Record and correct that match's score |
| Umpire / official | Assigned to a match | Approve the result, which locks it |
| Player | Has a player profile with their number | Edit their own profile |
| Platform admin | Listed in `ADMIN_PHONES`, or the first account on a server without `ADMIN_PHONES` | Everything, including records that have no owner, disputes and blocking accounts |

**Records with no owner** (made before accounts existed) can only be edited by a platform admin.

---

## Invite links and join requests

- **Invite players to a team:** on the team page, choose *Invite → Share link*.
- **Invite teams to a tournament:** on the tournament page, choose *Invite teams (link)*.

The link opens a small web page on the backend, which opens the app's join screen. The person signs in and sends a request. The owner gets a notification and approves or rejects it in **Requests** on the home screen. On approval, the server adds the player, or registers the team (copying its squad).

The team **join code** is different: it adds the player immediately, without approval, so share it only with people you trust.

---

## Configuration

Backend settings go in `backend/.env`:

| Variable | Default | Meaning |
|----------|---------|---------|
| `AUTH_MODE` | `roles` | `open` turns all permission checks off (everyone can edit), for the web app or local testing |
| `ADMIN_PHONES` | *(empty)* | Comma-separated mobile numbers that are platform admins |
| `ORGANISER_PIN` | *(empty)* | Optional master PIN that acts as an admin |
| `SMS_WEBHOOK_URL` | *(empty)* | SMS gateway that accepts `POST {"phone": "...", "message": "..."}` (MSG91, Twilio, or your own relay). Without it, SMS codes are printed in the backend window |
| `REQUIRE_OTP` | on if `SMS_WEBHOOK_URL` is set | New accounts must verify their number by SMS code |
| `OTP_DEV_ECHO` | *(off)* | `1` returns the SMS code to the app. **Testing only** |
| `SESSION_DAYS` | `60` | Days a sign-in stays valid |
| `SPORTSHUB_DB` | `backend/sportshub.db` | Path of the SQLite database |

Mobile app settings go in `mobile/.env`:

| Variable | Meaning |
|----------|---------|
| `EXPO_PUBLIC_API_URL` | Backend address, e.g. `http://192.168.1.20:8000/api`. Needed only if automatic detection fails |

### Push notifications when the app is closed

Push needs an installed build (an EAS development or store build), with `extra.eas.projectId` set in `mobile/app.json`. In Expo Go, only the in-app alerts work.

Players turn push on under **Profile → Live alerts**. Notifications follow whoever is signed in on that phone.

### Invite links outside your Wi-Fi

Invite links point at the backend address the app is using. For people outside your network to open them, host the backend online, for example on any server that can run Uvicorn.

---

## Project structure

```
real-time-multisport-/
├── backend/
│   ├── main.py          # API routes
│   ├── crud.py          # SQLite storage (imports the old CSVs on first run)
│   ├── perms.py         # accounts, sessions, roles and permission checks
│   ├── guard.py         # server rules: visibility, protected fields, caps, safe deletes, rate limits
│   ├── joins.py         # invite links and join requests
│   └── extras.py        # SMS codes and push notifications
│
├── mobile/
│   ├── App.tsx          # splash, sport picker, deep links, notification taps
│   └── src/
│       ├── api.ts               # API client, offline scoring queue, sign-in
│       ├── auth.ts              # client-side roles (mirrors the server)
│       ├── tournament.ts        # formats, fixtures, groups, brackets
│       ├── invite.ts            # invite links
│       ├── scoring.ts, cricketData.ts       # cricket engine and statistics
│       ├── kabaddi.ts, badminton.ts         # kabaddi / badminton engines
│       ├── football.ts, hockey.ts, handball.ts,
│       │   basketball.ts, volleyball.ts, softball.ts   # one rules engine per team sport
│       ├── team/                # shared code for the six team sports (tables, summaries, helpers)
│       └── screens/
│           ├── cricket/, kabaddi/, badminton/        # each sport's own screens
│           ├── football/, hockey/, handball/, basketball/, volleyball/, softball/
│           ├── team/            # screens shared by the six team sports
│           ├── Home.tsx, JoinRequest.tsx, JoinInbox.tsx, Splash.tsx, SportIntro.tsx
│
├── frontend/            # React + Vite web app (older client)
├── sports/, app.py      # legacy Streamlit app
├── sports_dashboard/data/, sports_data/   # original CSV data (imported into SQLite once)
├── start_mobile.bat     # backend + Expo
└── start.bat            # backend + web app
```

Each sport's rules live in that sport's own files (`src/<sport>.ts` and `screens/<sport>/`). Only generic code goes in the shared `team/` folders.

---

## API overview

Records follow the pattern `/api/{sport}/{resource}`. The sports are `cricket`, `kabaddi`, `badminton`, `football`, `hockey`, `handball`, `basketball`, `volleyball`, `softball` (plus `table_tennis` for the older clients).

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET / POST | `/api/{sport}/tournaments` | List / create tournaments |
| PUT / DELETE | `/api/{sport}/tournaments/{id}` | Update / delete a tournament |
| GET / POST | `/api/{sport}/teams` | List / create teams |
| GET | `/api/{sport}/teams/by-code/{code}` | Find a team by its join code (signed in) |
| GET / POST | `/api/{sport}/players` | List / create players |
| GET / POST | `/api/{sport}/matches` | List / create matches |
| POST | `/api/{sport}/matches/{id}/scorer-check` | Check a scorer code |
| GET / POST | `/api/{sport}/scores` | Match events / record an event |
| PUT / DELETE | `/api/{sport}/scores/{uid}?match_id=` | Edit / delete one event |
| DELETE | `/api/{sport}/scores/last?match_id=` | Undo the last event |
| GET | `/api/{sport}/stats` | Everything for one sport in one call |
| POST | `/api/{sport}/requests` | Send a join request |
| GET | `/api/requests?scope=inbox\|mine` | Requests to approve / requests I sent |
| POST | `/api/requests/{id}/approve` · `/reject` · `/cancel` | Decide on or cancel a request |
| POST | `/api/auth/login` · `/logout` · `/reset` | Sign in / out, reset PIN |
| POST | `/api/auth/otp/request` · `/otp/verify` | SMS codes |
| POST | `/api/push/register` · `/api/{sport}/push` | Push notifications |
| GET | `/join/{sport}/{kind}/{id}` | Web page an invite link opens |

Write requests carry the header `X-User-Token` from sign-in. A scorer using a code sends `X-Scorer-Code`.

Full, interactive documentation is at **http://localhost:8000/docs**.

---

## Data

- Everything is stored in **SQLite** (`backend/sportshub.db`). Writes are transactional, so several phones can score at once.
- On first start, the backend imports the old CSV files (`sports_dashboard/data/`, `sports_data/`) once and leaves them untouched.
- Record numbers are never reused, even after a delete.
- A team or tournament that has matches can't be deleted. Withdraw the team instead.
- **Back up** by copying `backend/sportshub.db` while the backend is stopped.
- **Start fresh** by stopping the backend and deleting that file.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Backend not reachable" in the app | Keep the phone and PC on the same Wi-Fi, allow Python through the firewall (Private networks), or set `EXPO_PUBLIC_API_URL` in `mobile/.env` |
| "Sign in to make changes" | Sign in under Profile → Account. For the web app, run the backend with `AUTH_MODE=open` |
| "Only the platform admin can change this" on older records | They have no owner. Sign in as the admin, or add your number to `ADMIN_PHONES` |
| "Verify your mobile number first" | Request the SMS code in the sign-in screen. Without an SMS gateway, the code is printed in the backend window |
| Scores show "not sent yet" | They're saved on the phone. Sign in again or check the connection, and they'll be sent automatically |
| No push notifications | Push needs an installed build, not Expo Go. Turn alerts on under Profile → Live alerts |
| `node_modules` missing | Run `npm install` in `mobile/` (or `frontend/`) |

---

## License

For educational and personal use.
