/**
 * Hockey rules (FIH Rules of Hockey) — everything hockey-specific lives in this file.
 * 4 quarters (15 min, clock counts down; stopped after a goal and while a penalty corner is set); breaks 2 min, half-time 10 min.
 * Goals only count from the circle: field goal, penalty corner, penalty stroke (or a deflection off a defender).
 * Rolling substitutions (unlimited, players may return) — none during a penalty corner except an injured goalkeeper.
 * Cards: green 2 min, yellow 5 or 10 min (playing time), red = off for the match; a suspended / sent-off player can't be replaced.
 * A second green to a player becomes a yellow; a second yellow is at least 10 minutes.
 * No extra time: a level knockout goes straight to a shoot-out (5 each, alternating, 8 seconds; then sudden death with the
 * order reversed). Players sent off or still suspended at the end can't take part; nobody repeats until every eligible player has.
 * One video referral per team, kept when successful. Walkover 5-0.
 * Table: win 3 · draw 1, or (tournament option) level matches go to a shoot-out: win 3 · shoot-out win 2 · shoot-out loss 1.
 * Tie-breaks (FIH): points, wins, goal difference, goals scored, head-to-head. A red card bans the player from the next match.
 */
import { same } from './api';
import { addStat, lineupOf, num, other, shootout, sideOf, yes, type LogLine, type SportRules, type TRow, type TState, type TSummary, earlierMatches, ownTeam } from './team/core';
import { base, goalSport, pname, type GoalCfg } from './team/goals';

const QUARTERS = 4, ON_FIELD = 11, FORFEIT = 5, SO = 'Shoot-out';
const label = (p: number) => (p === 9 ? SO : `Q${p}`);
const qSecs = (m: any) => (num(m?.period_minutes) || 15) * 60;
/** playing time since the start (the clock counts down in each quarter) */
const elapsed = (m: any, period: number, clock: any) => (clock === '' || clock == null || isNaN(Number(clock)) || period === 9 ? null : (period - 1) * qSecs(m) + (qSecs(m) - Number(clock)));

export const HOCKEY_STATS: [string, string][] = [['circle', 'Circle entry'], ['shot', 'Shot (off target)'], ['shot_on', 'Shot on goal (saved / blocked)'], ['save', 'Goalkeeper save']];
export const REFERRAL_DECISIONS: [string, string][] = [['goal disallowed', 'Goal disallowed'], ['goal awarded', 'Goal awarded'], ['penalty corner awarded', 'Penalty corner awarded'], ['penalty corner cancelled', 'Penalty corner cancelled'], ['penalty stroke awarded', 'Penalty stroke awarded'], ['other', 'Other decision changed']];

type Susp = { player: string; team: any; color: string; minutes: number; startEl: number; untilEl: number; period: number; clock: any };

