import { same } from './api';
import { parTotal, resourceLeft } from './prediction';
import { isOwnGoal } from './sports';

const num = (v: any) => Number(v) || 0;
const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';

/** Points for a team in an event-based sport (own goals count for the opponent). */
export function teamScore(events: any[], teamId: any, oppId: any) {
  return events.reduce((sum, e) => {
    if (isOwnGoal(e)) return same(e.team_id, oppId) ? sum + Math.max(1, num(e.points)) : sum;
    return same(e.team_id, teamId) ? sum + num(e.points) : sum;
  }, 0);
}

export const periodOf = (e: any) => num(e.quarter) || 1;

// ---------- cricket ----------

export type Innings = { runs: number; wickets: number; balls: number; retired?: number };

export function inningsStats(balls: any[]): Innings {
  let runs = 0, wickets = 0, legal = 0;
  const away = new Set<string>(); // retired hurt, not (yet) back
  for (const b of balls) {
    runs += num(b.runs_bat) + num(b.extra_runs);
    if (yes(b.wicket)) wickets++;
    if (yes(b.counts_as_ball)) legal++;
    if (b.extra_type === 'retired' && b.player_out != null && b.player_out !== '') away.add(String(b.player_out));
    for (const k of ['striker', 'non_striker']) if (b[k] != null && away.has(String(b[k]))) away.delete(String(b[k]));
  }
  return { runs, wickets, balls: legal, retired: away.size };
}

/**
 * Balls saved by the old Streamlit app use team NAMES for batting_team and `runs` / `extras`
 * columns instead of runs_bat / extra_runs. Convert those rows to the current shape; new rows pass through.
 */
export function normalizeBalls(balls: any[], matches: any[], teams: any[]) {
  const filled = (v: any) => v != null && v !== '';
  return balls.map((b) => {
    const legacyRuns = !filled(b.runs_bat) && filled(b.runs);
    const legacyTeam = filled(b.batting_team) && isNaN(Number(b.batting_team));
    if (!legacyRuns && !legacyTeam) return b;
    const out = { ...b };
    if (legacyRuns) {
      out.runs_bat = num(b.runs);
      out.extra_runs = num(b.extras);
      out.wicket = yes(b.wicket) ? 'Yes' : 'No';
      if (!filled(out.counts_as_ball)) out.counts_as_ball = 'Yes';
    }
    if (legacyTeam) {
      const m = matches.find((x) => same(x.match_id, b.match_id));
      const name = String(b.batting_team).trim().toLowerCase();
      const t = teams.find(
        (t) => (same(t.team_id, m?.team1_id) || same(t.team_id, m?.team2_id)) && String(t.team_name).trim().toLowerCase() === name,
      );
      if (t) out.batting_team = t.team_id;
    }
    return out;
  });
}

export const overs = (balls: number, bpo = 6) => `${Math.floor(balls / bpo)}.${balls % bpo}`;

// ---------- match configuration ----------

