/**
 * Badminton scoring engine (BWF Laws of Badminton).
 *
 * - Rally scoring: every rally scores a point. A game is won at 21 with a 2-point lead; at 20-all play goes on
 *   until a side leads by 2; at 29-all the next point wins (30 cap). 15 / 11-point games use the same idea.
 * - A match is best of 3 games (or a single game when the organiser chooses it).
 * - Service: the side that wins a rally serves the next one. A server's score even → serve from the right
 *   service court, odd → from the left. Singles: the receiver stands diagonally opposite.
 *   Doubles: when the serving side wins a rally the same server serves again from the other court (the pair
 *   swap courts). When the receiving side wins, they gain the serve and do NOT change courts; the player in the
 *   court matching their score (even right / odd left) serves. The receiver is the opponent diagonally opposite.
 * - The winner of a game serves first in the next game. Ends change after each game, and in the deciding game
 *   when the leading score first reaches 11 (half the game).
 * - Interval of up to 60 s when the leading score reaches 11; up to 120 s between games.
 * - Misconduct: yellow = warning, red = fault (a point to the opponent), black = disqualification.
 *
 * Events (one row each): rally {winner, how?, player?} · let · card {team, player, color} · retire {team}
 * · servers {game, server, receiver} (doubles: who serves / receives first in a game).
 */
import { same } from './api';

const num = (v: any) => Number(v) || 0;
const ids = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'null');
const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';

export const WINNERS = ['Smash', 'Drop', 'Net shot', 'Clear', 'Drive', 'Other winner'] as const;
export const ERRORS = ['Net error', 'Out', 'Service fault', 'Fault (contact / body)'] as const;
export const EVENTS: [string, string][] = [['MS', "Men's singles"], ['WS', "Women's singles"], ['MD', "Men's doubles"], ['WD', "Women's doubles"], ['XD', 'Mixed doubles'], ['OPEN', 'Open']];
export const isDoublesEvent = (e: any) => ['MD', 'WD', 'XD'].includes(String(e ?? ''));

export type BRules = { games: 1 | 3; points: number; cap: number; deuce: boolean; interval: number; doubles: boolean; challenges: number };
export function bRules(m: any): BRules {
  const games = num(m?.games_per_match) === 1 ? 1 : 3;
  const points = [11, 15, 21].includes(num(m?.points_per_game)) ? num(m.points_per_game) : 21;
  const deuce = m?.deuce !== 'No';
  const cap = !deuce ? points : points === 21 ? 30 : points === 15 ? 21 : 15;
  // instant review: each side may lose this many challenges per game (0 = no review system)
  const challenges = m?.challenges === 'Yes' ? 2 : 0;
  return { games, points, cap, deuce, interval: Math.ceil(points / 2), doubles: m?.match_type === 'doubles', challenges };
}
export const bRulesSummary = (m: any) => {
  const R = bRules(m);
  return [R.doubles ? 'Doubles' : 'Singles', R.games === 1 ? '1 game' : 'Best of 3 games', `${R.points} points`, R.deuce ? `win by 2 (max ${R.cap})` : 'no setting', R.challenges ? 'instant review' : ''].filter(Boolean).join(' · ');
};

export type BData = { tournaments: any[]; teams: any[]; players: any[]; matches: any[]; scores: any[] };
export const bTeamName = (d: { teams: any[] }, id: any) => d.teams.find((t) => same(t.team_id, id))?.team_name ?? `Side ${id}`;
export const bPlayerName = (d: { players: any[] }, id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id ?? '');
export const bid = (id: any) => `BD-P-${String(Number(id) || id).padStart(5, '0')}`;

/** Players on court for a side: the match line-up, else the entry's players (max 2 in doubles, 1 in singles). */
export function lineup(match: any, teamId: any, d: { teams: any[]; players: any[] }): string[] {
  const doubles = bRules(match).doubles;
  const key = same(teamId, match?.team1_id) ? 'team1_players' : 'team2_players';
  let list = ids(match?.[key]);
  if (!list.length && match?.parent_tie) return []; // a team-tie rubber: its players are picked when it starts
  if (!list.length) list = ids(d.teams.find((t) => same(t.team_id, teamId))?.player_ids);
  if (!list.length) list = d.players.filter((p) => same(p.team_id, teamId)).map((p) => String(p.player_id));
  return list.slice(0, doubles ? 2 : 1);
}

