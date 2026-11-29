/**
 * Volleyball rules (FIVB Official Volleyball Rules) — everything volleyball-specific lives in this file.
 * Best of 5 (or 3) sets; sets to 25, deciding set to 15, win by 2; rally scoring; the rally winner serves; a side-out rotates
 * the team (position II → I). Each set starts from that set's line-up (positions I–VI). Courts change after every set and at 8
 * in the deciding set, which has its own toss. 2 timeouts and 6 substitutions per set: a starter may leave once and return only
 * for the player who replaced them; a substitute enters once and leaves only for that starter. Exceptional (injury) substitutions
 * aren't counted; the replaced player can't return. Libero: unlimited replacements of back-row players (not counted), must leave
 * on reaching the front row, can't serve, a rally between two replacements. Sanctions: warning, penalty (point + serve to the
 * opponent), expulsion (rest of the set), disqualification (rest of the match); delay: warning, then penalty. A team that can't
 * field six loses the set (or the match) as incomplete. Video challenge: 2 unsuccessful per set. Two-legged ties with a golden set.
 * Walkover 3-0 (25-0 each set). Table: 3-0 / 3-1 → 3 · 3-2 → 2 / 1; ties: wins, match points, set ratio, point ratio, head-to-head.
 */
import { same } from './api';
import { addStat, ids, lineupOf, num, other, yes, type LogLine, type SportRules, type TRow, type TState, type TSummary, lastMatchBans, ownTeam } from './team/core';
import { base, pname } from './team/goals';

export const RALLY_HOW: [string, string][] = [['attack', 'Attack'], ['block', 'Block'], ['ace', 'Ace'], ['error', 'Opponent error']];
export const ERROR_TYPES: [string, string][] = [['serve', 'Serve error'], ['attack', 'Attack error (out / net / blocked out)'], ['reception', 'Reception error'], ['other', 'Fault (net touch, foot fault, double contact…)']];
export const VB_STATS: [string, string][] = [['dig', 'Dig'], ['reception', 'Good reception'], ['set', 'Set / assist']];
export const SANCTIONS: [string, string][] = [['yellow', 'Warning (yellow)'], ['red', 'Penalty (red): point + serve to the opponent'], ['expulsion', 'Expulsion (red + yellow together): out for the set'], ['disqualification', 'Disqualification (red + yellow apart): out for the match']];

type Court = string[]; // index 0 = position I (server) … 5 = position VI; back row = 0, 4, 5

