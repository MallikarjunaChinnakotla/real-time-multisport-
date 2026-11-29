/**
 * Professional analytics from ball-by-ball data (main innings only — Super Overs never count in records).
 *  - Batting: runs, average (runs ÷ dismissals), strike rate, boundary %, dot-ball %, by phase, vs pace / spin,
 *    first innings vs chasing, batting position, opponent, ground, recent form and partnerships.
 *  - Bowling: wickets, economy (runs × 6 ÷ legal balls), average, strike rate, dots, maidens, by phase / opponent / ground.
 *  - Team: phase run rates and economy vs the SportsHub average, bat first vs chasing, order contribution,
 *    partnerships by wicket, and the strengths / weaknesses that follow from them.
 *  - Head-to-head (batter vs bowler) and match graphs (run progression and runs per over).
 * Any figure whose denominator is zero is shown as '–' (never 0 or ∞).
 */
import { same } from './api';
import type { CricketData, MatchSummary } from './cricketData';
import { firstBattingId, playerNameOf, teamNameOf } from './cricketData';
import { cricketFigures, isEvent, isPenalty, isRetired, isWicket, isWide, isNoBall, matchRules, NOT_BOWLERS_WICKET, partnerships, penOf, type Rules } from './scoring';

const num = (v: any) => Number(v) || 0;
const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';
const isMain = (b: any) => b.innings == null || b.innings === '' || Number(b.innings) < 3;
const isBye = (b: any) => String(b.extra_type ?? '').includes('bye');
const fix = (n: number, d: number) => (isFinite(n) ? n.toFixed(d) : '–');
export const NA = '–';

// ---------- context ----------

export type Phase = 'pp' | 'middle' | 'death';
export const PHASES: [Phase, string][] = [['pp', 'Powerplay'], ['middle', 'Middle overs'], ['death', 'Death overs']];
/** Powerplay = the match's powerplay overs; death = last 5 overs of a T20 / last 10 of 50 overs (about the last quarter otherwise). */
export function phaseOf(overIdx: number, R: Rules): Phase {
  const death = R.overs >= 40 ? 10 : R.overs >= 16 ? 5 : Math.max(1, Math.round(R.overs * 0.25));
  if (overIdx < R.powerplay) return 'pp';
  if (overIdx >= R.overs - death) return 'death';
  return 'middle';
}

/** Pace or spin from the bowler's profile (bowling_type, or the older bowling_style text). */
export function bowlKind(p: any): 'pace' | 'spin' | null {
  const s = `${p?.bowling_type ?? ''} ${p?.bowling_style ?? ''}`.toLowerCase();
  if (/spin|orthodox|wrist|off|leg|chinaman/.test(s)) return 'spin';
  if (/fast|medium|pace|seam|swing/.test(s)) return 'pace';
  return null;
}

type Ctx = { m: any; R: Rules; first: any; second: any; venue: string; date: string };
function contexts(d: CricketData, keep?: (m: any) => boolean) {
  const out = new Map<string, Ctx>();
  const byMatch = new Map<string, any[]>();
  const allowed = keep ? new Set(d.matches.filter(keep).map((m) => String(Number(m.match_id)))) : null;
  for (const b of d.scores) if (isMain(b) && (!allowed || allowed.has(String(Number(b.match_id))))) {
    const k = String(Number(b.match_id));
    if (!byMatch.has(k)) byMatch.set(k, []);
    byMatch.get(k)!.push(b);
  }
  for (const m of d.matches) {
    const k = String(Number(m.match_id));
    const balls = byMatch.get(k) ?? [];
    const first = firstBattingId(balls, m);
    out.set(k, { m, R: matchRules(m), first, second: same(first, m.team1_id) ? m.team2_id : m.team1_id, venue: String(m.venue ?? '').trim(), date: String(m.match_date ?? '') });
  }
  return { ctx: out, byMatch };
}
/** Innings of one match: [batting team, balls] for the side batting first, then second. */
const inningsOf = (c: Ctx, balls: any[]) =>
  [c.first, c.second].map((team, i) => ({ team, opp: i === 0 ? c.second : c.first, no: (i + 1) as 1 | 2, balls: balls.filter((b) => same(b.batting_team, team)) }));