export type BGame = { a: number; b: number; winner: any | null; rallies: number; start?: string; end?: string };
export type BRally = { event: any; game: number; winner: any; server: any; scoreA: number; scoreB: number; how: string; player: string; error: boolean };

export function badmintonState(events: any[], match: any, d: { teams: any[]; players: any[] }) {
  const R = bRules(match);
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const other = (t: any) => (same(t, t1) ? t2 : t1);
  const isA = (t: any) => same(t, t1);
  const L = { [String(t1)]: lineup(match, t1, d), [String(t2)]: lineup(match, t2, d) };
  // first server: chosen at the toss (first_server), else the toss winner when they chose to serve, else team 1
  const tossServe = match?.toss_winner != null && match.toss_winner !== '' ? (match.toss_choice === 'receive' || match.toss_choice === 'end' ? other(match.toss_winner) : match.toss_winner) : null;
  let serverTeam: any = match?.first_server != null && match.first_server !== '' ? match.first_server : tossServe ?? t1;
  const games: BGame[] = [{ a: 0, b: 0, winner: null, rallies: 0 }];
  // doubles positions: who stands in the right / left service court for each side
  const pos: Record<string, { right: string; left: string }> = {};
  const resetPos = (gameNo: number) => {
    for (const t of [t1, t2]) { const l = L[String(t)]; pos[String(t)] = { right: l[0] ?? '', left: l[1] ?? l[0] ?? '' }; }
    const sv = [...events].reverse().find((e) => e.kind === 'servers' && num(e.game) === gameNo); // latest choice wins (corrections)
    if (sv) for (const t of [t1, t2]) {
      const l = L[String(t)], pick = l.find((p) => p === String(sv.server)) ?? l.find((p) => p === String(sv.receiver));
      if (pick) pos[String(t)] = { right: pick, left: l.find((p) => p !== pick) ?? pick };
    }
  };
  resetPos(1);
  let endsSwapped = false; // false: team 1 on the left end
  let finished = false, winnerId: any = null, how = '';
  const rallies: BRally[] = [];
  const log: { event: any; text: string; game: number; team?: any }[] = [];
  const intervalDone: Record<number, boolean> = {};
  const lostChallenges: Record<string, number> = {}; // `${team}-${game}` → unsuccessful challenges
  const gameOfRally: Record<string, number> = {}; let lastRallyGame = 0;
  const streak = { team: null as any, n: 0 };
  const T = { [String(t1)]: { points: 0, servePts: 0, receivePts: 0, longest: 0, winners: 0, errorsMade: 0 }, [String(t2)]: { points: 0, servePts: 0, receivePts: 0, longest: 0, winners: 0, errorsMade: 0 } };
  const gamesWon = (t: any) => games.filter((g) => g.winner != null && same(g.winner, t)).length;
  const need = Math.ceil(R.games / 2);

  const point = (W0: any, e: any, label: string) => {
    if (finished) return;
    // a rally for a side that isn't in this match (old / damaged data) is ignored, never a crash
    const W = same(W0, match?.team1_id) ? match?.team1_id : same(W0, match?.team2_id) ? match?.team2_id : null;
    if (W == null) return;
    const g = games[games.length - 1];
    if (!g.start && e.timestamp) g.start = e.timestamp;
    const serving = same(W, serverTeam);
    if (isA(W)) g.a++; else g.b++;
    g.rallies++;
    const st = T[String(W)]; st.points++; if (serving) st.servePts++; else st.receivePts++;
    if (same(streak.team, W)) streak.n++; else { streak.team = W; streak.n = 1; }
    st.longest = Math.max(st.longest, streak.n);
    const errorHow = ERRORS.includes(String(e.how ?? '') as any) || e.kind === 'card';
    if (e.how && !errorHow) st.winners++;
    if (errorHow && e.kind !== 'card') T[String(other(W))].errorsMade++;
    if (R.doubles) {
      if (serving) { const p = pos[String(W)]; pos[String(W)] = { right: p.left, left: p.right }; } // same server, other court
    }
    if (!serving) serverTeam = W;
    rallies.push({ event: e, game: games.length, winner: W, server: serving ? W : other(W), scoreA: g.a, scoreB: g.b, how: String(e.how ?? label), player: String(e.player ?? ''), error: errorHow });
    const mine = isA(W) ? g.a : g.b, theirs = isA(W) ? g.b : g.a;
    log.push({ event: e, text: `${label}${e.how ? ` · ${e.how}` : ''} (${g.a}-${g.b})`, game: games.length, team: W });
    // interval / change of ends in the deciding game
    const lead = Math.max(g.a, g.b);
    if (!intervalDone[games.length] && lead >= R.interval && !(mine >= R.points && (mine - theirs >= 2 || mine >= R.cap || !R.deuce))) {
      intervalDone[games.length] = true;
      const deciding = games.length === R.games;
      if (deciding) endsSwapped = !endsSwapped;
      log.push({ event: { kind: 'interval', timestamp: e.timestamp }, text: `Interval at ${g.a}-${g.b}${deciding ? ' · change ends' : ''}`, game: games.length });
    }
    // game over?
    const won = mine >= R.cap || (mine >= R.points && (!R.deuce || mine - theirs >= 2));
    if (won) {
      g.winner = W; g.end = e.timestamp;
      log.push({ event: { kind: 'game', timestamp: e.timestamp }, text: `Game ${games.length} to ${nameOf(W)} ${Math.max(g.a, g.b)}-${Math.min(g.a, g.b)}`, game: games.length, team: W });
      if (gamesWon(W) >= need) { finished = true; winnerId = W; how = 'games'; return; }
      games.push({ a: 0, b: 0, winner: null, rallies: 0 });
      serverTeam = W; // winner of a game serves first in the next
      endsSwapped = !endsSwapped;
      resetPos(games.length);
      streak.team = null; streak.n = 0;
    }
  };
  const nameOf = (t: any) => bTeamName(d, t);

  // successful challenges overturn the call on the rally they name (rally_uid) → that rally goes to the challenger
  const overturned: Record<string, any> = {};
  for (const e of events) if (e.kind === 'challenge' && e.result === 'successful' && e.rally_uid) overturned[String(e.rally_uid)] = e.team;
  for (const e of events) {
    const kind = String(e.kind ?? '');
    if (kind === 'rally') {
      if (e.ball_uid != null) gameOfRally[String(e.ball_uid)] = games.length;
      lastRallyGame = games.length;
      const ov = e.ball_uid != null ? overturned[String(e.ball_uid)] : undefined;
      if (ov != null && !same(ov, e.winner)) { point(ov, { ...e, winner: ov, how: '', player: '' }, `Point ${nameOf(ov)} (challenge)`); continue; }
      point(e.winner, e, `Point ${nameOf(e.winner)}`); continue;
    }
    if (kind === 'let') { log.push({ event: e, text: 'Let (rally replayed)', game: games.length }); continue; }
    if (kind === 'challenge') {
      const ok = e.result === 'successful';
      const gi = (e.rally_uid && gameOfRally[String(e.rally_uid)]) || lastRallyGame || games.length;
      if (!ok) lostChallenges[`${e.team}-${gi}`] = (lostChallenges[`${e.team}-${gi}`] ?? 0) + 1;
      log.push({ event: e, text: `Challenge by ${nameOf(e.team)}: ${ok ? 'successful, call overturned' : 'unsuccessful, call stands'}`, game: games.length, team: e.team });
      continue;
    }
    if (kind === 'servers') { if (num(e.game) === games.length && games[games.length - 1].a + games[games.length - 1].b === 0) resetPos(games.length); continue; }
    if (kind === 'card') {
      if (!same(e.team, match?.team1_id) && !same(e.team, match?.team2_id)) continue;
      const c = String(e.color);
      log.push({ event: e, text: `${c.toUpperCase()} card · ${bPlayerName(d, e.player)}`, game: games.length, team: e.team });
      if (c === 'red') point(other(e.team), e, `Fault (red card) · point ${nameOf(other(e.team))}`);
      if (c === 'black' && !finished) { finished = true; winnerId = other(e.team); how = 'disqualified'; }
      continue;
    }
    if (kind === 'retire' && !finished) {
      finished = true; winnerId = other(e.team); how = 'retired';
      log.push({ event: e, text: `${nameOf(e.team)} retired`, game: games.length, team: e.team });
      continue;
    }
  }
  const walkover = yes(match?.walkover) && match?.walkover_winner != null;
  if (!finished && walkover) { finished = true; winnerId = match.walkover_winner; how = 'walkover'; }
  const abandoned = yes(match?.abandoned);
  if (!finished && yes(match?.finished)) {
    // ended early by the umpire: whoever won more games, else no result
    const a = gamesWon(t1), b = gamesWon(t2);
    finished = true; winnerId = a > b ? t1 : b > a ? t2 : null; how = 'ended';
  }
  if (abandoned) { finished = true; winnerId = null; how = 'abandoned'; }

  const g = games[games.length - 1];
  const sScore = isA(serverTeam) ? g.a : g.b;
  const serverCourt: 'right' | 'left' = sScore % 2 === 0 ? 'right' : 'left';
  const recvTeam = other(serverTeam);
  const server = R.doubles ? pos[String(serverTeam)]?.[serverCourt] : L[String(serverTeam)]?.[0];
  const receiver = R.doubles ? pos[String(recvTeam)]?.[serverCourt] : L[String(recvTeam)]?.[0];
  // game / match point for the side about to win a rally
  const pointFor = (t: any) => {
    const mine = isA(t) ? g.a : g.b, theirs = isA(t) ? g.b : g.a;
    const wouldWin = mine + 1 >= R.cap || (mine + 1 >= R.points && (!R.deuce || mine + 1 - theirs >= 2));
    return wouldWin ? (gamesWon(t) + 1 >= need ? 'match' : 'game') : null;
  };
  const gameText = games.filter((x) => x.a + x.b > 0).map((x) => `${x.a}-${x.b}`).join(', ');
  const stamps = events.map((e) => String(e.timestamp ?? '')).filter(Boolean).sort();
  const startedAt = stamps[0] ?? '', endedAt = finished ? stamps[stamps.length - 1] ?? '' : '';
  const challengesLeft = (t: any) => (R.challenges ? Math.max(0, R.challenges - (lostChallenges[`${t}-${games.length}`] ?? 0)) : 0);
  return {
    rules: R, games, game: games.length, a: { id: t1, games: gamesWon(t1), score: g.a, ...T[String(t1)] }, b: { id: t2, games: gamesWon(t2), score: g.b, ...T[String(t2)] },
    serverTeam, recvTeam, server, receiver, serverCourt, pos, lineups: L, endsSwapped, rallies, log,
    finished, winnerId, how, abandoned, gameText, startedAt, endedAt, minutes: minutesBetween(startedAt, endedAt || stamps[stamps.length - 1] || ''),
    challengesLeft: { [String(t1)]: challengesLeft(t1), [String(t2)]: challengesLeft(t2) },
    started: events.length > 0 || (match?.toss_winner != null && match.toss_winner !== ''),
    gamePoint: finished ? null : { [String(t1)]: pointFor(t1), [String(t2)]: pointFor(t2) },
    intervalNow: !finished && log.length > 0 && log[log.length - 1].event.kind === 'interval',
    betweenGames: !finished && g.a + g.b === 0 && games.length > 1,
  };
}
export type BState = ReturnType<typeof badmintonState>;
/** Whole minutes between two ISO timestamps (0 when unknown). */
export function minutesBetween(a: string, b: string) {
  const x = Date.parse(a), y = Date.parse(b);
  return isNaN(x) || isNaN(y) || y < x ? 0 : Math.round((y - x) / 60000);
}

