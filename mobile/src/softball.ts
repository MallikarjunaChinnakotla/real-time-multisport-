/**
 * Softball rules (WBSC fastpitch) — everything softball-specific lives in this file.
 * 7 innings, 3 outs; the home team (chosen at the toss) bats second. Run-ahead rule (20 after 3, 15 after 4, 7 after 5).
 * Walk-off: the game ends when the home team takes the lead in its last half-inning — only the runs needed count, except on a
 * home run. Tie-breaker from the 8th: the batter due to bat last that half-inning starts on 2nd. Balls / strikes / pitch counts;
 * dropped third strike; illegal pitch (ball + runners advance). Substitutions: a starter may leave and re-enter once, in the same
 * batting-order spot; substitutes can't re-enter; DP/FLEX. Pitchers' lines with earned runs; 3 charged conferences in 7 innings
 * (+1 per extra inning). Ejections carry a ban. Walkover 7-0. Table: win % → head-to-head → TQB → ER-TQB → batting average.
 */
import { same } from './api';
import { addStat, lineupOf, num, sideOf, type LogLine, type SportRules, type TRow, type TState, type TSummary, lastMatchBans, ownTeam } from './team/core';
import { base, pname } from './team/goals';

export const PA_RESULTS: [string, string][] = [['1B', 'Single'], ['2B', 'Double'], ['3B', 'Triple'], ['HR', 'Home run'], ['BB', 'Walk'], ['IBB', 'Intentional walk'], ['HBP', 'Hit by pitch'], ['K', 'Strikeout'], ['OUT', 'Out (ground / fly)'], ['SF', 'Sacrifice fly'], ['SH', 'Sacrifice bunt'], ['FC', "Fielder's choice"], ['E', 'Reached on error'], ['DP', 'Double play'], ['TP', 'Triple play'], ['KD', 'Strikeout, reached (dropped 3rd strike)']];
export const PITCHES: [string, string][] = [['ball', 'Ball'], ['called', 'Strike (looking)'], ['swinging', 'Strike (swinging)'], ['foul', 'Foul']];
export const RUNNER_ACTIONS: [string, string][] = [['sb', 'Stolen base'], ['cs', 'Caught stealing'], ['play', 'Advanced on the play'], ['score', 'Scored on the play'], ['wp', 'Wild pitch'], ['pb', 'Passed ball'], ['err', 'Advanced on an error'], ['pickoff', 'Picked off'], ['out', 'Out on the play']];
const FORFEIT = 7;
const IN_PLAY = ['1B', '2B', '3B', 'HR', 'OUT', 'SF', 'SH', 'FC', 'E', 'DP', 'TP'];

type Runner = { id: string; earned: boolean; resp: string };

