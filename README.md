# 🏆 Real-Time Multi-Sport Dashboard

A full-stack web application for managing and live-scoring **9 sports** with real-time statistics, player management, team tracking, tournament scheduling, and match awards.

---

## 🚀 Quick Start

> **One-command launch (Windows)**
```bash
start.bat
```
This script opens two terminal windows — one for the backend, one for the frontend.

| Service    | URL                           |
|------------|-------------------------------|
| Frontend   | http://localhost:5173         |
| Backend    | http://localhost:8000         |
| API Docs   | http://localhost:8000/docs    |

---

## 📁 Project Structure

```
pro/
├── backend/                   # FastAPI REST API
│   ├── main.py                # API routes for all 9 sports
│   └── crud.py                # CSV-based data layer (CRUD operations)
│
├── frontend/                  # React + TypeScript + Vite app
│   └── src/
│       ├── App.tsx            # Root component with routing
│       ├── api/index.ts       # Axios API client (points to :8000)
│       └── components/
│           ├── Layout.tsx     # Sidebar navigation + app shell
│           ├── SportDashboard.tsx  # Per-sport tab navigation
│           └── modules/       # Feature modules
│               ├── Tournaments.tsx
│               ├── Teams.tsx
│               ├── Players.tsx
│               ├── Schedule.tsx
│               ├── LiveScoring.tsx
│               ├── Stats.tsx
│               ├── Awards.tsx
│               └── scoring/   # Sport-specific live scoring UIs
│
├── sports/                    # Streamlit sport modules (legacy UI)
│   ├── cricket.py
│   ├── football.py
│   └── ... (9 sports total)
│
├── sports_dashboard/data/     # CSV files (auto-created on first run)
├── app.py                     # Streamlit entry point (legacy)
├── requirements.txt           # Python dependencies
└── start.bat                  # One-click launcher
```

---

## 🏅 Supported Sports

| Sport         | Live Scoring | Stats | Awards |
|---------------|:---:|:---:|:---:|
| Cricket       | ✅ | ✅ | ✅ |
| Football      | ✅ | ✅ | ✅ |
| Basketball    | ✅ | ✅ | ✅ |
| Volleyball    | ✅ | ✅ | ✅ |
| Kabaddi       | ✅ | ✅ | ✅ |
| Handball      | ✅ | ✅ | ✅ |
| Table Tennis  | ✅ | ✅ | ✅ |
| Hockey        | ✅ | ✅ | ✅ |
| Softball      | ✅ | ✅ | ✅ |

---

## 🛠️ Tech Stack

### Frontend
| Technology | Version | Purpose |
|------------|---------|---------|
| React | 19 | UI framework |
| TypeScript | 5.9 | Type safety |
| Vite | 7 | Dev server & bundler |
| React Router | 7 | Client-side routing |
| Tailwind CSS | 4 | Styling |
| Recharts | 3 | Statistics charts |
| Axios | 1.x | HTTP client |
| Lucide React | latest | Icons |

### Backend
| Technology | Version | Purpose |
|------------|---------|---------|
| FastAPI | 0.115 | REST API framework |
| Uvicorn | 0.30 | ASGI server |
| Pandas | 2.2 | CSV data management |
| NumPy | 2.0 | Numerical ops |

### Data Storage
- **CSV files** stored in `sports_dashboard/data/` (auto-created)
- File naming convention: `{sport}_{module}.csv`
  e.g., `cricket_teams.csv`, `football_matches.csv`

---

## ⚙️ Prerequisites

- **Python** 3.11+
- **Node.js** 18+
- **npm** 8+

---

## 📦 Installation

### 1. Install Python Dependencies
```bash
pip install -r requirements.txt
```

### 2. Install Frontend Dependencies
```bash
cd frontend
npm install
```

---

## ▶️ Running the Application

### Option A: One-Click (Recommended)
Double-click `start.bat` from the project root.

### Option B: Manual Start

**Terminal 1 — Backend**
```bash
cd backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm run dev
```

### Option C: Mobile app (React Native / Expo Go)

The `mobile/` folder is an Expo app that talks to the same FastAPI backend, so data is shared with the web app.

1. Install **Expo Go** on your phone (Play Store / App Store) and connect the phone to the **same Wi-Fi** as your PC.
2. Double-click `start_mobile.bat` (or run the backend as in Option B, then `cd mobile && npm install && npx expo start`).
3. Scan the QR code: Android → inside Expo Go; iPhone → with the Camera app.

The app finds the backend automatically using your PC's IP. If the home screen says "Backend not reachable", allow Python through Windows Firewall on **Private** networks, or set the address yourself in `mobile/.env`:

```
EXPO_PUBLIC_API_URL=http://192.168.x.x:8000/api
```

#### Data storage and organiser PIN