// ---------- summaries, result text ----------

export type BSummary = {
  match: any; status: 'upcoming' | 'live' | 'finished'; winnerId: any | null; margin: string; noResult: boolean; tied: boolean;
  first: { id: any; name: string; score: number }; second: { id: any; name: string; score: number }; state: BState;
};
export function bSummary(d: BData, m: any): BSummary {
  if (yes(m?.tie)) return tieSummary(d, m);
  const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
  const g = badmintonState(evs, m, d);
  const status = g.finished ? 'finished' : g.started ? 'live' : 'upcoming';
  const margin = g.how === 'retired' ? 'retired' : g.how === 'walkover' ? 'walkover' : g.how === 'disqualified' ? 'disqualification' : g.gameText;
  return {
    match: m, status, winnerId: g.winnerId, margin, noResult: g.finished && g.winnerId == null, tied: false, state: g,
    first: { id: m.team1_id, name: bTeamName(d, m.team1_id), score: g.a.games }, second: { id: m.team2_id, name: bTeamName(d, m.team2_id), score: g.b.games },
  };
}
/** Rubbers of a team tie, in order. */
export const rubbersOf = (d: BData, tie: any) => d.matches.filter((r) => same(r.parent_tie, tie?.match_id)).sort((a, b) => num(a.rubber_no) - num(b.rubber_no));
/**
 * A team tie (e.g. singles, doubles, singles … like the Thomas / Uber Cup): won by the side that wins most rubbers.
 * The summary's state reuses the match shape: games = rubbers won, games list = each rubber's games.
 */
