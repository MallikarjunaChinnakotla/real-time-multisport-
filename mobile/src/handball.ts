/**
 * Handball rules (IHF Rules of the Game) — everything handball-specific lives in this file.
 * 2 halves (30 min) on a running clock (2nd half from 30:00); half-time 15 min. A knockout that is level: extra time 2 × 5 min,
 * a second 2 × 5 min if still level, then 7-m throws (5 different throwers each, alternating; then sudden death).
 * 7 on court (incl. goalkeeper), unlimited substitutions (players may return); a team may start with 5.
 * Progressive punishment: yellow once per player and 3 per team (officials: 1 in total); 2-minute suspensions (the team plays
 * short; a suspended player can't be replaced; the 3rd = disqualification); red / blue = disqualification and 2 minutes short,
 * after which a replacement may enter. Officials' punishments also make the team play short. Faulty substitution = 2 minutes.
 * Unsportsmanlike conduct in the last 30 seconds = disqualification + 7-m throw. Team timeouts: 3 in regular time, at most 2 per
 * half, at most 1 in the last 5 minutes, none in extra time. Walkover 10-0. Win 2 · draw 1 · loss 0; IHF tie-breaks (games
 * between the tied teams first). A blue card (disqualification with a written report) bans the player from the next match.
 */
import { same } from './api';
import { addStat, lineupOf, num, other, shootout, sideOf, yes, type LogLine, type SportRules, type TRow, type TState, type TSummary, headToHead, lastMatchBans, ownTeam } from './team/core';
import { base, goalSport, pname, type GoalCfg } from './team/goals';

const ON_COURT = 7, FORFEIT = 10, SO = '7-m throws';
const halfSecs = (m: any) => (num(m?.period_minutes) || 30) * 60;
const label = (p: number) => (p === 9 ? SO : p <= 2 ? (p === 1 ? '1st half' : '2nd half') : `${p <= 4 ? 'Extra time 1' : 'Extra time 2'} · ${p % 2 === 1 ? '1st half' : '2nd half'}`);
const periodLen = (m: any, p: number) => (p <= 2 ? halfSecs(m) : 300);
/** the clock runs on: 2nd half from 30:00, extra time from 60:00 / 65:00, second extra time from 70:00 / 75:00 */
const clockStart = (m: any, p: number) => { if (p === 9) return 0; let s = 0; for (let q = 1; q < p; q++) s += periodLen(m, q); return s; };
const elapsed = (p: number, clock: any) => (p === 9 || clock === '' || clock == null || isNaN(Number(clock)) ? null : Number(clock));

export const HB_STATS: [string, string][] = [['shot', 'Shot missed / blocked'], ['save', 'Goalkeeper save'], ['save7', 'Goalkeeper save (7-m)'], ['steal', 'Steal'], ['tf', 'Technical fault / turnover']];
const STAT_NAMES: Record<string, string> = Object.fromEntries(HB_STATS);

type Susp = { player: string; team: any; untilEl: number; dq?: boolean; official?: string };