export type TieBreaker = 'super_over' | 'tie';
export type RainRule = 'dls' | 'arr' | 'none';
/** Rules a match is played under (set when the match / tournament is created; sensible defaults otherwise). */
export type Rules = {
  overs: number; bpo: number; players: number; bowlerMax: number; freeHit: boolean; powerplay: number;
  wideRuns: number; noBallRuns: number; tieBreaker: TieBreaker; retirement: 'standard' | 'custom'; retireAt: number;
  rain: RainRule; ballType: string;
};
/** Powerplay overs for a format: 6 of 20, 10 of 50, otherwise about 30%. */
export const defaultPowerplay = (o: number) => (o >= 50 ? 10 : o === 20 ? 6 : Math.max(1, Math.round(o * 0.3)));
const filled = (v: any) => v != null && v !== '';
export function matchRules(m: any): Rules {
  const o = num(m?.overs_per_innings) || 20;
  return {
    overs: o,
    bpo: Math.min(10, Math.max(4, num(m?.balls_per_over) || 6)),
    players: num(m?.players_per_side), // 0 = from the Playing XI / squad
    bowlerMax: num(m?.bowler_max_overs), // 0 = ICC rule (overs / 5)
    freeHit: !(m?.free_hit === 'No' || m?.free_hit === false),
    powerplay: filled(m?.powerplay_overs) ? num(m.powerplay_overs) : defaultPowerplay(o),
    wideRuns: filled(m?.wide_runs) ? num(m.wide_runs) : 1,
    noBallRuns: filled(m?.noball_runs) ? num(m.noball_runs) : 1,
    tieBreaker: m?.tie_breaker === 'tie' ? 'tie' : 'super_over',
    retirement: m?.retirement === 'custom' ? 'custom' : 'standard',
    retireAt: num(m?.retire_at),
    rain: m?.rain_rule === 'arr' ? 'arr' : m?.rain_rule === 'none' ? 'none' : 'dls',
    ballType: String(m?.ball_type ?? ''),
  };
}
/** Penalty runs that came with a wide / no-ball (stored on the ball as `pen`; older balls = 1). */
export const penOf = (b: any) => (b?.pen != null && b.pen !== '' ? num(b.pen) : 1);
/** Balls per over a ball was bowled with (stored as `bpo` when it isn't 6). */
const bpoOf = (b: any) => num(b?.bpo) || 6;


/** Team that bats first according to the saved toss (null when no toss was recorded). */
export function battingFirstFromToss(match: any) {
  const w = match?.toss_winner, d = String(match?.toss_decision ?? '').toLowerCase();
  if (w == null || w === '' || !d) return null;
  if (d.startsWith('bat')) return w;
  return same(w, match?.team1_id) ? match?.team2_id : match?.team1_id;
}

/** A Super Over round: two 1-over innings. Round 1 innings are 3 & 4, round 2 are 5 & 6, and so on. */
export type SoRound = {
  round: number; batFirst: any; batSecond: any;
  a: any[]; b: any[]; sa: Innings; sb: Innings; aDone: boolean; bDone: boolean;
};

/**
 * DLS-style revised target after rain (our resource model, not the official ICC tables).
 *  R1 = resources team 1 had, R2 = resources team 2 has (fractions of a full scheduled innings).
 *  R2 < R1 -> target = S x R2/R1 + 1;  R2 >= R1 -> target = S + G x (R2 - R1) + 1, G = par score for the format.
 */
/** One rain interruption: overs cut from `from` to `to` after `b` legal balls with `w` wickets down. */
export type RainCut = { from: number; to: number; b: number; w: number };

/** Every rain cut for innings 1 or 2, oldest first (inn1_cuts / inn2_cuts JSON; older matches stored a single cut). */
export function rainCuts(match: any, inn: 1 | 2): RainCut[] {
  try {
    const list = JSON.parse(String(match?.[`inn${inn}_cuts`] ?? ''));
    if (Array.isArray(list)) return list.map((c: any) => ({ from: num(c.from), to: num(c.to), b: num(c.b), w: num(c.w) }));
  } catch { /* not set */ }
  if (!num(match?.[`inn${inn}_overs`])) return [];
  const N = num(match?.overs_per_innings) || 20;
  const from = inn === 1 ? N : num(match?.inn2_start_overs) || num(match?.inn1_overs) || N;
  return [{ from, to: num(match[`inn${inn}_overs`]), b: num(match[`inn${inn}_cut_balls`]), w: num(match[`inn${inn}_cut_wkts`]) }];
}