const isDelivery = (b: any) => !isPenalty(b) && !isRetired(b) && !isEvent(b);

// ---------- batting ----------

export type BatAgg = { inns: Set<string>; runs: number; balls: number; outs: number; fours: number; sixes: number; dots: number };
const newBat = (): BatAgg => ({ inns: new Set(), runs: 0, balls: 0, outs: 0, fours: 0, sixes: 0, dots: 0 });
export const batLine = (a: BatAgg) => ({
  innings: a.inns.size, runs: a.runs, balls: a.balls, outs: a.outs, fours: a.fours, sixes: a.sixes, dots: a.dots,
  avg: a.outs ? fix(a.runs / a.outs, 2) : NA,
  sr: a.balls ? fix((a.runs / a.balls) * 100, 1) : NA,
  boundaryPct: a.runs ? fix(((a.fours * 4 + a.sixes * 6) / a.runs) * 100, 1) : NA,
  dotPct: a.balls ? fix((a.dots / a.balls) * 100, 1) : NA,
});
const mergeBat = (into: BatAgg, from: BatAgg, key: string) => {
  into.inns.add(key); into.runs += from.runs; into.balls += from.balls; into.outs += from.outs;
  into.fours += from.fours; into.sixes += from.sixes; into.dots += from.dots;
};
const bump = <T>(map: Record<string, T>, key: string, make: () => T) => (map[key] ??= make());

