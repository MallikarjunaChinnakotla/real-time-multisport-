/**
 * Kabaddi rules engine (AKFI / Pro Kabaddi League rules), from the event log.
 *
 *  - 7 players on the mat per side (squad 12). Two halves (20 min men / 15 min women & juniors), teams raid in turn.
 *  - Raid points: every defender the raider touches who is then out = 1 point; touched defenders go out — but only if
 *    the raider gets back to his half. If the raider is caught (tackled), the touches don't count.
 *  - Bonus point: raider crosses the bonus line while 6+ defenders are on the mat = 1 point (stands even if he's caught,
 *    and doesn't revive anyone).
 *  - Tackle: raider caught = 1 point to the defending side. Super tackle: caught by 3 or fewer defenders = 2 points.
 *  - Out of bounds: raider out = 1 point to defenders; a defender who goes out = 1 point to the raiding side.
 *  - Revival: for every opponent put out, one of your out players comes back (first out, first back).
 *  - All out (Lona): when every player of a side is out, the other side gets 2 extra points and the whole side returns.
 *  - Do-or-die: after 2 empty raids in a row, the 3rd raid must score or the raider is out (1 point to defenders).
 *  - Cards: green = warning; yellow = suspended (off the mat) until returned; red = off for the match.
 *  - Technical points for rule breaches; timeouts (2 per half) and substitutions (5 per half) are counted.
 *  - Ties: shared, or decided by a golden raid (first raid that scores wins) after optional extra time.
 * Every point is derived from the stored facts of each raid, so Undo is just "delete the last event".
 */
import { same } from './api';

const num = (v: any) => Number(v) || 0;
const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';
const ids = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'null');

// ---------- rules ----------

export type KRules = {
  halfMinutes: number; onMat: number; raidSeconds: number; bonusMin: number; superTackleMax: number; allOutPoints: number;
  doOrDie: boolean; timeoutsPerHalf: number; subsPerHalf: number; pointsSystem: 'pkl' | 'simple'; tieBreaker: 'tie' | 'golden_raid' | 'extra_time' | 'shootout';
  extraMinutes: number; breakMinutes: number; revival: boolean; bonusOn: boolean; superTackleOn: boolean;
};
export function kabaddiRules(m: any): KRules {
  const f = (k: string, d: number) => (m?.[k] != null && m[k] !== '' ? num(m[k]) : d);
  const mat = Math.max(2, Math.min(7, f('players_on_mat', 7)));
  return {
    halfMinutes: f('half_minutes', 20), onMat: Math.max(2, Math.min(7, f('players_on_mat', 7))), raidSeconds: f('raid_seconds', 30),
    // switching the bonus line / super tackle off = a threshold that can never be met
    bonusMin: m?.bonus === 'No' ? 99 : Math.min(f('bonus_min', 6), mat - 1), superTackleMax: m?.super_tackle === 'No' ? 0 : Math.min(f('super_tackle_max', 3), mat - 1), allOutPoints: f('all_out_points', 2),
    doOrDie: m?.do_or_die !== 'No', timeoutsPerHalf: f('timeouts_per_half', 2), subsPerHalf: f('subs_per_half', 5),
    pointsSystem: m?.points_system === 'simple' ? 'simple' : 'pkl',
    tieBreaker: m?.tie_breaker === 'golden_raid' ? 'golden_raid' : m?.tie_breaker === 'extra_time' ? 'extra_time' : m?.tie_breaker === 'shootout' ? 'shootout' : 'tie',
    extraMinutes: f('extra_minutes', 3), breakMinutes: f('break_minutes', 5),
    revival: m?.revival !== 'No', bonusOn: m?.bonus !== 'No', superTackleOn: m?.super_tackle !== 'No',
  };
}

export const POSITIONS = ['Raider', 'Defender', 'All-rounder'] as const;
/** Registration options (spec: raider preference, defensive position). */
export const RAID_SIDES = ['Left', 'Right', 'Both'] as const;
export const DEF_SPOTS = ['Left corner', 'Right corner', 'Left cover', 'Right cover', 'Other'] as const;
/** Permanent player ID shown on profiles, e.g. KB-P-00001. */
export const kid = (id: any) => `KB-P-${String(Number(id) || id).padStart(5, '0')}`;

/** Period numbering: 1, 2 = halves; 3, 4 = extra-time halves; 8 = 5-raid tie-breaker; 9 = golden raid. */
export const periodLabel = (p: number) => (p === 9 ? 'Golden raid' : p === 8 ? 'Tie-breaker raids' : p >= 3 ? `Extra time ${p - 2}` : p === 1 ? '1st half' : '2nd half');