export function tieSummary(d: BData, m: any): BSummary {
  const rs = rubbersOf(d, m).map((r) => bSummary(d, r));
  const need = Math.floor(rs.length / 2) + 1;
  const a = rs.filter((r) => r.status === 'finished' && same(r.winnerId, m.team1_id)).length;
  const b = rs.filter((r) => r.status === 'finished' && same(r.winnerId, m.team2_id)).length;
  const walk = yes(m?.walkover) && m?.walkover_winner != null;
  const finished = walk || yes(m?.abandoned) || a >= need || b >= need || (rs.length > 0 && rs.every((r) => r.status === 'finished'));
  const winnerId = walk ? m.walkover_winner : yes(m?.abandoned) ? null : a > b ? m.team1_id : b > a ? m.team2_id : null;
  const base = badmintonState([], { ...m, tie: '' }, d);
  const games = rs.map((r) => ({ a: r.first.score, b: r.second.score, winner: r.winnerId, rallies: 0 }));
  const pts = (k: 'a' | 'b') => rs.reduce((n, r) => n + (r.state.games ?? []).reduce((q: number, g: any) => q + g[k], 0), 0);
  const state = { ...base, games, finished, winnerId, how: walk ? 'walkover' : finished ? 'tie' : '', gameText: rs.filter((r) => r.status !== 'upcoming').map((r) => `${r.first.score}-${r.second.score}`).join(', '),
    a: { ...base.a, games: a, points: pts('a') }, b: { ...base.b, games: b, points: pts('b') }, started: rs.some((r) => r.status !== 'upcoming') || walk };
  const status = finished ? 'finished' : state.started ? 'live' : 'upcoming';
  return { match: m, status, winnerId: finished ? winnerId : null, margin: walk ? 'walkover' : `${Math.max(a, b)}-${Math.min(a, b)} rubbers`, noResult: finished && winnerId == null, tied: false, state: state as any,
    first: { id: m.team1_id, name: bTeamName(d, m.team1_id), score: a }, second: { id: m.team2_id, name: bTeamName(d, m.team2_id), score: b } };
}
/** Standard team-tie orders: best of 3 (S, D, S) or best of 5 (S, D, S, D, S as in the Thomas / Uber Cup). */
export const TIE_FORMATS: Record<string, { label: string; rubbers: ('singles' | 'doubles')[] }> = {
  bo3: { label: 'Best of 3 (singles, doubles, singles)', rubbers: ['singles', 'doubles', 'singles'] },
  bo5: { label: 'Best of 5 (S, D, S, D, S: Thomas / Uber Cup)', rubbers: ['singles', 'doubles', 'singles', 'doubles', 'singles'] },
  bo5mixed: { label: 'Best of 5 (MS, WS, MD, WD, XD: Sudirman Cup)', rubbers: ['singles', 'singles', 'doubles', 'doubles', 'doubles'] },
};