function vbState(events: any[], match: any, d: any): TState {
  const bestOf = num(match?.best_of) === 3 ? 3 : 5, need = Math.ceil(bestOf / 2);
  const target = num(match?.set_points) || 25, tbTarget = num(match?.tiebreak_points) || 15;
  const t1 = match?.team1_id, t2 = match?.team2_id, T1 = String(t1), T2 = String(t2);
  const first = match?.first_server != null && match.first_server !== '' ? match.first_server : t1;
  const sets: { a: number; b: number; winner: any; golden?: boolean; incomplete?: any }[] = [{ a: 0, b: 0, winner: null }];
  const stats: TState['stats'] = {}, log: LogLine[] = [];
  const totals: Record<string, Record<string, number>> = { [T1]: {}, [T2]: {} };
  const squad = (t: string) => (d.players ?? []).filter((p: any) => same(p.team_id, t));
  const liberos = (t: string) => squad(t).filter((p: any) => p.position === 'Libero').map((p: any) => String(p.player_id)).slice(0, 2);
  const matchLineup = (t: any) => lineupOf(match, t, (d.players ?? []).filter((p: any) => p.position !== 'Libero'), 6);
  const setLineup: Record<string, Court> = { [T1]: matchLineup(t1), [T2]: matchLineup(t2) };
  const court: Record<string, Court> = { [T1]: [...setLineup[T1]], [T2]: [...setLineup[T2]] };
  const tracked = court[T1].length === 6 && court[T2].length === 6;
  // per-set substitution bookkeeping
  let pair: Record<string, Record<string, string>> = {}, returned: Record<string, string[]> = {}, subsIn: Record<string, string[]> = {}, subsOut: Record<string, string[]> = {};
  let subCount: Record<string, number> = {}, toCount: Record<string, number> = {}, chalLost: Record<string, number> = {}, expelled: Record<string, string[]> = {};
  const dq: string[] = [], excluded: string[] = [], must: Record<string, string[]> = { [T1]: [], [T2]: [] };
  const libOn: Record<string, { libero: string; replaced: string } | null> = { [T1]: null, [T2]: null };
  const libLast: Record<string, number> = { [T1]: -1, [T2]: -1 };
  const delays: Record<string, number> = {};
  const rot: Record<string, number> = { [T1]: 0, [T2]: 0 };
  let server: any = first, done = false, switched = false, rallies = 0, goldenNeeded = false, tieWinner: any = null;
  const won = (t: any) => sets.filter((x) => x.winner != null && !x.golden && same(x.winner, t)).length;
  const ts = (t: any, k: string, n = 1) => { const r = (totals[String(t)] ??= {}); r[k] = (r[k] ?? 0) + n; };
  const ignore = (e: any, w: string) => log.push({ event: e, text: `Not counted: ${w}`, team: e.team, period: sets.length });
  const resetSet = () => {
    pair = { [T1]: {}, [T2]: {} }; returned = { [T1]: [], [T2]: [] }; subsIn = { [T1]: [], [T2]: [] }; subsOut = { [T1]: [], [T2]: [] };
    subCount = {}; toCount = {}; chalLost = {}; expelled = { [T1]: [], [T2]: [] }; libOn[T1] = null; libOn[T2] = null; libLast[T1] = -1; libLast[T2] = -1;
    must[T1] = []; must[T2] = []; rot[T1] = 0; rot[T2] = 0;
    for (const t of [T1, T2]) court[t] = [...setLineup[t]].map((p) => p);
  };
  resetSet();
  const unavailable = (t: string, p: string) => dq.includes(p) || excluded.includes(p) || (expelled[t] ?? []).includes(p);
  /** players who may legally come on for `out` in a regular substitution this set */
  const legalIn = (t: string, out: string): string[] => {
    if (!tracked || !court[t].includes(out) || liberos(t).includes(out)) return [];
    if ((subCount[t] ?? 0) >= 6) return [];
    const starters = setLineup[t];
    const starterFor = Object.keys(pair[t]).find((s) => pair[t][s] === out && !returned[t].includes(s));
    if (starterFor) return unavailable(t, starterFor) ? [] : [starterFor]; // a substitute leaves only for the starter they replaced
    if (starters.includes(out) && !pair[t][out]) {
      return squad(t).map((p: any) => String(p.player_id)).filter((p: string) => !starters.includes(p) && !court[t].includes(p) && !liberos(t).includes(p) && !subsIn[t].includes(p) && !unavailable(t, p));
    }
    return [];
  };
  const removeLibero = (t: string, why: string) => {
    const L = libOn[t]; if (!L) return;
    court[t] = court[t].map((p) => (p === L.libero ? L.replaced : p)); libOn[t] = null;
    log.push({ event: { kind: 'libero' }, text: `${pname(d, L.replaced)} back for the libero ${pname(d, L.libero)} (${why})`, team: t, period: sets.length });
  };
  const rotate = (t: string) => {
    rot[t] = (rot[t] + 1) % 6;
    if (tracked) {
      court[t] = [...court[t].slice(1), court[t][0]];
      const L = libOn[t]; if (L && court[t].indexOf(L.libero) === 3) removeLibero(t, 'libero reached the front row');
    }
  };
  const winSet = (W: any) => {
    const st = sets[sets.length - 1]; st.winner = W;
    log.push({ event: { kind: 'set' }, text: `${st.golden ? 'Golden set' : `Set ${sets.length}`} to ${d.teams?.find((x: any) => same(x.team_id, W))?.team_name ?? (same(W, t1) ? 'A' : 'B')}: ${st.a}-${st.b}`, team: W, period: sets.length });
    if (st.golden) { done = true; tieWinner = W; return; }
    if (won(W) >= need) {
      done = true;
      if (goldenNeeded === false && legPoints) { const g = legPoints(W); if (g === 'golden') { goldenNeeded = true; done = false; sets.push({ a: 0, b: 0, winner: null, golden: true }); resetSet(); server = match?.golden_server || first; log.push({ event: { kind: 'set' }, text: 'Two-legged tie level on match points: golden set to 15', period: sets.length }); } else tieWinner = g; }
      return;
    }
    sets.push({ a: 0, b: 0, winner: null }); switched = false; resetSet();
    log.push({ event: { kind: 'switch' }, text: 'Teams change courts', period: sets.length });
    const n = sets.length;
    server = n === bestOf && match?.deciding_server ? match.deciding_server : n % 2 === 1 ? first : same(first, t1) ? t2 : t1;
  };
  const point = (W: any, e: any, text: string) => {
    if (done) return;
    const st = sets[sets.length - 1], deciding = sets.length === bestOf || !!st.golden;
    if (same(W, t1)) st.a++; else st.b++;
    rallies++; ts(W, 'pts');
    if (!same(W, server)) { rotate(String(W)); server = W; } // side-out: rotate and serve
    log.push({ event: e, text: `${text} (${st.a}-${st.b})`, team: W, period: sets.length });
    if (deciding && !switched && Math.max(st.a, st.b) === 8) { switched = true; log.push({ event: { kind: 'switch' }, text: 'Teams change courts at 8', period: sets.length }); }
    const goal = deciding ? tbTarget : target, me = same(W, t1) ? st.a : st.b, op = same(W, t1) ? st.b : st.a;
    if (me >= goal && me - op >= 2) winSet(W);
  };
  /** an incomplete team loses the set: the opponent is given the points it needs */
  const incomplete = (team: any, e: any, scope: string) => {
    const W = other(match, team);
    const go = () => {
      const st = sets[sets.length - 1], deciding = sets.length === bestOf || !!st.golden, goal = deciding ? tbTarget : target;
      const lo = same(team, t1) ? st.a : st.b, need2 = Math.max(goal, lo + 2);
      if (same(W, t1)) st.a = need2; else st.b = need2;
      st.incomplete = team; winSet(W);
    };
    log.push({ event: e, text: `Team incomplete: ${scope === 'match' ? 'loses the match' : 'loses the set'}`, team, period: sets.length });
    go(); if (scope === 'match') while (!done) go();
  };
  // two-legged ties: match points over both legs decide; level → golden set
  let legPoints: ((W: any) => any) | null = null;
  if (match?.first_leg_id != null && match.first_leg_id !== '' && d.matches && d.scores) {
    const l1 = d.matches.find((m: any) => same(m.match_id, match.first_leg_id));
    if (l1) {
      const g1 = vbState(d.scores.filter((x: any) => same(x.match_id, l1.match_id)), { ...l1, first_leg_id: '' }, { ...d, matches: null });
      if (g1.finished && g1.winnerId != null) {
        const mp = (wonSets: number, lostSets: number) => (wonSets > lostSets ? (lostSets === need - 1 ? 2 : 3) : wonSets === need - 1 ? 1 : 0);
        legPoints = (W: any) => {
          const s1 = (t: any) => (same(t, l1.team1_id) ? g1.a.score : g1.b.score);
          const pA = mp(s1(t1), s1(t2)) + mp(won(t1), won(t2)), pB = mp(s1(t2), s1(t1)) + mp(won(t2), won(t1));
          return pA === pB ? 'golden' : pA > pB ? t1 : t2;
        };
      }
    }
  }

  for (let e of events) {

    // an event for a team that isn't in this match (old / damaged data) is ignored, never a crash

    if (e == null || typeof e !== 'object') continue;

    if (e.kind && !['rally'].includes(String(e.kind)) && e.team !== undefined) {

      const tm = ownTeam(match, e.team);

      if (tm == null) continue;

      e = { ...e, team: tm };

    }

    if (e.kind === 'rally') { const w = ownTeam(match, e.winner); if (w == null) continue; e = { ...e, winner: w }; }
    const k = String(e.kind ?? ''), T = String(e.team ?? '');
    if (!k) { if (num(e.points) > 0 && e.team_id != null) point(e.team_id, e, 'Point'); continue; }
    if (done && k !== 'card') continue;
    if (k === 'lineup') {
      const st = sets[sets.length - 1]; const l = ids(e.players);
      if (st.a + st.b > 0) { ignore(e, 'a set line-up must be given before the first rally'); continue; }
      if (l.length !== 6) { ignore(e, 'a line-up needs 6 players'); continue; }
      setLineup[T] = l; court[T] = [...l];
      log.push({ event: e, text: `Line-up for ${st.golden ? 'the golden set' : `set ${sets.length}`}: ${l.map((p) => pname(d, p)).join(', ')}`, team: e.team, period: sets.length }); continue;
    }
    if (k === 'rally') {
      const p = e.player;
      if (e.how === 'attack') { addStat(stats, p, 'kills'); addStat(stats, p, 'pts'); ts(e.winner, 'kills'); }
      if (e.how === 'block') { addStat(stats, p, 'blocks'); addStat(stats, p, 'pts'); ts(e.winner, 'blocks'); }
      if (e.how === 'ace') { addStat(stats, p, 'aces'); addStat(stats, p, 'pts'); ts(e.winner, 'aces'); }
      if (e.how === 'error') {
        const loser = other(match, e.winner), et = String(e.err ?? 'other');
        ts(loser, `err_${et}`); ts(loser, 'errors');
        if (e.player) { addStat(stats, p, 'errors'); addStat(stats, p, `err_${et}`); }
      }
      point(e.winner, e, `Point${e.how ? ` · ${e.how === 'error' ? `opponent ${ERROR_TYPES.find(([x]) => x === e.err)?.[1]?.toLowerCase() ?? 'error'}` : e.how}` : ''}${p && e.how !== 'error' ? ` · ${pname(d, p)}` : ''}`);
      continue;
    }
    if (k === 'stat') { addStat(stats, e.player, String(e.stat) === 'dig' ? 'digs' : String(e.stat) === 'set' ? 'sets' : 'receptions'); ts(e.team, String(e.stat)); log.push({ event: e, text: `${VB_STATS.find(([x]) => x === e.stat)?.[1] ?? e.stat}${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: e.team, period: sets.length }); continue; }
    if (k === 'card') {
      const pid = String(e.player ?? ''), color = String(e.color);
      log.push({ event: e, text: `${SANCTIONS.find(([x]) => x === color)?.[0] === 'yellow' ? 'Warning' : color === 'red' ? 'Penalty' : color === 'expulsion' ? 'Expulsion' : color === 'disqualification' ? 'Disqualification' : color.toUpperCase()} · ${pname(d, pid) || e.official || 'team'}`, team: e.team, period: sets.length });
      if (done) continue;
      ts(e.team, color);
      if (color === 'red') point(other(match, e.team), e, 'Penalty point');
      if ((color === 'expulsion' || color === 'disqualification') && pid) {
        if (color === 'expulsion') (expelled[T] ??= []).push(pid); else { dq.push(pid); addStat(stats, pid, 'dq'); }
        if (libOn[T]?.libero === pid) removeLibero(T, 'libero sanctioned');
        else if (tracked && court[T]?.includes(pid)) must[T].push(pid);
      }
      continue;
    }
    if (k === 'delay') {
      delays[T] = (delays[T] ?? 0) + 1;
      if (delays[T] === 1) log.push({ event: e, text: 'Delay warning', team: e.team, period: sets.length });
      else point(other(match, e.team), e, 'Delay penalty');
      continue;
    }
    if (k === 'timeout') {
      if ((toCount[T] ?? 0) >= 2) { ignore(e, 'both timeouts of this set used'); continue; }
      toCount[T] = (toCount[T] ?? 0) + 1; ts(e.team, 'timeouts');
      log.push({ event: e, text: 'Timeout', team: e.team, period: sets.length }); continue;
    }
    if (k === 'challenge') {
      if ((chalLost[T] ?? 0) >= 2) { ignore(e, 'no video challenges left in this set'); continue; }
      if (!yes(e.success)) chalLost[T] = (chalLost[T] ?? 0) + 1;
      ts(e.team, 'challenges');
      log.push({ event: e, text: `Video challenge ${yes(e.success) ? 'successful: correct the rally (delete it and record the right one)' : 'unsuccessful'}${e.note ? ` (${e.note})` : ''}`, team: e.team, period: sets.length }); continue;
    }
    if (k === 'libero') {
      const L = String(e.libero ?? ''), P = String(e.player ?? '');
      if (!tracked) { log.push({ event: e, text: `Libero ${pname(d, L)} for ${pname(d, P)}`, team: e.team, period: sets.length }); continue; }
      if (!liberos(T).includes(L)) { ignore(e, `${pname(d, L)} is not a registered libero`); continue; }
      if (unavailable(T, L)) { ignore(e, `${pname(d, L)} is sanctioned`); continue; }
      if (libLast[T] === rallies && rallies > 0) { ignore(e, 'a rally must be played between two libero replacements'); continue; }
      if (e.dir === 'out') {
        if (libOn[T]?.libero !== L) { ignore(e, `${pname(d, L)} is not on court`); continue; }
        removeLibero(T, 'replacement'); libLast[T] = rallies; continue;
      }
      const cur = libOn[T];
      if (cur && cur.libero !== L) { // the second libero replaces the first
        court[T] = court[T].map((p) => (p === cur.libero ? L : p)); libOn[T] = { libero: L, replaced: cur.replaced }; libLast[T] = rallies;
        log.push({ event: e, text: `Libero ${pname(d, L)} for libero ${pname(d, cur.libero)}`, team: e.team, period: sets.length }); continue;
      }
      if (cur) { ignore(e, 'the libero is already on court'); continue; }
      const idx = court[T].indexOf(P);
      if (idx < 0) { ignore(e, `${pname(d, P)} is not on court`); continue; }
      if (![0, 4, 5].includes(idx)) { ignore(e, 'the libero may only replace a back-row player'); continue; }
      if (idx === 0 && same(server, e.team)) { ignore(e, 'the libero can\'t serve'); continue; }
      court[T][idx] = L; libOn[T] = { libero: L, replaced: P }; libLast[T] = rallies;
      log.push({ event: e, text: `Libero ${pname(d, L)} in for ${pname(d, P)}`, team: e.team, period: sets.length }); continue;
    }
    if (k === 'sub') {
      const outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      if (!tracked) { subCount[T] = (subCount[T] ?? 0) + 1; ts(e.team, 'subs'); log.push({ event: e, text: `Substitution · ${pname(d, inId)} for ${pname(d, outId)}`, team: e.team, period: sets.length }); continue; }
      if (yes(e.exceptional)) {
        if (!court[T].includes(outId) || liberos(T).includes(inId) || court[T].includes(inId) || unavailable(T, inId)) { ignore(e, 'exceptional substitution: a non-libero player not on court for one on court'); continue; }
        court[T] = court[T].map((p) => (p === outId ? inId : p)); excluded.push(outId); must[T] = must[T].filter((p) => p !== outId);
        log.push({ event: e, text: `Exceptional substitution (injury) · ${pname(d, inId)} for ${pname(d, outId)} (not counted; ${pname(d, outId)} can't return)`, team: e.team, period: sets.length }); continue;
      }
      if ((subCount[T] ?? 0) >= 6) { ignore(e, 'all 6 substitutions of this set used'); continue; }
      if (!legalIn(T, outId).includes(inId)) { ignore(e, `${pname(d, inId)} can't replace ${pname(d, outId)}: a starter returns only for the player who replaced them, a substitute enters once per set`); continue; }
      const starters = setLineup[T];
      if (starters.includes(outId)) { pair[T][outId] = inId; subsIn[T].push(inId); } else { returned[T].push(inId); subsOut[T].push(outId); }
      court[T] = court[T].map((p) => (p === outId ? inId : p)); must[T] = must[T].filter((p) => p !== outId);
      subCount[T] = (subCount[T] ?? 0) + 1; ts(e.team, 'subs');
      log.push({ event: e, text: `Substitution · ${pname(d, inId)} for ${pname(d, outId)}`, team: e.team, period: sets.length }); continue;
    }
    if (k === 'incomplete') { incomplete(e.team, e, String(e.scope ?? 'set')); continue; }
  }

  const B = base(match);
  let winnerId: any = null, how = '';
  const finished = done || B.finished;
  if (B.walkover) {
    winnerId = match.walkover_winner; how = 'walkover';
    if (sets.every((x) => x.a + x.b === 0)) { sets.length = 0; for (let i = 0; i < need; i++) sets.push(same(winnerId, t1) ? { a: 25, b: 0, winner: t1 } : { a: 0, b: 25, winner: t2 }); }
  } else if (B.abandoned) how = 'abandoned';
  else if (done) { winnerId = tieWinner ?? (won(t1) > won(t2) ? t1 : t2); if (sets.some((x) => x.golden)) how = 'golden set'; else if (sets.some((x) => x.incomplete != null)) how = 'incomplete'; else if (tieWinner != null && !same(tieWinner, won(t1) > won(t2) ? t1 : t2)) how = 'aggregate'; }
  const cur = sets[sets.length - 1];
  const shown = sets.filter((x) => x.a + x.b > 0 || x.winner != null);
  const pointsFor = (t: any) => shown.reduce((s, x) => s + (same(t, t1) ? x.a : x.b), 0);
  return {
    a: { id: t1, score: won(t1), points: cur?.a ?? 0, totalPoints: pointsFor(t1) }, b: { id: t2, score: won(t2), points: cur?.b ?? 0, totalPoints: pointsFor(t2) },
    period: sets.length, periodLabel: cur?.golden ? 'Golden set' : `Set ${sets.length}`,
    started: events.length > 0 || (match?.toss_winner != null && match.toss_winner !== ''), finished, winnerId, tied: false, how, log, stats,
    line: shown.map((x, i) => ({ label: x.golden ? 'GS' : `Set ${i + 1}`, a: x.a, b: x.b })),
    x: {
      sets, server, serverPlayer: tracked ? court[String(server)]?.[0] ?? '' : '', need, bestOf, deciding: sets.length === bestOf || !!cur?.golden, golden: !!cur?.golden,
      rot: { ...rot }, court: tracked ? court : null, onField: tracked ? court : null, libOn, liberos: { [T1]: liberos(T1), [T2]: liberos(T2) }, libLastOk: { [T1]: libLast[T1] !== rallies || rallies === 0, [T2]: libLast[T2] !== rallies || rallies === 0 },
      must, dq, excluded, expelled, totals, delays, rallies, setStarted: (cur?.a ?? 0) + (cur?.b ?? 0) > 0,
      legalIn, timeoutsLeft: { [T1]: Math.max(0, 2 - (toCount[T1] ?? 0)), [T2]: Math.max(0, 2 - (toCount[T2] ?? 0)) },
      subsLeft: { [T1]: Math.max(0, 6 - (subCount[T1] ?? 0)), [T2]: Math.max(0, 6 - (subCount[T2] ?? 0)) },
      challengesLeft: { [T1]: Math.max(0, 2 - (chalLost[T1] ?? 0)), [T2]: Math.max(0, 2 - (chalLost[T2] ?? 0)) },
    },
    detail: `${shown.map((x) => `${x.a}-${x.b}`).join(', ')}${how === 'walkover' ? ' (walkover)' : how === 'golden set' ? ' (golden set)' : ''}`,
  };
}

// ---------- table ----------

/** FIVB: matches won, match points, set ratio, point ratio, then the result between the two teams. */
function rankTable(list: TRow[], done: TSummary[]): TRow[] {
  const pts: Record<string, [number, number]> = {};
  for (const s of done) for (const side of ['a', 'b'] as const) {
    const id = String(Number(side === 'a' ? s.first.id : s.second.id)), me = side === 'a' ? s.state.a : s.state.b, op = side === 'a' ? s.state.b : s.state.a;
    const r = (pts[id] ??= [0, 0]); r[0] += me.totalPoints ?? 0; r[1] += op.totalPoints ?? 0;
  }
  const ratio = (f: number, a: number) => (a === 0 ? (f > 0 ? Infinity : 0) : f / a);
  const pr = (r: TRow) => { const p = pts[String(Number(r.id))] ?? [0, 0]; return ratio(p[0], p[1]); };
  const h2h = (x: TRow, y: TRow) => {
    const m = [...done].reverse().find((s) => [String(Number(s.first.id)), String(Number(s.second.id))].sort().join() === [String(Number(x.id)), String(Number(y.id))].sort().join());
    return !m || m.winnerId == null ? 0 : same(m.winnerId, x.id) ? -1 : 1;
  };
  return list.sort((x, y) => y.won - x.won || y.points - x.points || ratio(y.f, y.a) - ratio(x.f, x.a) || pr(y) - pr(x) || h2h(x, y) || x.name.localeCompare(y.name));
}

// ---------- bans ----------

export function vbBans(d: { tournaments?: any[]; matches: any[]; scores: any[] }, match: any): Record<string, string> {
  return lastMatchBans(d, match, (e) => e.kind === 'card' && e.color === 'disqualification', 'Disqualified last match', 'dq_ban');
}

// ---------- summary ----------

export function vbTeamRows(g: TState, team: any): (string | number)[] {
  const r = g.x.totals?.[String(team)] ?? {}, s = same(team, g.a.id) ? g.a : g.b;
  return [s.totalPoints ?? 0, r.kills ?? 0, r.blocks ?? 0, r.aces ?? 0, r.err_serve ?? 0, r.err_attack ?? 0, (r.err_reception ?? 0) + (r.err_other ?? 0), r.dig ?? 0, r.reception ?? 0, r.timeouts ?? 0, r.subs ?? 0, r.challenges ?? 0];
}
const ROW_LABELS = ['Points', 'Attack points', 'Block points', 'Aces', 'Serve errors', 'Attack errors', 'Other errors', 'Digs', 'Good receptions', 'Timeouts', 'Substitutions', 'Video challenges'];
const isoPlus = (ymd: string, days: number) => { const x = new Date(`${ymd}T00:00:00`); x.setDate(x.getDate() + days); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export const VOLLEYBALL: SportRules = {
  id: 'volleyball', name: 'Volleyball', unit: 'sets', positions: ['Setter', 'Outside hitter', 'Opposite', 'Middle blocker', 'Libero'], onField: 6, squadMin: 6, squadMax: 14,
  rules: [
    { key: 'best_of', label: 'Sets', def: '5', options: [['5', 'Best of 5'], ['3', 'Best of 3']] },
    { key: 'set_points', label: 'Points per set', def: '25', numeric: true },
    { key: 'tiebreak_points', label: 'Deciding set to', def: '15', numeric: true },
  ],
  rulesSummary: (m) => `Best of ${m?.best_of || 5} · sets to ${m?.set_points || 25}, deciding set to ${m?.tiebreak_points || 15} · win by 2`,
  draws: false, tableNote: 'FIVB: 3-0 or 3-1 win 3 pts · 3-2 win 2 · 2-3 loss 1 · other losses 0 (best of 3: 2-0 = 3, 2-1 = 2/1). Ties: matches won, match points, set ratio, point ratio, then the match between them.',
  tablePoints: (s, side) => {
    if (s.winnerId == null) return 0;
    const me = side === 'a' ? s.first : s.second, op = side === 'a' ? s.second : s.first, won = same(s.winnerId, me.id);
    if (s.state.how === 'walkover') return won ? 3 : 0;
    const close = Math.min(me.score, op.score) === Math.max(me.score, op.score) - 1; // 3-2 / 2-1
    return won ? (close ? 2 : 3) : close ? 1 : 0;
  },
  forAgainst: (s, side) => (side === 'a' ? [s.first.score, s.second.score] : [s.second.score, s.first.score]),
  stats: [{ key: 'pts', label: 'Points', best: true }, { key: 'kills', label: 'Attack points' }, { key: 'blocks', label: 'Block points' }, { key: 'aces', label: 'Aces' }, { key: 'digs', label: 'Digs' }, { key: 'receptions', label: 'Receptions' }, { key: 'err_serve', label: 'Serve errors' }, { key: 'err_attack', label: 'Attack errors' }, { key: 'errors', label: 'Errors' }],
  state: (events, match, d) => vbState(events, match, d),
  rankTable: (rows, done) => rankTable(rows, done),
  banned: (d, m) => vbBans(d, m),
  resultNote: (s) => (s.state.how === 'golden set' ? ' (golden set)' : s.state.how === 'incomplete' ? ' (opponent incomplete)' : s.state.how === 'aggregate' ? ' (on match points over two legs)' : ''),
  tournamentFields: [
    { key: 'ko_legs', label: 'Knockout ties', def: '1', options: [['1', 'Single match'], ['2', 'Two legs (match points; golden set if level; final is one match)']], show: (f) => f !== 'league' },
    { key: 'dq_ban', label: 'Disqualified players', def: 'yes', options: [['yes', "Banned for the team's next match"], ['no', 'No automatic ban']] },
  ],
  createKnockout: async (m, t, add) => {
    if (Number(t?.ko_legs) !== 2 || m.ko_name === 'Final') return add(m);
    const l1 = await add({ ...m, stage: 'KO1', team1_id: m.team2_id, team2_id: m.team1_id, ko_name: `${m.ko_name} · 1st leg` });
    return add({ ...m, first_leg_id: Number(l1.match_id), ko_name: `${m.ko_name} · 2nd leg`, match_date: isoPlus(m.match_date, 7) });
  },
  summaryTables: (s) => [{ title: 'Team stats', head: ['', s.first.name, s.second.name], rows: ROW_LABELS.map((l, i) => [l, vbTeamRows(s.state, s.first.id)[i], vbTeamRows(s.state, s.second.id)[i]]) }],
};