// ---------- state ----------

export type Side = { id: any; onMat: string[]; out: string[]; suspended: { id: string; color: string; wasOut?: boolean; clock?: number; period?: number }[]; score: number;
  raid: number; tackle: number; allOut: number; extras: number; allOutsSuffered: number; emptyStreak: number; timeouts: Record<number, number>; subs: Record<number, number> };

export type RaidResult = {
  event: any; raidingTeam: any; raider: string; raidPts: number; touchPts: number; bonus: boolean; tackled: boolean; superTackle: boolean;
  defPts: number; doOrDie: boolean; empty: boolean; outs: string[]; revivedA: string[]; revivedB: string[]; allOut: any | null; defendersBefore: number;
  label: string;
};

/** Starting lineup for a team: the 7 picked for this match (team1_seven / team2_seven), else the first N of the squad. */
export function startingSeven(match: any, teamId: any, squad: any[], onMat: number): string[] {
  const key = same(teamId, match?.team1_id) ? 'team1_seven' : 'team2_seven';
  const picked = ids(match?.[key]);
  if (picked.length) return picked.slice(0, onMat);
  return squad.filter((p) => same(p.team_id, teamId)).map((p) => String(p.player_id)).slice(0, onMat);
}

export function kabaddiState(events: any[], match: any, players: any[]) {
  const R = kabaddiRules(match);
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const mk = (id: any): Side => {
    const seven = startingSeven(match, id, players, R.onMat);
    return { id, onMat: [...seven], out: [], suspended: [], score: 0, raid: 0, tackle: 0, allOut: 0, extras: 0, allOutsSuffered: 0, emptyStreak: 0, timeouts: {}, subs: {} };
  };
  const S: Record<string, Side> = { [String(t1)]: mk(t1), [String(t2)]: mk(t2) };
  const side = (id: any) => S[String(id)] ?? S[String(same(id, t1) ? t1 : t2)];
  const other = (id: any) => (same(id, t1) ? side(t2) : side(t1));
  const raids: RaidResult[] = [];
  const log: { event: any; text: string; period: number; team?: any }[] = [];
  let period = 1;
  let lastRaider: any = null; // team that raided last
  const shootout: Record<string, string[]> = { [String(t1)]: [], [String(t2)]: [] }; // raiders used in the 5-raid tie-breaker
  const ignored: any[] = [];
  const firstRaiderOf: Record<number, any> = {};

  /** Put players out (from the mat). */
  const putOut = (s: Side, list: string[]) => {
    for (const id of list) {
      const i = s.onMat.indexOf(id);
      if (i >= 0) { s.onMat.splice(i, 1); s.out.push(id); }
    }
  };
  /** Revive n players, first out first back (suspended players stay off). */
  const revive = (s: Side, n: number) => {
    const back: string[] = [];
    if (!R.revival) return back; // revival off: players only come back after an all out
    while (n-- > 0 && s.out.length) { const id = s.out.shift()!; s.onMat.push(id); back.push(id); }
    return back;
  };
  /** All out: the side has nobody left on the mat → opponent +2, everyone (not suspended) back. */
  const checkAllOut = (s: Side, opp: Side) => {
    if (s.onMat.length === 0 && s.out.length > 0) {
      opp.score += R.allOutPoints; opp.allOut += R.allOutPoints; s.allOutsSuffered++;
      s.onMat = [...s.out]; s.out = [];
      for (const x of s.suspended) x.wasOut = false;
      return s.id;
    }
    return null;
  };

  const cardsOf: Record<string, { green: number; yellow: number }> = {};
  for (let e of events) {
    const kind = String(e.kind ?? '');
    if (!kind) {
      // Older rows (points + team only).
      const s = side(e.team_id);
      if (s) { const p = num(e.points); s.score += p; s.extras += p; }
      log.push({ event: e, text: `${e.event_type ?? 'Point'} +${num(e.points)}`, period: num(e.half) || num(e.quarter) || period, team: e.team_id });
      continue;
    }
    if (kind === 'period') {
      period = num(e.period) || period + 1;
      // Tie-breaker raids start with full teams on the mat (suspended players stay off).
      if (period === 8) for (const sd of [side(t1), side(t2)]) { sd.onMat.push(...sd.out); sd.out = []; sd.emptyStreak = 0; }
      log.push({ event: e, text: `${periodLabel(period)} starts`, period }); continue;
    }
    if (kind === 'raid') {
      const A = side(e.raiding_team), B = other(e.raiding_team);
      if (!A || !B) continue;
      const raider = String(e.raider ?? '');
      if (raider && (A.out.includes(raider) || A.suspended.some((x) => x.id === raider))) {
        ignored.push(e); log.push({ event: e, text: 'Ignored: the raider was not on the mat', period, team: A.id }); continue;
      }
      firstRaiderOf[period] ??= A.id;
      lastRaider = A.id;
      const tieBreak = period === 8;
      if (tieBreak) shootout[String(A.id)].push(raider);
      const defendersBefore = B.onMat.length;
      const touches = ids(e.touches).filter((x) => B.onMat.includes(x));
      const defOob = ids(e.def_oob).filter((x) => B.onMat.includes(x) && !touches.includes(x));
      const tackled = yes(e.tackled), raiderOob = yes(e.raider_oob);
      const bonus = yes(e.bonus) && defendersBefore >= R.bonusMin && period !== 8 && period !== 9;
      const doOrDie = R.doOrDie && !tieBreak && A.emptyStreak >= 2;
      const superTackle = tackled && defendersBefore <= R.superTackleMax;
      let raidPts = 0, defPts = 0, techA = 0, techB = 0;
      const outs: string[] = [];
      // Bonus stands whatever happens next.
      if (bonus) raidPts += 1;
      if (tackled || raiderOob) {
        // Raider caught / out of bounds: touches don't count; raider out.
        if (tackled) defPts += superTackle ? 2 : 1; else techB += 1;
        if (!tieBreak) { putOut(A, [raider]); outs.push(raider); }
      } else {
        raidPts += touches.length;
        if (!tieBreak) { putOut(B, touches); outs.push(...touches); }
      }
      // Defenders stepping out of bounds: out, 1 point each to the raiding side.
      if (defOob.length) { techA += defOob.length; if (!tieBreak) { putOut(B, defOob); outs.push(...defOob); } }
      const empty = raidPts === 0 && defPts === 0 && techA === 0 && techB === 0;
      // Do-or-die raid that didn't score: raider out, 1 point to the defenders.
      const ddFail = doOrDie && raidPts === 0 && techA === 0 && !tackled && !raiderOob;
      if (ddFail) {
        techB += 1; putOut(A, [raider]); outs.push(raider);
      }
      A.score += raidPts + techA; A.raid += raidPts; A.extras += techA;
      B.score += defPts + techB; B.tackle += defPts; B.extras += techB;
      // Revivals: one per opponent put out (bonus points never revive).
      const bOuts = outs.filter((x) => x !== raider).length; // defenders out → A revives
      const aOuts = outs.includes(raider) ? 1 : 0;          // raider out → B revives
      const revivedA = revive(A, bOuts);
      const revivedB = revive(B, aOuts);
      const allOut = tieBreak ? null : checkAllOut(B, A) ?? checkAllOut(A, B);
      // Empty-raid streak (for do-or-die): only a raid with no result at all counts.
      A.emptyStreak = empty && !ddFail ? A.emptyStreak + 1 : 0;
      const label = tackled ? (superTackle ? 'SUPER TACKLE' : 'Tackled') : raiderOob ? 'Raider out of bounds'
        : raidPts + techA > 0 ? `${raidPts + techA} point${raidPts + techA === 1 ? '' : 's'}${raidPts >= 3 ? ' · SUPER RAID' : ''}` : doOrDie ? 'Do-or-die failed' : 'Empty raid';
      raids.push({ event: e, raidingTeam: A.id, raider, raidPts, touchPts: tackled || raiderOob ? 0 : touches.length, bonus, tackled, superTackle, defPts: defPts + techB, doOrDie, empty: empty && !ddFail, outs, revivedA, revivedB, allOut, defendersBefore, label });
      log.push({ event: e, text: label, period, team: A.id });
      continue;
    }
    if (kind === 'technical') {
      const s = side(e.team); if (!s) continue;
      const p = num(e.points) || 1; s.score += p; s.extras += p;
      log.push({ event: e, text: `Technical point${p > 1 ? 's' : ''} +${p}${e.reason ? ` (${e.reason})` : ''}`, period, team: e.team });
      continue;
    }
    if (kind === 'card') {
      const s = side(e.team); if (!s) continue;
      const pid = String(e.player ?? '');
      cardsOf[pid] ??= { green: 0, yellow: 0 };
      let color = String(e.color);
      if (color === 'green') { cardsOf[pid].green++; if (cardsOf[pid].green >= 2) color = 'yellow'; }
      if (color === 'yellow') { cardsOf[pid].yellow++; if (cardsOf[pid].yellow >= 2) color = 'red'; }
      if (color !== e.color) e = { ...e, color, _escalated: e.color };
      if (e.color === 'yellow' || e.color === 'red') {
        const wasOut = s.out.includes(pid), wasOn = s.onMat.includes(pid);
        s.onMat = s.onMat.filter((x) => x !== pid); s.out = s.out.filter((x) => x !== pid);
        const prev = s.suspended.find((x) => x.id === pid);
        if (prev) prev.color = e.color === 'red' ? 'red' : prev.color; // yellow → red upgrades
        else s.suspended.push({ id: pid, color: e.color, wasOut, clock: e.clock === '' || e.clock == null ? undefined : num(e.clock), period });
        // the last player on the mat sent off: the side is all out
        if (wasOn && period !== 8 && period !== 9 && s.onMat.length === 0) {
          const opp = other(s.id)!;
          if (s.out.length) checkAllOut(s, opp);
          log.push({ event: { kind: 'allout' }, text: `ALL OUT (last player carded) · +${R.allOutPoints}`, period, team: opp.id });
          if (!s.out.length && !s.onMat.length) { opp.score += R.allOutPoints; opp.allOut += R.allOutPoints; s.allOutsSuffered++; }
        }
      }
      log.push({ event: e, text: `${e._escalated ? `Second ${e._escalated} → ` : ''}${String(e.color).toUpperCase()} card`, period, team: e.team });
      continue;
    }
    if (kind === 'return') {
      const s = side(e.team); if (!s) continue;
      const pid = String(e.player ?? '');
      const susp = s.suspended.find((x) => x.id === pid);
      // Back where he was: on the mat, or (if he was already out) at the end of the revival queue.
      if (susp && susp.color !== 'red') { s.suspended = s.suspended.filter((x) => x.id !== pid); (susp.wasOut ? s.out : s.onMat).push(pid); }
      log.push({ event: e, text: 'Back from suspension', period, team: e.team });
      continue;
    }
    if (kind === 'sub') {
      const s = side(e.team); if (!s) continue;
      const outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (s.onMat.includes(inId) || s.out.includes(inId) || s.suspended.some((x) => x.id === inId || x.id === outId)) {
        ignored.push(e); log.push({ event: e, text: 'Ignored substitution: player already in play or suspended', period, team: e.team }); continue;
      }
      // The substitute takes over the status (on the mat or out) of the player he replaces.
      const iMat = s.onMat.indexOf(outId), iOut = s.out.indexOf(outId);
      if (iMat < 0 && iOut < 0) { ignored.push(e); log.push({ event: e, text: 'Ignored substitution: player not in play', period, team: e.team }); continue; }
      if (iMat >= 0) s.onMat[iMat] = inId; else if (iOut >= 0) s.out[iOut] = inId;
      s.subs[period] = (s.subs[period] ?? 0) + 1;
      log.push({ event: e, text: 'Substitution', period, team: e.team });
      continue;
    }
    if (kind === 'injury') {
      // Injury replacement: like a substitution but outside the per-half limit.
      const s = side(e.team); if (!s) continue;
      const outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (inId) { const iMat = s.onMat.indexOf(outId), iOut = s.out.indexOf(outId); if (iMat >= 0) s.onMat[iMat] = inId; else if (iOut >= 0) s.out[iOut] = inId; }
      log.push({ event: e, text: `Injury${inId ? ' replacement' : ' stoppage'}${e.note ? ` (${e.note})` : ''}`, period, team: e.team });
      continue;
    }
    if (kind === 'review') {
      log.push({ event: e, text: `Review: ${e.outcome === 'overturned' ? 'decision overturned' : 'decision stands'}${e.note ? ` (${e.note})` : ''}`, period, team: e.team });
      continue;
    }
    if (kind === 'timeout' && yes(e.official)) {
      log.push({ event: e, text: `Official timeout${e.reason ? ` (${e.reason})` : ''}`, period });
      continue;
    }
    if (kind === 'timeout') {
      const s = side(e.team); if (!s) continue;
      s.timeouts[period] = (s.timeouts[period] ?? 0) + 1;
      log.push({ event: e, text: 'Timeout', period, team: e.team });
      continue;
    }
  }

  // Who raids next: the other team from the last raid; a new period starts with the team that didn't raid first
  // in the previous one (toss winner decides the first raid of the match).
  const tossRaider = match?.toss_winner != null && match.toss_winner !== '' && match.toss_decision
    ? (String(match.toss_decision).toLowerCase() === 'raid' ? match.toss_winner : same(match.toss_winner, t1) ? t2 : t1) : null;
  const lastEv = [...events].reverse().find((e) => (e.kind === 'raid' && !ignored.includes(e)) || e.kind === 'period');
  let nextRaider: any;
  if (lastEv?.kind === 'raid') nextRaider = same(lastRaider, t1) ? t2 : t1;
  else if (period === 8) nextRaider = tossRaider ?? t1;
  else if (period === 9 && match?.golden_raider != null && match.golden_raider !== '') nextRaider = match.golden_raider;
  else if (period === 1) nextRaider = tossRaider ?? t1;
  else {
    const prevFirst = firstRaiderOf[period === 9 ? 2 : period - 1] ?? tossRaider ?? t1;
    nextRaider = same(prevFirst, t1) ? t2 : t1;
  }
  const a = side(t1), b = side(t2);
  const walkover = yes(match?.walkover) && match?.walkover_winner != null && match.walkover_winner !== '';
  const finished = yes(match?.finished) || yes(match?.abandoned) || walkover;
  const abandoned = yes(match?.abandoned) && !walkover;
  // Golden raid: the first team to lead in the golden-raid period wins.
  let winnerId: any = null, margin = '', tied = false;
  if (walkover) { winnerId = match.walkover_winner; margin = 'walkover'; }
  else if (finished && !abandoned) {
    if (a.score !== b.score) {
      winnerId = a.score > b.score ? t1 : t2;
      const d = Math.abs(a.score - b.score);
      margin = `${d} point${d === 1 ? '' : 's'}${period === 9 ? ' (golden raid)' : period === 8 ? ' (tie-breaker raids)' : period >= 3 ? ' (extra time)' : ''}`;
    } else tied = true;
  }
  const doOrDieNext = R.doOrDie && side(nextRaider).emptyStreak >= 2;
  return {
    rules: R, period, sides: { [String(t1)]: a, [String(t2)]: b }, a, b, raids, log, nextRaider, doOrDieNext,
    raidNo: raids.length + 1, shootout, ignored, finished, abandoned, winnerId, margin, tied, noResult: abandoned,
    started: events.length > 0 || (match?.toss_winner != null && match.toss_winner !== ''),
  };
}