function dlsModel(match: any, N: number, o1: number, o2: number, w1 = 10, w2 = 10, k = 1) {
  // k = balls per over / 6: everything is measured in 6-ball overs, so 5- or 8-ball overs work too.
  const r = (oversLeft: number, w: number) => resourceLeft(Math.max(0, oversLeft), w, N * k);
  // Resources lost to each interruption = what was left before the cut - what's left after it.
  // Wickets as a share of a 10-wicket innings, so a 6-a-side team losing 3 counts like losing 5.
  const lost = (cuts: RainCut[], wk: number) =>
    cuts.reduce((sum, c) => sum + r(c.from * k - c.b / 6, (c.w * 10) / wk) - r(c.to * k - c.b / 6, (c.w * 10) / wk), 0);
  const R1 = 1 - lost(rainCuts(match, 1), w1);
  const cuts2 = rainCuts(match, 2);
  const start2 = cuts2.length ? cuts2[0].from : o2; // overs the chase was given before any cut in innings 2
  const R2 = r(start2 * k, 0) - lost(cuts2, w2);
  return { R1, R2, r, G: parTotal(N * k), k };
}
/** Runs team 2 should have, given it has used `R2used` of the resources (S = team 1's total). */
const parFor = (S: number, R1: number, R2used: number, G: number) => Math.max(0, R2used < R1 ? (S * R2used) / R1 : S + G * (R2used - R1));
function dlsTarget(match: any, s1Runs: number, N: number, o1: number, o2: number, w1 = 10, w2 = 10, k = 1) {
  const m = dlsModel(match, N, o1, o2, w1, w2, k);
  return Math.floor(parFor(s1Runs, m.R1, m.R2, m.G)) + 1;
}

/** Overs the chasing side must face for a rain-affected match to have a result (ICC: 5 in a T20, 20 in an ODI). */
export const minOversForResult = (N: number) => (N <= 10 ? 2 : N <= 20 ? 5 : Math.min(20, Math.ceil(N * 0.4)));

/**
 * Bowling limits (ICC): each bowler may bowl overs / 5 (rounded down); when the overs don't divide by 5,
 * (overs mod 5) bowlers may bowl one extra. 20 -> 4 each; 18 -> 3 each, three bowlers may bowl 4.
 */
export function bowlerLimits(totalOvers: number) {
  const o = Math.max(1, Math.floor(totalOvers));
  const base = Math.floor(o / 5), extra = o % 5;
  return { base, extra, max: base + (extra ? 1 : 0) };
}
/** Can a bowler with `ballsBowled` bowl another over? `extended` = bowlers already past the base limit. */
export function canBowlMore(ballsBowled: number, lim: { base: number; extra: number }, extended: number, bpo = 6) {
  if (ballsBowled < lim.base * bpo) return true;
  if (!lim.extra || ballsBowled >= (lim.base + 1) * bpo) return false;
  return ballsBowled > lim.base * bpo || extended < lim.extra;
}

export type Phase = 'inn1' | 'inn2' | 'so1' | 'so2' | 'done';

/**
 * Where a cricket match stands.
 *  - All out = the batting side's XI size - 1 (default 10), via `maxWkts(teamId)`.
 *  - "End innings" closes an innings (match.innings1_closed / innings2_closed / so_closed_<n>).
 *  - Rain: match.inn1_overs / inn2_overs shorten an innings; the chase then gets a DLS-style target.
 *  - Ties go to Super Overs (match.super_overs = rounds started). Each round is 1 over / 2 wickets a side;
 *    round 1: the side that batted second bats first; later rounds alternate. A tied round needs another.
 *  - match.abandoned ends the match with no result.
 * `innings` keeps the old meaning for screens: 1 / 2 = main innings, 3 = match over, 4 = Super Over in progress.
 */