function sbState(events: any[], match: any, d: any): TState {
  const innings = num(match?.innings) || 7, mercy = match?.mercy !== 'No', tbreak = match?.tiebreaker !== 'No';
  const t1 = match?.team1_id, t2 = match?.team2_id;
  const has = (v: any) => v != null && v !== '';
  // home team: chosen at the toss (winner picks home or away); without a toss team 2 is home
  const home = has(match?.toss_winner) ? (match.toss_choice === 'home' ? match.toss_winner : match.toss_choice === 'away' ? (same(match.toss_winner, t1) ? t2 : t1) : t2) : t2;
  const vis = same(home, t1) ? t2 : t1;
  const key = (t: any): 'a' | 'b' => (sideOf(match, t) === 'a' ? 'a' : 'b');
  const runs: { a: number; b: number }[] = [{ a: 0, b: 0 }], hits = { a: 0, b: 0 }, errors = { a: 0, b: 0 };
  const stats: TState['stats'] = {}, log: LogLine[] = [];
  const team: Record<string, { lob: number; outs: number; er: number; h: number; ab: number; conf: number }> = { [String(t1)]: { lob: 0, outs: 0, er: 0, h: 0, ab: 0, conf: 0 }, [String(t2)]: { lob: 0, outs: 0, er: 0, h: 0, ab: 0, conf: 0 } };
  const players = (t: any) => (d.players ?? []).filter((p: any) => same(p.team_id, t));
  const order: Record<string, string[]> = {}, spotOf: Record<string, number> = {}, starters: Record<string, string[]> = {};
  const left: string[] = [], reentered: string[] = [], removed: string[] = [], played: string[] = [], ejected: string[] = [];
  const pitcher: Record<string, string> = {}, flex: Record<string, string> = {}, dp: Record<string, string> = {}, must: Record<string, string[]> = {};
  for (const t of [t1, t2]) {
    const T = String(t), side = same(t, t1) ? 'team1' : 'team2';
    order[T] = lineupOf(match, t, d.players ?? [], 9);
    flex[T] = String(match?.[`${side}_flex`] ?? ''); dp[T] = String(match?.[`${side}_dp`] ?? '');
    starters[T] = [...order[T], ...(flex[T] ? [flex[T]] : [])];
    order[T].forEach((p, i) => { spotOf[p] = i; played.push(p); });
    if (flex[T]) { played.push(flex[T]); if (dp[T] && order[T].includes(dp[T])) spotOf[flex[T]] = order[T].indexOf(dp[T]); }
    const pp = String(match?.[`${side}_pitcher`] ?? '') || starters[T].find((p) => players(t).find((x: any) => same(x.player_id, p))?.position === 'Pitcher') || '';
    pitcher[T] = pp; must[T] = [];
  }
  const spot: Record<string, number> = { [String(t1)]: 0, [String(t2)]: 0 };
  let inning = 1, top = true, outs = 0, bases: (Runner | null)[] = [null, null, null], done = false, how = '', balls = 0, strikes = 0, skippedBottom = false;
  let lastBatter = '', hrPlay = false;
  const bat = () => (top ? vis : home), fld = () => (top ? home : vis);
  const total = (t: any) => runs.reduce((n, r) => n + r[key(t)], 0);
  const P = () => pitcher[String(fld())] || '';
  const pstat = (k: string, n = 1) => { const p = P(); if (p) addStat(stats, p, k, n); };
  // walk-off: in the home team's last half-inning only the runs needed count (all of them on a home run)
  const walkoffCap = () => !top && inning >= innings && total(home) > total(vis) && !hrPlay;
  const score = (r: Runner | null, rbiTo?: string) => {
    if (!r || done) return;
    if (walkoffCap()) return;
    runs[inning - 1][key(bat())]++;
    if (r.id && r.id !== 'TB') addStat(stats, r.id, 'r');
    if (rbiTo) addStat(stats, rbiTo, 'rbi');
    if (r.resp) { addStat(stats, r.resp, 'p_r'); if (r.earned) addStat(stats, r.resp, 'p_er'); }
    if (r.earned) team[String(bat())].er++;
  };
  const leadOff = () => spot[String(bat())] % Math.max(1, order[String(bat())].length);
  const startHalf = () => {
    outs = 0; balls = 0; strikes = 0; bases = [null, null, null];
    if (tbreak && inning > innings) {
      const o = order[String(bat())], n = o.length;
      const id = n ? o[(leadOff() - 1 + n) % n] : 'TB';
      bases[1] = { id, earned: false, resp: P() }; // treated like reaching on an error: the run is unearned
      log.push({ event: { kind: 'tb' }, text: `Tie-breaker: ${pname(d, id) || 'runner'} starts on 2nd`, team: bat(), period: inning });
    }
  };
  const checkEnd = (midHalf: boolean) => {
    const A = total(vis), Hm = total(home), lead = Math.abs(A - Hm);
    if (!top && inning >= innings && Hm > A) { done = true; how = midHalf ? 'walk-off' : how; return true; }
    const margin = inning >= 5 ? 7 : inning >= 4 ? 15 : inning >= 3 ? 20 : 0;
    if (mercy && !midHalf && margin && lead >= margin && ((top && Hm > A) || !top)) { done = true; how = 'mercy'; if (top) skippedBottom = true; return true; }
    if (mercy && midHalf && !top && margin && Hm - A >= margin) { done = true; how = 'mercy'; return true; }
    return false;
  };
  const endHalf = () => {
    const B = String(bat());
    team[B].lob += bases.filter(Boolean).length; team[B].outs += 3;
    log.push({ event: { kind: 'half' }, text: `End of ${top ? 'top' : 'bottom'} ${inning} · ${total(vis)}-${total(home)}${bases.some(Boolean) ? ` · ${bases.filter(Boolean).length} left on base` : ''}`, period: inning });
    if (checkEnd(false)) return;
    if (top) {
      if (inning >= innings && total(home) > total(vis)) { done = true; skippedBottom = true; return; }
      top = false;
    } else {
      if (inning >= innings && total(vis) !== total(home)) { done = true; return; }
      inning++; top = true; runs.push({ a: 0, b: 0 });
    }
    startHalf();
  };
  const addOut = (n = 1) => { outs += n; pstat('p_outs', Math.min(n, 3 - (outs - n))); if (outs >= 3) endHalf(); };
  const nextBatter = () => { spot[String(bat())]++; balls = 0; strikes = 0; };
  const ignore = (e: any, w: string) => log.push({ event: e, text: `Not counted: ${w}`, team: e.team, period: inning });

  /** a plate appearance (also produced by ball four / strike three) */
  const plate = (e: any, r0: string, batterIn: string) => {
    let r = r0;
    const batter = batterIn || order[String(bat())][leadOff()] || '';
    lastBatter = batter; hrPlay = r === 'HR';
    const runners = bases.filter(Boolean).length;
    if ((r === 'SF' || r === 'SH') && outs >= 2) r = 'OUT';
    if (r === 'DP' && (runners === 0 || outs >= 2)) r = 'OUT';
    if (r === 'TP' && (runners < 2 || outs > 0)) r = runners >= 1 && outs <= 1 ? 'DP' : 'OUT';
    const side = key(bat()), T = String(bat());
    addStat(stats, batter, 'pa'); pstat('p_bf');
    if (IN_PLAY.includes(r) || ['K', 'KD', 'BB', 'HBP'].includes(r)) if (!e._fromPitch) pstat('p_pitches');
    const ab = !['BB', 'IBB', 'HBP', 'SF', 'SH'].includes(r);
    if (ab) { addStat(stats, batter, 'ab'); team[T].ab++; }
    const before = total(bat());
    const me: Runner = { id: batter, earned: r !== 'E', resp: P() };
    const advAll = (n: number, rbi = true) => { for (let i = 2; i >= 0; i--) { const x = bases[i]; if (!x) continue; bases[i] = null; if (i + n >= 3) score(x, rbi ? batter : undefined); else bases[i + n] = x; } };
    const force = (who: Runner, rbi = true) => {
      if (bases[0]) { if (bases[1]) { if (bases[2]) score(bases[2], rbi ? batter : undefined); bases[2] = bases[1]; } bases[1] = bases[0]; }
      bases[0] = who;
    };
    const hit = (n: number) => { addStat(stats, batter, 'h'); hits[side]++; team[T].h++; pstat('p_h'); if (n === 2) addStat(stats, batter, '2b'); if (n === 3) addStat(stats, batter, '3b'); };
    let made = 0;
    if (r === 'HR') { advAll(4); hit(4); addStat(stats, batter, 'hr'); pstat('p_hr'); score(me, batter); }
    else if (r === '3B') { advAll(3); bases[2] = me; hit(3); }
    else if (r === '2B') { advAll(2); bases[1] = me; hit(2); }
    else if (r === '1B') { advAll(1); bases[0] = me; hit(1); }
    else if (r === 'E') { force(me, false); errors[key(fld())]++; addStat(stats, batter, 'roe'); }
    else if (r === 'BB' || r === 'IBB') { force(me); addStat(stats, batter, 'bb'); pstat('p_bb'); }
    else if (r === 'HBP') { force(me); addStat(stats, batter, 'hbp'); pstat('p_hbp'); }
    else if (r === 'K') { addStat(stats, batter, 'k'); pstat('p_k'); made = 1; }
    else if (r === 'KD') { addStat(stats, batter, 'k'); pstat('p_k'); force(me); }
    else if (r === 'OUT') made = 1;
    else if (r === 'SF') { if (bases[2]) { const x = bases[2]; bases[2] = null; if (outs + 1 < 3) score(x, batter); } addStat(stats, batter, 'sf'); made = 1; }
    else if (r === 'SH') { if (outs + 1 < 3) advAll(1); addStat(stats, batter, 'sh'); made = 1; }
    else if (r === 'FC') { const f = bases[0] ? 0 : [2, 1].find((i) => bases[i]); if (f != null) { bases[f] = null; made = 1; } if (f === 0) bases[0] = me; else { if (bases[0]) force(me); else bases[0] = me; } }
    else if (r === 'DP') { const f = bases[0] ? 0 : [2, 1].find((i) => bases[i])!; bases[f] = null; made = 2; }
    else if (r === 'TP') { const fs = [0, 1, 2].filter((i) => bases[i]).slice(0, 2); for (const i of fs) bases[i] = null; made = 3; }
    const label = PA_RESULTS.find(([x]) => x === r)?.[1] ?? r, scored = total(bat()) - before;
    log.push({ event: e, text: `${pname(d, batter) || 'Batter'}: ${label}${r !== r0 ? ` (scored as ${label})` : ''}${scored ? ` · ${scored} run${scored > 1 ? 's' : ''}` : ''}`, team: bat(), period: inning });
    nextBatter(); hrPlay = false;
    if (scored && checkEnd(true)) return;
    if (made) addOut(made);
  };

  for (let e of events) {

    // an event for a team that isn't in this match (old / damaged data) is ignored, never a crash

    if (e == null || typeof e !== 'object') continue;

    if (e.kind && !['pa', 'pitch', 'illegal', 'runner', 'period'].includes(String(e.kind)) && e.team !== undefined) {

      const tm = ownTeam(match, e.team);

      if (tm == null) continue;

      e = { ...e, team: tm };

    }
    if (done) break;
    const k = String(e.kind ?? '');
    if (!k) { if (num(e.points) > 0) runs[inning - 1][key(e.team_id)] += num(e.points); continue; }
    if (k === 'pa') { plate(e, String(e.result), String(e.batter ?? '')); continue; }
    if (k === 'pitch') {
      const t = String(e.type); pstat('p_pitches');
      if (t === 'ball') { balls++; if (balls >= 4) { log.push({ event: e, text: 'Ball four', team: bat(), period: inning }); plate({ ...e, _fromPitch: true }, 'BB', String(e.batter ?? '')); } continue; }
      if (t === 'called' || t === 'swinging') { strikes++; if (strikes >= 3) plate({ ...e, _fromPitch: true }, 'K', String(e.batter ?? '')); continue; }
      if (t === 'foul') { if (strikes < 2) strikes++; continue; }
      if (t === 'dropped') { plate({ ...e, _fromPitch: true }, 'KD', String(e.batter ?? '')); continue; }
      continue;
    }
    if (k === 'illegal') {
      pstat('p_pitches'); balls++;
      for (let i = 2; i >= 0; i--) { const x = bases[i]; if (!x) continue; bases[i] = null; if (i === 2) score(x); else bases[i + 1] = x; }
      log.push({ event: e, text: 'Illegal pitch: ball, runners advance one base', team: fld(), period: inning });
      if (checkEnd(true)) break;
      if (balls >= 4) plate({ ...e, _fromPitch: true }, 'BB', String(e.batter ?? ''));
      continue;
    }
    if (k === 'runner') {
      const from = num(e.from) || ([3, 2, 1].find((b) => bases[b - 1]) ?? 0);
      const x = bases[from - 1];
      if (!x) { ignore(e, `no runner on ${from === 1 ? '1st' : from === 2 ? '2nd' : '3rd'}`); continue; }
      const a = String(e.action ?? 'play'), name = RUNNER_ACTIONS.find(([y]) => y === a)?.[1] ?? a;
      if (a === 'cs' || a === 'pickoff' || a === 'out') {
        bases[from - 1] = null; if (a === 'cs') addStat(stats, x.id, 'cs');
        log.push({ event: e, text: `${pname(d, x.id)}: ${name}`, team: bat(), period: inning }); addOut(1); continue;
      }
      const toScore = from === 3 || a === 'score';
      if (!toScore && bases[from]) { ignore(e, `${from === 1 ? '2nd' : '3rd'} base is occupied`); continue; }
      if (a === 'sb') addStat(stats, x.id, 'sb');
      if (a === 'pb' || a === 'err') x.earned = false; // runs on a passed ball / error are unearned
      if (a === 'err') errors[key(fld())]++;
      bases[from - 1] = null;
      if (toScore) score(x, a === 'score' && lastBatter ? lastBatter : undefined); else bases[from] = x;
      log.push({ event: e, text: `${pname(d, x.id)}: ${name}${toScore ? ' · scores' : ''}`, team: bat(), period: inning });
      if (toScore && checkEnd(true)) break;
      continue;
    }
    if (k === 'error') { errors[key(fld())]++; if (e.player) addStat(stats, e.player, 'e'); log.push({ event: e, text: `Error${e.player ? ` · ${pname(d, e.player)}` : ''}`, team: fld(), period: inning }); continue; }
    if (k === 'pitcher') {
      const T = String(e.team ?? fld()), p = String(e.player ?? '');
      if (removed.includes(p) || ejected.includes(p)) { ignore(e, `${pname(d, p)} has left the game`); continue; }
      pitcher[T] = p; if (!played.includes(p)) played.push(p);
      log.push({ event: e, text: `Now pitching: ${pname(d, p)}`, team: e.team, period: inning }); continue;
    }
    if (k === 'conference') {
      const T = String(e.team ?? fld()), allowed = 3 + Math.max(0, inning - innings);
      team[T].conf++;
      log.push({ event: e, text: team[T].conf > allowed ? `Charged conference ${team[T].conf} (limit ${allowed}): the pitcher must be removed` : `Charged conference ${team[T].conf} of ${allowed}`, team: e.team, period: inning });
      continue;
    }
    if (k === 'eject') {
      const T = String(e.team), p = String(e.player ?? '');
      ejected.push(p); removed.push(p); addStat(stats, p, 'ej');
      if (order[T]?.includes(p) || pitcher[T] === p) must[T].push(p);
      log.push({ event: e, text: `${pname(d, p)} ejected`, team: e.team, period: inning }); continue;
    }
    if (k === 'sub') {
      const T = String(e.team), outId = String(e.out_player ?? ''), inId = String(e.in_player ?? '');
      const o = order[T] ?? [];
      const isStarter = starters[T]?.includes(inId);
      if (removed.includes(inId)) { ignore(e, `${pname(d, inId)} has been removed and can't return`); continue; }
      if (o.includes(inId)) { ignore(e, `${pname(d, inId)} is already in the line-up`); continue; }
      if (isStarter && inId !== flex[T]) {
        if (!left.includes(inId)) { ignore(e, `${pname(d, inId)} is still in the game`); continue; }
        if (reentered.includes(inId)) { ignore(e, `${pname(d, inId)} has already re-entered once`); continue; }
        if (o[spotOf[inId]] !== outId) { ignore(e, `${pname(d, inId)} can only re-enter in their own batting spot`); continue; }
      } else if (inId === flex[T]) {
        if (dp[T] && outId !== dp[T]) { ignore(e, 'the FLEX may only bat in the DP\'s spot'); continue; }
      } else if (played.includes(inId)) { ignore(e, `${pname(d, inId)} has already played and can't re-enter`); continue; }
      const idx = o.indexOf(outId);
      if (idx < 0 && outId !== flex[T] && pitcher[T] !== outId) { ignore(e, `${pname(d, outId)} is not in the line-up`); continue; }
      if (idx >= 0) o[idx] = inId;
      if (starters[T].includes(outId) && !reentered.includes(outId)) left.push(outId); else removed.push(outId);
      if (isStarter) reentered.push(inId);
      if (!played.includes(inId)) played.push(inId);
      for (const b of bases) if (b && b.id === outId) b.id = inId; // pinch runner
      if (pitcher[T] === outId) pitcher[T] = e.pitcher === 'Yes' ? inId : '';
      must[T] = must[T].filter((p) => p !== outId);
      const role = e.role === 'ph' ? 'Pinch hitter' : e.role === 'pr' ? 'Pinch runner' : isStarter ? 'Re-entry' : 'Substitution';
      log.push({ event: e, text: `${role} · ${pname(d, inId)} for ${pname(d, outId)}`, team: e.team, period: inning }); continue;
    }
  }

  const B = base(match);
  let winnerId: any = null;
  if (B.walkover) { winnerId = match.walkover_winner; how = 'walkover'; if (total(t1) === 0 && total(t2) === 0) runs[0][key(winnerId)] = FORFEIT; }
  else if (B.abandoned) how = 'abandoned';
  const finished = done || B.finished;
  const A = total(t1), Bs = total(t2);
  if (!B.walkover && !B.abandoned && finished && A !== Bs) winnerId = A > Bs ? t1 : t2;
  if (finished && !top && done) team[String(home)].outs += outs; // walk-off / mercy mid-inning
  const bt = bat(), o = order[String(bt)] ?? [];
  const hk = key(home);
  return {
    a: { id: t1, score: A, hits: hits.a, errors: errors.a }, b: { id: t2, score: Bs, hits: hits.b, errors: errors.b }, period: inning, periodLabel: `${top ? 'Top' : 'Bottom'} ${inning}`,
    started: events.length > 0 || has(match?.toss_winner), finished, winnerId, tied: finished && winnerId == null && !B.abandoned, how, log, stats,
    line: runs.map((r, i) => {
      const live = i === inning - 1 && !finished;
      const homeX = i === runs.length - 1 && skippedBottom;
      const cell = (side: 'a' | 'b') => (side === hk && (homeX || (live && top)) ? (homeX ? 'X' : '') : r[side]);
      return { label: String(i + 1), a: cell('a'), b: cell('b') };
    }),
    x: {
      inning, top, outs, balls, strikes, bases: bases.map((b) => (b ? b.id : null)), runners: bases, batTeam: bt, fieldTeam: fld(), home, vis,
      batter: o.length ? o[spot[String(bt)] % o.length] : '', order, pitcher, flex, innings, tiebreakRunner: tbreak && inning > innings,
      team, must, removed, ejected, left, reentered, starters, played,
      names: Object.fromEntries(Object.keys(stats).map((p) => [p, pname(d, p)])),
      teamOf: Object.fromEntries(Object.keys(stats).map((p) => [p, String(players(t1).some((y: any) => same(y.player_id, p)) ? t1 : t2)])),
      conferencesLeft: { [String(t1)]: Math.max(0, 3 + Math.max(0, inning - innings) - team[String(t1)].conf), [String(t2)]: Math.max(0, 3 + Math.max(0, inning - innings) - team[String(t2)].conf) },
    },
    detail: `${A}-${Bs}${how === 'mercy' ? ' (run-ahead)' : how === 'walkover' ? ' (walkover)' : inning > innings ? ` (${inning} inn)` : ''}`,
  };
}