export function batterAnalytics(d: CricketData, playerId: any, keep?: (m: any) => boolean) {
  const k = String(playerId);
  const { ctx, byMatch } = contexts(d, keep);
  const overall = newBat();
  const g = { phase: {} as Record<string, BatAgg>, style: {} as Record<string, BatAgg>, opp: {} as Record<string, BatAgg>, venue: {} as Record<string, BatAgg>, inn: {} as Record<string, BatAgg>, pos: {} as Record<string, BatAgg> };
  const innings: { matchId: any; date: string; runs: number; balls: number; out: boolean; pos: number; opp: any; venue: string; no: 1 | 2 }[] = [];
  const dist = { ones: 0, twos: 0, threes: 0, fours: 0, sixes: 0, other: 0 };
  const parts: { partner: string; runs: number; balls: number; matchId: any }[] = [];
  const playerById = new Map(d.players.map((p) => [String(p.player_id), p]));

  for (const [mid, balls] of byMatch) {
    const c = ctx.get(mid);
    if (!c) continue;
    for (const inn of inningsOf(c, balls)) {
      const f = cricketFigures(inn.balls);
      const bat = f.bat[k];
      if (!bat) continue;
      const key = `${mid}|${inn.no}`;
      const pos = f.batOrder.indexOf(k) + 1;
      const ia = newBat();
      for (const b of inn.balls) {
        const outId = String(b.player_out || b.striker || '');
        const ph = phaseOf(num(b.over), c.R);
        if (isDelivery(b) && String(b.striker) === k) {
          const rb = num(b.runs_bat), faced = !isWide(b);
          const boundary = b.boundary !== 'No';
          const four = rb === 4 && boundary, six = rb === 6 && boundary;
          const st = bowlKind(playerById.get(String(b.bowler))) ?? 'unknown';
          for (const a of [ia, bump(g.phase, ph, newBat), bump(g.style, st, newBat)]) {
            a.runs += rb; if (faced) a.balls++; if (faced && rb === 0) a.dots++; if (four) a.fours++; if (six) a.sixes++;
          }
          bump(g.phase, ph, newBat).inns.add(key); bump(g.style, st, newBat).inns.add(key);
          if (rb === 1) dist.ones++; else if (rb === 2) dist.twos++; else if (rb === 3) dist.threes++; else if (four) dist.fours++; else if (six) dist.sixes++; else if (rb > 0) dist.other++;
        }
        if (isWicket(b) && outId === k) {
          ia.outs++;
          bump(g.phase, ph, newBat).outs++;
          if (isDelivery(b) && !NOT_BOWLERS_WICKET.includes(String(b.wicket_type))) bump(g.style, bowlKind(playerById.get(String(b.bowler))) ?? 'unknown', newBat).outs++;
        }
      }
      mergeBat(overall, ia, key);
      mergeBat(bump(g.opp, String(inn.opp), newBat), ia, key);
      if (c.venue) mergeBat(bump(g.venue, c.venue, newBat), ia, key);
      mergeBat(bump(g.inn, String(inn.no), newBat), ia, key);
      mergeBat(bump(g.pos, String(pos), newBat), ia, key);
      innings.push({ matchId: c.m.match_id, date: c.date, runs: ia.runs, balls: ia.balls, out: ia.outs > 0, pos, opp: inn.opp, venue: c.venue, no: inn.no });
      for (const p of partnerships(inn.balls, c.R.bpo).parts) {
        if (p.a === k || p.b === k) parts.push({ partner: p.a === k ? p.b : p.a, runs: p.runs, balls: p.balls, matchId: c.m.match_id });
      }
    }
  }
  innings.sort((a, b) => a.date.localeCompare(b.date) || Number(a.matchId) - Number(b.matchId));

  // Recent form & consistency (last 10 innings)
  const last = innings.slice(-10);
  const lastRuns = last.map((i) => i.runs), lastOuts = last.filter((i) => i.out).length;
  const mean = lastRuns.length ? lastRuns.reduce((a, b) => a + b, 0) / lastRuns.length : 0;
  const sd = lastRuns.length > 1 ? Math.sqrt(lastRuns.reduce((s, r) => s + (r - mean) ** 2, 0) / lastRuns.length) : 0;
  const form = {
    last: last.map((i) => ({ runs: i.runs, notOut: !i.out, matchId: i.matchId })),
    avg: lastOuts ? fix(lastRuns.reduce((a, b) => a + b, 0) / lastOuts, 2) : NA,
    twentyPlus: lastRuns.filter((r) => r >= 20).length,
    // 100 = every score close to the average; lower = boom-or-bust.
    consistency: lastRuns.length >= 3 && mean > 0 ? Math.max(0, Math.round(100 - (sd / mean) * 50)) : null,
    trend: last.length >= 6 ? (avgOf(last.slice(-3).map((i) => i.runs)) > avgOf(last.slice(0, 3).map((i) => i.runs)) * 1.15 ? 'up' : avgOf(last.slice(-3).map((i) => i.runs)) < avgOf(last.slice(0, 3).map((i) => i.runs)) * 0.85 ? 'down' : 'steady') : null,
  };

  // Partnerships
  const byPartner: Record<string, { runs: number; count: number }> = {};
  parts.forEach((p) => { const x = bump(byPartner, p.partner, () => ({ runs: 0, count: 0 })); x.runs += p.runs; x.count++; });
  const best = [...parts].sort((a, b) => b.runs - a.runs)[0] ?? null;
  const partnershipStats = {
    count: parts.length,
    total: parts.reduce((s, p) => s + p.runs, 0),
    avg: parts.length ? fix(parts.reduce((s, p) => s + p.runs, 0) / parts.length, 1) : NA,
    fifties: parts.filter((p) => p.runs >= 50).length,
    best: best ? { ...best, name: playerNameOf(d, best.partner) } : null,
    partners: Object.entries(byPartner).sort((a, b) => b[1].runs - a[1].runs).slice(0, 5).map(([id, v]) => ({ id, name: playerNameOf(d, id), ...v })),
  };

  const rows = (map: Record<string, BatAgg>, label: (k: string) => string) =>
    Object.entries(map).map(([key, a]) => ({ key, label: label(key), ...batLine(a) })).sort((x, y) => y.runs - x.runs);
  return {
    overall: { ...batLine(overall), notOuts: overall.inns.size - overall.outs },
    byPhase: PHASES.map(([p, l]) => ({ key: p, label: l, ...batLine(g.phase[p] ?? newBat()) })),
    byStyle: (['pace', 'spin'] as const).map((s) => ({ key: s, label: s === 'pace' ? 'vs Pace' : 'vs Spin', ...batLine(g.style[s] ?? newBat()) })),
    byInnings: [{ key: '1', label: 'Batting first', ...batLine(g.inn['1'] ?? newBat()) }, { key: '2', label: 'Chasing', ...batLine(g.inn['2'] ?? newBat()) }],
    byPosition: rows(g.pos, (p) => `#${p}`).sort((a, b) => Number(a.key) - Number(b.key)),
    byOpponent: rows(g.opp, (id) => teamNameOf(d, id)),
    byGround: rows(g.venue, (v) => v),
    innings, form, dist, partnerships: partnershipStats,
    unknownStyle: g.style.unknown ? batLine(g.style.unknown).balls : 0,
  };
}
const avgOf = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// ---------- bowling ----------

