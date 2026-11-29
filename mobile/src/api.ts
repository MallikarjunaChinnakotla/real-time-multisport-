import Constants from 'expo-constants';
import { getPref, setPref } from './storage';

// The phone can't reach "localhost" on your PC, so we use the PC's LAN IP.
// Expo already knows it (it's where the JS bundle is served from), so we reuse it
// and point at the FastAPI port. Override with EXPO_PUBLIC_API_URL in mobile/.env if needed.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost ?? 'localhost'}:8000/api`;

export type Kind = 'tournaments' | 'teams' | 'players' | 'matches' | 'scores';

// ---------- Organiser PIN (only needed when the backend has ORGANISER_PIN set) ----------

let organiserPin = '';
export const loadOrganiserPin = async () => { organiserPin = (await getPref('organiserPin')) ?? ''; return organiserPin; };
export const saveOrganiserPin = async (pin: string) => { organiserPin = pin.trim(); await setPref('organiserPin', organiserPin); };
loadOrganiserPin();
setTimeout(() => { loadAuth(); }, 0);

// ---------- Account (mobile + PIN) ----------

export type User = { phone: string; name: string; admin: boolean; blocked?: boolean };
let token = '';
let me: User | null = null;
let mode: 'roles' | 'open' = 'roles';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const authState = () => ({ token, me, mode });
export const onAuth = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export async function loadAuth() {
  token = (await getPref('auth.token')) ?? '';
  try { me = JSON.parse((await getPref('auth.me')) ?? 'null'); } catch { me = null; }
  emit();
  // Confirm with the server (the token may have expired or the account been blocked).
  try {
    const r = await req('/auth/check');
    mode = r.mode === 'open' ? 'open' : 'roles';
    if (token && !r.user) await clearAuth(); else if (r.user) { me = r.user; await setPref('auth.me', JSON.stringify(me)); }
    emit();
  } catch { /* offline: keep what we had */ }
}
async function clearAuth() {
  token = ''; me = null;
  await setPref('auth.token', ''); await setPref('auth.me', 'null');
  emit();
}
export async function signIn(phone: string, pin: string, name = '') {
  const r = await req('/auth/login', { method: 'POST', body: JSON.stringify({ phone, pin, name }) });
  token = r.token; me = r.user;
  await setPref('auth.token', token); await setPref('auth.me', JSON.stringify(me));
  emit();
  return me!;
}
/** Forgot PIN: verify the SMS code and set a new PIN; signs in on success. */
export async function resetPinAndSignIn(phone: string, code: string, pin: string) {
  const r = await req('/auth/reset', { method: 'POST', body: JSON.stringify({ phone, code, pin }) });
  token = r.token; me = r.user;
  await setPref('auth.token', token); await setPref('auth.me', JSON.stringify(me));
  emit();
  return me!;
}
export async function signOut() {
  try { await req('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  await clearAuth();
}

// Scorer codes this phone has unlocked (sent with that match's scoring calls).
const scorerCodes: Record<string, string> = {};
export async function rememberScorerCode(matchId: any, code: string) {
  scorerCodes[String(Number(matchId))] = code;
  await setPref(`scorer.${matchId}`, code);
}
async function scorerHeader(matchId: any): Promise<Record<string, string>> {
  const k = String(Number(matchId));
  if (scorerCodes[k] == null) scorerCodes[k] = (await getPref(`scorer.${matchId}`)) ?? '';
  return scorerCodes[k] ? { 'X-Scorer-Code': scorerCodes[k] } : {};
}

/** Thrown when the phone can't reach the backend (Wi-Fi off, PC asleep…). */
export class OfflineError extends Error {
  offline = true;
}

/** A refusal from the server (not signed in, no permission, bad input) — the message says why. */
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function req(path: string, init?: RequestInit, extra: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(API_URL + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(organiserPin ? { 'X-Organiser-Pin': organiserPin } : {}),
        ...(token ? { 'X-User-Token': token } : {}),
        ...extra,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.detail ?? ''; } catch { /* not JSON */ }
      if (res.status === 401 && token && /sign in/i.test(String(detail))) await clearAuth(); // session gone
      throw new ApiError(String(detail || `Server error ${res.status}`), res.status);
    }
    return res.json();
  } catch (e: any) {
    if (e?.name === 'AbortError' || e?.message === 'Network request failed' || e instanceof TypeError) {
      throw new OfflineError(`Can't reach the backend at ${API_URL}`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  list: (sport: string, kind: Kind, query = ''): Promise<any[]> => req(`/${sport}/${kind}${query}`),
  add: (sport: string, kind: Kind, data: object) =>
    req(`/${sport}/${kind}`, { method: 'POST', body: JSON.stringify(data) }),
  update: async (sport: string, kind: 'teams' | 'players' | 'matches' | 'tournaments', id: number, data: object) =>
    req(`/${sport}/${kind}/${id}`, { method: 'PUT', body: JSON.stringify(data) }, kind === 'matches' ? await scorerHeader(id) : {}),
  remove: (sport: string, kind: Kind, id: number) =>
    req(`/${sport}/${kind}/${id}`, { method: 'DELETE' }),
  scores: (sport: string, matchId: number): Promise<any[]> =>
    req(`/${sport}/scores?match_id=${matchId}`),
  /** Deletes the latest score event for the match and returns it. */
  undo: async (sport: string, matchId: number): Promise<any> =>
    req(`/${sport}/scores/last?match_id=${matchId}`, { method: 'DELETE' }, await scorerHeader(matchId)),
  /** Edit / delete one earlier event (found by its ball_uid). */
  updateScore: async (sport: string, matchId: number, uid: string, data: object): Promise<any> =>
    req(`/${sport}/scores/${encodeURIComponent(uid)}?match_id=${matchId}`, { method: 'PUT', body: JSON.stringify(data) }, await scorerHeader(matchId)),
  deleteScore: async (sport: string, matchId: number, uid: string): Promise<any> =>
    req(`/${sport}/scores/${encodeURIComponent(uid)}?match_id=${matchId}`, { method: 'DELETE' }, await scorerHeader(matchId)),
  /** Mobile verification: request a one-time code by SMS, then verify it. */
  otpRequest: (phone: string): Promise<{ sent: boolean; via: string; dev_code?: string }> => req('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) }),
  otpVerify: (phone: string, code: string): Promise<{ ok: boolean }> => req('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code }) }),
  /** Push notifications (Expo push tokens). */
  pushRegister: (token: string, sport: string) => req('/push/register', { method: 'POST', body: JSON.stringify({ token, sport }) }),
  pushUnregister: (token: string) => req('/push/unregister', { method: 'POST', body: JSON.stringify({ token }) }),
  pushSend: async (sport: string, matchId: any, title: string, body: string) =>
    req(`/${sport}/push`, { method: 'POST', body: JSON.stringify({ match_id: Number(matchId), title, body }) }, await scorerHeader(matchId)),
  /** A team by its join code (codes are only shown to the team's own managers). */
  teamByCode: (sport: string, code: string): Promise<any> => req(`/${sport}/teams/by-code/${encodeURIComponent(code.trim())}`),
  /** Forgot PIN: one-time SMS code + new PIN. */
  resetPin: (phone: string, code: string, pin: string) => req('/auth/reset', { method: 'POST', body: JSON.stringify({ phone, code, pin }) }),
  /** Invite links: ask to join a team (kind 'player') or register a team for a tournament (kind 'team'); the owner approves. */
  requestJoin: (sport: string, kind: 'player' | 'team', targetId: any, payload: object) =>
    req(`/${sport}/requests`, { method: 'POST', body: JSON.stringify({ kind, target_id: targetId, payload }) }),
  requests: (scope: 'inbox' | 'mine' = 'inbox', sport = ''): Promise<any[]> => req(`/requests?scope=${scope}${sport ? `&sport=${sport}` : ''}`),
  approveRequest: (id: any) => req(`/requests/${id}/approve`, { method: 'POST' }),
  rejectRequest: (id: any, note = '') => req(`/requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ note }) }),
  cancelRequest: (id: any) => req(`/requests/${id}/cancel`, { method: 'POST' }),
  authCheck: (): Promise<{ protected: boolean; ok: boolean; mode?: string; user?: User | null }> => req('/auth/check'),
  scorerCheck: (sport: string, matchId: number, code: string): Promise<{ ok: boolean }> =>
    req(`/${sport}/matches/${matchId}/scorer-check`, { method: 'POST', body: JSON.stringify({ code }) }),
  users: (): Promise<User[]> => req('/admin/users'),
  setUser: (phone: string, data: object) => req(`/admin/users/${encodeURIComponent(phone)}`, { method: 'PUT', body: JSON.stringify(data) }),
  disputes: (): Promise<any[]> => req('/disputes'),
  addDispute: (data: object) => req('/disputes', { method: 'POST', body: JSON.stringify(data) }),
  setDispute: (id: number, data: object) => req(`/disputes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  /** Record a ball / event. Works offline: if the backend can't be reached it's queued on the phone. */
  addScore: (sport: string, data: Record<string, any>) => addScore(sport, data),
};

// ---------- Offline scoring queue ----------
// Every ball gets a unique ball_uid. If the backend is unreachable the ball is kept on the phone and
// sent later in order; the backend ignores a ball_uid it already has, so a retry can never double-count.

type Queued = { sport: string; data: Record<string, any> };
const QKEY = 'offline.scores';
let chain: Promise<any> = Promise.resolve();
/** Run queue changes one at a time so adding and syncing can't trip over each other. */
const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
};
const readQueue = async (): Promise<Queued[]> => {
  try { return JSON.parse((await getPref(QKEY)) ?? '[]'); } catch { return []; }
};
const writeQueue = (q: Queued[]) => setPref(QKEY, JSON.stringify(q));
const newUid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

// every send goes through one line, so two quick taps can never reach the server out of order
let sendChain: Promise<any> = Promise.resolve();
async function addScore(sport: string, data: Record<string, any>) {
  const row: Record<string, any> = { ...data, ball_uid: data.ball_uid ?? newUid() };
  const run = sendChain.then(async () => {
    // Keep order: if older balls are still waiting, this one waits behind them.
    const waiting = (await readQueue()).length > 0;
    if (!waiting) {
      try {
        return await req(`/${sport}/scores`, { method: 'POST', body: JSON.stringify(row) }, await scorerHeader(row.match_id));
      } catch (e) {
        if (!(e instanceof OfflineError)) throw e;
      }
    }
    await serial(async () => writeQueue([...(await readQueue()), { sport, data: row }]));
    flushQueue();
    return { ...row, queued: true };
  });
  sendChain = run.catch(() => undefined);
  return run;
}

const PROBLEM = 'offline.problem', DROPPED = 'offline.dropped';
/** Why the queue is stuck (e.g. signed out), or '' when it's syncing normally. */
export const syncProblem = async () => (await getPref(PROBLEM)) ?? '';
/** Events the server refused as invalid (kept so nothing disappears silently). */
export const droppedScores = async (): Promise<any[]> => { try { return JSON.parse((await getPref(DROPPED)) ?? '[]'); } catch { return []; } };

let flushing = false;
/** Send queued balls in order. Stops at the first failure and tries again next time. */
export async function flushQueue() {
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const next = (await readQueue())[0];
      if (!next) break;
      try {
        await req(`/${next.sport}/scores`, { method: 'POST', body: JSON.stringify(next.data) }, await scorerHeader(next.data.match_id));
        await setPref(PROBLEM, '');
      } catch (e) {
        // Offline / server error: try later.
        if (!(e instanceof ApiError) || e.status >= 500) break;
        // Signed out, not allowed (yet) or rate limited: keep the ball and say why, so nothing is lost.
        if (e.status === 401 || e.status === 403 || e.status === 429) { await setPref(PROBLEM, e.message || 'The server refused the scores: sign in again.'); break; }
        // Invalid for the server (400 / 404 / 409 / 422): set it aside so it can't block the queue, but keep a copy.
        const dropped = await droppedScores();
        await setPref(DROPPED, JSON.stringify([...dropped, { ...next, error: e.message, at: new Date().toISOString() }].slice(-200)));
      }
      await serial(async () => writeQueue((await readQueue()).filter((q) => q.data.ball_uid !== next.data.ball_uid)));
    }
  } finally {
    flushing = false;
  }
}

/** Balls for this match still waiting on the phone. */
export async function pendingScores(sport: string, matchId: any) {
  return (await readQueue()).filter((q) => q.sport === sport && same(q.data.match_id, matchId)).map((q) => q.data);
}

/** Undo for a ball that never left the phone. Returns it (or null if none was waiting). */
export async function dropLastPending(sport: string, matchId: any) {
  return serial(async () => {
    const q = await readQueue();
    for (let i = q.length - 1; i >= 0; i--) {
      if (q[i].sport === sport && same(q[i].data.match_id, matchId)) {
        const [gone] = q.splice(i, 1);
        await writeQueue(q);
        return gone.data;
      }
    }
    return null;
  });
}

// IDs can come back as 1, 1.0 or "1" — compare them loosely.
export const same = (a: any, b: any) => {
  if (a == null || b == null || a === '' || b === '') return false;
  const x = Number(a);
  const y = Number(b);
  return !isNaN(x) && !isNaN(y) ? x === y : String(a) === String(b);
};

/** Today as YYYY-MM-DD in the phone's own time zone (not UTC). */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