export function cricketState(scores: any[], match: any, firstBatId: any, maxWkts: (teamId: any) => number = () => 10) {
  const team1 = match?.team1_id, team2 = match?.team2_id;
  const secondBatId = same(firstBatId, team1) ? team2 : team1;
  const main = scores.filter((s) => num(s.innings) < 3);
  const so = scores.filter((s) => num(s.innings) >= 3);
  const inn1 = main.filter((s) => same(s.batting_team, firstBatId));
  const inn2 = main.filter((s) => same(s.batting_team, secondBatId));
  const s1 = inningsStats(inn1), s2 = inningsStats(inn2);
  const w1 = Math.max(1, maxWkts(firstBatId)), w2 = Math.max(1, maxWkts(secondBatId));

  // Overs: scheduled N; rain can cut innings 1 to o1 and innings 2 to o2. Overs can be 4-10 balls long.
  const R = matchRules(match);
  const BPO = R.bpo, k = BPO / 6;
  const N = R.overs;
  const o1 = num(match?.inn1_overs) || N;
  const o2 = num(match?.inn2_overs) || o1;
  const maxBalls = N * BPO, maxBalls1 = o1 * BPO, maxBalls2 = o2 * BPO;
  // Overs cut by rain. Rain rule: DLS-style (default), average run rate, or none (target unchanged).
  const rain = !!(num(match?.inn1_overs) || num(match?.inn2_overs)) && R.rain !== 'none';

  const abandoned = yes(match?.abandoned);
  const inn1Done = yes(match?.innings1_closed) || s1.wickets >= w1 || s1.balls >= maxBalls1;
  const arrTarget = () => Math.floor((s1.runs * maxBalls2) / maxBalls1) + 1; // same run rate over the chase's balls
  const target = inn1Done ? (rain ? (R.rain === 'arr' ? arrTarget() : dlsTarget(match, s1.runs, N, o1, o2, w1, w2, k)) : s1.runs + 1) : null;
  const inn2Done = inn1Done && (yes(match?.innings2_closed) || s2.wickets >= w2 || s2.balls >= maxBalls2 || (target != null && s2.runs >= target));
  const tiedMain = inn1Done && inn2Done && target != null && s2.runs === target - 1;

  // Super Over rounds
  const rounds = tiedMain && R.tieBreaker === 'super_over' ? num(match?.super_overs) || (yes(match?.super_over) ? 1 : 0) : 0;
  const SO_BALLS = BPO, SO_WKTS = Math.min(2, w1, w2);
  const closed = (inn: number) => yes(match?.[`so_closed_${inn}`]) || (inn === 3 && yes(match?.so1_closed)) || (inn === 4 && yes(match?.so2_closed));
  const soRounds: SoRound[] = [];
  let soPhase: 'so1' | 'so2' | null = null, soWinner: any = null;
  for (let r = 1; r <= rounds; r++) {
    const batFirst = r % 2 === 1 ? secondBatId : firstBatId;
    const batSecond = r % 2 === 1 ? firstBatId : secondBatId;
    const a = so.filter((s) => num(s.innings) === 2 * r + 1), b = so.filter((s) => num(s.innings) === 2 * r + 2);
    const sa = inningsStats(a), sb = inningsStats(b);
    const aDone = closed(2 * r + 1) || sa.wickets >= SO_WKTS || sa.balls >= SO_BALLS;
    const bDone = aDone && (closed(2 * r + 2) || sb.wickets >= SO_WKTS || sb.balls >= SO_BALLS || sb.runs > sa.runs);
    soRounds.push({ round: r, batFirst, batSecond, a, b, sa, sb, aDone, bDone });
    if (!aDone) { soPhase = 'so1'; break; }
    if (!bDone) { soPhase = 'so2'; break; }
    if (sb.runs !== sa.runs) { soWinner = sb.runs > sa.runs ? batSecond : batFirst; break; }
  }
  const lastRound = soRounds[soRounds.length - 1] ?? null;
  const superOver = rounds > 0;
  // Every Super Over played so far is finished and tied: another one is needed.
  const soTied = superOver && !soPhase && soWinner == null;

  // DLS par score right now in a chase (what team 2 "should" have for the resources used), and the
  // minimum chase length for a result if rain ends the match early.
  const minBalls = minOversForResult(N) * BPO;
  let dlsPar: number | null = null;
  if (inn1Done && !inn2Done && R.rain !== 'none') {
    if (R.rain === 'arr') dlsPar = Math.floor((s1.runs * s2.balls) / maxBalls1);
    else {
      const m = dlsModel(match, N, o1, o2, w1, w2, k);
      const left = m.r(o2 * k - s2.balls / 6, (s2.wickets * 10) / w2);
      dlsPar = Math.floor(parFor(s1.runs, m.R1, m.R2 - left, m.G));
    }
  }
  const parDecides = abandoned && dlsPar != null && s2.balls >= minBalls;
  const rainTag = R.rain === 'arr' ? ' (ARR)' : ' (DLS)';

  const phase: Phase = abandoned ? 'done'
    : !inn1Done ? 'inn1' : !inn2Done ? 'inn2'
    : soPhase ?? 'done';

  const P = {
    inn1: { battingId: firstBatId, bowlingId: secondBatId, current: inn1, cur: s1, curMax: maxBalls1, curWkts: w1, curTarget: null as number | null, inningsNo: 1, soRound: 0 },
    inn2: { battingId: secondBatId, bowlingId: firstBatId, current: inn2, cur: s2, curMax: maxBalls2, curWkts: w2, curTarget: target, inningsNo: 2, soRound: 0 },
  };
  const soLive = (half: 'so1' | 'so2', R: SoRound) => half === 'so1'
    ? { battingId: R.batFirst, bowlingId: R.batSecond, current: R.a, cur: R.sa, curMax: SO_BALLS, curWkts: SO_WKTS, curTarget: null as number | null, inningsNo: 2 * R.round + 1, soRound: R.round }
    : { battingId: R.batSecond, bowlingId: R.batFirst, current: R.b, cur: R.sb, curMax: SO_BALLS, curWkts: SO_WKTS, curTarget: R.sa.runs + 1 as number | null, inningsNo: 2 * R.round + 2, soRound: R.round };
  const live = phase === 'inn1' || phase === 'inn2' ? P[phase]
    : phase === 'so1' || phase === 'so2' ? soLive(phase, lastRound!)
    : lastRound ? soLive('so2', lastRound) : P.inn2;

  // Result (only once the match is over)
  let winnerId: any = null, margin = '', noResult = false;
  if (phase === 'done') {
    const inHand = Math.max(0, w2 - s2.wickets - (yes(match?.innings2_closed) ? s2.retired ?? 0 : 0));
    const t = target ?? s1.runs + 1;
    if (abandoned && !inn2Done) {
      // Rain ended the chase: a result by DLS par if enough overs were bowled, else no result.
      if (!parDecides) noResult = true;
      else if (s2.runs > dlsPar!) { winnerId = secondBatId; margin = `${inHand} wicket${inHand === 1 ? '' : 's'}${rainTag}`; }
      else if (s2.runs < dlsPar!) { const by = dlsPar! - s2.runs; winnerId = firstBatId; margin = `${by} run${by === 1 ? '' : 's'}${rainTag}`; }
      // level with par = tie
    }
    else if (s2.runs >= t) { winnerId = secondBatId; margin = `${inHand} wicket${inHand === 1 ? '' : 's'}${rain ? rainTag : ''}`; }
    else if (s2.runs < t - 1) { const by = t - 1 - s2.runs; winnerId = firstBatId; margin = `${by} run${by === 1 ? '' : 's'}${rain ? rainTag : ''}`; }
    else if (soWinner != null) { winnerId = soWinner; margin = soRounds.length > 1 ? `Super Over (round ${soRounds.length})` : 'Super Over'; }
  }

  return {
    firstBatId, secondBatId, inn1, inn2, s1, s2, maxBalls, maxBalls1, maxBalls2, target, w1, w2, rain,
    phase, abandoned, tiedMain, superOver, soRounds, soTied, dlsPar, minBalls, parDecides, rules: R, bpo: BPO,
    // last Super Over round (kept for screens that show one Super Over)
    so1: lastRound?.a ?? [], so2: lastRound?.b ?? [], ss1: lastRound?.sa ?? inningsStats([]), ss2: lastRound?.sb ?? inningsStats([]),
    innings: (phase === 'inn1' ? 1 : phase === 'inn2' ? 2 : phase === 'done' ? 3 : 4) as 1 | 2 | 3 | 4,
    ...live,
    winnerId, margin, noResult,
  };
}