// ---------- table (WBSC) ----------

/** Win % → head-to-head among the tied teams → TQB → ER-TQB → batting average. */
function rankTable(list: TRow[], done: TSummary[]): TRow[] {
  const agg: Record<string, { rs: number; ra: number; ers: number; era: number; ob: number; of: number; h: number; ab: number }> = {};
  for (const s of done) {
    if (s.noResult || s.state.how === 'walkover') continue;
    for (const [me, op] of [[s.first.id, s.second.id], [s.second.id, s.first.id]]) {
      const id = String(Number(me)), T = s.state.x.team ?? {}, m = T[String(me)] ?? {}, p = T[String(op)] ?? {};
      const r = (agg[id] ??= { rs: 0, ra: 0, ers: 0, era: 0, ob: 0, of: 0, h: 0, ab: 0 });
      const sc = same(me, s.first.id) ? s.first.score : s.second.score, al = same(me, s.first.id) ? s.second.score : s.first.score;
      r.rs += sc; r.ra += al; r.ers += m.er ?? 0; r.era += p.er ?? 0; r.ob += (m.outs ?? 0) / 3; r.of += (p.outs ?? 0) / 3; r.h += m.h ?? 0; r.ab += m.ab ?? 0;
    }
  }
  const tqb = (r: TRow, er = false) => { const a = agg[String(Number(r.id))]; if (!a) return 0; return (er ? a.ers : a.rs) / Math.max(1, a.ob) - (er ? a.era : a.ra) / Math.max(1, a.of); };
  const avg = (r: TRow) => { const a = agg[String(Number(r.id))]; return a && a.ab ? a.h / a.ab : 0; };
  const pct = (r: TRow) => (r.played ? r.won / r.played : 0);
  const mini: Record<string, number> = {};
  for (const p of new Set(list.map((r) => pct(r)))) {
    const g = list.filter((r) => pct(r) === p); if (g.length < 2) continue;
    const inG = new Set(g.map((r) => String(Number(r.id))));
    for (const s of done) if (s.winnerId != null && inG.has(String(Number(s.first.id))) && inG.has(String(Number(s.second.id)))) mini[String(Number(s.winnerId))] = (mini[String(Number(s.winnerId))] ?? 0) + 1;
  }
  const h2h = (x: TRow, y: TRow) => (mini[String(Number(y.id))] ?? 0) - (mini[String(Number(x.id))] ?? 0);
  return list.sort((x, y) => pct(y) - pct(x) || y.points - x.points || h2h(x, y) || tqb(y) - tqb(x) || tqb(y, true) - tqb(x, true) || avg(y) - avg(x) || x.name.localeCompare(y.name));
}

