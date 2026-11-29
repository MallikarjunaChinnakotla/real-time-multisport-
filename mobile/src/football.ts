/**
 * Football rules (IFAB Laws of the Game) — everything football-specific lives in this file.
 * 2 halves (45 min) on a running clock with added time; optional extra time (2 × 15) and penalties
 * (5 each, alternating, then sudden death; every eligible player kicks before anyone repeats).
 * Second yellow = red; a team reduced below 7 players can't continue (awarded 3-0, or the score if the margin is bigger).
 * 5 substitutions in 3 windows (half-time free), +1 sub and +1 window in extra time, up to 2 extra concussion substitutes; no re-entry.
 * Walkover = 3-0. Win 3 · draw 1 · loss 0. Red cards and yellow-card runs carry a one-match ban within a tournament.
 * Tables: head-to-head or goal difference first (tournament choice), then fair play. Knockouts can be two-legged (aggregate).
 */
import { same } from './api';
import { addStat, lineupOf, num, other, shootout, sideOf, yes, type LogLine, type SportRules, type TData, type TRow, type TState, type TSummary, earlierMatches, headToHead, ownTeam } from './team/core';
import { base, goalRules, goalSport, pname, type GoalCfg } from './team/goals';

const P = 2; // halves
const SO = 'Penalties';
const FORFEIT = 3, MIN_PLAYERS = 7, ON_FIELD = 11, WINDOWS = 3, CONCUSSION = 2, SUBS_DEF = '5', ET_MIN = 15;

export const TEAM_STATS: [string, string][] = [['shot', 'Shot (off target)'], ['shot_on', 'Shot on target (saved / blocked)'], ['corner', 'Corner'], ['foul', 'Foul'], ['offside', 'Offside'], ['save', 'Goalkeeper save']];
export const VAR_DECISIONS: [string, string][] = [['goal disallowed', 'Goal disallowed'], ['goal awarded', 'Goal awarded'], ['penalty awarded', 'Penalty awarded'], ['penalty cancelled', 'Penalty cancelled'], ['red card', 'Red card shown'], ['card cancelled', 'Card cancelled / changed'], ['no change', 'Check complete: decision stands']];
/** Fair-play points per card (FIFA): yellow −1; a second yellow adds −2 (= −3); a direct red −4 (after a yellow = −5). */
const FP: Record<string, number> = { yellow: -1, 'second yellow': -2, red: -4 };

const label = (p: number) => (p === 9 ? SO : p > P ? `Extra time ${p - P}` : p === 1 ? '1st half' : '2nd half');
const periodMinutes = (m: any, p: number) => (p > P ? ET_MIN : num(m?.period_minutes) || 45);
/** the clock runs on: 2nd half starts at 45:00, extra time at 90:00 and 105:00 */
const clockStart = (m: any, p: number) => { if (p === 9) return 0; let s = 0; for (let q = 1; q < p; q++) s += periodMinutes(m, q) * 60; return s; };

// ---------- match engine ----------