export const bResultText = (d: BData, s: BSummary) =>
  s.status !== 'finished' ? (s.status === 'live' ? 'In progress' : 'Not started')
    : s.winnerId == null ? 'No result'
      : yes(s.match?.tie) ? `${bTeamName(d, s.winnerId)} won the tie ${s.margin}`
        : `${bTeamName(d, s.winnerId)} won ${Math.max(s.first.score, s.second.score)}-${Math.min(s.first.score, s.second.score)}${s.margin ? ` (${s.margin})` : ''}`;

// ---------- points table ----------

export type BRow = { id: any; name: string; played: number; won: number; lost: number; gw: number; gl: number; pf: number; pa: number; gd: number; pd: number; points: number; tied: number; nr: number; diff: number };
/** Win 2 points, loss 0. Ties on points: head-to-head, then games difference, then points difference (BWF). */
export function bPointsTable(d: BData, sums: BSummary[], tournamentId: any, onlyIds?: Set<string>): BRow[] {
  const rows: Record<string, BRow> = {};
  const row = (id: any) => (rows[String(Number(id))] ??= { id, name: bTeamName(d, id), played: 0, won: 0, lost: 0, gw: 0, gl: 0, pf: 0, pa: 0, gd: 0, pd: 0, points: 0, tied: 0, nr: 0, diff: 0 });
  d.teams.filter((t) => same(t.tournament_id, tournamentId) && (!t.status || t.status === 'approved')).forEach((t) => row(t.team_id));
  const done = sums.filter((s) => s.status === 'finished' && same(s.match.tournament_id, tournamentId) && !String(s.match.stage ?? '').startsWith('KO'));
  // BWF: when an entry withdraws from a group, all results involving it are disregarded
  const withdrawn = new Set(d.teams.filter((t) => same(t.tournament_id, tournamentId) && t.status === 'withdrawn').map((t) => String(Number(t.team_id))));
  for (const s of done) {
    if (withdrawn.has(String(Number(s.first.id))) || withdrawn.has(String(Number(s.second.id)))) continue;
    const a = row(s.first.id), b = row(s.second.id);
    a.played++; b.played++;
    if (s.winnerId == null) { a.nr++; b.nr++; continue; }
    const g = s.state;
    if (g.how === 'walkover') {
      // BWF: a walkover is recorded as a win in straight games (21-0 each)
      const need = yes(s.match?.tie) ? Math.max(2, Math.floor(rubbersOf(d, s.match).length / 2) + 1) : Math.ceil(bRules(s.match).games / 2);
      const pts = yes(s.match?.tie) ? 0 : need * bRules(s.match).points;
      const [w, l] = same(s.winnerId, a.id) ? [a, b] : [b, a];
      w.gw += need; l.gl += need; w.pf += pts; l.pa += pts; w.won++; l.lost++; w.points += 2;
      continue;
    }
    let ga = g.a.games, gb = g.b.games;
    let pa = g.games.reduce((n, x) => n + x.a, 0), pb = g.games.reduce((n, x) => n + x.b, 0);
    if ((g.how === 'retired' || g.how === 'disqualified') && !yes(s.match?.tie)) {
      // BWF: the games and points not played are awarded to the opponent
      const R0 = bRules(s.match), need = Math.ceil(R0.games / 2), wA = same(s.winnerId, a.id);
      const cur = g.games[g.games.length - 1];
      if (cur && cur.winner == null) {
        const wp = wA ? cur.a : cur.b, lp = wA ? cur.b : cur.a, top = Math.max(R0.points, lp + 2) - wp;
        if (wA) { pa += top; ga++; } else { pb += top; gb++; }
      }
      while ((wA ? ga : gb) < need) { if (wA) { ga++; pa += R0.points; } else { gb++; pb += R0.points; } }
    }
    a.gw += ga; a.gl += gb; b.gw += gb; b.gl += ga;
    a.pf += pa; a.pa += pb; b.pf += pb; b.pa += pa;
    const [w, l] = same(s.winnerId, a.id) ? [a, b] : [b, a];
    w.won++; l.lost++; w.points += 2;
  }
  const h2h = (x: BRow, y: BRow) => {
    let n = 0;
    for (const s of done) {
      const pair = [String(Number(s.first.id)), String(Number(s.second.id))];
      if (!pair.includes(String(Number(x.id))) || !pair.includes(String(Number(y.id))) || s.winnerId == null) continue;
      n += same(s.winnerId, x.id) ? -1 : 1;
    }
    return n;
  };
  const list = Object.values(rows).filter((r) => !onlyIds || onlyIds.has(String(Number(r.id)))).map((r) => ({ ...r, gd: r.gw - r.gl, pd: r.pf - r.pa, diff: r.gw - r.gl }));
  // BWF group ranking: matches won; two tied → head-to-head; three or more tied → games difference, then points difference
  const resolve = (rows: BRow[], keys: ((r: BRow) => number)[]): BRow[] => {
    if (rows.length <= 1) return rows;
    if (rows.length === 2) return [...rows].sort((x, y) => h2h(x, y) || (keys.length ? keys[0](y) - keys[0](x) : 0) || x.name.localeCompare(y.name));
    if (!keys.length) return [...rows].sort((x, y) => x.name.localeCompare(y.name));
    const [k, ...rest] = keys, out: BRow[] = [];
    const vals = [...new Set(rows.map(k))].sort((p, q) => q - p);
    for (const v of vals) out.push(...resolve(rows.filter((r) => k(r) === v), rest));
    return out;
  };
  const ranked: BRow[] = [];
  for (const p of [...new Set(list.map((r) => r.points))].sort((x, y) => y - x)) ranked.push(...resolve(list.filter((r) => r.points === p) as BRow[], [(r) => r.gw - r.gl, (r) => r.pf - r.pa]));
  return ranked as any;
}