// ---------- bans ----------

export function sbBans(d: { tournaments?: any[]; matches: any[]; scores: any[] }, match: any): Record<string, string> {
  return lastMatchBans(d, match, (e) => e.kind === 'eject', 'Ejected last game', 'eject_ban');
}

// ---------- summary ----------

const f3 = (n: number) => (Number.isFinite(n) ? n.toFixed(3).replace(/^0/, '') : '.000');
export function battingLine(s: Record<string, number>) {
  const ab = s.ab ?? 0, h = s.h ?? 0, bb = s.bb ?? 0, hbp = s.hbp ?? 0, sf = s.sf ?? 0;
  const tb = h + (s['2b'] ?? 0) + 2 * (s['3b'] ?? 0) + 3 * (s.hr ?? 0);
  return { avg: f3(ab ? h / ab : 0), obp: f3(ab + bb + hbp + sf ? (h + bb + hbp) / (ab + bb + hbp + sf) : 0), slg: f3(ab ? tb / ab : 0) };
}
export function pitchingLine(s: Record<string, number>) {
  const o = s.p_outs ?? 0, ip = `${Math.floor(o / 3)}.${o % 3}`;
  return { ip, era: o ? ((7 * (s.p_er ?? 0)) / (o / 3)).toFixed(2) : '-', k: s.p_k ?? 0, bb: s.p_bb ?? 0, h: s.p_h ?? 0, r: s.p_r ?? 0, er: s.p_er ?? 0, pitches: s.p_pitches ?? 0 };
}
function teamTotals(g: TState, team: any) {
  const sum: Record<string, number> = {};
  for (const [p, r] of Object.entries(g.stats)) if (g.x.teamOf?.[p] === String(team)) for (const [k, v] of Object.entries(r)) sum[k] = (sum[k] ?? 0) + v;
  return sum;
}
export function sbTeamRows(g: TState, team: any): (string | number)[] {
  const s = same(team, g.a.id) ? g.a : g.b, T = g.x.team?.[String(team)] ?? {}, b = battingLine(teamTotals(g, team)), t = teamTotals(g, team);
  return [s.score, s.hits, s.errors, b.avg, b.obp, b.slg, t.hr ?? 0, t.bb ?? 0, t.k ?? 0, t.sb ?? 0, T.lob ?? 0];
}
const ROW_LABELS = ['Runs', 'Hits', 'Errors', 'AVG', 'OBP', 'SLG', 'Home runs', 'Walks', 'Strikeouts', 'Stolen bases', 'Left on base'];