function hockeyState(events: any[], match: any, d: any): TState {
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const mk = (id: any) => ({ id, score: 0, subs: 0, timeouts: 0, pcs: 0, pcGoals: 0, strokes: 0, strokeGoals: 0, referrals: 0 });
  const a = mk(t1), b = mk(t2);
  const S = (t: any) => (sideOf(match, t) === 'a' ? a : b);
  const stats: TState['stats'] = {}, log: LogLine[] = [], line: Record<number, { a: number; b: number }> = {};
  const greens: Record<string, number> = {}, yellows: Record<string, number> = {};
  const sentOff: string[] = [];
  let suspended: Susp[] = [];
  const teamStats: Record<string, Record<string, number>> = { [String(t1)]: {}, [String(t2)]: {} };
  const noGk: Record<string, boolean> = {};
  const field: Record<string, string[]> = { [String(t1)]: lineupOf(match, t1, d.players ?? [], ON_FIELD), [String(t2)]: lineupOf(match, t2, d.players ?? [], ON_FIELD) };
  const tracked = field[String(t1)].length > 0 && field[String(t2)].length > 0;
  let period = 1, lastEl = 0, pcOpen: any = null;
  let lastGoal: { team: any; player: any; how: any; period: number } | null = null;
  const kicks: { team: any; scored: boolean }[] = [];
  const kickers: Record<string, string[]> = { [String(t1)]: [], [String(t2)]: [] };
  const bump = (t: any, n = 1) => { const r = (line[period] ??= { a: 0, b: 0 }); r[sideOf(match, t)] += n; };
  const ts = (t: any, k: string, n = 1) => { const r = (teamStats[String(t)] ??= {}); r[k] = (r[k] ?? 0) + n; };
  const ignore = (e: any, why: string) => log.push({ event: e, text: `Not counted: ${why}`, team: e.team, period });
  const isSusp = (pid: string) => suspended.some((s) => s.player === pid);
  const back = (s: Susp, why: string) => {
    suspended = suspended.filter((x) => x !== s);
    if (tracked && !sentOff.includes(s.player) && !field[String(s.team)].includes(s.player)) field[String(s.team)].push(s.player);
    log.push({ event: { kind: 'return' }, text: `${pname(d, s.player)} returns (${why})`, team: s.team, period });
  };
  const expire = (el: number) => { for (const s of [...suspended]) if (s.untilEl <= el) back(s, `${s.minutes}-min suspension over`); };
  const suspend = (e: any, pid: string, color: string, minutes: number) => {
    suspended.push({ player: pid, team: e.team, color, minutes, startEl: lastEl, untilEl: lastEl + minutes * 60, period, clock: e.clock });
    if (tracked) field[String(e.team)] = field[String(e.team)].filter((x) => x !== pid);
  };

  for (let e of events) {

    // an event for a team that isn't in this match (old / damaged data) is ignored, never a crash

    if (e == null || typeof e !== 'object') continue;

    if (e.kind && !['period', 'return'].includes(String(e.kind)) && e.team !== undefined) {

      const tm = ownTeam(match, e.team);

      if (tm == null) continue;

      e = { ...e, team: tm };

    }
    const k = String(e.kind ?? '');
    const el = elapsed(match, num(e.period) || period, e.clock);
    if (el != null && k !== 'period') { lastEl = Math.max(lastEl, el); expire(lastEl); }
    if (!k) { const s = S(e.team_id); if (s) { s.score += num(e.points) || 1; bump(s.id, num(e.points) || 1); } log.push({ event: e, text: `${e.event_type ?? 'Goal'}`, team: e.team_id, period }); continue; }
    if (k === 'period') {
      period = num(e.period) || period + 1; pcOpen = null;
      if (period !== 9) { lastEl = Math.max(lastEl, (period - 1) * qSecs(match)); expire(lastEl); }
      log.push({ event: e, text: `${label(period)} starts`, period }); continue;
    }
    if (k === 'goal') {
      S(e.team).score++; bump(e.team); addStat(stats, e.player, 'goals'); ts(e.team, 'shot_on');
      if (e.how === 'penalty corner') { addStat(stats, e.player, 'pc_goals'); S(e.team).pcGoals++; }
      if (e.how === 'penalty stroke') { addStat(stats, e.player, 'stroke_goals'); S(e.team).strokeGoals++; }
      lastGoal = { team: e.team, player: e.player, how: e.how, period }; pcOpen = null;
      log.push({ event: e, text: `GOAL${e.how && e.how !== 'field' ? ` (${e.how === 'deflection' ? 'deflected off a defender' : e.how})` : ''} · ${pname(d, e.player) || 'player'}`, team: e.team, period });
      continue;
    }
    if (k === 'miss') { addStat(stats, e.player, 'misses'); pcOpen = null; log.push({ event: e, text: `${e.how ?? 'Penalty stroke'} missed · ${pname(d, e.player)}`, team: e.team, period }); continue; }
    if (k === 'pc') { S(e.team).pcs++; pcOpen = e.team; log.push({ event: e, text: 'Penalty corner awarded', team: e.team, period }); continue; }
    if (k === 'pc_over') { pcOpen = null; log.push({ event: e, text: 'Penalty corner over (no goal)', team: e.team, period }); continue; }
    if (k === 'stroke') { S(e.team).strokes++; pcOpen = null; log.push({ event: e, text: 'Penalty stroke awarded', team: e.team, period }); continue; }
    if (k === 'stat') {
      ts(e.team, String(e.stat));
      if (e.stat === 'save') addStat(stats, e.player, 'saves');
      log.push({ event: e, text: `${HOCKEY_STATS.find(([x]) => x === e.stat)?.[1] ?? e.stat}${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: e.team, period });
      continue;
    }
    if (k === 'no_gk') { noGk[String(e.team)] = yes(e.on); log.push({ event: e, text: yes(e.on) ? 'Playing without a goalkeeper (11 field players)' : 'Goalkeeper back on', team: e.team, period }); continue; }
    if (k === 'referral') {
      const s = S(e.team);
      if (s.referrals >= 1) { ignore(e, 'the team has no video referral left'); continue; }
      const upheld = yes(e.upheld);
      if (!upheld) s.referrals++; // kept when successful
      let extra = '';
      if (upheld && e.decision === 'goal disallowed') {
        if (lastGoal) {
          const G = lastGoal; S(G.team).score--; const r = line[G.period]; if (r) r[sideOf(match, G.team)]--;
          addStat(stats, G.player, 'goals', -1); ts(G.team, 'shot_on', -1);
          if (G.how === 'penalty corner') { addStat(stats, G.player, 'pc_goals', -1); S(G.team).pcGoals--; }
          if (G.how === 'penalty stroke') { addStat(stats, G.player, 'stroke_goals', -1); S(G.team).strokeGoals--; }
          extra = ' · goal ruled out'; lastGoal = null;
        } else extra = ' · no goal to rule out';
      }
      log.push({ event: e, text: `Video referral ${upheld ? 'successful (referral kept)' : 'unsuccessful (referral lost)'}${e.decision ? `: ${e.decision}` : ''}${extra}`, team: e.team, period });
      continue;
    }
    if (k === 'return') {
      const s = suspended.find((x) => x.player === String(e.player));
      if (!s) { ignore(e, `${pname(d, e.player)} is not suspended`); continue; }
      back(s, 'umpire'); continue;
    }
    if (k === 'card') {
      const pid = String(e.player ?? ''); let color = String(e.color); let minutes = color === 'green' ? 2 : color === 'yellow' ? (num(e.minutes) === 10 ? 10 : 5) : 0;
      if (sentOff.includes(pid)) { ignore(e, `${pname(d, pid)} has already been sent off`); continue; }
      let note = '';
      if (color === 'green' && (greens[pid] ?? 0) >= 1) { color = 'yellow'; minutes = 5; note = 'second green → yellow · '; }
      if (color === 'yellow' && (yellows[pid] ?? 0) >= 1 && minutes < 10) { minutes = 10; note += 'second yellow → 10 min · '; }
      if (color === 'green') greens[pid] = (greens[pid] ?? 0) + 1;
      if (color === 'yellow') yellows[pid] = (yellows[pid] ?? 0) + 1;
      addStat(stats, pid, color);
      const cur = suspended.find((x) => x.player === pid);
      if (color === 'red') {
        sentOff.push(pid); if (cur) suspended = suspended.filter((x) => x !== cur);
        if (tracked) field[String(e.team)] = field[String(e.team)].filter((x) => x !== pid);
      } else if (cur) { cur.untilEl += minutes * 60; cur.minutes += minutes; cur.color = color; } // a further card while suspended adds time
      else suspend(e, pid, color, minutes);
      log.push({ event: e, text: `${note}${color.toUpperCase()} card${minutes ? ` (${minutes} min)` : ''} · ${pname(d, pid)}`, team: e.team, period });
      continue;
    }
    if (k === 'sub') {
      const T = String(e.team), outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (sentOff.includes(outId)) { ignore(e, `${pname(d, outId)} was sent off: the team plays a player short`); continue; }
      if (isSusp(outId)) { ignore(e, `${pname(d, outId)} is suspended: the team plays short until the suspension ends`); continue; }
      if (sentOff.includes(inId) || isSusp(inId)) { ignore(e, `${pname(d, inId)} can't come on (card)`); continue; }
      if (pcOpen != null && !yes(e.gk_injury)) { ignore(e, 'no substitutions during a penalty corner (except an injured goalkeeper)'); continue; }
      if (tracked) {
        if (!field[T].includes(outId)) { ignore(e, `${pname(d, outId) || 'that player'} is not on the pitch`); continue; }
        if (field[T].includes(inId)) { ignore(e, `${pname(d, inId)} is already on the pitch`); continue; }
        field[T] = field[T].map((x) => (x === outId ? inId : x));
      }
      S(e.team).subs++;
      log.push({ event: e, text: `${yes(e.gk_injury) ? 'Injured goalkeeper replaced' : 'Substitution'} · ${pname(d, inId)} on for ${pname(d, outId)}`, team: e.team, period });
      continue;
    }
    if (k === 'shootout') {
      const T = String(e.team), pid = String(e.player ?? '');
      if (yes(e.retake)) { log.push({ event: e, text: `${SO}: attempt to be retaken`, team: e.team, period: 9 }); continue; }
      const exp = expectedTeam();
      if (exp != null && !same(exp, e.team)) { ignore(e, `it's ${exp === t1 || same(exp, t1) ? 'the first' : 'the second'} team's turn`); continue; }
      if (pid && (sentOff.includes(pid) || isSusp(pid))) { ignore(e, `${pname(d, pid)} was sent off or is still suspended and can't take part`); continue; }
      const elig = eligibleOf(T).length || 99;
      const n = kickers[T].length;
      const used = n < 5 ? kickers[T] : kickers[T].slice(5 + Math.floor((n - 5) / Math.max(1, elig)) * elig);
      if (pid && used.includes(pid)) { ignore(e, n < 5 ? `${pname(d, pid)} has already taken one of the first five attempts` : `every eligible player must take an attempt before ${pname(d, pid)} goes again`); continue; }
      if (pid) kickers[T].push(pid);
      kicks.push({ team: e.team, scored: yes(e.scored) });
      log.push({ event: e, text: `${SO}: ${pname(d, pid) || 'attempt'} ${yes(e.scored) ? 'scores' : 'misses'}${e.how === 'stroke' ? ' (penalty stroke)' : ''}`, team: e.team, period: 9 });
      continue;
    }
  }
  function eligibleOf(T: string) { return (d.players ?? []).filter((p: any) => same(p.team_id, T)).map((p: any) => String(p.player_id)).filter((p: string) => !sentOff.includes(p) && !isSusp(p)); }
  // shoot-out order: alternate; first series of 5 led by whoever went first; each sudden-death round the order flips
  function expectedTeam() {
    if (!kicks.length) return null;
    const starter = kicks[0].team, second = same(starter, t1) ? t2 : t1, n = kicks.length, round = Math.floor(n / 2);
    const first = round < 5 ? starter : (round - 5) % 2 === 0 ? second : starter;
    return n % 2 === 0 ? first : same(first, t1) ? t2 : t1;
  }

  const so = shootout(kicks, t1, t2, 5);
  const B = base(match);
  let winnerId: any = null, how = '';
  if (B.walkover) { winnerId = match.walkover_winner; how = 'walkover'; if (a.score === 0 && b.score === 0) S(winnerId).score = FORFEIT; }
  else if (B.abandoned) how = 'abandoned';
  else if (B.finished) {
    if (a.score !== b.score) winnerId = a.score > b.score ? t1 : t2;
    else if (so.decided) { winnerId = so.winner; how = 'shootout'; }
  }
  if (B.finished && !B.abandoned && !B.walkover) {
    for (const [me, op] of [[a, b], [b, a]] as const) if (op.score === 0 && !noGk[String(me.id)]) {
      const gk = lineupOf(match, me.id, d.players ?? [], ON_FIELD).find((p) => (d.players ?? []).find((x: any) => same(x.player_id, p))?.position === 'Goalkeeper');
      if (gk) addStat(stats, gk, 'clean_sheets');
    }
  }
  // centre pass: the toss winner takes it if they chose to (else the other team); it alternates each quarter; ends change at half-time
  const has = (v: any) => v != null && v !== '';
  const firstCentre = has(match?.toss_winner) ? (match.toss_choice === 'centre' || match.toss_choice === 'kickoff' ? match.toss_winner : other(match, match.toss_winner)) : null;
  const centre = firstCentre == null || period === 9 ? null : period % 2 === 1 ? firstCentre : other(match, firstCentre);
  const lineRows = Object.keys(line).map(Number).sort((x, y) => x - y).map((p) => ({ label: label(p), a: line[p].a, b: line[p].b }));
  return {
    a, b, period, periodLabel: label(period), started: events.length > 0 || has(match?.toss_winner), finished: B.finished,
    winnerId, tied: B.finished && winnerId == null && !B.abandoned, how, log, line: lineRows, stats,
    x: {
      so, soName: SO, sentOff, suspended, kicksTaken: kicks.length, timeoutsHalf: {}, periods: QUARTERS, label, qSecs: qSecs(match),
      onField: tracked ? field : null, noReentry: false, kickers, nextKicker: expectedTeam(), eligibleOf, pcOpen, teamStats, noGk, centre,
      endsChanged: period >= 3 && period !== 9, lastEl,
      referralsLeft: { [String(t1)]: Math.max(0, 1 - a.referrals), [String(t2)]: Math.max(0, 1 - b.referrals) },
    },
    detail: `${a.score}-${b.score}${kicks.length ? ` (${so.a}-${so.b} shoot-out)` : ''}${how === 'walkover' ? ' (walkover)' : ''}`,
  };
}

/** Elapsed playing time for a live clock reading (used to count down suspensions on screen). */
export const hockeyElapsed = elapsed;

// ---------- suspensions between matches ----------

/** A red card bans the player from the team's next match; optionally every N yellow cards (tournament field card_ban) too. */
export function hockeyBans(d: { tournaments?: any[]; matches: any[]; scores: any[] }, match: any): Record<string, string> {
  if (match?.tournament_id == null || match.tournament_id === '') return {};
  const t = (d.tournaments ?? []).find((x: any) => same(x.tournament_id, match.tournament_id));
  const every = Number(t?.card_ban) || 0;
  const out: Record<string, string> = {};
  for (const team of [match.team1_id, match.team2_id]) {
    const mine = earlierMatches(d, match, team);
    const pending: Record<string, string> = {}, run: Record<string, number> = {};
    for (const m of mine) {
      for (const k of Object.keys(pending)) delete pending[k];
      for (const e of d.scores.filter((x: any) => same(x.match_id, m.match_id) && x.kind === 'card' && same(x.team, team) && x.player)) {
        const p = String(e.player);
        if (e.color === 'red') pending[p] = 'Red card last match';
        else if (e.color === 'yellow' && every) { run[p] = (run[p] ?? 0) + 1; if (run[p] >= every) { run[p] -= every; pending[p] ??= `${every} yellow cards`; } }
      }
    }
    Object.assign(out, pending);
  }
  return out;
}

// ---------- table ----------

const shootoutSystem = (m: any) => m?.points_system === 'shootout';
/** FIH order: points, matches won, goal difference, goals scored, head-to-head, name. */
function rankTable(list: TRow[], done: TSummary[]): TRow[] {
  const h2h = (x: TRow, y: TRow) => {
    let px = 0, py = 0;
    for (const s of done) {
      const ids = [String(Number(s.first.id)), String(Number(s.second.id))];
      if (!ids.includes(String(Number(x.id))) || !ids.includes(String(Number(y.id)))) continue;
      const xs = same(s.first.id, x.id) ? 'a' : 'b';
      px += HOCKEY.tablePoints(s, xs); py += HOCKEY.tablePoints(s, xs === 'a' ? 'b' : 'a');
    }
    return py - px;
  };
  return list.sort((x, y) => y.points - x.points || y.won - x.won || y.diff - x.diff || y.f - x.f || h2h(x, y) || x.name.localeCompare(y.name));
}

// ---------- summary ----------

const ROWS: [string, string][] = [['circle', 'Circle entries'], ['shots', 'Shots'], ['on', 'Shots on goal'], ['pcs', 'Penalty corners'], ['pcGoals', 'PC goals'], ['strokes', 'Penalty strokes'], ['strokeGoals', 'Stroke goals'], ['save', 'Saves'], ['green', 'Green cards'], ['yellow', 'Yellow cards'], ['red', 'Red cards']];
export function hockeyTeamStat(g: TState, team: any, k: string) {
  const r = g.x.teamStats?.[String(team)] ?? {}, s = same(team, g.a.id) ? g.a : g.b;
  if (k === 'shots') return (r.shot ?? 0) + (r.shot_on ?? 0);
  if (k === 'on') return r.shot_on ?? 0;
  if (k in s) return s[k];
  if (k === 'green' || k === 'yellow' || k === 'red') return g.log.filter((l) => l.event?.kind === 'card' && same(l.event.team, team) && new RegExp(`^(.*· )?${k.toUpperCase()} card`).test(l.text)).length;
  return r[k] ?? 0;
}

const CFG: GoalCfg = {
  id: 'hockey', name: 'Hockey', periods: QUARTERS, periodName: 'quarter', minutesDef: '15', etDef: 'none', etMinutes: 'none',
  positions: ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'], onField: ON_FIELD, squadMin: ON_FIELD, squadMax: 18, win: 3, draw: 1, soName: SO,
};

export const HOCKEY: SportRules = goalSport(CFG, {
  rules: [
    { key: 'period_minutes', label: 'Minutes per quarter', def: '15', numeric: true },
    { key: 'extra_time', label: 'If level in a knockout', def: 'none', options: [['none', 'Draw stands (league)'], ['so', 'Shoot-out (no extra time in hockey)']] },
    { key: 'points_system', label: 'League points', def: 'standard', options: [['standard', 'Win 3 · draw 1 · loss 0'], ['shootout', 'No draws: level → shoot-out (win 3 · SO win 2 · SO loss 1)']] },
  ],
  rulesSummary: (m) => [`4 × ${m?.period_minutes || 15} min`, m?.extra_time === 'so' || shootoutSystem(m) ? 'shoot-out if level' : 'draws allowed', shootoutSystem(m) ? 'win 3 · SO win 2 · SO loss 1' : 'win 3 · draw 1', 'rolling subs'].join(' · '),
  tableNote: 'Win 3 · draw 1 · loss 0 (or, with shoot-outs: shoot-out win 2, shoot-out loss 1). Ties (FIH): matches won, goal difference, goals scored, head-to-head.',
  tablePoints: (s, side) => {
    const me = side === 'a' ? s.first.id : s.second.id;
    if (s.state.how === 'shootout') return shootoutSystem(s.match) ? (same(s.winnerId, me) ? 2 : 1) : 1;
    return s.winnerId == null ? 1 : same(s.winnerId, me) ? 3 : 0;
  },
  stats: [{ key: 'goals', label: 'Goals', best: true }, { key: 'pc_goals', label: 'Penalty-corner goals' }, { key: 'stroke_goals', label: 'Stroke goals' }, { key: 'saves', label: 'Saves' }, { key: 'clean_sheets', label: 'Clean sheets' }, { key: 'green', label: 'Green cards' }, { key: 'yellow', label: 'Yellow cards' }, { key: 'red', label: 'Red cards' }],
  state: (events, match, d) => hockeyState(events, match, d),
  tossChoices: [['centre', 'Take the first centre pass'], ['ends', 'Choose the end']],
  banned: (d, m) => hockeyBans(d, m),
  rankTable: (rows, done) => rankTable(rows, done),
  tournamentFields: [{ key: 'card_ban', label: 'Suspension for yellow cards', def: '0', options: [['0', 'None (only red cards ban)'], ['2', 'Ban after every 2 yellow cards'], ['3', 'After every 3']], hint: 'A red card always bans the player from the team\'s next match.' }],
  summaryTables: (s) => [{ title: 'Match stats', head: ['', s.first.name, s.second.name], rows: ROWS.map(([k, l]) => [l, hockeyTeamStat(s.state, s.first.id, k), hockeyTeamStat(s.state, s.second.id, k)]) }],
});