function footballState(events: any[], match: any, d: any): TState {
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const mk = (id: any) => ({ id, score: 0, subs: 0, timeouts: 0, pcs: 0, windows: 0, concussion: 0 });
  const a = mk(t1), b = mk(t2);
  const S = (t: any) => (sideOf(match, t) === 'a' ? a : b);
  const stats: TState['stats'] = {}, log: LogLine[] = [], line: Record<number, { a: number; b: number }> = {};
  const yellows: Record<string, number> = {};
  const sentOff: string[] = [];
  const teamStats: Record<string, Record<string, number>> = { [String(t1)]: {}, [String(t2)]: {} };
  const fp: Record<string, number> = { [String(t1)]: 0, [String(t2)]: 0 };
  const added: Record<number, number> = {};
  // who is on the pitch: starting line-up, then substitutions / sendings-off (only when both squads are known)
  const field: Record<string, string[]> = { [String(t1)]: lineupOf(match, t1, d.players ?? [], ON_FIELD), [String(t2)]: lineupOf(match, t2, d.players ?? [], ON_FIELD) };
  const tracked = field[String(t1)].length > 0 && field[String(t2)].length > 0;
  const off: Record<string, string[]> = { [String(t1)]: [], [String(t2)]: [] };
  const redCount: Record<string, number> = {};
  let period = 1, prev: any = null, prevCounted = false, short: any = null;
  let lastGoal: { team: any; player: any; assist: any; how: any; period: number; own: boolean } | null = null;
  const kicks: { team: any; scored: boolean }[] = [];
  const kickers: Record<string, string[]> = { [String(t1)]: [], [String(t2)]: [] };
  let eligible = 99;
  const bump = (t: any, n = 1) => { const r = (line[period] ??= { a: 0, b: 0 }); r[sideOf(match, t)] += n; };
  const ts = (t: any, k: string, n = 1) => { const r = (teamStats[String(t)] ??= {}); r[k] = (r[k] ?? 0) + n; };
  const ignore = (e: any, why: string) => log.push({ event: e, text: `Not counted: ${why}`, team: e.team, period });
  const done = (e: any, counted = false) => { prev = e; prevCounted = counted; };
  const sendOff = (team: any, pid: string) => {
    const T = String(team);
    sentOff.push(pid);
    redCount[T] = (redCount[T] ?? 0) + 1;
    // players left: tracked from the line-up, or (squad unknown) a full team less those sent off
    const before = tracked ? field[T].length : ON_FIELD - redCount[T] + 1;
    if (tracked) field[T] = field[T].filter((x) => x !== pid);
    const after = tracked ? field[T].length : ON_FIELD - redCount[T];
    // only a sending-off that takes the team from 7 to 6 stops the match
    if (before >= MIN_PLAYERS && after < MIN_PLAYERS && short == null) {
      short = team;
      log.push({ event: { kind: 'short' }, text: `${pname(d, pid) || 'Player'} sent off: fewer than ${MIN_PLAYERS} players left, the match cannot continue`, team, period });
    }
  };

  for (let e of events) {

    // an event for a team that isn't in this match (old / damaged data) is ignored, never a crash

    if (e == null || typeof e !== 'object') continue;

    if (e.kind && !['period', 'added'].includes(String(e.kind)) && e.team !== undefined) {

      const tm = ownTeam(match, e.team);

      if (tm == null) continue;

      e = { ...e, team: tm };

    }
    if (short != null) break; // abandoned: nothing after counts
    const k = String(e.kind ?? '');
    if (!k) { const s = S(e.team_id); if (s) { s.score += num(e.points) || 1; bump(s.id, num(e.points) || 1); } log.push({ event: e, text: `${e.event_type ?? 'Goal'}`, team: e.team_id, period }); done(e); continue; }
    if (k === 'period') {
      period = num(e.period) || period + 1;
      if (period === 9) eligible = tracked ? Math.min(field[String(t1)].length, field[String(t2)].length) : 99; // teams reduce to equal numbers
      log.push({ event: e, text: `${label(period)} starts`, period }); done(e); continue;
    }
    if (k === 'added') { added[period] = num(e.minutes); log.push({ event: e, text: `Added time: ${num(e.minutes)} min`, period }); continue; }
    if (k === 'goal') {
      S(e.team).score++; bump(e.team); addStat(stats, e.player, 'goals'); if (e.assist) addStat(stats, e.assist, 'assists');
      ts(e.team, 'shot_on'); addStat(stats, e.player, 'shots_on');
      if (e.how === 'penalty') addStat(stats, e.player, 'pen_goals');
      lastGoal = { team: e.team, player: e.player, assist: e.assist, how: e.how, period, own: false };
      log.push({ event: e, text: `GOAL${e.how && e.how !== 'open' ? ` (${e.how})` : ''} · ${pname(d, e.player) || 'player'}${e.assist ? `, assist ${pname(d, e.assist)}` : ''}`, team: e.team, period });
      done(e); continue;
    }
    if (k === 'own_goal') {
      const to = other(match, e.team); S(to).score++; bump(to); addStat(stats, e.player, 'own_goals');
      lastGoal = { team: to, player: e.player, assist: '', how: '', period, own: true };
      log.push({ event: e, text: `Own goal · ${pname(d, e.player)}`, team: to, period }); done(e); continue;
    }
    if (k === 'miss') { addStat(stats, e.player, 'misses'); log.push({ event: e, text: `${e.how ?? 'Penalty'} missed · ${pname(d, e.player)}`, team: e.team, period }); done(e); continue; }
    if (k === 'stat') {
      ts(e.team, String(e.stat));
      if (e.stat === 'save') addStat(stats, e.player, 'saves');
      if (e.stat === 'shot_on' || e.stat === 'shot') addStat(stats, e.player, e.stat === 'shot_on' ? 'shots_on' : 'shots');
      log.push({ event: e, text: `${TEAM_STATS.find(([x]) => x === e.stat)?.[1] ?? e.stat}${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: e.team, period });
      done(e); continue;
    }
    if (k === 'var') {
      let extra = '';
      if (e.decision === 'goal disallowed') {
        if (lastGoal) {
          const G = lastGoal; S(G.team).score--; bump(G.team, -1);
          if (G.own) addStat(stats, G.player, 'own_goals', -1);
          else { addStat(stats, G.player, 'goals', -1); if (G.assist) addStat(stats, G.assist, 'assists', -1); ts(G.team, 'shot_on', -1); addStat(stats, G.player, 'shots_on', -1); if (G.how === 'penalty') addStat(stats, G.player, 'pen_goals', -1); }
          extra = ` · ${pname(d, G.player) || 'the'} goal ruled out`; lastGoal = null;
        } else extra = ' · no goal to rule out';
      }
      log.push({ event: e, text: `VAR review: ${e.decision}${extra}${e.note ? ` (${e.note})` : ''}`, team: e.team, period }); done(e); continue;
    }
    if (k === 'card') {
      if (!e.player && e.official) { log.push({ event: e, text: `${String(e.color).toUpperCase()} card · team official ${e.official}`, team: e.team, period }); done(e); continue; }
      const pid = String(e.player ?? ''); let color = String(e.color);
      if (color === 'yellow') { yellows[pid] = (yellows[pid] ?? 0) + 1; if (yellows[pid] >= 2) color = 'second yellow'; }
      addStat(stats, pid, color === 'second yellow' ? 'red' : color);
      fp[String(e.team)] = (fp[String(e.team)] ?? 0) + (FP[color] ?? 0);
      if (color === 'red' || color === 'second yellow') sendOff(e.team, pid);
      log.push({ event: e, text: `${color === 'second yellow' ? 'Second yellow → RED' : color.toUpperCase()} card · ${pname(d, pid)}`, team: e.team, period });
      done(e); continue;
    }
    if (k === 'sub') {
      const T = String(e.team), s = S(e.team), outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      const concussion = yes(e.concussion);
      if (sentOff.includes(outId)) { ignore(e, `${pname(d, outId)} was sent off and can't be replaced`); continue; }
      if (sentOff.includes(inId)) { ignore(e, `${pname(d, inId)} was sent off`); continue; }
      if (off[T]?.includes(inId)) { ignore(e, `${pname(d, inId)} was substituted earlier and can't return`); continue; }
      if (tracked) {
        if (!field[T].includes(outId)) { ignore(e, `${pname(d, outId) || 'that player'} is not on the pitch`); continue; }
        if (field[T].includes(inId)) { ignore(e, `${pname(d, inId)} is already on the pitch`); continue; }
      }
      const et = period > P && period < 9 ? 1 : 0;
      const limit = (num(match?.subs_max) || num(SUBS_DEF)) + et, winLimit = WINDOWS + et;
      // a window = changes made together at one stoppage; changes at a break (half-time / before extra time) use none
      const atBreak = prev?.kind === 'period' && num(prev.period) > 1;
      const clk = (v: any) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
      const close = clk(prev?.clock) == null || clk(e.clock) == null || Math.abs(clk(prev.clock)! - clk(e.clock)!) <= 90;
      const sameWindow = prev?.kind === 'sub' && same(prev.team, e.team) && prevCounted && close;
      if (concussion) {
        if (s.concussion >= CONCUSSION) { ignore(e, 'no concussion substitutions left'); continue; }
        s.concussion++;
      } else {
        if (s.subs >= limit) { ignore(e, `all ${limit} substitutions used`); continue; }
        if (!atBreak && !sameWindow && s.windows >= winLimit) { ignore(e, `all ${winLimit} substitution windows used`); continue; }
        if (!atBreak && !sameWindow) s.windows++;
        s.subs++;
      }
      if (tracked) field[T] = field[T].map((x) => (x === outId ? inId : x));
      (off[T] ??= []).push(outId);
      log.push({ event: e, text: `${concussion ? 'Concussion substitution' : 'Substitution'} · ${pname(d, inId)} on for ${pname(d, outId)}`, team: e.team, period });
      done(e, true); continue;
    }
    if (k === 'shootout') {
      const T = String(e.team), pid = String(e.player ?? '');
      const ta = kicks.filter((x) => same(x.team, t1)).length, tb = kicks.length - ta, mine = same(e.team, t1) ? ta : tb, theirs = same(e.team, t1) ? tb : ta;
      if (mine > theirs) { ignore(e, 'kicks alternate between the teams'); continue; }
      if (pid && tracked && !field[T].includes(pid)) { ignore(e, `${pname(d, pid)} was not on the pitch at the end of the match`); continue; }
      if (pid && kickers[T].includes(pid) && new Set(kickers[T]).size < eligible) { ignore(e, `every eligible player must kick before ${pname(d, pid)} kicks again`); continue; }
      if (pid) kickers[T].push(pid);
      kicks.push({ team: e.team, scored: yes(e.scored) });
      log.push({ event: e, text: `${SO}: ${pname(d, pid) || 'kick'} ${yes(e.scored) ? 'scores' : 'misses'}`, team: e.team, period: 9 });
      done(e); continue;
    }
  }

  const so = shootout(kicks, t1, t2, 5);
  const B = base(match);
  // two-legged tie: the 2nd leg names the first leg; the tie goes on aggregate
  let agg: { a: number; b: number } | null = null;
  if (match?.first_leg_id != null && match.first_leg_id !== '' && d.matches && d.scores) {
    const l1 = d.matches.find((m: any) => same(m.match_id, match.first_leg_id));
    if (l1) {
      const g1 = footballState(d.scores.filter((x: any) => same(x.match_id, l1.match_id)), { ...l1, first_leg_id: '' }, { ...d, matches: null });
      const s1 = (t: any) => (same(t, l1.team1_id) ? g1.a.score : g1.b.score);
      agg = { a: a.score + s1(t1), b: b.score + s1(t2) };
    }
  }
  const totA = agg ? agg.a : a.score, totB = agg ? agg.b : b.score;
  let winnerId: any = null, how = '';
  if (B.walkover) {
    winnerId = match.walkover_winner; how = 'walkover';
    if (a.score === 0 && b.score === 0) S(winnerId).score = FORFEIT;
  } else if (short != null) {
    winnerId = other(match, short); how = 'short';
    const w = S(winnerId), l = S(short);
    if (w.score - l.score < FORFEIT) { w.score = FORFEIT; l.score = 0; }
  } else if (B.abandoned) how = 'abandoned';
  else if (B.finished) {
    if (totA !== totB) { winnerId = totA > totB ? t1 : t2; how = agg ? 'aggregate' : period > P && period < 9 ? 'extra time' : ''; }
    else if (so.decided) { winnerId = so.winner; how = 'shootout'; }
  }
  const finished = B.finished || short != null;
  // clean sheet: the starting goalkeeper of a side that conceded nothing
  if (finished && !B.abandoned && !B.walkover) {
    for (const [me, op] of [[a, b], [b, a]] as const) if (op.score === 0) {
      const gk = lineupOf(match, me.id, d.players ?? [], ON_FIELD).find((p) => (d.players ?? []).find((x: any) => same(x.player_id, p))?.position === 'Goalkeeper');
      if (gk) addStat(stats, gk, 'clean_sheets');
    }
  }
  // kick-off: toss winner if they chose it (else the other team); teams swap for the 2nd half; a new toss for extra time
  const has = (v: any) => v != null && v !== '';
  const firstKick = has(match?.toss_winner) ? (match.toss_choice === 'kickoff' ? match.toss_winner : other(match, match.toss_winner)) : null;
  const etKick = has(match?.et_kickoff) ? match.et_kickoff : firstKick;
  const kickoff = firstKick == null ? null : period === 1 ? firstKick : period === 2 ? other(match, firstKick) : period === 3 ? etKick : period === 4 ? other(match, etKick) : null;
  const et = period > P && period < 9 ? 1 : 0;
  const limit = (num(match?.subs_max) || num(SUBS_DEF)) + et;
  const lineRows = Object.keys(line).map(Number).sort((x, y) => x - y).map((p) => ({ label: label(p), a: line[p].a, b: line[p].b }));
  return {
    a, b, period, periodLabel: label(period), started: events.length > 0 || has(match?.toss_winner), finished,
    winnerId, tied: finished && winnerId == null && !B.abandoned, how, log, line: lineRows, stats,
    x: {
      so, soName: SO, sentOff, suspended: [], kicksTaken: kicks.length, timeoutsHalf: {}, periods: P, label,
      agg, teamStats, fp, added, kickoff, short, eligible, noReentry: true, onField: tracked ? field : null, off, kickers,
      nextKicker: kicks.length % 2 === 0 ? null : same(kicks[kicks.length - 1].team, t1) ? t2 : t1,
      subsLeft: { [String(t1)]: Math.max(0, limit - a.subs), [String(t2)]: Math.max(0, limit - b.subs) },
      windowsLeft: { [String(t1)]: Math.max(0, WINDOWS + et - a.windows), [String(t2)]: Math.max(0, WINDOWS + et - b.windows) },
    },
    detail: `${a.score}-${b.score}${agg ? ` (agg ${agg.a}-${agg.b})` : ''}${kicks.length ? ` (${so.a}-${so.b} pens)` : ''}${how === 'walkover' ? ' (walkover)' : how === 'short' ? ' (awarded)' : ''}`,
  };
}

// ---------- suspensions ----------

/**
 * Suspensions carried between the matches of one tournament: a red card (or second yellow) bans the player
 * from the team's next match; every `yellow_ban` yellow cards (default 2) also earn a one-match ban.
 * Yellows in a match where the player was sent off for a second yellow don't count towards the run.
 */
export function bansFor(d: { tournaments?: any[]; matches: any[]; scores: any[] }, match: any): Record<string, string> {
  if (match?.tournament_id == null || match.tournament_id === '') return {};
  const t = (d.tournaments ?? []).find((x: any) => same(x.tournament_id, match.tournament_id));
  const every = Number(t?.yellow_ban) || 2;
  const out: Record<string, string> = {};
  for (const team of [match.team1_id, match.team2_id]) {
    const mine = earlierMatches(d, match, team);
    const pending: Record<string, string> = {}, run: Record<string, number> = {};
    for (const m of mine) {
      for (const k of Object.keys(pending)) delete pending[k]; // a ban is served by the team's next match
      const cards = d.scores.filter((e: any) => same(e.match_id, m.match_id) && e.kind === 'card' && same(e.team, team) && e.player);
      const yel: Record<string, number> = {}, red: Record<string, boolean> = {};
      for (const e of cards) { const p = String(e.player); if (e.color === 'yellow') yel[p] = (yel[p] ?? 0) + 1; if (e.color === 'red') red[p] = true; }
      for (const p of new Set([...Object.keys(yel), ...Object.keys(red)])) {
        if (red[p] || (yel[p] ?? 0) >= 2) { pending[p] = red[p] ? 'Red card last match' : 'Sent off (two yellows) last match'; continue; }
        run[p] = (run[p] ?? 0) + (yel[p] ?? 0);
        if (run[p] >= every) { run[p] -= every; pending[p] = `${every} yellow cards`; }
      }
    }
    Object.assign(out, pending);
  }
  return out;
}

// ---------- league table ----------

/**
 * Teams level on points: head-to-head mini-league (points, goal difference, goals among them) first or
 * goal difference first, as the tournament chooses (tiebreak_order 'h2h' | 'gd'), then fair play, then name.
 */
function rankTable(list: TRow[], done: TSummary[], d: TData, tournamentId: any): TRow[] {
  const fpOf: Record<string, number> = {};
  for (const s of done) for (const id of [s.first.id, s.second.id]) { const v = s.state.x?.fp?.[String(id)]; if (v) fpOf[String(Number(id))] = (fpOf[String(Number(id))] ?? 0) + v; }
  const h2h = headToHead(list, done, FOOTBALL.tablePoints);
  const t = d.tournaments?.find((q) => same(q.tournament_id, tournamentId));
  const gdFirst = t?.tiebreak_order === 'gd';
  const fair = (x: TRow, y: TRow) => (fpOf[String(Number(y.id))] ?? 0) - (fpOf[String(Number(x.id))] ?? 0);
  return list.sort((x, y) => y.points - x.points
    || (gdFirst ? y.diff - x.diff || y.f - x.f || h2h(x, y) : h2h(x, y) || y.diff - x.diff || y.f - x.f)
    || fair(x, y) || x.name.localeCompare(y.name));
}

// ---------- match summary extras ----------

const SUMMARY_ROWS: [string, string][] = [['shots', 'Shots'], ['shot_on', 'On target'], ['corner', 'Corners'], ['foul', 'Fouls'], ['offside', 'Offsides'], ['save', 'Saves'], ['yellow', 'Yellow cards'], ['red', 'Red cards']];
/** Team totals: a goal counts as a shot on target; shots include those on target. */
export function teamStat(g: TState, team: any, k: string) {
  const r = g.x.teamStats?.[String(team)] ?? {};
  if (k === 'shots') return (r.shot ?? 0) + (r.shot_on ?? 0);
  if (k === 'yellow' || k === 'red') return g.log.filter((l) => l.event?.kind === 'card' && l.event.player && same(l.event.team, team) && (k === 'red' ? /RED/.test(l.text) : l.event.color === 'yellow' && !/RED/.test(l.text))).length;
  return r[k] ?? 0;
}

const isoPlus = (ymd: string, days: number) => { const x = new Date(`${ymd}T00:00:00`); x.setDate(x.getDate() + days); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

const CFG: GoalCfg = {
  id: 'football', name: 'Football', periods: P, periodName: 'half', minutesDef: '45', etDef: 'none', etMinutes: '2 × 15 min',
  positions: ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'], onField: ON_FIELD, squadMin: MIN_PLAYERS, squadMax: 26, win: 3, draw: 1, soName: SO,
};

export const FOOTBALL: SportRules = goalSport(CFG, {
  rules: [...goalRules(CFG), { key: 'subs_max', label: 'Substitutions per team', def: SUBS_DEF, numeric: true }],
  rulesSummary: (m) => [`2 × ${m?.period_minutes || 45} min`, m?.extra_time === 'et_so' ? 'extra time + penalties' : m?.extra_time === 'so' ? 'penalties' : 'draws allowed', `${m?.subs_max || SUBS_DEF} subs in ${WINDOWS} windows`, 'win 3 · draw 1'].join(' · '),
  tableNote: 'Win 3 · draw 1 · loss 0. Teams level on points: head-to-head or goal difference first (tournament setting), then goals scored, then fair play (yellow −1, second yellow −3, red −4).',
  stats: [{ key: 'goals', label: 'Goals', best: true }, { key: 'assists', label: 'Assists' }, { key: 'shots_on', label: 'Shots on target' }, { key: 'saves', label: 'Saves' }, { key: 'clean_sheets', label: 'Clean sheets' }, { key: 'yellow', label: 'Yellow cards' }, { key: 'red', label: 'Red cards' }],
  state: (events, match, d) => footballState(events, match, d),
  clockStart, periodEnd: (m, p) => clockStart(m, p) + periodMinutes(m, p) * 60,
  banned: (d, m) => bansFor(d, m),
  rankTable,
  resultNote: (s) => (s.state.how === 'aggregate' ? ` (aggregate ${s.state.x.agg?.a}-${s.state.x.agg?.b})` : s.state.how === 'short' ? ' (awarded: opponent reduced below 7 players)' : ''),
  tournamentFields: [
    { key: 'ko_legs', label: 'Knockout ties', def: '1', options: [['1', 'Single match'], ['2', 'Two legs, home and away (aggregate; final is one match)']], show: (f) => f !== 'league' },
    { key: 'tiebreak_order', label: 'Teams level on points', def: 'h2h', options: [['h2h', 'Head-to-head first, then goal difference'], ['gd', 'Goal difference first, then head-to-head']], show: (f) => f !== 'knockout' },
    { key: 'yellow_ban', label: 'Suspension for yellow cards', def: '2', options: [['2', 'Ban after every 2 yellows'], ['3', 'After every 3'], ['5', 'After every 5']], hint: "A red card (or two yellows in a match) always bans the player from the team's next match." },
  ],
  // two-legged ties: 1st leg at the other team's ground with no extra time; the 2nd leg (a week later) decides on aggregate
  createKnockout: async (m, t, add) => {
    if (Number(t?.ko_legs) !== 2 || m.ko_name === 'Final') return add(m);
    const l1 = await add({ ...m, stage: 'KO1', team1_id: m.team2_id, team2_id: m.team1_id, extra_time: 'none', ko_name: `${m.ko_name} · 1st leg` });
    return add({ ...m, first_leg_id: Number(l1.match_id), ko_name: `${m.ko_name} · 2nd leg`, match_date: isoPlus(m.match_date, 7) });
  },
  summaryTables: (s) => [{ title: 'Match stats', head: ['', s.first.name, s.second.name], rows: SUMMARY_ROWS.map(([k, l]) => [l, teamStat(s.state, s.first.id, k), teamStat(s.state, s.second.id, k)]) }],
});
