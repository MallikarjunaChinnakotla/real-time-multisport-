/**
 * Shared engine for the team sports (football, hockey, handball, basketball, volleyball, softball).
 * Each sport supplies a SportRules pack (sports.ts): its events → match state, its table points and player stats.
 * Everything else (tables, summaries, tournaments, leaderboards) is shared.
 */
import { api, same } from '../api';
import { formatOfTournament, groupsOf, qualifiersPerGroup, type GroupTable } from '../tournament';

export const num = (v: any) => Number(v) || 0;
export const ids = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'null');
export const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';

export type TData = { tournaments: any[]; teams: any[]; players: any[]; matches: any[]; scores: any[] };
export type Side = { id: any; score: number; [k: string]: any };
export type LogLine = { event: any; text: string; team?: any; period: number };
export type TState = {
  a: Side; b: Side; period: number; periodLabel: string; started: boolean; finished: boolean;
  winnerId: any | null; tied: boolean; how: string; log: LogLine[];
  /** score per period / set / inning: [{ label, a, b }] */
  line: { label: string; a: number | string; b: number | string }[];
  /** this match's stat lines per player id */
  stats: Record<string, Record<string, number>>;
  /** sport extras (shootout, sets, outs, server…) */
  x: Record<string, any>;
  /** short score text for lists, e.g. "2-1 (4-3 pens)" or "25-20, 23-25, 15-12" */
  detail: string;
};
export type RuleField = { key: string; label: string; def: string; options?: [string, string][]; numeric?: boolean; hint?: string };
export type StatCol = { key: string; label: string; best?: boolean };

export type SportRules = {
  id: string; name: string; unit: string; // 'goals' | 'points' | 'runs' | 'sets'
  positions: string[]; onField: number; squadMin: number; squadMax: number;
  rules: RuleField[];
  rulesSummary: (m: any) => string;
  state: (events: any[], match: any, d: { players: any[]; teams: any[] }) => TState;
  /** table points for one side of a finished match */
  tablePoints: (s: TSummary, side: 'a' | 'b') => number;
  tableNote: string; draws: boolean;
  /** for / against shown in the table (goals, points, runs, or sets) */
  forAgainst: (s: TSummary, side: 'a' | 'b') => [number, number];
  stats: StatCol[]; // player stat columns (leaderboard / profile)
  // ---- optional hooks a sport's own file can supply (src/<sport>.ts) ----
  /** running clock: seconds at the start / regulation end of a period */
  clockStart?: (m: any, p: number) => number; periodEnd?: (m: any, p: number) => number;
  /** players who can't play this match (suspensions carried from earlier matches): player id → reason */
  banned?: (d: TData, match: any) => Record<string, string>;
  /** the sport's own ordering of teams level on points (replaces the default tie-breaks) */
  rankTable?: (rows: TRow[], done: TSummary[], d: TData, tournamentId: any) => TRow[];
  /** extra words after the result, e.g. " (aggregate 3-2)"; return '' to use the default */
  resultNote?: (s: TSummary) => string;
  /** extra tournament options shown at creation and in settings */
  tournamentFields?: (RuleField & { show?: (format: string) => boolean })[];
  /** creates one knockout match (or several, e.g. two legs) from a planned match */
  createKnockout?: (m: any, t: any, add: (row: any) => Promise<any>) => Promise<any>;
  /** the toss choices offered before the match (default: kick-off / ends) */
  tossChoices?: [string, string][];
  /** extra tables on the match summary / report */
  summaryTables?: (s: TSummary) => { title: string; head: string[]; rows: (string | number)[][] }[];
};

const uidRule = (m: any) => m;
export { uidRule as _keep };

// ---------- helpers used by several sports ----------

/** Players starting for a side: the match line-up (team1_lineup), else the first N of the squad. */
export function lineupOf(match: any, teamId: any, players: any[], n: number) {
  const key = same(teamId, match?.team1_id) ? 'team1_lineup' : 'team2_lineup';
  const picked = ids(match?.[key]);
  if (picked.length) return picked;
  return players.filter((p) => same(p.team_id, teamId)).map((p) => String(p.player_id)).slice(0, n);
}

/**
 * Penalty / 7-metre / shoot-out series: best of `rounds` each, then sudden death.
 * Decided early once one side can't catch up.
 */
