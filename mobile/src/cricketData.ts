import { same } from './api';
const yes = (v: any) => v === true || v === 'Yes' || v === 'yes' || v === 1 || v === '1';
import type { BatFig, BowlFig } from './scoring';
import { battingFirstFromToss, cricketFigures, cricketState, isFieldPenalty, isPenalty, overs } from './scoring';

export type CricketData = { tournaments: any[]; teams: any[]; players: any[]; matches: any[]; scores: any[] };

export type Side = { id: any; name: string; runs: number; wickets: number; balls: number; batted: boolean; allOut: boolean; quota: number; bpo: number };
export type MatchSummary = {
  match: any;
  status: 'upcoming' | 'live' | 'finished';
  first: Side; // batted first (or team 1 if not started)
  second: Side;
  winnerId: any | null; // null = tie, no result, or not finished
  margin: string; // "14 runs" / "4 wickets" / "Super Over"
  innings: 1 | 2 | 3 | 4;
  noResult: boolean; // abandoned
  superOver: { first: Side; second: Side } | null;
  toss: string; // "Warriors won the toss and chose to bat"
  maxBalls: number;
  dlsTarget: number | null; // revised target after rain, else null
  dlsPar: number | null; // par score that decided a match abandoned during the chase, else null
};

export const teamNameOf = (d: CricketData, id: any) => d.teams.find((t) => same(t.team_id, id))?.team_name ?? `Team ${id}`;
export const playerNameOf = (d: CricketData, id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id ?? '');

/**
 * Wickets that end an innings for a team: its Playing XI size - 1, else squad size - 1, capped at 10.
 * Teams without player records (old data) use the normal 10.
 */
export const allOutFor = (teams: any[], players: any[], match?: any) => (teamId: any) => {
  const team = teams.find((t) => same(t.team_id, teamId));
  const saved = match ? matchXI(match, teamId).length : 0; // XI picked for this match
  const xi = saved >= 2 ? saved : playingXI(team).length;
  const squad = players.filter((p) => same(p.team_id, teamId)).length;
  const pps = Number(match?.players_per_side) || 0; // match rule: players per side
  if (pps >= 2) return (xi >= 2 ? Math.min(xi, pps) : pps) - 1; // e.g. 8-a-side = all out at 7
  const n = xi >= 2 ? xi : squad >= 2 ? squad : 11;
  return Math.min(10, n - 1);
};

export const tossText = (d: CricketData, match: any) => {
  if (match?.toss_winner == null || match?.toss_winner === '' || !match?.toss_decision) return '';
  return `${teamNameOf(d, match.toss_winner)} won the toss and chose to ${String(match.toss_decision).toLowerCase().startsWith('bat') ? 'bat' : 'bowl'}`;
};

/** First main-innings ball's batting side, else the saved toss, else team 1. */
export const firstBattingId = (balls: any[], match: any) =>
  balls.find((b) => (Number(b.innings) < 3 || b.innings == null) && !isFieldPenalty(b))?.batting_team ?? battingFirstFromToss(match) ?? match.team1_id;

export function summarize(d: CricketData, match: any): MatchSummary {
  const balls = d.scores.filter((s) => same(s.match_id, match.match_id));
  const allOut = allOutFor(d.teams, d.players, match);
  const g = cricketState(balls, match, firstBattingId(balls, match), allOut);
  // "batted" = faced at least one real delivery (a fielding-side penalty alone doesn't count).
  const side = (id: any, st: { runs: number; wickets: number; balls: number }, list: any[], maxW: number, quota: number): Side => ({
    id, name: teamNameOf(d, id), ...st, batted: list.some((b) => !isPenalty(b)), allOut: st.wickets >= maxW || ((st as any).retired && st.wickets + (st as any).retired >= maxW && list.length > 0 && closed(id)), quota, bpo: g.bpo,
  });
  const closed = (id: any) => (same(id, g.firstBatId) ? yes(match?.innings1_closed) : yes(match?.innings2_closed));
  const first = side(g.firstBatId, g.s1, g.inn1, g.w1, g.maxBalls1);
  const second = side(g.secondBatId, g.s2, g.inn2, g.w2, g.maxBalls2);
  // a tie that still has its Super Over to play isn't a result yet (unless the scorer ended it as a tie)
  const awaitingSuperOver = !g.abandoned && g.tiedMain && g.rules.tieBreaker === 'super_over' && !g.soRounds.length && !yes(match?.finished);
  const status = awaitingSuperOver ? 'live' : g.abandoned || g.phase === 'done' && balls.length > 0 ? 'finished' : balls.length === 0 ? 'upcoming' : 'live';
  return {
    match, status, first, second,
    winnerId: status === 'finished' ? g.winnerId : null,
    margin: status === 'finished' ? g.margin : '',
    innings: g.innings,
    noResult: g.noResult,
    superOver: g.superOver && g.soRounds.length
      ? (() => {
          const R = g.soRounds[g.soRounds.length - 1];
          return { first: side(R.batFirst, R.sa, R.a, 2, g.bpo), second: side(R.batSecond, R.sb, R.b, 2, g.bpo) };
        })()
      : null,
    toss: tossText(d, match),
    maxBalls: g.maxBalls,
    dlsTarget: g.rain ? g.target : null,
    dlsPar: g.parDecides ? g.dlsPar : null,
  };
}