export type BowlAgg = { inns: Set<string>; balls: number; runs: number; wkts: number; dots: number; maidens: number; fours: number; sixes: number };
const newBowl = (): BowlAgg => ({ inns: new Set(), balls: 0, runs: 0, wkts: 0, dots: 0, maidens: 0, fours: 0, sixes: 0 });
export const bowlLine = (a: BowlAgg) => ({
  innings: a.inns.size, balls: a.balls, overs: `${Math.floor(a.balls / 6)}.${a.balls % 6}`, runs: a.runs, wickets: a.wkts, dots: a.dots, maidens: a.maidens,
  econ: a.balls ? fix((a.runs * 6) / a.balls, 2) : NA,
  avg: a.wkts ? fix(a.runs / a.wkts, 2) : NA,
  sr: a.wkts ? fix(a.balls / a.wkts, 1) : NA,
  dotPct: a.balls ? fix((a.dots / a.balls) * 100, 1) : NA,
});
/** Runs a delivery costs the bowler (byes / leg byes don't; the no-ball penalty does). */
const conceded = (b: any) => num(b.runs_bat) + (isBye(b) ? (isNoBall(b) ? penOf(b) : 0) : num(b.extra_runs));

export function bowlerAnalytics(d: CricketData, playerId: any, keep?: (m: any) => boolean) {
  const k = String(playerId);
  const { ctx, byMatch } = contexts(d, keep);
  const overall = newBowl();
  const g = { phase: {} as Record<string, BowlAgg>, opp: {} as Record<string, BowlAgg>, venue: {} as Record<string, BowlAgg>, inn: {} as Record<string, BowlAgg> };
  const spells: { matchId: any; date: string; wkts: number; runs: number; balls: number; econ: number | null }[] = [];
  for (const [mid, balls] of byMatch) {
    const c = ctx.get(mid);
    if (!c) continue;
    for (const inn of inningsOf(c, balls)) {
      const mine = inn.balls.filter((b) => isDelivery(b) && String(b.bowler) === k);
      if (!mine.length) continue;
      const key = `${mid}|${inn.no}`;
      const ia = newBowl();
      for (const b of mine) {
        const legal = !isWide(b) && !isNoBall(b);
        const cost = conceded(b);
        const wk = isWicket(b) && !NOT_BOWLERS_WICKET.includes(String(b.wicket_type));
        const four = num(b.runs_bat) === 4 && b.boundary !== 'No', six = num(b.runs_bat) === 6 && b.boundary !== 'No';
        for (const a of [ia, bump(g.phase, phaseOf(num(b.over), c.R), newBowl)]) {
          a.runs += cost; if (legal) a.balls++; if (legal && cost === 0) a.dots++; if (wk) a.wkts++; if (four) a.fours++; if (six) a.sixes++;
        }
        bump(g.phase, phaseOf(num(b.over), c.R), newBowl).inns.add(key);
      }
      ia.maidens = cricketFigures(inn.balls).bowl[k]?.maidens ?? 0;
      const merge = (into: BowlAgg) => {
        into.inns.add(key); into.balls += ia.balls; into.runs += ia.runs; into.wkts += ia.wkts; into.dots += ia.dots;
        into.maidens += ia.maidens; into.fours += ia.fours; into.sixes += ia.sixes;
      };
      merge(overall);
      // The bowler's opponent is the batting side.
      merge(bump(g.opp, String(inn.team), newBowl));
      if (c.venue) merge(bump(g.venue, c.venue, newBowl));
      merge(bump(g.inn, String(inn.no), newBowl));
      spells.push({ matchId: c.m.match_id, date: c.date, wkts: ia.wkts, runs: ia.runs, balls: ia.balls, econ: ia.balls ? (ia.runs * 6) / ia.balls : null });
    }
  }
  spells.sort((a, b) => a.date.localeCompare(b.date) || Number(a.matchId) - Number(b.matchId));
  const best = [...spells].sort((a, b) => b.wkts - a.wkts || a.runs - b.runs)[0];
  const rows = (map: Record<string, BowlAgg>, label: (k: string) => string) =>
    Object.entries(map).map(([key, a]) => ({ key, label: label(key), ...bowlLine(a) })).sort((x, y) => y.wickets - x.wickets || y.balls - x.balls);
  return {
    overall: { ...bowlLine(overall), best: best ? `${best.wkts}/${best.runs}` : NA, fiveW: spells.filter((s) => s.wkts >= 5).length, threeW: spells.filter((s) => s.wkts >= 3 && s.wkts < 5).length },
    byPhase: PHASES.map(([p, l]) => ({ key: p, label: l, ...bowlLine(g.phase[p] ?? newBowl()) })),
    byInnings: [{ key: '1', label: 'Bowling first', ...bowlLine(g.inn['1'] ?? newBowl()) }, { key: '2', label: 'Defending', ...bowlLine(g.inn['2'] ?? newBowl()) }],
    byOpponent: rows(g.opp, (id) => teamNameOf(d, id)),
    byGround: rows(g.venue, (v) => v),
    spells,
  };
}