export function shootout(kicks: { team: any; scored: boolean }[], t1: any, t2: any, rounds = 5) {
  let a = 0, b = 0, ta = 0, tb = 0;
  let decided = false, winner: any = null;
  for (const k of kicks) {
    if (decided) break;
    if (same(k.team, t1)) { ta++; if (k.scored) a++; } else { tb++; if (k.scored) b++; }
    if (ta <= rounds && tb <= rounds) {
      const leftA = rounds - ta, leftB = rounds - tb;
      if (a > b + leftB) { decided = true; winner = t1; } else if (b > a + leftA) { decided = true; winner = t2; }
      else if (ta === rounds && tb === rounds && a !== b) { decided = true; winner = a > b ? t1 : t2; }
    } else if (ta === tb && a !== b) { decided = true; winner = a > b ? t1 : t2; } // sudden death: equal kicks taken
  }
  return { a, b, ta, tb, decided, winner, sudden: ta > rounds || tb > rounds };
}

export const sideOf = (match: any, team: any): 'a' | 'b' => (same(team, match?.team1_id) ? 'a' : 'b');
export const other = (match: any, team: any) => (same(team, match?.team1_id) ? match?.team2_id : match?.team1_id);
export const addStat = (stats: TState['stats'], pid: any, key: string, n = 1) => {
  if (pid == null || pid === '') return;
  const r = (stats[String(pid)] ??= {});
  r[key] = (r[key] ?? 0) + n;
};

// ---------- summaries ----------

export type TSummary = {
  match: any; status: 'upcoming' | 'live' | 'finished'; winnerId: any | null; tied: boolean; noResult: boolean;
  first: { id: any; name: string; score: number }; second: { id: any; name: string; score: number }; state: TState;
};
export const teamName = (d: { teams: any[] }, id: any) => d.teams.find((t) => same(t.team_id, id))?.team_name ?? `Team ${id}`;
export const playerName = (d: { players: any[] }, id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id ?? '');

export function summarize(R: SportRules, d: TData, m: any): TSummary {
  const g = R.state(d.scores.filter((e) => same(e.match_id, m.match_id)), m, d);
  const status = g.finished ? 'finished' : g.started ? 'live' : 'upcoming';
  return {
    match: m, status, winnerId: g.winnerId, tied: g.finished && g.tied, noResult: g.finished && g.how === 'abandoned', state: g,
    first: { id: m.team1_id, name: teamName(d, m.team1_id), score: g.a.score }, second: { id: m.team2_id, name: teamName(d, m.team2_id), score: g.b.score },
  };
}
export function resultText(R: SportRules, d: TData, s: TSummary) {
  if (s.status === 'upcoming') return 'Not started';
  if (s.status === 'live') return 'In progress';
  if (s.noResult) return 'No result (abandoned)';
  if (s.winnerId == null) return 'Match drawn';
  const w = same(s.winnerId, s.first.id) ? s.first : s.second, l = w === s.first ? s.second : s.first;
  const extra = s.state.how === 'shootout' ? ` (${s.state.x.so?.a}-${s.state.x.so?.b} ${s.state.x.soName ?? 'shootout'})` : s.state.how === 'walkover' ? ' (walkover)' : s.state.how === 'mercy' ? ' (run-ahead rule)' : s.state.how === 'overtime' ? ' (overtime)' : s.state.how === 'extra time' ? ' (after extra time)' : R.resultNote?.(s) ?? '';
  return R.unit === 'sets' ? `${w.name} won ${w.score}-${l.score}${extra}` : `${w.name} won ${w.score}-${l.score}${extra}`;
}

// ---------- points table ----------