// ---------- player statistics ----------

export type BStat = {
  matches: Set<string>; won: number; lost: number; gamesWon: number; gamesLost: number; pointsWon: number; pointsLost: number;
  servePts: number; serveRallies: number; winners: number; errors: number; singles: number; doubles: number; longest: number;
  /** walkovers are kept apart from matches played */ woWon: number; woLost: number;
  shots: Record<string, number>;
};
const newStat = (): BStat => ({ matches: new Set(), won: 0, lost: 0, gamesWon: 0, gamesLost: 0, pointsWon: 0, pointsLost: 0, servePts: 0, serveRallies: 0, winners: 0, errors: 0, singles: 0, doubles: 0, longest: 0, woWon: 0, woLost: 0, shots: {} });
export const winPct = (s: BStat) => (s.won + s.lost ? Math.round((s.won / (s.won + s.lost)) * 100) : 0);

export function bPlayerStats(d: BData, keep?: (m: any) => boolean) {
  const out: Record<string, BStat> = {};
  const st = (id: string) => (out[id] ??= newStat());
  for (const m of d.matches) {
    if (keep && !keep(m)) continue;
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    const g = badmintonState(evs, m, d);
    if (yes(m?.tie)) continue; // a tie's rubbers are counted one by one
    if (!g.started) {
      if (g.how === 'walkover' && g.winnerId != null) for (const side of [g.a, g.b]) for (const pid of g.lineups[String(side.id)] ?? []) { const s = st(pid); if (same(g.winnerId, side.id)) s.woWon++; else s.woLost++; }
      continue;
    }
    const mid = String(m.match_id);
    for (const side of [g.a, g.b]) {
      const opp = side === g.a ? g.b : g.a;
      for (const pid of g.lineups[String(side.id)] ?? []) {
        const s = st(pid); s.matches.add(mid);
        if (g.rules.doubles) s.doubles++; else s.singles++;
        if (g.finished && g.winnerId != null) { if (same(g.winnerId, side.id)) s.won++; else s.lost++; }
        s.gamesWon += side.games; s.gamesLost += opp.games;
        s.pointsWon += side.points; s.pointsLost += opp.points;
        s.longest = Math.max(s.longest, side.longest);
      }
    }
    for (const r of g.rallies) {
      // serve: rallies where this player's side served (singles: the server; doubles: both share it)
      for (const pid of g.lineups[String(r.server)] ?? []) { const s = st(pid); s.serveRallies++; if (same(r.winner, r.server)) s.servePts++; }
      if (r.player) { const s = st(r.player); if (r.error) s.errors++; else { s.winners++; s.shots[r.how] = (s.shots[r.how] ?? 0) + 1; } }
    }
  }
  return out;
}