// ---------- head-to-head ----------

/** One batter against one bowler: balls, runs, dismissals (bowler-credited), dots, boundaries. */
export function headToHead(d: CricketData, batterId: any, bowlerId: any) {
  const a = newBat();
  for (const b of d.scores) {
    if (!isMain(b) || !isDelivery(b) || String(b.striker) !== String(batterId) || String(b.bowler) !== String(bowlerId)) continue;
    const rb = num(b.runs_bat), faced = !isWide(b), bnd = b.boundary !== 'No';
    a.inns.add(String(b.match_id));
    a.runs += rb; if (faced) a.balls++; if (faced && rb === 0) a.dots++;
    if (rb === 4 && bnd) a.fours++; if (rb === 6 && bnd) a.sixes++;
    if (isWicket(b) && String(b.player_out || b.striker) === String(batterId) && !NOT_BOWLERS_WICKET.includes(String(b.wicket_type))) a.outs++;
  }
  return { matches: a.inns.size, ...batLine(a) };
}

// ---------- team ----------

type PhaseAgg = { runs: number; balls: number; wkts: number };
const newPhase = (): PhaseAgg => ({ runs: 0, balls: 0, wkts: 0 });
const rr = (p: PhaseAgg) => (p.balls ? (p.runs * 6) / p.balls : null);