// ---------- player & team statistics ----------

export type KStat = {
  raids: number; successful: number; empty: number; unsuccessful: number; raidPts: number; touchPts: number; bonusPts: number;
  superRaids: number; doOrDie: number; doOrDieWon: number; tacklePts: number; tackles: number; superTackles: number; assists: number;
  /** defender touched out by the raider = failed tackle attempt */ tackleFails: number;
  timesOut: number; greens: number; yellows: number; reds: number; matches: Set<string>;
};
const newStat = (): KStat => ({ raids: 0, successful: 0, empty: 0, unsuccessful: 0, raidPts: 0, touchPts: 0, bonusPts: 0, superRaids: 0, doOrDie: 0, doOrDieWon: 0, tacklePts: 0, tackles: 0, superTackles: 0, assists: 0, tackleFails: 0, timesOut: 0, greens: 0, yellows: 0, reds: 0, matches: new Set() });
export const totalPts = (s: KStat) => s.raidPts + s.tacklePts;
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');

/** Per-player statistics for a set of matches. */
export function playerStats(d: { matches: any[]; scores: any[]; players: any[] }, keep?: (m: any) => boolean) {
  const out: Record<string, KStat> = {};
  const st = (id: string) => (out[id] ??= newStat());
  for (const m of d.matches) {
    if (keep && !keep(m)) continue;
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    if (!evs.length) continue;
    const g = kabaddiState(evs, m, d.players);
    const mid = String(m.match_id);
    for (const r of g.raids) {
      if (r.raider) {
        const s = st(r.raider); s.matches.add(mid);
        s.raids++; s.raidPts += r.raidPts; s.touchPts += r.touchPts; if (r.bonus) s.bonusPts++;
        const won = r.raidPts > 0 || r.outs.some((x: string) => x !== r.raider);
        if (won) s.successful++; else if (r.tackled || r.outs.includes(r.raider)) s.unsuccessful++; else s.empty++;
        if (r.raidPts >= 3) s.superRaids++;
        if (r.doOrDie) { s.doOrDie++; if (won) s.doOrDieWon++; }
        if (r.outs.includes(r.raider)) s.timesOut++;
      }
      const tackler = String(r.event.tackler ?? '');
      if (r.tackled && tackler) {
        const s = st(tackler); s.matches.add(mid);
        s.tackles++; s.tacklePts += r.superTackle ? 2 : 1; if (r.superTackle) s.superTackles++;
      }
      ids(r.event.assists).forEach((x) => { const s = st(x); s.matches.add(mid); s.assists++; });
      if (!r.tackled && !yes(r.event.raider_oob)) ids(r.event.touches).forEach((x) => { const s = st(x); s.matches.add(mid); s.tackleFails++; });
      r.outs.filter((x) => x !== r.raider).forEach((x) => { const s = st(x); s.matches.add(mid); s.timesOut++; });
    }
    for (const e of evs) {
      if (e.kind === 'card' && e.player) { const s = st(String(e.player)); if (e.color === 'green') s.greens++; if (e.color === 'yellow') s.yellows++; if (e.color === 'red') s.reds++; }
    }
    // Everyone in the starting seven played.
    for (const t of [m.team1_id, m.team2_id]) startingSeven(m, t, d.players, g.rules.onMat).forEach((id) => st(id).matches.add(mid));
  }
  return out;
}

