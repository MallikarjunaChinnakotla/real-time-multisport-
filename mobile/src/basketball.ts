  /**
 * Basketball rules (FIBA, NBA option) — everything basketball-specific lives in this file.
 * 4 quarters (FIBA 10 / NBA 12 min), 5-minute overtimes until there is a winner. 1/2/3 points.
 * Player fouls: FIBA 5 (all types count), NBA 6 (technicals don't count). Disqualification: FIBA 2 technicals, 2 unsportsmanlike,
 * 1 + 1, or a disqualifying foul; NBA 2 technicals, 2 flagrant-1 or a flagrant-2. Coach: FIBA 2 coach technicals or 3 coach + bench.
 * Team fouls: penalty (2 free throws) once a team has 4 in a quarter (FIBA overtime counts as Q4; NBA overtime 3, and the 2nd foul in
 * the last 2 minutes). Timeouts: FIBA 2 first half / 3 second half (max 2 in the last 2 min of Q4) / 1 per overtime;
 * NBA 7 per game (max 4 in Q4, max 2 in its last 3 min) / 2 per overtime. Possession arrow (FIBA). One coach's challenge
 * (NBA: a second after a successful one). A team with fewer than 2 players able to play loses by default (2-0 unless behind).
 * Walkover 20-0. Table: win 2 · loss 1 (forfeit 0); FIBA tie-breaks with a mini-table among the tied teams.
 */
import { same } from './api';
import { addStat, lineupOf, num, other, sideOf, yes, type LogLine, type SportRules, type TRow, type TState, type TSummary, earlierMatches, headToHead, ownTeam } from './team/core';
import { base, pname } from './team/goals';

const FORFEIT = 20;
export const FOUL_TYPES: [string, string][] = [['personal', 'Personal'], ['shooting', 'Shooting foul (free throws)'], ['technical', 'Technical'], ['unsportsmanlike', 'Unsportsmanlike'], ['disqualifying', 'Disqualifying'], ['coach', 'Coach technical'], ['bench', 'Bench technical']];
export const NBA_FOUL_TYPES: [string, string][] = [['personal', 'Personal'], ['shooting', 'Shooting foul (free throws)'], ['technical', 'Technical'], ['flagrant1', 'Flagrant 1'], ['flagrant2', 'Flagrant 2 (ejection)'], ['coach', 'Coach technical']];
export const BB_STATS: [string, string][] = [['reb', 'Rebound'], ['oreb', 'Offensive rebound'], ['ast', 'Assist'], ['stl', 'Steal'], ['blk', 'Block'], ['tov', 'Turnover']];
const STAT_NAMES: Record<string, string> = { reb: 'Rebound', oreb: 'Offensive rebound', ast: 'Assist', stl: 'Steal', blk: 'Block', tov: 'Turnover' };

const qLen = (m: any) => (num(m?.period_minutes) || (m?.ruleset === 'nba' ? 12 : 10)) * 60;
const otLen = (m: any) => (num(m?.ot_minutes) || 5) * 60;
const pLen = (m: any, p: number) => (p > 4 ? otLen(m) : qLen(m));
/** game time elapsed at a clock reading (the clock counts down in each period) */
export const bbElapsed = (m: any, p: number, clock: any) => {
  if (clock === '' || clock == null || isNaN(Number(clock))) return null;
  let s = 0; for (let q = 1; q < p; q++) s += pLen(m, q);
  return s + (pLen(m, p) - Number(clock));
};
const clk = (v: any) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));