export const SOFTBALL: SportRules = {
  id: 'softball', name: 'Softball', unit: 'runs', positions: ['Pitcher', 'Catcher', 'First base', 'Second base', 'Third base', 'Shortstop', 'Left field', 'Centre field', 'Right field', 'DP / FLEX'], onField: 9, squadMin: 9, squadMax: 18,
  rules: [
    { key: 'innings', label: 'Innings', def: '7', numeric: true },
    { key: 'mercy', label: 'Run-ahead (mercy) rule', def: 'Yes', options: [['Yes', 'On: 20 after 3, 15 after 4, 7 after 5'], ['No', 'Off']] },
    { key: 'tiebreaker', label: 'Extra innings', def: 'Yes', options: [['Yes', 'International tie-breaker (runner on 2nd)'], ['No', 'Normal']] },
  ],
  rulesSummary: (m) => `${m?.innings || 7} innings · ${m?.mercy === 'No' ? 'no run-ahead rule' : 'run-ahead rule'} · ${m?.tiebreaker === 'No' ? 'normal extra innings' : 'tie-breaker from the 8th'}`,
  draws: false, tableNote: 'Ranked by win % (win 2 · loss 0). Ties (WBSC): games between the tied teams, then TQB (runs scored per inning at bat − runs allowed per inning in the field), then ER-TQB, then batting average.',
  tablePoints: (s, side) => (s.winnerId != null && same(s.winnerId, side === 'a' ? s.first.id : s.second.id) ? 2 : 0),
  forAgainst: (s, side) => (side === 'a' ? [s.first.score, s.second.score] : [s.second.score, s.first.score]),
  stats: [{ key: 'h', label: 'Hits', best: true }, { key: 'hr', label: 'Home runs' }, { key: 'rbi', label: 'RBI' }, { key: 'r', label: 'Runs' }, { key: 'bb', label: 'Walks' }, { key: 'hbp', label: 'Hit by pitch' }, { key: 'sb', label: 'Stolen bases' }, { key: 'k', label: 'Strikeouts' }, { key: 'ab', label: 'At bats' }, { key: 'p_k', label: 'Strikeouts (pitching)' }, { key: 'p_outs', label: 'Outs pitched' }, { key: 'p_er', label: 'Earned runs allowed' }],
  state: (events, match, d) => sbState(events, match, d),
  rankTable: (rows, done) => rankTable(rows, done),
  banned: (d, m) => sbBans(d, m),
  tournamentFields: [{ key: 'eject_ban', label: 'Ejected players', def: 'yes', options: [['yes', "Banned for the team's next game"], ['no', 'No automatic ban']] }],
  resultNote: (s) => (s.state.how === 'walk-off' ? ' (walk-off)' : ''),
  summaryTables: (s) => {
    const g = s.state, pit = Object.entries(g.stats).filter(([, r]) => (r.p_bf ?? 0) > 0 || (r.p_outs ?? 0) > 0);
    return [
      { title: 'Team stats', head: ['', s.first.name, s.second.name], rows: ROW_LABELS.map((l, i) => [l, sbTeamRows(g, s.first.id)[i], sbTeamRows(g, s.second.id)[i]]) },
      { title: 'Pitching', head: ['Pitcher', 'IP', 'H', 'R', 'ER', 'BB', 'K', 'Pitches', 'ERA'], rows: pit.map(([p, r]) => { const L = pitchingLine(r); return [g.x.names?.[p] || p, L.ip, L.h, L.r, L.er, L.bb, L.k, L.pitches, L.era]; }) },
    ];
  },
};