export type TRow = { id: any; name: string; played: number; won: number; drawn: number; lost: number; f: number; a: number; diff: number; points: number; tied: number; nr: number };
export function pointsTable(R: SportRules, d: TData, sums: TSummary[], tournamentId: any): TRow[] {
  const rows: Record<string, TRow> = {};
  const row = (id: any) => (rows[String(Number(id))] ??= { id, name: teamName(d, id), played: 0, won: 0, drawn: 0, lost: 0, f: 0, a: 0, diff: 0, points: 0, tied: 0, nr: 0 });
  d.teams.filter((t) => same(t.tournament_id, tournamentId) && (!t.status || t.status === 'approved')).forEach((t) => row(t.team_id));
  const done = sums.filter((s) => s.status === 'finished' && same(s.match.tournament_id, tournamentId) && !String(s.match.stage ?? '').startsWith('KO'));
  for (const s of done) {
    const A = row(s.first.id), B = row(s.second.id);
    A.played++; B.played++;
    if (s.noResult) { A.nr++; B.nr++; continue; }
    const [af, aa] = R.forAgainst(s, 'a'), [bf, ba] = R.forAgainst(s, 'b');
    A.f += af; A.a += aa; B.f += bf; B.a += ba;
    if (s.winnerId == null) { A.drawn++; B.drawn++; A.tied++; B.tied++; }
    else if (same(s.winnerId, A.id)) { A.won++; B.lost++; } else { B.won++; A.lost++; }
    A.points += R.tablePoints(s, 'a'); B.points += R.tablePoints(s, 'b');
  }
  const h2h = (x: TRow, y: TRow) => {
    let px = 0, py = 0;
    for (const s of done) {
      const ab = [String(Number(s.first.id)), String(Number(s.second.id))];
      if (!ab.includes(String(Number(x.id))) || !ab.includes(String(Number(y.id)))) continue;
      const xs = same(s.first.id, x.id) ? 'a' : 'b';
      px += R.tablePoints(s, xs); py += R.tablePoints(s, xs === 'a' ? 'b' : 'a');
    }
    return py - px;
  };
  const list = Object.values(rows).map((r) => ({ ...r, diff: r.f - r.a }));
  if (R.rankTable) return R.rankTable(list, done, d, tournamentId);
  const tiedOn = (p: number) => list.filter((r) => r.points === p).length;
  // points → (two tied: head-to-head) → difference → scored → name
  return list.sort((x, y) => y.points - x.points || (tiedOn(x.points) === 2 ? h2h(x, y) : 0) || y.diff - x.diff || y.f - x.f || x.name.localeCompare(y.name));
}

export function standings(R: SportRules, d: TData, t: any, sums: TSummary[]): GroupTable[] {
  const league = sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && !String(s.match.stage ?? '').startsWith('KO'));
  const all = pointsTable(R, d, league, t.tournament_id);
  const fmt = formatOfTournament(t);
  return groupsOf(d as any, t).filter((g) => g.name).map((g) => {
    const inG = new Set(g.teams.map((x: any) => String(Number(x.team_id))));
    const mine = league.filter((s) => inG.has(String(Number(s.match.team1_id))) && inG.has(String(Number(s.match.team2_id))));
    return {
      name: g.name, label: g.label, rows: all.filter((r) => inG.has(String(Number(r.id)))) as any,
      qualify: fmt === 'league_knockout' ? Math.min(qualifiersPerGroup(t), g.teams.length) : fmt === 'league' ? 1 : 0,
      complete: mine.length > 0 && mine.every((s) => s.status === 'finished'),
    };
  });
}

// ---------- player statistics across matches ----------

export function playerTotals(R: SportRules, d: TData, keep?: (m: any) => boolean) {
  const out: Record<string, Record<string, number> & { matches: number }> = {};
  for (const m of d.matches) {
    if (keep && !keep(m)) continue;
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    if (!evs.length) continue;
    const g = R.state(evs, m, d);
    const playedIds = new Set<string>([...lineupOf(m, m.team1_id, d.players, R.onField), ...lineupOf(m, m.team2_id, d.players, R.onField), ...Object.keys(g.stats)]);
    for (const pid of playedIds) {
      const r = (out[pid] ??= { matches: 0 } as any);
      r.matches++;
      for (const [k, v] of Object.entries(g.stats[pid] ?? {})) r[k] = (r[k] ?? 0) + v;
    }
  }
  return out;
}

// ---------- data ----------

export async function loadTeamSport(sport: string): Promise<TData> {
  const [tournaments, teams, players, matches, scores] = await Promise.all([
    api.list(sport, 'tournaments'), api.list(sport, 'teams'), api.list(sport, 'players'), api.list(sport, 'matches'), api.list(sport, 'scores'),
  ]);
  const inM = new Set(matches.map((m) => String(Number(m.match_id))));
  return { tournaments, teams, players, matches, scores: scores.filter((s) => inM.has(String(Number(s.match_id)))) };
}
export const byRecent = (a: TSummary, b: TSummary) => String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')) || Number(b.match.match_id) - Number(a.match.match_id);
export const rulesOfPack = (R: SportRules, t: any) => Object.fromEntries(R.rules.map((f) => f.key).filter((k) => t?.[k] != null && t[k] !== '').map((k) => [k, t[k]]));

/**
 * Head-to-head mini-table among teams level on points: table points, then score difference, then scored, in the games
 * between them only. Returns a sort comparator (0 when the head-to-head doesn't separate them).
 */