function bbState(events: any[], match: any, d: any): TState {
  const nba = match?.ruleset === 'nba', foulLimit = nba ? 6 : 5;
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const mk = (id: any) => ({ id, score: 0, timeouts: 0, challenges: 0, challengeWins: 0 }) as any;
  const a = mk(t1), b = mk(t2);
  const S = (t: any) => (sideOf(match, t) === 'a' ? a : b);
  const stats: TState['stats'] = {}, log: LogLine[] = [], line: Record<number, { a: number; b: number }> = {};
  const pf: Record<string, number> = {}, tech: Record<string, number> = {}, unsp: Record<string, number> = {}, flag1: Record<string, number> = {};
  const teamFouls: Record<string, number> = {}, last2: Record<string, number> = {}, tos: Record<string, number> = {};
  const coachT: Record<string, number> = {}, benchT: Record<string, number> = {};
  const fouledOut: string[] = [], why: Record<string, string> = {}, coachOut: Record<string, boolean> = {};
  const totals: Record<string, Record<string, number>> = { [String(t1)]: {}, [String(t2)]: {} };
  const field: Record<string, string[]> = { [String(t1)]: lineupOf(match, t1, d.players ?? [], 5), [String(t2)]: lineupOf(match, t2, d.players ?? [], 5) };
  const tracked = field[String(t1)].length > 0 && field[String(t2)].length > 0;
  const since: Record<string, number> = {}, secs: Record<string, number> = {};
  let period = 1, nowEl = 0, ftPending: { team: any; n: number; shooter: string } | null = null, defaulted: any = null;
  // possession arrow (FIBA): to the team that lost the opening jump ball; flips on every held ball and period start
  const jw = match?.toss_winner != null && match.toss_winner !== '' ? match.toss_winner : null;
  let arrow: any = jw != null ? other(match, jw) : null, periodBall: any = jw;
  if (tracked) for (const p of [...field[String(t1)], ...field[String(t2)]]) since[p] = 0;
  const ts = (t: any, k: string, n = 1) => { const r = (totals[String(t)] ??= {}); r[k] = (r[k] ?? 0) + n; };
  const ignore = (e: any, w: string) => log.push({ event: e, text: `Not counted: ${w}`, team: e.team, period });
  const onCourt = (t: any) => (tracked ? field[String(t)].filter((p) => !fouledOut.includes(p)) : []);
  const leave = (pid: string) => { if (since[pid] != null) { secs[pid] = (secs[pid] ?? 0) + Math.max(0, nowEl - since[pid]); delete since[pid]; } };
  const squadOf = (t: any) => (d.players ?? []).filter((p: any) => same(p.team_id, t)).map((p: any) => String(p.player_id));
  const disqualify = (team: any, pid: string, reason: string) => {
    if (fouledOut.includes(pid)) return '';
    fouledOut.push(pid); why[pid] = reason;
    // fewer than 2 players able to play → the game is lost by default
    if (tracked && defaulted == null) {
      const bench = squadOf(team).filter((p: string) => !field[String(team)].includes(p) && !fouledOut.includes(p));
      if (onCourt(team).length + bench.length < 2) defaulted = team;
    }
    return ` · ${reason.toUpperCase()}`;
  };

  for (let e of events) {

    // an event for a team that isn't in this match (old / damaged data) is ignored, never a crash

    if (e == null || typeof e !== 'object') continue;

    if (e.kind && !['period', 'held'].includes(String(e.kind)) && e.team !== undefined) {

      const tm = ownTeam(match, e.team);

      if (tm == null) continue;

      e = { ...e, team: tm };

    }
    if (defaulted != null) break;
    const k = String(e.kind ?? '');
    const el = bbElapsed(match, num(e.period) || period, e.clock);
    if (el != null && k !== 'period') nowEl = Math.max(nowEl, el);
    if (!k) { const s = S(e.team_id); if (s) { s.score += num(e.points); (line[period] ??= { a: 0, b: 0 })[sideOf(match, s.id)] += num(e.points); } log.push({ event: e, text: `${e.event_type ?? 'Points'} +${num(e.points)}`, team: e.team_id, period }); continue; }
    if (k === 'period') {
      for (let q = period; q < (num(e.period) || period + 1); q++) nowEl = Math.max(nowEl, bbElapsed(match, q, 0) ?? nowEl);
      period = num(e.period) || period + 1;
      // who starts the period: FIBA possession arrow (also overtime); NBA: Q2 & Q3 to the team that lost the tip, Q4 to the winner, overtime jump ball
      if (!nba && arrow != null) { periodBall = arrow; arrow = other(match, arrow); }
      else if (nba && jw != null) periodBall = period === 2 || period === 3 ? other(match, jw) : period === 4 ? jw : null;
      ftPending = null;
      log.push({ event: e, text: `${period > 4 ? `OT${period - 4}` : `Q${period}`} starts${periodBall != null ? ` · possession ${d.teams?.find((t: any) => same(t.team_id, periodBall))?.team_name ?? ''}` : ''}`, period });
      continue;
    }
    if (k === 'held') {
      if (nba) { log.push({ event: e, text: 'Held ball: jump ball', team: e.team, period }); continue; }
      const to = arrow; arrow = arrow != null ? other(match, arrow) : null;
      log.push({ event: e, text: 'Held ball: alternating possession', team: to, period }); continue;
    }
    if (k === 'score') {
      const p = num(e.points), T = e.team; S(T).score += p; (line[period] ??= { a: 0, b: 0 })[sideOf(match, T)] += p;
      addStat(stats, e.player, 'pts', p);
      if (p === 1) { addStat(stats, e.player, 'ftm'); addStat(stats, e.player, 'fta'); ts(T, 'ftm'); ts(T, 'fta'); }
      else { addStat(stats, e.player, 'fgm'); addStat(stats, e.player, 'fga'); ts(T, 'fgm'); ts(T, 'fga'); }
      if (p === 3) { addStat(stats, e.player, 'threes'); addStat(stats, e.player, 'tpa'); ts(T, 'tpm'); ts(T, 'tpa'); }
      if (e.assist) { addStat(stats, e.assist, 'ast'); ts(T, 'ast'); }
      for (const q of onCourt(T)) addStat(stats, q, 'pm', p);
      for (const q of onCourt(other(match, T))) addStat(stats, q, 'pm', -p);
      if (p === 1 && ftPending && same(ftPending.team, T)) { ftPending.n--; if (ftPending.n <= 0) ftPending = null; }
      log.push({ event: e, text: `${p === 1 ? 'Free throw' : p === 3 ? '3-pointer' : '2 points'} · ${pname(d, e.player) || 'player'}${e.assist ? ` (assist ${pname(d, e.assist)})` : ''}`, team: T, period });
      continue;
    }
    if (k === 'miss') {
      const p = num(e.points), T = e.team;
      if (p === 1) { addStat(stats, e.player, 'fta'); ts(T, 'fta'); if (ftPending && same(ftPending.team, T)) { ftPending.n--; if (ftPending.n <= 0) ftPending = null; } }
      else { addStat(stats, e.player, 'fga'); ts(T, 'fga'); if (p === 3) { addStat(stats, e.player, 'tpa'); ts(T, 'tpa'); } }
      log.push({ event: e, text: `Missed ${p === 1 ? 'free throw' : p === 3 ? '3' : '2'} · ${pname(d, e.player)}`, team: T, period });
      continue;
    }
    if (k === 'foul') {
      const pid = String(e.player ?? ''), type = String(e.type ?? 'personal'), T = e.team;
      if (type === 'coach' || type === 'bench') {
        if (type === 'coach') coachT[String(T)] = (coachT[String(T)] ?? 0) + 1; else benchT[String(T)] = (benchT[String(T)] ?? 0) + 1;
        const out = !coachOut[String(T)] && ((coachT[String(T)] ?? 0) >= 2 || (!nba && (coachT[String(T)] ?? 0) + (benchT[String(T)] ?? 0) >= 3));
        if (out) coachOut[String(T)] = true;
        if (num(e.shots)) ftPending = { team: other(match, T), n: num(e.shots), shooter: '' };
        log.push({ event: e, text: `${type === 'coach' ? 'Coach' : 'Bench'} technical${out ? ' · HEAD COACH DISQUALIFIED' : ''}`, team: T, period });
        continue;
      }
      if (pid && fouledOut.includes(pid)) { ignore(e, `${pname(d, pid)} is no longer in the game`); continue; }
      const countsPF = !(nba && type === 'technical');
      const countsTeam = !(nba && type === 'technical');
      if (countsPF) { pf[pid] = (pf[pid] ?? 0) + 1; addStat(stats, pid, 'fouls'); }
      ts(T, 'fouls');
      if (countsTeam) {
        const key = `${T}-${nba ? period : Math.min(period, 4)}`; teamFouls[key] = (teamFouls[key] ?? 0) + 1;
        const c = clk(e.clock);
        if (nba && c != null && c <= 120) last2[`${T}-${period}`] = (last2[`${T}-${period}`] ?? 0) + 1;
      }
      if (type === 'technical') tech[pid] = (tech[pid] ?? 0) + 1;
      if (type === 'unsportsmanlike') unsp[pid] = (unsp[pid] ?? 0) + 1;
      if (type === 'flagrant1') flag1[pid] = (flag1[pid] ?? 0) + 1;
      let out = '';
      if (pid) {
        if (type === 'disqualifying' || type === 'flagrant2') out = disqualify(T, pid, 'disqualified');
        else if (nba ? (tech[pid] ?? 0) >= 2 || (flag1[pid] ?? 0) >= 2 : (tech[pid] ?? 0) >= 2 || (unsp[pid] ?? 0) >= 2 || ((tech[pid] ?? 0) >= 1 && (unsp[pid] ?? 0) >= 1)) out = disqualify(T, pid, nba ? 'ejected' : 'disqualified');
        else if ((pf[pid] ?? 0) >= foulLimit) out = disqualify(T, pid, 'fouled out');
      }
      if (out && tracked) leave(pid);
      if (num(e.shots)) ftPending = { team: other(match, T), n: num(e.shots), shooter: String(e.shooter ?? '') };
      const name = FOUL_TYPES.find(([x]) => x === type)?.[1] ?? NBA_FOUL_TYPES.find(([x]) => x === type)?.[1] ?? type;
      log.push({ event: e, text: `${type === 'personal' ? 'Foul' : name} · ${pname(d, pid)} (${pf[pid] ?? 0})${num(e.shots) ? ` · ${num(e.shots)} free throw${num(e.shots) === 1 ? '' : 's'}` : ''}${out}`, team: T, period });
      continue;
    }
    if (k === 'stat') {
      const st = String(e.stat);
      addStat(stats, e.player, st === 'oreb' ? 'reb' : st); if (st === 'oreb') addStat(stats, e.player, 'oreb');
      ts(e.team, st === 'oreb' ? 'reb' : st); if (st === 'oreb') ts(e.team, 'oreb');
      log.push({ event: e, text: `${STAT_NAMES[st] ?? st}${e.note ? ` (${e.note})` : ''}${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: e.team, period });
      continue;
    }
    if (k === 'timeout') {
      const T = String(e.team), w = nba ? (period > 4 ? `ot${period}` : 'game') : period <= 2 ? 'h1' : period <= 4 ? 'h2' : `ot${period}`;
      const lim = nba ? (period > 4 ? 2 : 7) : period <= 2 ? 2 : period <= 4 ? 3 : 1;
      const used = tos[`${T}-${w}`] ?? 0, c = clk(e.clock);
      if (used >= lim) { ignore(e, 'no timeouts left'); continue; }
      if (nba && period === 4 && (tos[`${T}-q4`] ?? 0) >= 4) { ignore(e, 'at most 4 timeouts in the 4th quarter'); continue; }
      const lateKey = `${T}-late`, late = c != null && period === 4 && c <= (nba ? 180 : 120);
      if (late && (tos[lateKey] ?? 0) >= 2) { ignore(e, `at most 2 timeouts in the last ${nba ? 3 : 2} minutes of the 4th quarter`); continue; }
      tos[`${T}-${w}`] = used + 1; if (period === 4) tos[`${T}-q4`] = (tos[`${T}-q4`] ?? 0) + 1; if (late) tos[lateKey] = (tos[lateKey] ?? 0) + 1;
      S(e.team).timeouts++; ts(T, 'timeouts');
      log.push({ event: e, text: 'Timeout', team: e.team, period }); continue;
    }
    if (k === 'challenge') {
      const s = S(e.team), allowed = 1 + (nba && s.challengeWins > 0 ? 1 : 0);
      if (s.challenges >= allowed) { ignore(e, 'no coach\'s challenge left'); continue; }
      s.challenges++; if (yes(e.success)) s.challengeWins++;
      log.push({ event: e, text: `Coach's challenge ${yes(e.success) ? 'successful' : 'unsuccessful'}${e.note ? ` (${e.note})` : ''}`, team: e.team, period }); continue;
    }
    if (k === 'sub') {
      const T = String(e.team), outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (fouledOut.includes(inId)) { ignore(e, `${pname(d, inId)} has ${why[inId] ?? 'fouled out'} and can't return`); continue; }
      if (tracked) {
        if (!field[T].includes(outId)) { ignore(e, `${pname(d, outId) || 'that player'} is not on the court`); continue; }
        if (field[T].includes(inId)) { ignore(e, `${pname(d, inId)} is already on the court`); continue; }
        field[T] = field[T].map((x) => (x === outId ? inId : x));
        leave(outId); since[inId] = nowEl;
      }
      log.push({ event: e, text: `${fouledOut.includes(outId) ? 'Replacement' : 'Substitution'} · ${pname(d, inId)} for ${pname(d, outId)}`, team: e.team, period }); continue;
    }
  }

  const B = base(match);
  let winnerId: any = null, how = '';
  if (B.walkover) { winnerId = match.walkover_winner; how = 'walkover'; if (a.score === 0 && b.score === 0) S(winnerId).score = FORFEIT; }
  else if (defaulted != null) {
    winnerId = other(match, defaulted); how = 'default';
    const w = S(winnerId), l = S(defaulted);
    if (w.score <= l.score) { w.score = 2; l.score = 0; }
  } else if (B.abandoned) how = 'abandoned';
  else if (B.finished && a.score !== b.score) { winnerId = a.score > b.score ? t1 : t2; how = period > 4 ? 'overtime' : ''; }
  const finished = B.finished || defaulted != null;
  // minutes played and per-match extras
  const endEl = finished ? Math.max(nowEl, bbElapsed(match, period, 0) ?? nowEl) : nowEl;
  for (const p of Object.keys(since)) secs[p] = (secs[p] ?? 0) + Math.max(0, endEl - since[p]);
  for (const [p, s] of Object.entries(secs)) if (s > 0) addStat(stats, p, 'min', Math.round(s / 6) / 10);
  for (const [p, r] of Object.entries(stats)) {
    const eff = (r.pts ?? 0) + (r.reb ?? 0) + (r.ast ?? 0) + (r.stl ?? 0) + (r.blk ?? 0) - ((r.fga ?? 0) - (r.fgm ?? 0)) - ((r.fta ?? 0) - (r.ftm ?? 0)) - (r.tov ?? 0);
    if (eff) r.eff = eff;
    if (finished && ['pts', 'reb', 'ast', 'stl', 'blk'].filter((k2) => (r[k2] ?? 0) >= 10).length >= 2) addStat(stats, p, 'dd');
  }
  const tf = (t: any) => teamFouls[`${t}-${nba ? period : Math.min(period, 4)}`] ?? 0;
  const pen = (fouler: any) => tf(fouler) >= (nba && period > 4 ? 3 : 4) || (nba && (last2[`${fouler}-${period}`] ?? 0) >= 1);
  const toLeft = (t: any) => {
    const w = nba ? (period > 4 ? `ot${period}` : 'game') : period <= 2 ? 'h1' : period <= 4 ? 'h2' : `ot${period}`;
    let left = (nba ? (period > 4 ? 2 : 7) : period <= 2 ? 2 : period <= 4 ? 3 : 1) - (tos[`${t}-${w}`] ?? 0);
    if (nba && period === 4) left = Math.min(left, 4 - (tos[`${t}-q4`] ?? 0));
    return Math.max(0, left);
  };
  return {
    a, b, period, periodLabel: period > 4 ? `OT${period - 4}` : `Q${period}`, started: events.length > 0 || (match?.toss_winner != null && match.toss_winner !== ''), finished,
    winnerId, tied: finished && winnerId == null && !B.abandoned, how, log, stats,
    line: Object.keys(line).map(Number).sort((x, y) => x - y).map((p) => ({ label: p > 4 ? `OT${p - 4}` : `Q${p}`, a: line[p].a, b: line[p].b })),
    x: {
      pf, fouledOut, why, foulLimit, nba, totals, coachOut, arrow, periodBall, ftPending, defaulted,
      onField: tracked ? Object.fromEntries(Object.entries(field).map(([t, l]) => [t, l.filter((p) => !fouledOut.includes(p))])) : null,
      mustReplace: tracked ? Object.fromEntries(Object.entries(field).map(([t, l]) => [t, l.filter((p) => fouledOut.includes(p))])) : {},
      teamFouls: { [String(t1)]: tf(t1), [String(t2)]: tf(t2) },
      // bonus[t]: t shoots free throws because the opponent is in the penalty
      bonus: { [String(t1)]: pen(t2), [String(t2)]: pen(t1) },
      timeoutsLeft: { [String(t1)]: toLeft(t1), [String(t2)]: toLeft(t2) },
      lateTimeouts: { [String(t1)]: tos[`${t1}-late`] ?? 0, [String(t2)]: tos[`${t2}-late`] ?? 0 },
      challengesLeft: { [String(t1)]: Math.max(0, 1 + (nba && a.challengeWins ? 1 : 0) - a.challenges), [String(t2)]: Math.max(0, 1 + (nba && b.challengeWins ? 1 : 0) - b.challenges) },
      label: (p: number) => (p > 4 ? `OT${p - 4}` : `Q${p}`),
    },
    detail: `${a.score}-${b.score}${period > 4 ? ' (OT)' : ''}${how === 'walkover' ? ' (walkover)' : how === 'default' ? ' (default)' : ''}`,
  };
}

// ---------- table (FIBA) ----------

/** Points → mini-table of the games between the tied teams (classification points, point difference, points scored) → overall difference → scored. */
function rankTable(list: TRow[], done: TSummary[]): TRow[] {
  const h2h = headToHead(list, done, BASKETBALL.tablePoints);
  return list.sort((x, y) => y.points - x.points || h2h(x, y) || y.diff - x.diff || y.f - x.f || x.name.localeCompare(y.name));
}

// ---------- suspensions ----------

/** A disqualification / ejection bans the player from the team's next match (tournament option dq_ban, default on). */
export function bbBans(d: { tournaments?: any[]; matches: any[]; scores: any[]; players: any[]; teams?: any[] }, match: any): Record<string, string> {
  if (match?.tournament_id == null || match.tournament_id === '') return {};
  const t = (d.tournaments ?? []).find((x: any) => same(x.tournament_id, match.tournament_id));
  if (t?.dq_ban === 'no') return {};
  const out: Record<string, string> = {};
  for (const team of [match.team1_id, match.team2_id]) {
    const prev = earlierMatches(d, match, team).pop();
    if (!prev) continue;
    const g = bbState(d.scores.filter((e: any) => same(e.match_id, prev.match_id)), prev, d);
    for (const p of g.x.fouledOut) if (g.x.why[p] !== 'fouled out' && same(d.players.find((x: any) => same(x.player_id, p))?.team_id, team)) out[p] = `${g.x.why[p] === 'ejected' ? 'Ejected' : 'Disqualified'} last match`;
  }
  return out;
}

// ---------- summary ----------

const pct = (m: number, a: number) => (a ? `${m}/${a} (${Math.round((m / a) * 100)}%)` : '0/0');
export function bbTeamRows(g: TState, team: any): (string | number)[] {
  const r = g.x.totals?.[String(team)] ?? {};
  return [pct(r.fgm ?? 0, r.fga ?? 0), pct(r.tpm ?? 0, r.tpa ?? 0), pct(r.ftm ?? 0, r.fta ?? 0), r.reb ?? 0, r.oreb ?? 0, r.ast ?? 0, r.stl ?? 0, r.blk ?? 0, r.tov ?? 0, r.fouls ?? 0, r.timeouts ?? 0];
}
const ROW_LABELS = ['Field goals', '3-pointers', 'Free throws', 'Rebounds', 'Off. rebounds', 'Assists', 'Steals', 'Blocks', 'Turnovers', 'Fouls', 'Timeouts'];

export const BASKETBALL: SportRules = {
  id: 'basketball', name: 'Basketball', unit: 'points', positions: ['Point guard', 'Shooting guard', 'Small forward', 'Power forward', 'Centre'], onField: 5, squadMin: 5, squadMax: 12,
  rules: [
    { key: 'ruleset', label: 'Rules', def: 'fiba', options: [['fiba', 'FIBA (4 × 10 min, 5 fouls)'], ['nba', 'NBA (4 × 12 min, 6 fouls)']] },
    { key: 'period_minutes', label: 'Minutes per quarter', def: '10', numeric: true },
    { key: 'ot_minutes', label: 'Overtime minutes', def: '5', numeric: true },
  ],
  rulesSummary: (m) => `${(m?.ruleset ?? 'fiba').toUpperCase()} · 4 × ${m?.period_minutes || (m?.ruleset === 'nba' ? 12 : 10)} min · ${m?.ruleset === 'nba' ? 6 : 5} fouls · overtime until a winner`,
  draws: false, tableNote: 'Win 2 · loss 1 · forfeit 0 (FIBA). Ties: games between the tied teams (points, then point difference, then points scored), then overall point difference, then points scored.',
  tablePoints: (s, side) => (s.winnerId == null ? 0 : same(s.winnerId, side === 'a' ? s.first.id : s.second.id) ? 2 : s.state.how === 'walkover' || s.state.how === 'default' ? 0 : 1),
  forAgainst: (s, side) => (side === 'a' ? [s.first.score, s.second.score] : [s.second.score, s.first.score]),
  stats: [{ key: 'pts', label: 'Points', best: true }, { key: 'threes', label: '3-pointers' }, { key: 'reb', label: 'Rebounds' }, { key: 'ast', label: 'Assists' }, { key: 'stl', label: 'Steals' }, { key: 'blk', label: 'Blocks' }, { key: 'eff', label: 'Efficiency' }, { key: 'pm', label: '+/-' }, { key: 'min', label: 'Minutes' }, { key: 'dd', label: 'Double-doubles' }, { key: 'fouls', label: 'Fouls' }],
  state: (events, match, d) => bbState(events, match, d),
  rankTable: (rows, done) => rankTable(rows, done),
  banned: (d, m) => bbBans(d, m),
  resultNote: (s) => (s.state.how === 'default' ? ' (by default: opponent had fewer than 2 players)' : ''),
  tournamentFields: [{ key: 'dq_ban', label: 'Disqualified / ejected players', def: 'yes', options: [['yes', 'Banned for the team\'s next match'], ['no', 'No automatic ban']] }],
  summaryTables: (s) => [{ title: 'Team stats', head: ['', s.first.name, s.second.name], rows: ROW_LABELS.map((l, i) => [l, bbTeamRows(s.state, s.first.id)[i], bbTeamRows(s.state, s.second.id)[i]]) }],
};