export type BatFig = { runs: number; balls: number; fours: number; sixes: number; out: boolean; how: string };
export type BowlFig = { runs: number; balls: number; wickets: number; maidens: number };
export type FieldFig = { catches: number; runOuts: number; stumpings: number };

const has = (v: any) => v != null && v !== '';
export const isWicket = (b: any) => yes(b.wicket);
export const isWide = (b: any) => yes(b.is_wide);
export const isNoBall = (b: any) => yes(b.is_no_ball);
const isBye = (b: any) => String(b.extra_type ?? '').includes('bye');
/** Penalty runs (+5 to the batting side): not a delivery, not charged to the bowler. */
export const isPenalty = (b: any) => String(b.extra_type ?? '').startsWith('penalty');
/** Penalty awarded to the FIELDING side (Law 41): stored on that side's innings. */
export const isFieldPenalty = (b: any) => b.extra_type === 'penalty_field';
/** Retired hurt: the batter leaves (not out) and may come back. */
export const isRetired = (b: any) => b.extra_type === 'retired';
/**
 * Wickets that aren't a delivery: retired out, timed out, and the non-striker run out
 * before the ball is bowled ("backing up"). No ball faced, nothing charged to the bowler.
 */
export const isEvent = (b: any) => b.extra_type === 'retired_out' || b.extra_type === 'timed_out' || b.extra_type === 'backing_up';
/** Dismissals NOT credited to the bowler (Laws 34, 37, 38, 40, 25.4). */
export const NOT_BOWLERS_WICKET = ['Run Out', 'Obstructing the field', 'Hit the ball twice', 'Retired Out', 'Timed Out'];