function hbState(events: any[], match: any, d: any): TState {
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const mk = (id: any) => ({ id, score: 0, subs: 0, timeouts: 0, sevens: 0, sevenGoals: 0, yellows: 0, offYellow: 0, offSusp: 0 }) as any;
  const a = mk(t1), b = mk(t2);
  const S = (t: any) => (sideOf(match, t) === 'a' ? a : b);
  const stats: TState['stats'] = {}, log: LogLine[] = [], line: Record<number, { a: number; b: number }> = {};
  const yellowOf: Record<string, number> = {}, suspOf: Record<string, number> = {};
  const sentOff: string[] = [], why: Record<string, string> = {}, replaced: string[] = [];
  let suspended: Susp[] = [];
  const totals: Record<string, Record<string, number>> = { [String(t1)]: {}, [String(t2)]: {} };
  const timeouts: Record<string, number> = {}, noGk: Record<string, boolean> = {};
  const field: Record<string, string[]> = { [String(t1)]: lineupOf(match, t1, d.players ?? [], ON_COURT), [String(t2)]: lineupOf(match, t2, d.players ?? [], ON_COURT) };
  const tracked = field[String(t1)].length > 0 && field[String(t2)].length > 0;
  let period = 1, nowEl = 0, passive: any = null, lastGoal: any = null;
  const kicks: { team: any; scored: boolean }[] = [];
  const kickers: Record<string, string[]> = { [String(t1)]: [], [String(t2)]: [] };
  const H = halfSecs(match);
  const ts = (t: any, k: string, n = 1) => { const r = (totals[String(t)] ??= {}); r[k] = (r[k] ?? 0) + n; };
  const bump = (t: any, n = 1) => { const r = (line[period] ??= { a: 0, b: 0 }); r[sideOf(match, t)] += n; };
  const ignore = (e: any, w: string) => log.push({ event: e, text: `Not counted: ${w}`, team: e.team, period });
  const isSusp = (pid: string) => suspended.some((s) => s.player === pid && !s.dq);
  const expire = (el: number) => {
    for (const s of [...suspended]) if (s.untilEl <= el) {
      suspended = suspended.filter((x) => x !== s);
      if (!s.dq && !s.official && tracked && !sentOff.includes(s.player) && !field[String(s.team)].includes(s.player)) field[String(s.team)].push(s.player);
      log.push({ event: { kind: 'return' }, text: s.dq ? `${pname(d, s.player) || s.official || 'Disqualification'}: 2 minutes over, a replacement may enter` : s.official ? `Official's suspension over (${s.official})` : `${pname(d, s.player)} back on (2 minutes over)`, team: s.team, period });
    }
  };
  const short = (team: any, player: string, extra: Partial<Susp> = {}) => {
    suspended.push({ player, team, untilEl: nowEl + 120, ...extra });
    if (tracked && player) field[String(team)] = field[String(team)].filter((x) => x !== player);
  };
  const disqualify = (e: any, pid: string, reason: string) => {
    if (!sentOff.includes(pid)) sentOff.push(pid);
    why[pid] = reason; addStat(stats, pid, 'red'); ts(e.team, 'red');
    suspended = suspended.filter((x) => !(x.player === pid && !x.dq)); // replaces a running 2 minutes
    short(e.team, pid, { dq: true });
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
    const el = elapsed(num(e.period) || period, e.clock);
    if (el != null && k !== 'period') { nowEl = Math.max(nowEl, el); expire(nowEl); }
    if (!k) { const s = S(e.team_id); if (s) { s.score += num(e.points) || 1; bump(s.id, num(e.points) || 1); } log.push({ event: e, text: `${e.event_type ?? 'Goal'}`, team: e.team_id, period }); continue; }
    if (k === 'period') {
      period = num(e.period) || period + 1; passive = null;
      if (period !== 9) { nowEl = Math.max(nowEl, clockStart(match, period)); expire(nowEl); }
      log.push({ event: e, text: `${label(period)} starts`, period }); continue;
    }
    if (k === 'goal') {
      S(e.team).score++; bump(e.team); addStat(stats, e.player, 'goals'); ts(e.team, 'goals'); if (e.assist) { addStat(stats, e.assist, 'assists'); ts(e.team, 'assists'); }
      if (e.how === '7m') { addStat(stats, e.player, 'seven_m'); S(e.team).sevenGoals++; }
      lastGoal = e; passive = null;
      log.push({ event: e, text: `GOAL${e.how && e.how !== 'field' ? ` (${e.how === '7m' ? '7-m throw' : e.how})` : ''} · ${pname(d, e.player) || 'player'}${e.assist ? `, assist ${pname(d, e.assist)}` : ''}`, team: e.team, period });
      continue;
    }
    if (k === 'seven') { S(e.team).sevens++; log.push({ event: e, text: '7-m throw awarded', team: e.team, period }); continue; }
    if (k === 'miss') { addStat(stats, e.player, 'misses'); ts(e.team, 'shot'); log.push({ event: e, text: `7-m throw missed · ${pname(d, e.player)}`, team: e.team, period }); continue; }
    if (k === 'stat') {
      const st = String(e.stat);
      ts(e.team, st === 'save7' ? 'save' : st); if (st === 'save7') ts(e.team, 'save7');
      addStat(stats, e.player, st === 'save7' ? 'saves' : st === 'save' ? 'saves' : st === 'tf' ? 'tf' : st === 'steal' ? 'steals' : 'shots_missed');
      if (st === 'tf' && passive != null && same(passive, e.team)) passive = null;
      log.push({ event: e, text: `${STAT_NAMES[st] ?? st}${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: e.team, period });
      continue;
    }
    if (k === 'passive') { passive = e.team; log.push({ event: e, text: 'Passive play warning (4 passes left)', team: e.team, period }); continue; }
    if (k === 'passive_over') { passive = null; log.push({ event: e, text: 'Passive play warning over', team: e.team, period }); continue; }
    if (k === 'no_gk') { noGk[String(e.team)] = yes(e.on); log.push({ event: e, text: yes(e.on) ? 'Playing with 7 court players (empty goal)' : 'Goalkeeper back in goal', team: e.team, period }); continue; }
    if (k === 'timeout') {
      const T = String(e.team), half = period === 1 ? 1 : 2;
      if (period > 2) { ignore(e, 'no team timeouts in extra time'); continue; }
      if ((timeouts[T] ?? 0) >= 3) { ignore(e, 'all 3 team timeouts used'); continue; }
      if ((timeouts[`${T}-${half}`] ?? 0) >= 2) { ignore(e, 'at most 2 team timeouts in one half'); continue; }
      const late = period === 2 && el != null && el >= 2 * H - 300;
      if (late && (timeouts[`${T}-late`] ?? 0) >= 1) { ignore(e, 'only 1 team timeout in the last 5 minutes'); continue; }
      timeouts[T] = (timeouts[T] ?? 0) + 1; timeouts[`${T}-${half}`] = (timeouts[`${T}-${half}`] ?? 0) + 1; if (late) timeouts[`${T}-late`] = (timeouts[`${T}-late`] ?? 0) + 1;
      S(e.team).timeouts++; ts(T, 'timeouts');
      log.push({ event: e, text: 'Team timeout', team: e.team, period }); continue;
    }
    if (k === 'card') {
      const s = S(e.team), color = String(e.color), pid = String(e.player ?? '');
      if (!e.player && e.official) {
        const off = String(e.official);
        if (color === 'yellow') {
          if (s.offYellow >= 1) { ignore(e, "the team's officials have already had their one warning"); continue; }
          s.offYellow++; ts(e.team, 'yellow');
          log.push({ event: e, text: `YELLOW card · team official ${off}`, team: e.team, period }); continue;
        }
        short(e.team, '', { official: off, dq: true }); ts(e.team, 'red');
        log.push({ event: e, text: `${color.toUpperCase()} card · team official ${off} disqualified · team plays short for 2 minutes`, team: e.team, period }); continue;
      }
      if (sentOff.includes(pid)) { ignore(e, `${pname(d, pid)} has already been disqualified`); continue; }
      if (color === 'yellow') {
        if ((yellowOf[pid] ?? 0) >= 1) { ignore(e, `${pname(d, pid)} already has a warning: give a 2-minute suspension`); continue; }
        if (s.yellows >= 3) { ignore(e, 'the team already has 3 warnings: give a 2-minute suspension'); continue; }
        yellowOf[pid] = 1; s.yellows++; addStat(stats, pid, 'yellow'); ts(e.team, 'yellow');
        log.push({ event: e, text: `YELLOW card · ${pname(d, pid)}`, team: e.team, period }); continue;
      }
      const last30 = yes(e.last30);
      disqualify(e, pid, color === 'blue' ? 'blue card (report)' : last30 ? 'last 30 seconds' : 'red card');
      if (color === 'blue') addStat(stats, pid, 'blue');
      if (last30) S(other(match, e.team)).sevens++;
      log.push({ event: e, text: `${color.toUpperCase()} card · ${pname(d, pid)} disqualified · team plays short for 2 minutes${last30 ? ' · 7-m throw to the opponent' : ''}`, team: e.team, period });
      continue;
    }
    if (k === 'suspension') {
      if (!e.player && e.official) {
        const s = S(e.team), off = String(e.official);
        if (s.offSusp >= 1) { short(e.team, '', { official: off, dq: true }); ts(e.team, 'red'); log.push({ event: e, text: `Second 2 minutes for the officials → ${off} disqualified · team plays short for 2 minutes`, team: e.team, period }); continue; }
        s.offSusp++; short(e.team, '', { official: off }); ts(e.team, 'susp');
        log.push({ event: e, text: `2-minute suspension · team official ${off} (a court player leaves)`, team: e.team, period }); continue;
      }
      const pid = String(e.player ?? '');
      if (sentOff.includes(pid)) { ignore(e, `${pname(d, pid)} has already been disqualified`); continue; }
      suspOf[pid] = (suspOf[pid] ?? 0) + 1; addStat(stats, pid, 'susp'); ts(e.team, 'susp');
      const faulty = e.reason === 'faulty sub';
      if (suspOf[pid] >= 3) { disqualify(e, pid, 'third 2-minute suspension'); log.push({ event: e, text: `Third 2-minute suspension → ${pname(d, pid)} disqualified · team plays short for 2 minutes`, team: e.team, period }); continue; }
      const cur = suspended.find((x) => x.player === pid && !x.dq);
      if (cur) cur.untilEl += 120; else short(e.team, pid);
      log.push({ event: e, text: `2-minute suspension${faulty ? ' (faulty substitution)' : ''} · ${pname(d, pid)}`, team: e.team, period }); continue;
    }
    if (k === 'return') {
      const s = suspended.find((x) => x.player === String(e.player) && !x.dq);
      if (!s) { ignore(e, `${pname(d, e.player)} is not suspended`); continue; }
      s.untilEl = nowEl; expire(nowEl); continue;
    }
    if (k === 'sub') {
      const T = String(e.team), outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (sentOff.includes(inId)) { ignore(e, `${pname(d, inId)} was disqualified`); continue; }
      if (isSusp(outId) || isSusp(inId)) { ignore(e, 'a suspended player can\'t be replaced or come on: the team plays short'); continue; }
      if (sentOff.includes(outId)) {
        if (replaced.includes(outId)) { ignore(e, `${pname(d, outId)} has already been replaced`); continue; }
        if (suspended.some((x) => x.player === outId && x.dq)) { ignore(e, 'the 2 minutes after the disqualification are not over'); continue; }
        if (tracked && field[T].includes(inId)) { ignore(e, `${pname(d, inId)} is already on court`); continue; }
        replaced.push(outId); if (tracked) field[T].push(inId);
        S(e.team).subs++; log.push({ event: e, text: `Replacement for ${pname(d, outId)} · ${pname(d, inId)} on`, team: e.team, period }); continue;
      }
      if (tracked) {
        if (!field[T].includes(outId)) { ignore(e, `${pname(d, outId) || 'that player'} is not on court`); continue; }
        if (field[T].includes(inId)) { ignore(e, `${pname(d, inId)} is already on court`); continue; }
        field[T] = field[T].map((x) => (x === outId ? inId : x));
      }
      S(e.team).subs++;
      log.push({ event: e, text: `Substitution · ${pname(d, inId)} on for ${pname(d, outId)}`, team: e.team, period }); continue;
    }
    if (k === 'shootout') {
      const T = String(e.team), pid = String(e.player ?? '');
      const ta = kicks.filter((x) => same(x.team, t1)).length, tb = kicks.length - ta, mine = same(e.team, t1) ? ta : tb, theirs = same(e.team, t1) ? tb : ta;
      if (mine > theirs) { ignore(e, 'throws alternate between the teams'); continue; }
      if (pid && (sentOff.includes(pid) || isSusp(pid))) { ignore(e, `${pname(d, pid)} was disqualified or is still suspended and can't throw`); continue; }
      // 5 different throwers per round of 5 (the same players may be named again for the next round)
      const block = kickers[T].slice(Math.floor(kickers[T].length / 5) * 5);
      if (pid && block.includes(pid)) { ignore(e, `${pname(d, pid)} has already thrown in this round of five`); continue; }
      if (pid) kickers[T].push(pid);
      kicks.push({ team: e.team, scored: yes(e.scored) });
      log.push({ event: e, text: `${SO}: ${pname(d, pid) || 'throw'} ${yes(e.scored) ? 'scores' : 'misses'}`, team: e.team, period: 9 });
      continue;
    }
  }

  const so = shootout(kicks, t1, t2, 5);
  const B = base(match);
  let winnerId: any = null, how = '';
  if (B.walkover) { winnerId = match.walkover_winner; how = 'walkover'; if (a.score === 0 && b.score === 0) S(winnerId).score = FORFEIT; }
  else if (B.abandoned) how = 'abandoned';
  else if (B.finished) {
    if (a.score !== b.score) { winnerId = a.score > b.score ? t1 : t2; how = period > 2 && period < 9 ? 'extra time' : ''; }
    else if (so.decided) { winnerId = so.winner; how = 'shootout'; }
  }
  // throw-off: the toss winner if they chose it; the other team in the 2nd half; a new toss before each extra time
  const has = (v: any) => v != null && v !== '';
  const first = has(match?.toss_winner) ? (match.toss_choice === 'throwoff' || match.toss_choice === 'kickoff' ? match.toss_winner : other(match, match.toss_winner)) : null;
  const et1 = has(match?.et_kickoff) ? match.et_kickoff : first, et2 = has(match?.et2_kickoff) ? match.et2_kickoff : first;
  const throwOff = first == null || period === 9 ? null : period === 1 ? first : period === 2 ? other(match, first) : period === 3 ? et1 : period === 4 ? other(match, et1) : period === 5 ? et2 : other(match, et2);
  const lineRows = Object.keys(line).map(Number).sort((x, y) => x - y).map((p) => ({ label: p <= 2 ? (p === 1 ? 'H1' : 'H2') : `ET${p - 2}`, a: line[p].a, b: line[p].b }));
  const usedHalf = (t: any) => timeouts[`${t}-${period === 1 ? 1 : 2}`] ?? 0;
  return {
    a, b, period, periodLabel: label(period), started: events.length > 0 || has(match?.toss_winner), finished: B.finished,
    winnerId, tied: B.finished && winnerId == null && !B.abandoned, how, log, line: lineRows, stats,
    x: {
      so, soName: SO, sentOff, why, replaced, suspended, kicksTaken: kicks.length, periods: 2, label, nowEl, H,
      onField: tracked ? field : null, noReentry: false, kickers, totals, passive, noGk, throwOff, lastGoal,
      timeoutsHalf: {}, timeoutsLeft: Object.fromEntries([t1, t2].map((t) => [String(t), period > 2 ? 0 : Math.max(0, Math.min(3 - (timeouts[String(t)] ?? 0), 2 - usedHalf(t)))])),
      lateTimeouts: { [String(t1)]: timeouts[`${t1}-late`] ?? 0, [String(t2)]: timeouts[`${t2}-late`] ?? 0 },
      warningsLeft: { [String(t1)]: 3 - a.yellows, [String(t2)]: 3 - b.yellows }, yellowOf,
      eligible: (t: any) => (d.players ?? []).filter((p: any) => same(p.team_id, t)).map((p: any) => String(p.player_id)).filter((p: string) => !sentOff.includes(p) && !isSusp(p)),
      nextKicker: kicks.length % 2 === 0 ? null : same(kicks[kicks.length - 1].team, t1) ? t2 : t1,
    },
    detail: `${a.score}-${b.score}${kicks.length ? ` (${so.a}-${so.b} 7-m)` : ''}${how === 'walkover' ? ' (walkover)' : how === 'extra time' ? ' (a.e.t.)' : ''}`,
  };
}

/** Elapsed match time for a live clock reading (running clock). */
export const hbElapsed = elapsed;

// ---------- table (IHF / EHF) ----------

function rankTable(list: TRow[], done: TSummary[]): TRow[] {
  const h2h = headToHead(list, done, HANDBALL.tablePoints);
  return list.sort((x, y) => y.points - x.points || h2h(x, y) || y.diff - x.diff || y.f - x.f || x.name.localeCompare(y.name));
}

// ---------- suspensions ----------

/** A blue card (disqualification with a written report) bans the player from the team's next match. */
export function hbBans(d: { matches: any[]; scores: any[] }, match: any): Record<string, string> {
  return lastMatchBans(d, match, (e) => e.kind === 'card' && e.color === 'blue', 'Blue card (report) last match');
}

// ---------- summary ----------

const pct = (m: number, t: number) => (t ? `${m}/${t} (${Math.round((m / t) * 100)}%)` : '0/0');
export function hbTeamRows(g: TState, team: any): (string | number)[] {
  const r = g.x.totals?.[String(team)] ?? {}, s = same(team, g.a.id) ? g.a : g.b, op = same(team, g.a.id) ? g.b : g.a;
  const opSaves = g.x.totals?.[String(op.id)]?.save ?? 0;
  const shots = (r.goals ?? 0) + (r.shot ?? 0) + opSaves;
  return [pct(r.goals ?? 0, shots), pct(s.sevenGoals, s.sevens), pct(r.save ?? 0, (r.save ?? 0) + op.score), r.assists ?? 0, r.steal ?? 0, r.tf ?? 0, r.susp ?? 0, r.yellow ?? 0, r.red ?? 0, r.timeouts ?? 0];
}
const ROW_LABELS = ['Shooting', '7-m throws', 'Goalkeeper saves', 'Assists', 'Steals', 'Technical faults', '2-min suspensions', 'Yellow cards', 'Disqualifications', 'Timeouts'];

const CFG: GoalCfg = {
  id: 'handball', name: 'Handball', periods: 2, periodName: 'half', minutesDef: '30', etDef: 'none', etMinutes: '2 × 5 min',
  positions: ['Goalkeeper', 'Left wing', 'Left back', 'Centre back', 'Pivot', 'Right back', 'Right wing'], onField: ON_COURT, squadMin: 5, squadMax: 16, win: 2, draw: 1, soName: SO,
};

export const HANDBALL: SportRules = goalSport(CFG, {
  rules: [
    { key: 'period_minutes', label: 'Minutes per half', def: '30', numeric: true },
    { key: 'extra_time', label: 'If level in a knockout', def: 'none', options: [['none', 'Draw stands (league)'], ['et_so', 'Extra time 2 × 5 min, a second 2 × 5 if still level, then 7-m throws'], ['so', '7-m throws straight away']] },
  ],
  rulesSummary: (m) => [`2 × ${m?.period_minutes || 30} min`, m?.extra_time === 'et_so' ? 'extra time ×2 + 7-m throws' : m?.extra_time === 'so' ? '7-m throws' : 'draws allowed', 'win 2 · draw 1'].join(' · '),
  tableNote: 'Win 2 · draw 1 · loss 0. Ties (IHF): games between the tied teams (points, goal difference, goals scored), then overall goal difference, then goals scored.',
  stats: [{ key: 'goals', label: 'Goals', best: true }, { key: 'seven_m', label: '7-m goals' }, { key: 'assists', label: 'Assists' }, { key: 'saves', label: 'Saves' }, { key: 'steals', label: 'Steals' }, { key: 'susp', label: '2-min suspensions' }, { key: 'yellow', label: 'Yellow cards' }, { key: 'red', label: 'Disqualifications' }],
  state: (events, match, d) => hbState(events, match, d),
  clockStart, periodEnd: (m, p) => clockStart(m, p) + periodLen(m, p),
  tossChoices: [['throwoff', 'Take the throw-off'], ['side', 'Choose the side']],
  rankTable: (rows, done) => rankTable(rows, done),
  banned: (d, m) => hbBans(d, m),
  summaryTables: (s) => [{ title: 'Team stats', head: ['', s.first.name, s.second.name], rows: ROW_LABELS.map((l, i) => [l, hbTeamRows(s.state, s.first.id)[i], hbTeamRows(s.state, s.second.id)[i]]) }],
});