/** Super 10s (10+ raid points in a match) and High 5s (5+ tackle points) for a player. */
export function milestones(d: { matches: any[]; scores: any[]; players: any[] }, playerId: any) {
  let super10 = 0, high5 = 0;
  const games: { matchId: any; date: string; raid: number; tackle: number }[] = [];
  for (const m of d.matches) {
    const per = playerStats({ ...d, matches: [m] })[String(playerId)];
    if (!per) continue;
    if (per.raidPts >= 10) super10++;
    if (per.tacklePts >= 5) high5++;
    games.push({ matchId: m.match_id, date: String(m.match_date ?? ''), raid: per.raidPts, tackle: per.tacklePts });
  }
  games.sort((a, b) => a.date.localeCompare(b.date) || Number(a.matchId) - Number(b.matchId));
  return { super10, high5, games };
}

// ---------- summaries, results, tables ----------

export type KSummary = {
  match: any; status: 'upcoming' | 'live' | 'finished'; winnerId: any | null; margin: string; noResult: boolean; tied: boolean;
  first: { id: any; name: string; score: number }; second: { id: any; name: string; score: number }; state: ReturnType<typeof kabaddiState>;
};
export type KData = { tournaments: any[]; teams: any[]; players: any[]; matches: any[]; scores: any[] };
export const kTeamName = (d: KData, id: any) => d.teams.find((t) => same(t.team_id, id))?.team_name ?? `Team ${id}`;