/** Team strengths and weaknesses from completed matches, compared with the SportsHub average. */
export function teamAnalytics(d: CricketData, teamId: any, sums: MatchSummary[]) {
  const { ctx, byMatch } = contexts(d);
  const bat: Record<Phase, PhaseAgg> = { pp: newPhase(), middle: newPhase(), death: newPhase() };
  const bowl: Record<Phase, PhaseAgg> = { pp: newPhase(), middle: newPhase(), death: newPhase() };
  const all: Record<Phase, PhaseAgg> = { pp: newPhase(), middle: newPhase(), death: newPhase() };
  const order = { top: 0, middle: 0, lower: 0 };
  const byWicket: { runs: number; n: number }[] = [];
  const t = { batBalls: 0, batDots: 0, batRuns: 0, bdryRuns: 0, allBalls: 0, allDots: 0, allRuns: 0, allBdry: 0 };
  let innings = 0;
  for (const [mid, balls] of byMatch) {
    const c = ctx.get(mid);
    if (!c) continue;
    for (const inn of inningsOf(c, balls)) {
      const mineBat = same(inn.team, teamId), mineBowl = same(inn.opp, teamId);
      for (const b of inn.balls) {
        const ph = phaseOf(num(b.over), c.R);
        const runs = num(b.runs_bat) + num(b.extra_runs), legal = yes(b.counts_as_ball), wk = isWicket(b);
        const rb = num(b.runs_bat), bnd = (rb === 4 || rb === 6) && b.boundary !== 'No';
        const faced = isDelivery(b) && !isWide(b);
        all[ph].runs += runs; if (legal) all[ph].balls++; if (wk) all[ph].wkts++;
        if (faced) { t.allBalls++; if (rb === 0) t.allDots++; }
        t.allRuns += rb; if (bnd) t.allBdry += rb;
        for (const [on, agg] of [[mineBat, bat], [mineBowl, bowl]] as const) {
          if (!on) continue;
          agg[ph].runs += runs; if (legal) agg[ph].balls++; if (wk) agg[ph].wkts++;
        }
        if (mineBat) {
          if (faced) { t.batBalls++; if (rb === 0) t.batDots++; }
          t.batRuns += rb; if (bnd) t.bdryRuns += rb;
        }
      }
      if (mineBat && inn.balls.length) {
        innings++;
        const f = cricketFigures(inn.balls);
        f.batOrder.forEach((id, i) => { const r = f.bat[id].runs; if (i < 3) order.top += r; else if (i < 7) order.middle += r; else order.lower += r; });
        partnerships(inn.balls, c.R.bpo).parts.forEach((p, i) => { byWicket[i] ??= { runs: 0, n: 0 }; byWicket[i].runs += p.runs; byWicket[i].n++; });
      }
    }
  }
  // Results batting first vs chasing
  const res = { first: { played: 0, won: 0 }, chase: { played: 0, won: 0 } };
  for (const s of sums) {
    if (s.status !== 'finished' || s.noResult) continue;
    const side = same(s.first.id, teamId) ? 'first' : same(s.second.id, teamId) ? 'chase' : null;
    if (!side) continue;
    res[side].played++;
    if (same(s.winnerId, teamId)) res[side].won++;
  }
  const pct = (x: { played: number; won: number }) => (x.played ? Math.round((x.won / x.played) * 100) : null);
  const totalOrder = order.top + order.middle + order.lower;
  const share = (n: number) => (totalOrder ? Math.round((n / totalOrder) * 100) : null);

  // Strengths & weaknesses: ±8% against the average run rate / economy in each phase, and other signals.
  const strengths: string[] = [], weaknesses: string[] = [];
  if (innings >= 2) {
    for (const [p, label] of PHASES) {
      const mine = rr(bat[p]), avg = rr(all[p]), conc = rr(bowl[p]);
      if (mine != null && avg != null && bat[p].balls >= 12) {
        if (mine >= avg * 1.08) strengths.push(`Fast scoring in the ${label.toLowerCase()} (${mine.toFixed(2)} an over vs ${avg.toFixed(2)} average)`);
        else if (mine <= avg * 0.92) weaknesses.push(`Slow scoring in the ${label.toLowerCase()} (${mine.toFixed(2)} vs ${avg.toFixed(2)})`);
      }
      if (conc != null && avg != null && bowl[p].balls >= 12) {
        if (conc <= avg * 0.92) strengths.push(`Tight bowling in the ${label.toLowerCase()} (economy ${conc.toFixed(2)})`);
        else if (conc >= avg * 1.08) weaknesses.push(`Expensive bowling in the ${label.toLowerCase()} (economy ${conc.toFixed(2)})`);
      }
    }
    const bf = pct(res.first), ch = pct(res.chase);
    if (bf != null && ch != null && res.first.played >= 2 && res.chase.played >= 2 && Math.abs(bf - ch) >= 25) {
      (bf > ch ? strengths : weaknesses).push(bf > ch ? `Better setting a target (${bf}% wins batting first)` : `Struggles setting a target (${bf}% wins batting first vs ${ch}% chasing)`);
    }
    const top = share(order.top);
    if (top != null && top >= 60) weaknesses.push(`Relies on the top order (${top}% of runs from the top 3)`);
    if (top != null && top <= 35 && totalOrder > 0) strengths.push(`Runs come from all through the order (top 3: ${top}%)`);
    const dotMine = t.batBalls ? t.batDots / t.batBalls : null, dotAll = t.allBalls ? t.allDots / t.allBalls : null;
    if (dotMine != null && dotAll != null && dotMine >= dotAll + 0.05) weaknesses.push(`Too many dot balls (${Math.round(dotMine * 100)}% vs ${Math.round(dotAll * 100)}% average)`);
    const bMine = t.batRuns ? t.bdryRuns / t.batRuns : null, bAll = t.allRuns ? t.allBdry / t.allRuns : null;
    if (bMine != null && bAll != null && bMine >= bAll + 0.08) strengths.push(`Strong boundary hitting (${Math.round(bMine * 100)}% of runs in boundaries)`);
  }
  return {
    innings,
    phases: PHASES.map(([p, label]) => ({ key: p, label, batRR: rr(bat[p]), batWkts: bat[p].wkts, bowlEcon: rr(bowl[p]), bowlWkts: bowl[p].wkts, avgRR: rr(all[p]) })),
    batFirst: { ...res.first, pct: pct(res.first) }, chasing: { ...res.chase, pct: pct(res.chase) },
    order: { top: share(order.top), middle: share(order.middle), lower: share(order.lower) },
    byWicket: byWicket.map((w, i) => ({ wicket: i + 1, avg: w.n ? w.runs / w.n : null, n: w.n })),
    dotPct: t.batBalls ? Math.round((t.batDots / t.batBalls) * 100) : null,
    boundaryPct: t.batRuns ? Math.round((t.bdryRuns / t.batRuns) * 100) : null,
    strengths, weaknesses,
  };
}

// ---------- match graphs ----------

/** Per innings: runs and wickets in each over, and the running total at the end of each over (worm). */
export function matchGraphs(balls: any[], match: any, firstBatId: any) {
  const R = matchRules(match);
  const second = same(firstBatId, match.team1_id) ? match.team2_id : match.team1_id;
  return [firstBatId, second].map((team) => {
    const mine = balls.filter((b) => isMain(b) && same(b.batting_team, team));
    const perOver: { runs: number; wkts: number }[] = [];
    let legal = 0;
    for (const b of mine) {
      const o = Math.floor(legal / R.bpo);
      perOver[o] ??= { runs: 0, wkts: 0 };
      perOver[o].runs += num(b.runs_bat) + num(b.extra_runs);
      if (isWicket(b)) perOver[o].wkts++;
      if (yes(b.counts_as_ball)) legal++;
    }
    for (let i = 0; i < perOver.length; i++) perOver[i] ??= { runs: 0, wkts: 0 };
    const cumulative = [0];
    perOver.forEach((o) => cumulative.push(cumulative[cumulative.length - 1] + o.runs));
    return { team, perOver, cumulative };
  });
}