export function headToHead(list: TRow[], done: TSummary[], points: (s: TSummary, side: 'a' | 'b') => number) {
  const mini: Record<string, [number, number, number]> = {};
  for (const p of new Set(list.map((r) => r.points))) {
    const group = list.filter((r) => r.points === p);
    if (group.length < 2) continue;
    const inG = new Set(group.map((r) => String(Number(r.id))));
    for (const r of group) mini[String(Number(r.id))] = [0, 0, 0];
    for (const s of done) {
      if (s.noResult || !inG.has(String(Number(s.first.id))) || !inG.has(String(Number(s.second.id)))) continue;
      for (const side of ['a', 'b'] as const) {
        const id = String(Number(side === 'a' ? s.first.id : s.second.id)), f = side === 'a' ? s.first.score : s.second.score, ag = side === 'a' ? s.second.score : s.first.score;
        mini[id][0] += points(s, side); mini[id][1] += f - ag; mini[id][2] += f;
      }
    }
  }
  return (x: TRow, y: TRow) => { const mx = mini[String(Number(x.id))], my = mini[String(Number(y.id))]; return !mx || !my ? 0 : my[0] - mx[0] || my[1] - mx[1] || my[2] - mx[2]; };
}

const playOrder = (m: any) => `${String(m.match_date ?? '')}|${String(Number(m.match_id)).padStart(9, '0')}`;
/** The matches `team` played in this match's tournament before it, oldest first (for bans carried between matches). */
export function earlierMatches(d: { matches: any[] }, match: any, team: any): any[] {
  if (match?.tournament_id == null || match.tournament_id === '') return [];
  return d.matches.filter((m: any) => same(m.tournament_id, match.tournament_id) && !same(m.match_id, match.match_id) && (same(m.team1_id, team) || same(m.team2_id, team)) && playOrder(m) < playOrder(match))
    .sort((x: any, y: any) => playOrder(x).localeCompare(playOrder(y)));
}

/**
 * Players banned from `match` for something they did in their team's previous match of the tournament
 * (`hit` picks the events, e.g. a blue card). `optOut`: the tournament field that switches the ban off when set to 'no'.
 */
export function lastMatchBans(d: { tournaments?: any[]; matches: any[]; scores: any[] }, match: any, hit: (e: any) => boolean, reason: string, optOut?: string): Record<string, string> {
  if (match?.tournament_id == null || match.tournament_id === '') return {};
  const t = (d.tournaments ?? []).find((x: any) => same(x.tournament_id, match.tournament_id));
  if (optOut && t?.[optOut] === 'no') return {};
  const out: Record<string, string> = {};
  for (const team of [match.team1_id, match.team2_id]) {
    const prev = earlierMatches(d, match, team).pop();
    if (!prev) continue;
    for (const e of d.scores.filter((x: any) => same(x.match_id, prev.match_id) && same(x.team, team) && x.player && hit(x))) out[String(e.player)] = reason;
  }
  return out;
}

/** The match's own id for a team value (old rows may hold '1' or 1), or null when it's neither side. */
export const ownTeam = (match: any, v: any) => (same(v, match?.team1_id) ? match?.team1_id : same(v, match?.team2_id) ? match?.team2_id : null);

/** Why a match can't start: each team needs its minimum squad. */
export function startProblem(R: SportRules, m: any, d: TData) {
  return [m?.team1_id, m?.team2_id].map((t) => {
    const n = d.players.filter((p) => same(p.team_id, t)).length;
    return n < R.squadMin ? `${teamName(d, t)} has ${n} player${n === 1 ? '' : 's'}: a team needs at least ${R.squadMin}.` : '';
  }).filter(Boolean).join('\n');
}

/** Results and highlights for the alerts bell. */
export function highlights(R: SportRules, d: TData) {
  const out: { id: string; ts: string; kind: string; title: string; body: string; matchId: any; finished: boolean }[] = [];
  for (const m of d.matches) {
    const s = summarize(R, d, m);
    if (s.status !== 'finished' || s.noResult) continue;
    const ts = String(d.scores.filter((e) => same(e.match_id, m.match_id)).pop()?.timestamp ?? m.match_date ?? '');
    out.push({ id: `res-${m.match_id}`, ts, kind: 'result', title: 'Result', body: `${s.first.name} ${s.first.score}-${s.second.score} ${s.second.name}: ${resultText(R, d, s)}`, matchId: m.match_id, finished: true });
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 60);
}