/** Batting and bowling figures per player id across the given balls, in order of appearance. */
export function cricketFigures(balls: any[]) {
  const bat: Record<string, BatFig> = {};
  const bowl: Record<string, BowlFig> = {};
  const field: Record<string, FieldFig> = {};
  const batOrder: string[] = [];
  const bowlOrder: string[] = [];
  const overRuns: Record<string, { legal: number; runs: number; bowler: string; bpo: number }> = {};
  let extras = 0;
  const extrasBy = { b: 0, lb: 0, w: 0, nb: 0, p: 0 }; // byes, leg byes, wides, no-balls, penalties

  const batter = (k: string) => {
    if (!bat[k]) { bat[k] = { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: '' }; batOrder.push(k); }
    return bat[k];
  };

  for (const b of balls) {
    const exr = num(b.extra_runs);
    extras += exr;
    if (isPenalty(b)) extrasBy.p += exr;
    else if (isWide(b)) extrasBy.w += exr; // all runs off a wide are wides
    else if (isNoBall(b)) { const pn = Math.min(penOf(b), exr); extrasBy.nb += pn; if (isBye(b)) extrasBy[String(b.extra_type).includes('leg') ? 'lb' : 'b'] += exr - pn; }
    else if (isBye(b)) extrasBy[String(b.extra_type).startsWith('leg') ? 'lb' : 'b'] += exr;
    if (isPenalty(b)) continue; // runs to the team only
    if (isRetired(b)) {
      if (has(b.player_out)) { const f = batter(String(b.player_out)); if (!f.out) f.how = 'retired hurt'; }
      continue;
    }
    if (isEvent(b)) {
      if (isWicket(b) && has(b.player_out)) {
        const f = batter(String(b.player_out));
        f.out = true;
        f.how = b.extra_type === 'backing_up' ? 'Run Out (backing up)' : String(b.wicket_type);
        if (b.extra_type === 'backing_up' && has(b.fielder)) { field[String(b.fielder)] ??= { catches: 0, runOuts: 0, stumpings: 0 }; field[String(b.fielder)].runOuts++; }
      }
      continue;
    }
    const wide = isWide(b), nb = isNoBall(b), bye = isBye(b);
    const rb = num(b.runs_bat);
    if (has(b.striker)) {
      const f = batter(String(b.striker));
      if (f.how === 'retired hurt' && !f.out) f.how = ''; // came back in
      f.runs += rb;
      if (!wide) f.balls++;
      // An all-run 4 is runs, not a boundary (boundary: 'No'); older rows without the flag count as boundaries.
      if (rb === 4 && b.boundary !== 'No') f.fours++;
      if (rb === 6 && b.boundary !== 'No') f.sixes++;
    }
    if (has(b.non_striker)) batter(String(b.non_striker));
    if (isWicket(b)) {
      const f = batter(has(b.player_out) ? String(b.player_out) : String(b.striker));
      f.out = true;
      f.how = b.wicket_type && b.wicket_type !== 'none' ? String(b.wicket_type) : 'Out';
      // Fielding credit: `fielder` (current app) or `runout_by` (old Streamlit rows).
      const wt = String(b.wicket_type ?? '');
      const by = has(b.fielder) ? String(b.fielder) : wt === 'Run Out' && has(b.runout_by) ? String(b.runout_by) : '';
      if (by) {
        field[by] ??= { catches: 0, runOuts: 0, stumpings: 0 };
        if (wt === 'Caught') field[by].catches++;
        else if (wt === 'Run Out') field[by].runOuts++;
        else if (wt === 'Stumped') field[by].stumpings++;
      }
    }
    if (has(b.bowler)) {
      const k = String(b.bowler);
      if (!bowl[k]) { bowl[k] = { runs: 0, balls: 0, wickets: 0, maidens: 0 }; bowlOrder.push(k); }
      // Byes / leg byes aren't the bowler's fault — but on a no-ball + byes the 1-run no-ball still is.
      const conceded = rb + (bye ? (nb ? penOf(b) : 0) : num(b.extra_runs));
      bowl[k].runs += conceded;
      if (!wide && !nb) bowl[k].balls++;
      if (isWicket(b) && !NOT_BOWLERS_WICKET.includes(String(b.wicket_type))) bowl[k].wickets++;
      const ok = `${b.match_id}|${b.innings}|${b.over}|${k}`;
      overRuns[ok] ??= { legal: 0, runs: 0, bowler: k, bpo: bpoOf(b) };
      overRuns[ok].runs += conceded;
      if (!wide && !nb) overRuns[ok].legal++;
    }
  }
  Object.values(overRuns).forEach((o) => { if (o.legal >= o.bpo && o.runs === 0) bowl[o.bowler].maidens++; });
  return { bat, bowl, field, batOrder, bowlOrder, extras, extrasBy };
}