export function kSummary(d: KData, m: any): KSummary {
  const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
  const g = kabaddiState(evs, m, d.players);
  const status = g.finished ? 'finished' : g.started ? 'live' : 'upcoming';
  return {
    match: m, status, winnerId: g.winnerId, margin: g.margin, noResult: g.noResult, tied: g.tied,
    first: { id: m.team1_id, name: kTeamName(d, m.team1_id), score: g.a.score },
    second: { id: m.team2_id, name: kTeamName(d, m.team2_id), score: g.b.score },
    state: g,
  };
}

export const kResultText = (d: KData, s: KSummary) =>
  s.status !== 'finished' ? (s.status === 'live' ? 'In progress' : 'Not started')
    : s.noResult ? 'No result (abandoned)' : s.winnerId == null ? 'Match tied' : `${kTeamName(d, s.winnerId)} won by ${s.margin}`;

export type KRow = { id: any; name: string; played: number; won: number; lost: number; tied: number; nr: number; points: number; scored: number; conceded: number; diff: number; nrr: number };

/**
 * Points table. PKL: win 5, tie / no result 3, loss by 7 or fewer 1, bigger loss 0. Simple: 2 / 1 / 0.
 * Ranked by points, then score difference, then points scored. (`nrr` mirrors the difference for shared code.)
 */