/** Recent highlights for the alerts bell: results and big runs of points. */
export function bHighlights(d: BData) {
  const out: { id: string; ts: string; kind: string; title: string; body: string; matchId: any; finished: boolean }[] = [];
  for (const m of d.matches) {
    const s = bSummary(d, m);
    if (s.status === 'upcoming') continue;
    const ts = String(d.scores.filter((e) => same(e.match_id, m.match_id)).pop()?.timestamp ?? m.match_date ?? '');
    if (s.status === 'finished' && s.winnerId != null) out.push({ id: `res-${m.match_id}`, ts, kind: 'result', title: 'Result', body: `${s.first.name} v ${s.second.name}: ${bResultText(d, s)}`, matchId: m.match_id, finished: true });
    for (const side of [s.state.a, s.state.b]) if (side.longest >= 7) out.push({ id: `run-${m.match_id}-${side.id}`, ts, kind: 'raid', title: `${side.longest}-point run`, body: `${bTeamName(d, side.id)} won ${side.longest} points in a row (${s.first.name} v ${s.second.name})`, matchId: m.match_id, finished: s.status === 'finished' });
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 60);
}

/** Why a match can't start yet ('' = ready): each side needs its players (1 in singles, 2 in doubles). */
export function bStartProblem(match: any, d: { teams: any[]; players: any[] }) {
  const need = bRules(match).doubles ? 2 : 1;
  return [match?.team1_id, match?.team2_id].map((t) => {
    const n = lineup(match, t, d).length;
    return n < need ? `${bTeamName(d, t)}: ${need === 2 ? 'a doubles pair needs 2 players' : 'pick the player'} (${n} chosen).` : '';
  }).filter(Boolean).join('\n');
}