/** Fall of wickets ("2-45") and partnerships for one innings, in order. */
export function partnerships(balls: any[], bpo = 6) {
  const fow: { wicket: number; score: number; out: string; over: string }[] = [];
  const parts: { a: string; b: string; runs: number; balls: number }[] = [];
  let score = 0, wkts = 0, legal = 0;
  let cur: { a: string; b: string; runs: number; balls: number } | null = null;
  for (const b of balls) {
    const runs = num(b.runs_bat) + num(b.extra_runs);
    score += runs;
    if (yes(b.counts_as_ball)) legal++;
    if (isPenalty(b)) { if (cur) cur.runs += runs; continue; }
    if (isRetired(b)) { if (cur && (cur.runs > 0 || cur.balls > 0)) parts.push(cur); cur = null; continue; } // a retirement ends the partnership
    if (isEvent(b)) {
      if (isWicket(b)) {
        wkts++;
        fow.push({ wicket: wkts, score, out: String(b.player_out ?? ''), over: overs(legal, bpo) });
        if (cur) parts.push(cur);
        cur = null;
      }
      continue;
    }
    if (!cur) cur = { a: String(b.striker ?? ''), b: String(b.non_striker ?? ''), runs: 0, balls: 0 };
    cur.runs += runs;
    if (!isWide(b)) cur.balls++;
    if (isWicket(b)) {
      wkts++;
      fow.push({ wicket: wkts, score, out: has(b.player_out) ? String(b.player_out) : String(b.striker), over: overs(legal, bpo) });
      parts.push(cur);
      cur = null;
    }
  }
  if (cur && (cur.runs > 0 || cur.balls > 0)) parts.push(cur);
  return { fow, parts };
}