export function kPointsTable(d: KData, sums: KSummary[], tournamentId: any, system: 'pkl' | 'simple' = 'pkl'): KRow[] {
  const rows: Record<string, KRow> = {};
  const row = (id: any) => (rows[String(Number(id))] ??= { id, name: kTeamName(d, id), played: 0, won: 0, lost: 0, tied: 0, nr: 0, points: 0, scored: 0, conceded: 0, diff: 0, nrr: 0 });
  d.teams.filter((t) => same(t.tournament_id, tournamentId) && (!t.status || t.status === 'approved')).forEach((t) => row(t.team_id));
  const W = system === 'pkl' ? { win: 5, tie: 3, closeLoss: 1 } : { win: 2, tie: 1, closeLoss: 0 };
  for (const s of sums) {
    if (s.status !== 'finished' || !same(s.match.tournament_id, tournamentId) || s.match.stage === 'KO') continue;
    const a = row(s.first.id), b = row(s.second.id);
    a.played++; b.played++;
    if (s.noResult) { a.nr++; b.nr++; a.points += W.tie; b.points += W.tie; continue; }
    a.scored += s.first.score; a.conceded += s.second.score; b.scored += s.second.score; b.conceded += s.first.score;
    if (s.winnerId == null) { a.tied++; b.tied++; a.points += W.tie; b.points += W.tie; continue; }
    const [w, l] = same(s.winnerId, a.id) ? [a, b] : [b, a];
    w.won++; l.lost++; w.points += W.win;
    if (Math.abs(s.first.score - s.second.score) <= 7) l.points += W.closeLoss;
  }
  // Head-to-head: table points the two teams took off each other.
  const h2h = (x: KRow, y: KRow) => {
    let px = 0, py = 0;
    for (const s of sums) {
      if (s.status !== 'finished' || s.noResult || !same(s.match.tournament_id, tournamentId) || s.match.stage === 'KO') continue;
      const ids2 = [String(Number(s.first.id)), String(Number(s.second.id))];
      if (!ids2.includes(String(Number(x.id))) || !ids2.includes(String(Number(y.id)))) continue;
      if (s.winnerId == null) { px += W.tie; py += W.tie; continue; }
      const close = Math.abs(s.first.score - s.second.score) <= 7 ? W.closeLoss : 0;
      if (same(s.winnerId, x.id)) { px += W.win; py += close; } else { py += W.win; px += close; }
    }
    return py - px;
  };
  // Order: points → score difference → wins → head-to-head → points scored.
  return Object.values(rows)
    .map((r) => ({ ...r, diff: r.scored - r.conceded, nrr: r.scored - r.conceded }))
    .sort((x, y) => y.points - x.points || y.diff - x.diff || y.won - x.won || h2h(x, y) || y.scored - x.scored || x.name.localeCompare(y.name));
}