/** Age in whole years on a day (YYYY-MM-DD), or null without a date of birth. */
export function bAgeOn(dob: any, day: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob ?? '')), n = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m || !n) return null;
  let a = Number(n[1]) - Number(m[1]);
  if (Number(n[2]) < Number(m[2]) || (Number(n[2]) === Number(m[2]) && Number(n[3]) < Number(m[3]))) a--;
  return a;
}
/** Players who don't fit a tournament's age category or the event's gender (hard = not eligible, soft = details missing). */
export function bEligibility(t: any, event: string, players: any[]): { player: any; issue: string; hard: boolean }[] {
  const out: { player: any; issue: string; hard: boolean }[] = [];
  const day = String(t?.start_date ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const cat = String(t?.age_category ?? 'Open'), under = /^U-(\d+)$/.exec(cat), vet = cat === 'Veterans';
  for (const p of players) {
    if (under || vet) {
      const a = bAgeOn(p.dob, day);
      if (a == null) out.push({ player: p, issue: 'no date of birth', hard: false });
      else if (under && a >= Number(under[1])) out.push({ player: p, issue: `aged ${a}: ${cat} is under ${under[1]}`, hard: true });
      else if (vet && a < 35) out.push({ player: p, issue: `aged ${a}: veterans are 35+`, hard: true });
    }
    const g = p.gender || '';
    if ((event === 'MS' || event === 'MD') && g && g !== 'Male') out.push({ player: p, issue: `${g} player in a men's event`, hard: true });
    if ((event === 'WS' || event === 'WD') && g && g !== 'Female') out.push({ player: p, issue: `${g} player in a women's event`, hard: true });
  }
  if (event === 'XD' && players.length === 2 && players.every((p) => p.gender) && !(players.some((p) => p.gender === 'Male') && players.some((p) => p.gender === 'Female')))
    out.push({ player: players[0], issue: 'mixed doubles needs one man and one woman', hard: true });
  return out;
}

/** Events a tournament runs (several at once, e.g. MS, WS, MD). Older tournaments have one `event`. */
export const eventsOf = (t: any): string[] => {
  const list = ids(t?.events);
  return list.length ? list : [String(t?.event || 'OPEN')];
};

/** Players shown a black card in any match of a tournament (including team-tie rubbers): disqualified from the tournament. */
export function bannedIn(d: BData, tournamentId: any) {
  if (tournamentId == null || tournamentId === '') return new Set<string>();
  const ties = new Set(d.matches.filter((m) => same(m.tournament_id, tournamentId)).map((m) => String(m.match_id)));
  const mids = new Set(d.matches.filter((m) => same(m.tournament_id, tournamentId) || (m.parent_tie != null && ties.has(String(m.parent_tie)))).map((m) => String(m.match_id)));
  return new Set(d.scores.filter((e) => e.kind === 'card' && e.color === 'black' && mids.has(String(e.match_id))).map((e) => String(e.player)));
}
/** The tournament a match belongs to (a rubber belongs to its tie's tournament). */
export const tournamentOfMatch = (d: BData, m: any) => (m?.parent_tie != null ? d.matches.find((x) => same(x.match_id, m.parent_tie))?.tournament_id : m?.tournament_id);