- The backend now stores everything in **SQLite** (`backend/sportshub.db`). On first start it imports the old CSV files automatically, and the CSVs are left untouched as a backup. Writes are transactional, so several phones can score at once without losing balls.
- **Accounts and roles.** Changes need an account (mobile number + personal PIN): **Cricket → Profile → Account**. Without one you're a spectator and can only view. The first account on a server becomes the **platform admin**. Roles come from the data:
  - **Organiser:** whoever creates a tournament. Manages it, its teams, fixtures and matches.
  - **Team manager:** whoever creates a team. **Captain:** the team's captain (squad and Playing XI only).
  - **Scorer** and **umpires:** assigned to a match by mobile number. Scorers record and correct the score. Umpires approve the result, which locks it.
  - **Player:** can edit their own profile.
  - **Platform admin:** handles disputes and can block accounts. Add more admins with `ADMIN_PHONES=9876543210,…` in `backend/.env`.
  - Records created before accounts existed have no owner, so any signed-in user can edit them.
- To switch the role checks off (the old behaviour where everyone can edit), put `AUTH_MODE=open` in `backend/.env`. In that mode `ORGANISER_PIN=1234` still works as before: enter it under **Cricket → Profile → Organiser PIN**. The web app (`frontend/`) has no sign-in yet, so it needs `AUTH_MODE=open` to make changes.
- If Wi-Fi drops while scoring, balls are saved on the phone and sent automatically when the connection returns.

### Option D: Streamlit (Legacy UI)
> The Streamlit app still reads the CSV files directly, so it won't see data added through the mobile or web app after the switch to SQLite.
```bash
streamlit run app.py
```

---

## 🔗 API Reference

All endpoints follow the pattern: `/api/{sport}/{resource}`

**Supported sports**: `cricket`, `football`, `basketball`, `volleyball`, `kabaddi`, `handball`, `table_tennis`, `hockey`, `softball`

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/{sport}/tournaments` | List tournaments |
| POST | `/api/{sport}/tournaments` | Create tournament |
| DELETE | `/api/{sport}/tournaments/{id}` | Delete tournament |
| GET | `/api/{sport}/teams` | List teams |
| POST | `/api/{sport}/teams` | Create team |
| DELETE | `/api/{sport}/teams/{id}` | Delete team |
| GET | `/api/{sport}/players` | List players |
| POST | `/api/{sport}/players` | Create player |
| DELETE | `/api/{sport}/players/{id}` | Delete player |
| GET | `/api/{sport}/matches` | List matches |
| POST | `/api/{sport}/matches` | Schedule match |
| DELETE | `/api/{sport}/matches/{id}` | Delete match |
| GET | `/api/{sport}/scores` | Get scores |
| POST | `/api/{sport}/scores` | Submit score event |
| GET | `/api/{sport}/stats` | Get full statistics |

> 📖 Interactive docs available at **http://localhost:8000/docs**

---

## ✨ Features

- **Tournament Management** — Create, view, and delete tournaments per sport
- **Team & Player Management** — Register teams and players with profile info
- **Match Scheduling** — Schedule matches with date, venue, and team selection
- **Live Scoring** — Real-time, sport-specific scoring panels (balls, overs, points, raids, etc.)
- **Statistics Dashboard** — Visual charts (bar, pie, line) powered by Recharts
- **Awards & Match Summary** — Auto-generated MVP, best bowler, top scorer, and more
- **Cricket predictions** — Projected score and live win probability from a Duckworth–Lewis-style resource model (overs left + wickets in hand); no ML model or training data needed. See `mobile/src/prediction.ts` and `sports/cricket_prediction.py`.

---

## 🧹 Data Management

All data is stored as CSV files. To reset a sport's data, delete the corresponding CSV files:

```bash
del sports_dashboard\data\cricket_*.csv
```

---

## 🐛 Troubleshooting

| Problem | Fix |
|---------|-----|
| Backend fails to start | Run `pip install fastapi uvicorn pandas` |
| Frontend 404 on API calls | Make sure backend is running on port 8000 |
| `node_modules` missing | Run `npm install` inside `frontend/` |
| CORS errors in browser | Backend already has `allow_origins=["*"]` configured |
| CSV read errors | Check `sports_dashboard/data/` directory exists |

---

## 📄 License

This project is for educational/personal use.

## Mobile verification and push notifications

- **SMS codes**: set `SMS_WEBHOOK_URL` in `backend/.env` to a gateway that accepts `POST {"phone": "...", "message": "..."}` (MSG91, Twilio or your own relay). Without it, codes are printed in the backend window. `OTP_DEV_ECHO=1` also returns the code to the app (testing only, never in production). The server, not the app, marks a player's number as verified.
- **Push when the app is closed**: needs an installed build (EAS development or store build) with `extra.eas.projectId` in `mobile/app.json`. Players turn it on under Profile → Live alerts. In Expo Go only in-app alerts work. The scorer's phone sends highlights (match start, half starts, super raids, super tackles, all outs, full time) through `POST /api/{sport}/push`, and the server forwards them to the Expo push service.