/** Match awards: best raider (raid points), best defender (tackle points), MVP (total points + super raids / tackles). */
export function kAwards(d: KData, m: any) {
  const st = playerStats({ ...d, matches: [m] });
  const rows = Object.entries(st).map(([id, s]) => ({ id, name: d.players.find((p) => same(p.player_id, id))?.player_name ?? id, s, mvp: totalPts(s) + s.superRaids + s.superTackles * 0.5 }));
  const raider = [...rows].filter((r) => r.s.raidPts > 0).sort((a, b) => b.s.raidPts - a.s.raidPts || a.s.raids - b.s.raids)[0] ?? null;
  const defender = [...rows].filter((r) => r.s.tacklePts > 0).sort((a, b) => b.s.tacklePts - a.s.tacklePts || b.s.tackles - a.s.tackles)[0] ?? null;
  const pick = m?.potm_id != null && m.potm_id !== '' ? rows.find((r) => same(r.id, m.potm_id)) : undefined;
  const mvp = pick ?? [...rows].filter((r) => totalPts(r.s) > 0).sort((a, b) => b.mvp - a.mvp)[0] ?? null;
  return { raider, defender, mvp, official: !!pick, rows };
}

/** Running score after each raid / event, for the match graph. */
export function scoreProgression(events: any[], m: any, players: any[]) {
  const out: { a: number; b: number; label: string }[] = [{ a: 0, b: 0, label: '0' }];
  for (let i = 1; i <= events.length; i++) {
    const g = kabaddiState(events.slice(0, i), m, players);
    if (events[i - 1].kind === 'raid' || !events[i - 1].kind || events[i - 1].kind === 'technical') out.push({ a: g.a.score, b: g.b.score, label: String(out.length) });
  }
  return out;
}

/**
 * Score at every 5th match minute (0, 5, … 40), using the match clock saved with each event.
 * Returns null when the scorer didn't run the clock (then use scoreProgression).
 */