export const scoreText = (s: Side) => `${s.runs}/${s.wickets}`;
export const oversText = (s: Side) => `${overs(s.balls, s.bpo || 6)} overs`;

/** "26 Nov" from "2025-11-26"; falls back to the raw value. */
export function shortDate(v: any) {
  const d = new Date(String(v ?? ''));
  return isNaN(d.getTime()) ? String(v ?? '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Newest first: by date, then match id. */
export const byRecent = (a: MatchSummary, b: MatchSummary) =>
  String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')) || Number(b.match.match_id) - Number(a.match.match_id);

export type TableRow = {
  id: any; name: string; played: number; won: number; lost: number; tied: number; nr: number; points: number;
  runDiff: number; nrr: number;
};

/**
 * Points table from finished matches: 2 for a win, 1 for a tie or no result.
 * Ranked by points, then Net Run Rate (NRR) = runs scored per over − runs conceded per over.
 * A side bowled out counts as having used its full overs (standard NRR rule). No-result matches don't count for NRR.
 */
export function pointsTable(d: CricketData, summaries: MatchSummary[], tournamentId?: any): TableRow[] {
  const rows: Record<string, TableRow & { rf: number; bf: number; ra: number; bb: number }> = {};
  const row = (id: any) => (rows[String(Number(id))] ??= {
    id, name: teamNameOf(d, id), played: 0, won: 0, lost: 0, tied: 0, nr: 0, points: 0, runDiff: 0, nrr: 0, rf: 0, bf: 0, ra: 0, bb: 0,
  });
  if (tournamentId != null) d.teams.filter((t) => same(t.tournament_id, tournamentId) && isApproved(t)).forEach((t) => row(t.team_id));
  for (const m of summaries) {
    if (m.status !== 'finished' || (tournamentId != null && !same(m.match.tournament_id, tournamentId))) continue;
    if (m.match.stage === 'KO') continue; // knockout games don't count for points or NRR
    const a = row(m.first.id), b = row(m.second.id);
    a.played++; b.played++;
    if (m.noResult) { a.nr++; b.nr++; a.points++; b.points++; continue; }
    const faced = (s: Side) => (s.allOut ? s.quota : s.balls); // all out = full (possibly rain-reduced) quota
    // DLS match (ICC rule): team 1 is credited with (target - 1) runs in the overs team 2 had.
    // Abandoned with a DLS result: team 1 is credited with the par score off the overs team 2 faced.
    const dls = m.dlsTarget != null;
    const r1 = m.dlsPar != null ? m.dlsPar : dls ? m.dlsTarget! - 1 : m.first.runs;
    const b1 = m.dlsPar != null ? faced(m.second) : dls ? m.second.quota : faced(m.first);
    const bpo = m.first.bpo || 6; // overs of this match's own length (6-, 8- or 10-ball overs)
    a.rf += r1; a.bf += b1 / bpo; a.ra += m.second.runs; a.bb += faced(m.second) / bpo;
    b.rf += m.second.runs; b.bf += faced(m.second) / bpo; b.ra += r1; b.bb += b1 / bpo;
    a.runDiff += m.first.runs - m.second.runs;
    b.runDiff += m.second.runs - m.first.runs;
    if (m.winnerId == null) { a.tied++; b.tied++; a.points++; b.points++; }
    else if (same(m.winnerId, a.id)) { a.won++; b.lost++; a.points += 2; }
    else { b.won++; a.lost++; b.points += 2; }
  }
  const h2h = (x: any, y: any) => {
    const m = summaries.filter((q) => q.status === 'finished' && !q.noResult && q.match.stage !== 'KO' && (tournamentId == null || same(q.match.tournament_id, tournamentId))).reverse().find((q: any) => [String(Number(q.first.id)), String(Number(q.second.id))].sort().join() === [String(Number(x.id)), String(Number(y.id))].sort().join() && q.winnerId != null);
    return !m ? 0 : same(m.winnerId, x.id) ? -1 : 1;
  };
  return Object.values(rows)
    .map(({ rf, bf, ra, bb, ...r }) => ({ ...r, nrr: (bf ? rf / bf : 0) - (bb ? ra / bb : 0) }))
    .sort((x, y) => y.points - x.points || y.won - x.won || y.nrr - x.nrr || h2h(x, y) || x.name.localeCompare(y.name));
}

export const nrrText = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(3)}`;

/** Team registration status in a tournament: older teams (no status) count as approved. */
export const isApproved = (t: any) => !t?.status || t.status === 'approved';

/** "T20 · 12 teams · 2026" */
export function tournamentMeta(d: CricketData, t: any) {
  const ms = d.matches.filter((m) => same(m.tournament_id, t.tournament_id));
  const ov = ms.map((m) => Number(m.overs_per_innings)).find((n) => n > 0);
  const teams = d.teams.filter((x) => same(x.tournament_id, t.tournament_id)).length;
  const year = String(t.start_date ?? '').slice(0, 4);
  return [ov ? `T${ov}` : null, `${teams} team${teams === 1 ? '' : 's'}`, /^\d{4}$/.test(year) ? year : null].filter(Boolean).join(' · ');
}

export type Performance = { id: string; name: string; teamId: any; team: string; bat?: BatFig; bowl?: BowlFig; impact: number };

/**
 * Match awards from ball-by-ball data.
 *  - Best batsman: most runs (fewer balls breaks a tie).
 *  - Best bowler:  most wickets (fewer runs conceded, then better economy, breaks a tie).
 *  - Player of the Match: highest "impact" score combining both:
 *      batting  = runs + 1 per four + 2 per six + strike-rate bonus ((SR − 100) / 5, once 10+ balls faced)
 *      bowling  = 25 per wicket + 10 per maiden + economy bonus ((7.5 − econ) × 4, once 2+ overs bowled)
 *      players on the winning side get +10%.
 */
export function matchAwards(d: CricketData, s: MatchSummary) {
  const balls = d.scores.filter((b) => same(b.match_id, s.match.match_id));
  const f = cricketFigures(balls);

  // Which side each player was on, read from the balls themselves (works even for old name-based rows).
  const teamOf: Record<string, any> = {};
  for (const b of balls) {
    const fielding = same(b.batting_team, s.first.id) ? s.second.id : s.first.id;
    for (const k of [b.striker, b.non_striker]) if (k != null && k !== '') teamOf[String(k)] ??= b.batting_team;
    if (b.bowler != null && b.bowler !== '') teamOf[String(b.bowler)] ??= fielding;
  }

  const ids = Array.from(new Set([...f.batOrder, ...f.bowlOrder]));
  const perfs: Performance[] = ids.map((id) => {
    const bat = f.bat[id], bowl = f.bowl[id];
    const batPts = bat ? bat.runs + bat.fours + 2 * bat.sixes + (bat.balls >= 10 ? (((bat.runs / bat.balls) * 100) - 100) / 5 : 0) : 0;
    const bowlPts = bowl
      ? 25 * bowl.wickets + 10 * bowl.maidens + (bowl.balls >= 12 ? (7.5 - (bowl.runs / bowl.balls) * 6) * 4 : 0)
      : 0;
    const teamId = teamOf[id] ?? d.players.find((p) => same(p.player_id, id))?.team_id;
    const onWinners = s.winnerId != null && same(teamId, s.winnerId);
    return {
      id, name: playerNameOf(d, id), teamId, team: teamId != null ? teamNameOf(d, teamId) : '',
      bat, bowl, impact: (batPts + bowlPts) * (onWinners ? 1.1 : 1),
    };
  });

  const bestBat = perfs
    .filter((p) => p.bat && (p.bat.balls > 0 || p.bat.runs > 0))
    .sort((a, b) => b.bat!.runs - a.bat!.runs || a.bat!.balls - b.bat!.balls)[0];
  const bestBowl = perfs
    .filter((p) => p.bowl && p.bowl.balls > 0)
    .sort((a, b) => b.bowl!.wickets - a.bowl!.wickets || a.bowl!.runs - b.bowl!.runs || a.bowl!.runs / a.bowl!.balls - b.bowl!.runs / b.bowl!.balls)[0];
  const potm = [...perfs].sort((a, b) => b.impact - a.impact)[0];
  // Player of the Match: the organiser's pick (match.potm_id) when set, else the impact-score suggestion.
  const pick = s.match?.potm_id != null && s.match.potm_id !== '' ? perfs.find((p) => same(p.id, s.match.potm_id)) : undefined;
  return { potm: pick ?? potm, potmOfficial: !!pick, suggested: potm, bestBat, bestBowl, extras: f.extras, perfs };
}

/** Played / won / lost / win rate for one team, from finished matches. */
export function teamRecord(summaries: MatchSummary[], teamId: any) {
  const games = summaries.filter((m) => m.status === 'finished' && (same(m.first.id, teamId) || same(m.second.id, teamId)));
  const won = games.filter((m) => same(m.winnerId, teamId)).length;
  const nr = games.filter((m) => m.noResult).length;
  const tied = games.filter((m) => m.winnerId == null && !m.noResult).length;
  const played = games.length;
  const decided = played - nr; // win rate ignores abandoned games
  return { played, won, lost: played - won - tied - nr, tied, nr, winRate: decided ? Math.round((won / decided) * 100) : 0 };
}

/** Totals and top performers for one team, from its finished matches. */
export function teamStats(d: CricketData, summaries: MatchSummary[], teamId: any) {
  const games = summaries.filter((m) => m.status === 'finished' && !m.noResult && (same(m.first.id, teamId) || same(m.second.id, teamId)));
  const mine = games.map((m) => (same(m.first.id, teamId) ? m.first : m.second)).filter((s) => s.batted);
  const totals = mine.map((s) => s.runs);
  const ids = new Set(games.map((m) => String(m.match.match_id)));
  const f = cricketFigures(d.scores.filter((b) => ids.has(String(b.match_id)) && (b.innings == null || b.innings === '' || Number(b.innings) < 3)));
  const squad = new Set(d.players.filter((p) => same(p.team_id, teamId)).map((p) => String(p.player_id)));
  const topBat = Object.entries(f.bat).filter(([id]) => squad.has(id)).sort((a, b) => b[1].runs - a[1].runs)[0];
  const topBowl = Object.entries(f.bowl).filter(([id]) => squad.has(id)).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
  return {
    highest: totals.length ? Math.max(...totals) : null,
    lowest: totals.length ? Math.min(...totals) : null,
    average: totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
    topBat: topBat ? { id: topBat[0], name: playerNameOf(d, topBat[0]), runs: topBat[1].runs } : null,
    topBowl: topBowl && topBowl[1].wickets ? { id: topBowl[0], name: playerNameOf(d, topBowl[0]), wickets: topBowl[1].wickets } : null,
    tournaments: [...new Set(summaries.filter((m) => same(m.first.id, teamId) || same(m.second.id, teamId)).map((m) => m.match.tournament_id).filter((x) => x != null && x !== ''))],
  };
}

/** "T-0007" — a readable team code from the numeric id. */
export const teamCode = (id: any) => `T-${String(Number(id) || id).padStart(4, '0')}`;

export const ROLES = ['Batsman', 'Bowler', 'All-rounder', 'Wicket-keeper'] as const;
/** Display names for the stored role values (older data keeps "Batsman" / "Wicket-keeper"). */
export const roleLabel = (r: any) => ({ Batsman: 'Batter', 'Wicket-keeper': 'Wicketkeeper' } as Record<string, string>)[String(r)] ?? String(r ?? '');

/** "CR-P-00001": a player's unique ID, generated from the record id. */
export const playerCode = (id: any) => `CR-P-${String(Number(id) || id).padStart(5, '0')}`;

/** "Right-arm Off-spin" from bowling_arm + bowling_type (falls back to the older single bowling_style). */
export const bowlingText = (p: any) =>
  p?.bowling_type ? [p.bowling_arm ? `${p.bowling_arm}-arm` : '', p.bowling_type].filter(Boolean).join(' ') : String(p?.bowling_style ?? '');

/** Age in years from "YYYY-MM-DD", or null. */
export function ageOf(dob: any) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob ?? ''));
  if (!m) return null;
  const now = new Date(), y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
  return now.getFullYear() - y - (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < da) ? 1 : 0);
}

/** Playing XI is stored on the team as "3,7,9" — read it back as a list of ids. */
export const playingXI = (team: any): string[] =>
  String(team?.playing_xi ?? '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'null');

/** My team: the one picked in Profile, else whoever played most recently, else the first team. */
export function pickMyTeam(d: CricketData, recentFirst: MatchSummary[], pref: string | null) {
  return (
    d.teams.find((t) => same(t.team_id, pref)) ??
    d.teams.find((t) => same(t.team_id, recentFirst.find((m) => m.status !== 'upcoming')?.first.id)) ??
    d.teams[0]
  );
}

/** Result sentence: "Won by 14 runs" for my team, else "Warriors won by 14 runs". */
export function resultText(d: CricketData, m: MatchSummary, myTeamId?: any) {
  if (m.status !== 'finished') return m.status === 'live' ? 'In progress' : 'Not started';
  if (m.noResult) return 'No result (abandoned)';
  if (m.winnerId == null) return m.superOver ? 'Tied, Super Over tied too' : 'Match tied';
  const mine = myTeamId != null && (same(m.first.id, myTeamId) || same(m.second.id, myTeamId));
  if (mine) return `${same(m.winnerId, myTeamId) ? 'Won' : 'Lost'} by ${m.margin}`;
  return `${teamNameOf(d, m.winnerId)} won by ${m.margin}`;
}

/** Green for a win, red for a loss (when my team played), grey otherwise. */
export const resultTone = (m: MatchSummary, myTeamId?: any): 'win' | 'loss' | 'neutral' => {
  if (m.noResult || m.winnerId == null || myTeamId == null || !(same(m.first.id, myTeamId) || same(m.second.id, myTeamId))) return 'neutral';
  return same(m.winnerId, myTeamId) ? 'win' : 'loss';
};

export type LeaderRow = {
  id: string; name: string; team: string; matches: number;
  runs: number; balls: number; fours: number; sixes: number; sr: number;
  wickets: number; bowlBalls: number; conceded: number; econ: number;
  catches: number; runOuts: number;
};

/** Minimum balls faced before a strike rate counts on the leaderboard (stops 6 off 1 ball = SR 600 topping it). */
export const SR_MIN_BALLS = 10;

/** "T20" from overs per innings ("Other" when not set). */
export const formatOf = (m: any) => (Number(m?.overs_per_innings) > 0 ? `T${Number(m.overs_per_innings)}` : 'Other');

/** One row per player with batting, bowling and fielding totals — optionally only for matches that pass `keepMatch`. */
export function leaderboard(d: CricketData, keepMatch?: (m: any) => boolean): LeaderRow[] {
  const inScope = keepMatch ? new Set(d.matches.filter(keepMatch).map((m) => String(Number(m.match_id)))) : null;
  const balls = (inScope ? d.scores.filter((b) => inScope.has(String(Number(b.match_id)))) : d.scores).filter(mainInnings);
  const f = cricketFigures(balls);

  const filled = (v: any) => v != null && v !== '';
  const played: Record<string, Set<string>> = {};
  const started = new Set(balls.map((b) => String(b.match_id)));
  for (const m of d.matches) {
    if (!started.has(String(m.match_id))) continue;
    for (const id of [...matchXI(m, m.team1_id), ...matchXI(m, m.team2_id)]) (played[id] ??= new Set()).add(String(m.match_id));
  }
  const teamOf: Record<string, any> = {};
  for (const b of balls) {
    for (const k of [b.striker, b.non_striker, b.bowler, b.fielder]) {
      if (filled(k)) (played[String(k)] ??= new Set()).add(String(b.match_id));
    }
    for (const k of [b.striker, b.non_striker]) if (filled(k)) teamOf[String(k)] ??= b.batting_team;
  }

  const ids = new Set([...Object.keys(f.bat), ...Object.keys(f.bowl), ...Object.keys(f.field)]);
  return [...ids].map((id) => {
    const bat = f.bat[id], bowl = f.bowl[id], fl = f.field[id];
    const teamId = d.players.find((p) => same(p.player_id, id))?.team_id ?? teamOf[id];
    return {
      id, name: playerNameOf(d, id), team: teamId != null ? teamNameOf(d, teamId) : '',
      matches: played[id]?.size ?? 0,
      runs: bat?.runs ?? 0, balls: bat?.balls ?? 0, fours: bat?.fours ?? 0, sixes: bat?.sixes ?? 0,
      sr: bat?.balls ? (bat.runs / bat.balls) * 100 : 0,
      wickets: bowl?.wickets ?? 0, bowlBalls: bowl?.balls ?? 0, conceded: bowl?.runs ?? 0,
      econ: bowl?.balls ? (bowl.runs / bowl.balls) * 6 : 0,
      catches: fl?.catches ?? 0, runOuts: fl?.runOuts ?? 0,
    };
  });
}

/** Playing XI saved on the match at the toss (team1_xi / team2_xi), as player ids. */
export const matchXI = (match: any, teamId: any): string[] =>
  String((same(teamId, match?.team1_id) ? match?.team1_xi : same(teamId, match?.team2_id) ? match?.team2_xi : '') ?? '')
    .split(',').map((x) => x.trim()).filter((x) => x && x !== 'null');

/** Super Over balls don't count towards player records (ICC playing conditions). */
const mainInnings = (b: any) => b.innings == null || b.innings === '' || Number(b.innings) < 3;

export type Highlight = { id: string; ts: string; kind: 'wicket' | 'fifty' | 'hundred' | 'result'; title: string; body: string; matchId: any; finished: boolean };

/**
 * Notable moments from the ball data: wickets, 50s / 100s, and results. Newest first.
 * Used by the bell (in-app feed) and by local notifications while the app is open.
 */
export function highlights(d: CricketData, limit = 60): Highlight[] {
  const out: Highlight[] = [];
  const recent = d.matches.map((m) => summarize(d, m)).filter((m) => m.status !== 'upcoming').sort(byRecent).slice(0, 15);
  for (const s of recent) {
    const mid = s.match.match_id;
    const label = `${s.first.name} v ${s.second.name}`;
    const balls = d.scores.filter((b) => same(b.match_id, mid));
    const runs: Record<string, number> = {};
    const tot: Record<string, { r: number; w: number }> = {};
    balls.forEach((b, i) => {
      const inn = String(b.innings ?? 1);
      const t = (tot[inn] ??= { r: 0, w: 0 });
      t.r += (Number(b.runs_bat) || 0) + (Number(b.extra_runs) || 0);
      const key = `${mid}|${b.ball_uid ?? i}`;
      const ts = String(b.timestamp ?? '');
      if (b.striker != null && b.striker !== '') {
        const k = `${inn}|${b.striker}`;
        const before = runs[k] ?? 0;
        runs[k] = before + (Number(b.runs_bat) || 0);
        for (const [mark, kind] of [[100, 'hundred'], [50, 'fifty']] as const) {
          if (before < mark && runs[k] >= mark) {
            out.push({ id: `${key}|${kind}`, ts, kind, matchId: mid, finished: s.status === 'finished', title: `${mark === 100 ? 'HUNDRED' : 'FIFTY'}: ${playerNameOf(d, b.striker)}`, body: `${runs[k]} runs · ${label}` });
            break;
          }
        }
      }
      if (String(b.wicket) === 'Yes') {
        t.w++;
        const outId = b.player_out != null && b.player_out !== '' ? b.player_out : b.striker;
        out.push({
          id: `${key}|wicket`, ts, kind: 'wicket', matchId: mid, finished: s.status === 'finished',
          title: `WICKET: ${playerNameOf(d, outId)}${b.wicket_type && b.wicket_type !== 'none' ? ` (${String(b.wicket_type).toLowerCase()})` : ''}`,
          body: `${teamNameOf(d, b.batting_team)} ${t.r}/${t.w} · ${label}`,
        });
      }
    });
    if (s.status === 'finished') {
      out.push({
        id: `${mid}|result`, ts: String(balls[balls.length - 1]?.timestamp ?? s.match.match_date ?? ''), kind: 'result', matchId: mid, finished: true,
        title: `RESULT: ${resultText(d, s)}`, body: `${s.first.name} ${scoreText(s.first)} · ${s.second.name} ${scoreText(s.second)}`,
      });
    }
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit);
}

export type RecentGame = {
  matchId: any; date: string; opponent: string; bat: string | null; bowl: string | null;
  runs: number | null; ballsFaced: number | null; notOut: boolean; wkts: number | null;
};

/** Full career for a player profile: batting, bowling and fielding, plus their last 5 matches. */
export function playerProfile(d: CricketData, playerId: any) {
  const k = String(playerId);
  const byMatch = new Map<string, any[]>();
  for (const b of d.scores.filter(mainInnings)) {
    const mid = String(b.match_id);
    if (!byMatch.has(mid)) byMatch.set(mid, []);
    byMatch.get(mid)!.push(b);
  }
  let innings = 0, runs = 0, balls = 0, outs = 0, fours = 0, sixes = 0, fifties = 0, hundreds = 0, hs = -1, hsNotOut = false;
  let wickets = 0, bowlBalls = 0, conceded = 0, best = { w: -1, r: 0 }, catches = 0, runOuts = 0, stumpings = 0, ducks = 0, threeW = 0, fiveW = 0;
  const recent: (RecentGame & { order: string })[] = [];

  for (const [mid, mballs] of byMatch) {
    const f = cricketFigures(mballs);
    const bat = f.bat[k], bowl = f.bowl[k], fl = f.field[k];
    if (!bat && !bowl && !fl) continue;
    if (bat) { // came to the crease = an innings (0* off 0 balls still counts)
      innings++; runs += bat.runs; balls += bat.balls; fours += bat.fours; sixes += bat.sixes;
      if (bat.out) outs++;
      if (bat.out && bat.runs === 0) ducks++;
      if (bat.runs >= 100) hundreds++; else if (bat.runs >= 50) fifties++;
      if (bat.runs > hs || (bat.runs === hs && !bat.out)) { hs = bat.runs; hsNotOut = !bat.out; }
    }
    if (bowl && bowl.balls > 0) {
      wickets += bowl.wickets; bowlBalls += bowl.balls; conceded += bowl.runs;
      if (bowl.wickets >= 5) fiveW++; else if (bowl.wickets >= 3) threeW++;
      if (bowl.wickets > best.w || (bowl.wickets === best.w && bowl.runs < best.r)) best = { w: bowl.wickets, r: bowl.runs };
    }
    if (fl) { catches += fl.catches; runOuts += fl.runOuts; stumpings += fl.stumpings; }
    const m = d.matches.find((x) => same(x.match_id, mid));
    if (m) {
      const myTeam = mballs.find((b) => same(b.striker, k) || same(b.non_striker, k))?.batting_team
        ?? d.players.find((p) => same(p.player_id, k))?.team_id;
      const opp = same(m.team1_id, myTeam) ? m.team2_id : m.team1_id;
      recent.push({
        matchId: m.match_id, date: String(m.match_date ?? ''), opponent: teamNameOf(d, opp), order: `${m.match_date ?? ''}|${String(m.match_id).padStart(6, '0')}`,
        bat: bat ? `${bat.runs}${bat.out ? '' : '*'} (${bat.balls})` : null,
        bowl: bowl && bowl.balls > 0 ? `${bowl.wickets}/${bowl.runs}` : null,
        runs: bat ? bat.runs : null, ballsFaced: bat ? bat.balls : null, notOut: bat ? !bat.out : false,
        wkts: bowl && bowl.balls > 0 ? bowl.wickets : null,
      });
    }
  }
  // In the Playing XI but didn't bat, bowl or field: still a match played ("DNB").
  const seen = new Set(recent.map((r) => String(r.matchId)));
  for (const m of d.matches) {
    if (seen.has(String(m.match_id)) || !byMatch.has(String(m.match_id))) continue;
    const team = [m.team1_id, m.team2_id].find((t) => matchXI(m, t).includes(k));
    if (team == null) continue;
    recent.push({
      matchId: m.match_id, date: String(m.match_date ?? ''), opponent: teamNameOf(d, same(team, m.team1_id) ? m.team2_id : m.team1_id),
      order: `${m.match_date ?? ''}|${String(m.match_id).padStart(6, '0')}`, bat: 'DNB', bowl: null, runs: null, ballsFaced: null, notOut: false, wkts: null,
    });
  }
  recent.sort((a, b) => b.order.localeCompare(a.order));
  return {
    matches: recent.length, innings, runs, balls, outs, fours, sixes, fifties, hundreds,
    highest: hs < 0 ? '–' : `${hs}${hsNotOut ? '*' : ''}`,
    average: outs ? (runs / outs).toFixed(2) : '–', // average = runs / dismissals; undefined when never out
    strikeRate: balls ? ((runs / balls) * 100).toFixed(1) : '–',
    wickets, bowlBalls, conceded,
    best: best.w < 0 ? '–' : `${best.w}/${best.r}`,
    economy: bowlBalls ? ((conceded / bowlBalls) * 6).toFixed(2) : '–',
    catches, runOuts, stumpings, ducks, threeW, fiveW,
    bowlAverage: wickets ? (conceded / wickets).toFixed(2) : '–',
    bowlStrikeRate: wickets ? (bowlBalls / wickets).toFixed(1) : '–',
    recent: recent.slice(0, 5),
    /** Every match newest first (for charts). */
    history: recent,
  };
}

export type Achievement = { kind: 'award' | 'milestone' | 'record'; icon: string; title: string; detail: string };

/**
 * Awards (Player of the Match, best batter / bowler), milestones (50s, 100s, 3- and 5-wicket hauls,
 * career landmarks) and records (personal bests, and SportsHub-wide records the player holds).
 */
export function playerAchievements(d: CricketData, playerId: any): Achievement[] {
  const k = String(playerId);
  const c = playerProfile(d, playerId);
  const out: Achievement[] = [];

  // Awards from finished matches
  let potm = 0, topBat = 0, topBowl = 0;
  for (const m of d.matches) {
    const s = summarize(d, m);
    if (s.status !== 'finished' || s.noResult) continue;
    const a = matchAwards(d, s);
    if (a.potm?.id === k) potm++;
    if (a.bestBat?.id === k) topBat++;
    if (a.bestBowl?.id === k) topBowl++;
  }
  const n = (x: number, word: string) => `${x} ${word}${x === 1 ? '' : 's'}`;
  if (potm) out.push({ kind: 'award', icon: 'award', title: 'Player of the Match', detail: n(potm, 'time') });
  if (topBat) out.push({ kind: 'award', icon: 'mci:cricket', title: 'Best batter', detail: n(topBat, 'match') });
  if (topBowl) out.push({ kind: 'award', icon: 'target', title: 'Best bowler', detail: n(topBowl, 'match') });

  // Milestones
  if (c.hundreds) out.push({ kind: 'milestone', icon: 'star', title: 'Centuries', detail: n(c.hundreds, 'hundred') });
  if (c.fifties) out.push({ kind: 'milestone', icon: 'trending-up', title: 'Half-centuries', detail: n(c.fifties, 'fifty') });
  if (c.fiveW) out.push({ kind: 'milestone', icon: 'zap', title: '5-wicket hauls', detail: n(c.fiveW, 'haul') });
  if (c.threeW) out.push({ kind: 'milestone', icon: 'zap', title: '3-wicket hauls', detail: n(c.threeW, 'haul') });
  const landmark = (value: number, steps: number[], what: string, icon: string) => {
    const hit = steps.filter((s) => value >= s).pop();
    if (hit) out.push({ kind: 'milestone', icon, title: `${hit.toLocaleString('en-IN')}+ ${what}`, detail: `${value.toLocaleString('en-IN')} so far` });
  };
  landmark(c.runs, [100, 250, 500, 1000, 2000, 5000, 10000], 'career runs', 'bar-chart-2');
  landmark(c.wickets, [10, 25, 50, 100, 200], 'career wickets', 'crosshair');
  landmark(c.matches, [10, 25, 50, 100], 'matches', 'calendar');
  landmark(c.catches + c.stumpings, [10, 25, 50, 100], 'catches & stumpings', 'shield');

  // Records: SportsHub-wide bests (every main-innings performance)
  let hs = { id: '', runs: -1 }, bb = { id: '', w: -1, r: 0 }, six = { id: '', n: 0 };
  const byMatch = new Map<string, any[]>();
  for (const b of d.scores.filter(mainInnings)) {
    const mid = String(b.match_id);
    if (!byMatch.has(mid)) byMatch.set(mid, []);
    byMatch.get(mid)!.push(b);
  }
  for (const balls of byMatch.values()) {
    const f = cricketFigures(balls);
    for (const [id, x] of Object.entries(f.bat)) {
      if (x.runs > hs.runs) hs = { id, runs: x.runs };
      if (x.sixes > six.n) six = { id, n: x.sixes };
    }
    for (const [id, x] of Object.entries(f.bowl)) {
      if (x.balls && (x.wickets > bb.w || (x.wickets === bb.w && x.runs < bb.r))) bb = { id, w: x.wickets, r: x.runs };
    }
  }
  const lb = leaderboard(d);
  const top = (val: (r: LeaderRow) => number) => [...lb].sort((a, b) => val(b) - val(a))[0];
  const mostRuns = top((r) => r.runs), mostWkts = top((r) => r.wickets), mostCatches = top((r) => r.catches);
  if (hs.id === k && hs.runs > 0) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Highest individual score', detail: `${c.highest} — best on SportsHub` });
  if (bb.id === k && bb.w > 0) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Best bowling figures', detail: `${bb.w}/${bb.r} — best on SportsHub` });
  if (six.id === k && six.n >= 3) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most sixes in an innings', detail: `${six.n} sixes` });
  if (mostRuns?.id === k && mostRuns.runs > 0) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most runs on SportsHub', detail: `${mostRuns.runs} runs` });
  if (mostWkts?.id === k && mostWkts.wickets > 0) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most wickets on SportsHub', detail: `${mostWkts.wickets} wickets` });
  if (mostCatches?.id === k && mostCatches.catches > 0) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most catches on SportsHub', detail: `${mostCatches.catches} catches` });
  if (c.highest !== '–') out.push({ kind: 'record', icon: 'user-check', title: 'Personal best (batting)', detail: c.highest });
  if (c.best !== '–') out.push({ kind: 'record', icon: 'user-check', title: 'Personal best (bowling)', detail: c.best });
  return out;
}

export const BAT_STYLES = ['Right-hand bat', 'Left-hand bat'] as const;

/** Career numbers for a player across every recorded ball. */
export function playerCareer(d: CricketData, playerId: any) {
  const main = d.scores.filter(mainInnings);
  const f = cricketFigures(main);
  const k = String(playerId);
  const matchIds = new Set(
    main.filter((s) => same(s.striker, k) || same(s.non_striker, k) || same(s.bowler, k)).map((s) => String(s.match_id)),
  );
  return { matches: matchIds.size, bat: f.bat[k], bowl: f.bowl[k] };
}

/** Scorecard dismissal text: "c Rahul b Suresh", "lbw b Suresh", "run out (Kiran)", "st Dev b Ravi", "not out", "retired hurt". */
export function dismissalOf(balls: any[], playerId: string, name: (id: any) => string) {
  const w = [...balls].reverse().find((b) => String(b.wicket) === 'Yes' && String(b.player_out || b.striker) === playerId);
  if (!w) {
    const retired = balls.some((b) => b.extra_type === 'retired' && String(b.player_out) === playerId);
    const back = retired && [...balls].reverse().find((b) => String(b.striker) === playerId || String(b.non_striker) === playerId);
    return retired && (!back || back.extra_type === 'retired') ? 'retired hurt' : 'not out';
  }
  const bw = w.bowler ? name(w.bowler) : '';
  const fl = w.fielder ? name(w.fielder) : '';
  switch (String(w.wicket_type)) {
    case 'Bowled': return `b ${bw}`;
    case 'LBW': return `lbw b ${bw}`;
    case 'Caught': return fl && fl === bw ? `c & b ${bw}` : `c ${fl || '?'} b ${bw}`;
    case 'Stumped': return `st ${fl || '?'} b ${bw}`;
    case 'Hit Wicket': return `hit wicket b ${bw}`;
    case 'Run Out': return w.extra_type === 'backing_up' ? `run out (${bw}, backing up)` : `run out${fl ? ` (${fl})` : ''}`;
    case 'Obstructing the field': return 'obstructing the field';
    case 'Hit the ball twice': return 'hit the ball twice';
    case 'Retired Out': return 'retired out';
    case 'Timed Out': return 'timed out';
    default: return String(w.wicket_type || 'out').toLowerCase();
  }
}