/** Short label for one delivery, e.g. "4", "W", "1wd", "nb2", "2lb", "5p", "RH". */
export function ballLabel(b: any) {
  const rb = num(b.runs_bat), ex = num(b.extra_runs);
  if (isPenalty(b)) return `${ex}p`;
  if (isRetired(b)) return 'RH';
  if (isWicket(b)) return 'W';
  if (isWide(b)) return ex > penOf(b) ? `${ex - penOf(b)}wd` : 'wd';
  if (isNoBall(b) && isBye(b)) return `nb${ex - penOf(b)}${String(b.extra_type).includes('leg') ? 'lb' : 'b'}`;
  if (isNoBall(b)) return rb ? `nb${rb}` : 'nb';
  if (isBye(b)) return `${ex}${String(b.extra_type).startsWith('leg') ? 'lb' : 'b'}`;
  return String(rb);
}

/** Who is on strike / bowling after this delivery (odd runs swap, wicket/retirement clears, over end swaps + new bowler). */
export function afterBall(b: any, legalBallsAfter: number, bpo = num(b?.bpo) || 6) {
  let on = String(b.striker ?? ''), off = String(b.non_striker ?? ''), bowler = String(b.bowler ?? '');
  if (isPenalty(b)) return { on, off, bowler };
  const ex = num(b.extra_runs), rb = num(b.runs_bat);
  const ran = isRetired(b) || isEvent(b) ? 0 : isWide(b) ? ex - penOf(b) : isBye(b) ? (isNoBall(b) ? ex - penOf(b) : ex) : rb;
  if (ran % 2 === 1) [on, off] = [off, on];
  const outId = has(b.player_out) ? String(b.player_out) : String(b.striker);
  if (isWicket(b) && b.wicket_type === 'Run Out' && (b.runout_end === 'striker' || b.runout_end === 'non_striker')) {
    // Law 38: the not-out batter stays at the end they reached; the new batter goes to the end where the wicket was broken.
    const survivor = outId === String(b.striker ?? '') ? String(b.non_striker ?? '') : String(b.striker ?? '');
    [on, off] = b.runout_end === 'striker' ? ['', survivor] : [survivor, ''];
  } else if (isWicket(b) || isRetired(b)) {
    if (on === outId) on = '';
    if (off === outId) off = '';
  }
  if (yes(b.counts_as_ball) && legalBallsAfter > 0 && legalBallsAfter % bpo === 0) {
    [on, off] = [off, on];
    bowler = '';
  }
  return { on, off, bowler };
}

/**
 * Free hit (limited-overs rule): the delivery after a no-ball is a free hit; it stays a free hit
 * if that delivery is itself a wide or no-ball. On a free hit the batter can only be run out.
 */
export function isFreeHit(inningsBalls: any[], enabled = true) {
  if (!enabled) return false;
  let fh = false;
  for (const b of inningsBalls) {
    if (isPenalty(b) || isRetired(b) || isEvent(b)) continue;
    if (isNoBall(b)) fh = true;
    else if (!isWide(b)) fh = false; // a legal delivery uses up the free hit; a wide carries it over
  }
  return fh;
}


export const sr =(runs: number, balls: number) => (balls ? ((runs / balls) * 100).toFixed(1) : '0.0');
export const econ = (runs: number, balls: number, bpo = 6) => (balls ? ((runs / balls) * bpo).toFixed(2) : '0.00');

/** Powerplay overs of innings 1 / 2: scaled down when rain shortened that innings before the powerplay ended (ICC). */
export const powerplayFor = (match: any, inn: number) => num(match?.[`inn${inn}_powerplay`]) || matchRules(match).powerplay;
/** Runs / wickets in the powerplay (the first `ppOvers` overs) of one innings. */
export function powerplayScore(inningsBalls: any[], ppOvers: number, bpo = 6) {
  let legal = 0, runs = 0, wkts = 0;
  for (const b of inningsBalls) {
    if (legal >= ppOvers * bpo) break;
    runs += num(b.runs_bat) + num(b.extra_runs);
    if (yes(b.wicket)) wkts++;
    if (yes(b.counts_as_ball)) legal++;
  }
  return { runs, wkts, balls: legal };
}