export function scoreByMinute(events: any[], m: any, players: any[]) {
  const R = kabaddiRules(m);
  const minuteOf = (e: any) => {
    const p = Number(e.period ?? e.half) || 1, c = Number(e.clock);
    if (e.clock === '' || e.clock == null || isNaN(c)) return null;
    if (p === 9) return 2 * R.halfMinutes + 2 * R.extraMinutes;
    if (p >= 3) return 2 * R.halfMinutes + (p - 3) * R.extraMinutes + (R.extraMinutes * 60 - c) / 60;
    return (p - 1) * R.halfMinutes + (R.halfMinutes * 60 - c) / 60;
  };
  const scoring = events.filter((e) => e.kind === 'raid' || e.kind === 'technical' || !e.kind);
  if (!scoring.length || scoring.filter((e) => minuteOf(e) != null).length < scoring.length * 0.8) return null;
  const pts: { t: number; a: number; b: number }[] = [];
  for (let i = 1; i <= events.length; i++) {
    const e = events[i - 1], t = minuteOf(e);
    if (t == null || !(e.kind === 'raid' || e.kind === 'technical' || !e.kind)) continue;
    const g = kabaddiState(events.slice(0, i), m, players);
    pts.push({ t, a: g.a.score, b: g.b.score });
  }
  const end = Math.max(2 * R.halfMinutes, Math.ceil(Math.max(...pts.map((x) => x.t)) / 5) * 5);
  const out: { a: number; b: number; label: string }[] = [];
  for (let t = 0; t <= end; t += 5) {
    const last = [...pts].reverse().find((x) => x.t <= t + 1e-9);
    out.push({ a: last?.a ?? 0, b: last?.b ?? 0, label: String(t) });
  }
  return out;
}


/** Age in whole years on a given day (YYYY-MM-DD), or null without a date of birth. */
export function ageOn(dob: any, day: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob ?? '')), n = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m || !n) return null;
  let a = Number(n[1]) - Number(m[1]);
  if (Number(n[2]) < Number(m[2]) || (Number(n[2]) === Number(m[2]) && Number(n[3]) < Number(m[3]))) a--;
  return a;
}

/**
 * Eligibility against a tournament's category: gender (Men / Women), age (Junior under 20, Sub-junior under 16,
 * on the tournament's start date) and weight ("up to 85 kg" → 85). Missing details are flagged too.
 */
export function kCategoryIssues(t: any, players: any[]): { player: any; issue: string; hard: boolean }[] {
  const out: { player: any; issue: string; hard: boolean }[] = [];
  const day = String(t?.start_date ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const maxAge = t?.age_category === 'Junior' ? 20 : t?.age_category === 'Sub-junior' ? 16 : null;
  const maxKg = Number(/(\d+(?:\.\d+)?)/.exec(String(t?.weight_category ?? ''))?.[1]) || null;
  const sex = t?.gender_category === 'Men' ? 'Male' : t?.gender_category === 'Women' ? 'Female' : null;
  for (const p of players) {
    if (sex) {
      if (!p.gender) out.push({ player: p, issue: 'gender not set', hard: false });
      else if (p.gender !== sex) out.push({ player: p, issue: `${p.gender} player in a ${t.gender_category} event`, hard: true });
    }
    if (maxAge != null) {
      const a = ageOn(p.dob, day);
      if (a == null) out.push({ player: p, issue: 'no date of birth', hard: false });
      else if (a >= maxAge) out.push({ player: p, issue: `aged ${a}: ${t.age_category} is under ${maxAge}`, hard: true });
    }
    if (maxKg != null) {
      if (!p.weight) out.push({ player: p, issue: 'weight not entered', hard: false });
      else if (Number(p.weight) > maxKg) out.push({ player: p, issue: `${p.weight} kg: limit is ${maxKg} kg`, hard: true });
    }
  }
  return out;
}

/** A kabaddi team needs at least 7 registered players before a match can start. */
export const MIN_SQUAD = 7;
/**
 * Why a match can't start yet (empty string = ready): each team needs MIN_SQUAD players in its squad
 * and a full starting line-up on the mat (players_on_mat, 7 by default).
 */
export function kStartProblem(match: any, players: any[], teamName: (id: any) => string) {
  const R = kabaddiRules(match);
  const issues: string[] = [];
  for (const tid of [match?.team1_id, match?.team2_id]) {
    const squad = players.filter((p) => same(p.team_id, tid)).length;
    const starters = startingSeven(match, tid, players, R.onMat).length;
    if (squad < MIN_SQUAD) issues.push(`${teamName(tid)} has ${squad} player${squad === 1 ? '' : 's'}: a team needs at least ${MIN_SQUAD}.`);
    else if (starters < R.onMat) issues.push(`${teamName(tid)}: pick ${R.onMat} starters (only ${starters} chosen).`);
  }
  return issues.join('\n');
}
