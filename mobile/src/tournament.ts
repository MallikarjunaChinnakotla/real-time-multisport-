import { same, today } from './api';
import type { CricketData, MatchSummary, TableRow } from './cricketData';
import { isApproved, leaderboard, matchAwards, playerNameOf, pointsTable, resultText, scoreText, teamNameOf } from './cricketData';

/** Match-rule fields copied from a tournament onto each fixture it generates. */
const RULE_KEYS = [
  'match_format', 'overs_per_innings', 'ball_type', 'players_per_side', 'bowler_max_overs', 'balls_per_over', 'free_hit',
  'powerplay_overs', 'wide_runs', 'noball_runs', 'tie_breaker', 'retirement', 'retire_at', 'rain_rule',
];
export const rulesOf = (t: any) => Object.fromEntries(RULE_KEYS.filter((k) => t?.[k] != null && t[k] !== '').map((k) => [k, t[k]]));

export type TourFormat = 'league' | 'knockout' | 'league_knockout';
export const TOUR_FORMATS: [TourFormat, string][] = [['league', 'League'], ['knockout', 'Knockout'], ['league_knockout', 'League + Knockout']];
export const formatOfTournament = (t: any): TourFormat => (t?.tournament_format === 'knockout' ? 'knockout' : t?.tournament_format === 'league_knockout' ? 'league_knockout' : 'league');
export const tourFormatLabel = (t: any) => TOUR_FORMATS.find(([k]) => k === formatOfTournament(t))![1];
const num = (v: any) => Number(v) || 0;
const GROUP_NAMES = 'ABCDEFGH';
export const groupCount = (t: any) => Math.max(1, Math.min(8, num(t?.groups) || 1));

/** Teams in a tournament (approved only unless `all`), in registration order. */
export function tournamentTeams(d: CricketData, t: any, all = false) {
  return d.teams
    .filter((x) => same(x.tournament_id, t.tournament_id) && (all || isApproved(x)))
    .sort((a, b) => Number(a.team_id) - Number(b.team_id));
}

/** Can teams still register? Closed after the deadline, once full, or once the tournament is over. */
export function registrationState(d: CricketData, t: any): { open: boolean; reason: string } {
  const now = today();
  if (t.reg_closed === 'Yes') return { open: false, reason: 'The organiser has closed registration.' };
  if (t.end_date && String(t.end_date) < now) return { open: false, reason: 'The tournament is over.' };
  if (t.reg_deadline && String(t.reg_deadline) < now) return { open: false, reason: `Registration closed on ${t.reg_deadline}.` };
  const cap = num(t.team_count);
  if (cap && tournamentTeams(d, t, true).filter((x) => x.status !== 'rejected' && x.status !== 'withdrawn').length >= cap) return { open: false, reason: `Full: ${cap} teams registered.` };
  return { open: true, reason: '' };
}

/** Max squad size for a team in this tournament (0 = no limit). */
export const squadCap = (d: CricketData, team: any) => num(d.tournaments.find((t) => same(t.tournament_id, team?.tournament_id))?.players_per_team);

/** Groups and their teams. One group = everyone in one league table. */
export function groupsOf(d: CricketData, t: any) {
  const teams = tournamentTeams(d, t);
  const n = groupCount(t);
  if (n === 1) return [{ name: 'A', label: 'League', teams }];
  return GROUP_NAMES.slice(0, n).split('').map((g) => ({ name: g, label: `Group ${g}`, teams: teams.filter((x) => x.group === g) }))
    .concat([{ name: '', label: 'Not in a group yet', teams: teams.filter((x) => !x.group || !GROUP_NAMES.slice(0, n).includes(x.group)) }])
    .filter((g) => g.name || g.teams.length);
}

/** Balanced groups: deal the teams out A, B, C, …, C, B, A (snake), so each group gets a mix. */
export function autoGroups(teams: any[], n: number): { teamId: any; group: string }[] {
  const out: { teamId: any; group: string }[] = [];
  teams.forEach((t, i) => {
    const round = Math.floor(i / n), pos = i % n;
    out.push({ teamId: t.team_id, group: GROUP_NAMES[round % 2 === 0 ? pos : n - 1 - pos] });
  });
  return out;
}

/** Round robin (circle method): every team plays every other once; rounds keep teams from playing twice in a row. */
export function roundRobin<T>(teams: T[]): [T, T][] {
  const list: (T | null)[] = [...teams];
  if (list.length % 2) list.push(null); // bye
  const n = list.length, out: [T, T][] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      if (a != null && b != null) out.push([a, b]);
    }
    list.splice(1, 0, list.pop()!); // rotate everyone but the first
  }
  // home / away: the team with fewer home games so far is at home (ties: whoever was away last time)
  const homes = new Map<T, number>(), lastHome = new Map<T, boolean>();
  const res = out.map(([a, b]) => {
    const ha = homes.get(a) ?? 0, hb = homes.get(b) ?? 0;
    const aHome = ha !== hb ? ha < hb : !(lastHome.get(a) ?? false) || (lastHome.get(b) ?? false);
    const [h, w] = aHome ? [a, b] : [b, a];
    homes.set(h, (homes.get(h) ?? 0) + 1); lastHome.set(h, true); lastHome.set(w, false);
    return [h, w] as [T, T];
  });
  // even out what the greedy pass couldn't: move home games from the team with most to the team with fewest (via a chain if needed)
  for (let guard = 0; guard < 200; guard++) {
    const hc = (x: T) => homes.get(x) ?? 0;
    const all = [...new Set(res.flat())];
    const hi = all.reduce((p, q) => (hc(q) > hc(p) ? q : p)), lo = all.reduce((p, q) => (hc(q) < hc(p) ? q : p));
    if (hc(hi) - hc(lo) <= 1) break;
    // BFS over "flip this match" moves: hi gives a home game to someone, who passes one on… until lo receives one
    const prev = new Map<T, number>(), seen = new Set<T>([hi]), q: T[] = [hi];
    while (q.length && !seen.has(lo)) {
      const x = q.shift()!;
      res.forEach(([h, w], i) => { if (h === x && !seen.has(w)) { seen.add(w); prev.set(w, i); q.push(w); } });
    }
    if (!seen.has(lo)) break;
    for (let x = lo; x !== hi;) { const i = prev.get(x)!; const [h, w] = res[i]; res[i] = [w, h]; x = h; }
    homes.set(hi, hc(hi) - 1); homes.set(lo, hc(lo) + 1);
  }
  return res;
}

const addDays = (ymd: string, n: number) => {
  const [y, m, dd] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, dd + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};
export const groundsOf = (t: any) => String(t?.grounds ?? t?.ground ?? '').split(',').map((g) => g.trim()).filter(Boolean);

/**
 * League fixtures for every group (round robin, once or twice), spread over days from the start date:
 * `perDay` matches a day, grounds used in turn, kick-off times from `times`.
 */
export function leagueFixtures(d: CricketData, t: any, opts: { start: string; perDay: number; times: string[]; legs: 1 | 2; rules?: Record<string, any> }) {
  const grounds = groundsOf(t);
  const pairs: { a: any; b: any; group: string }[] = [];
  for (const g of groupsOf(d, t).filter((x) => x.name)) {
    const rr = roundRobin(g.teams.map((x) => x.team_id));
    const legs = opts.legs === 2 ? [...rr, ...rr.map(([a, b]) => [b, a] as [any, any])] : rr;
    legs.forEach(([a, b]) => pairs.push({ a, b, group: g.name }));
  }
  // Interleave groups so every group plays early on.
  const byGroup = new Map<string, typeof pairs>();
  pairs.forEach((p) => { if (!byGroup.has(p.group)) byGroup.set(p.group, []); byGroup.get(p.group)!.push(p); });
  const queues = [...byGroup.values()], ordered: typeof pairs = [];
  while (queues.some((q) => q.length)) queues.forEach((q) => { const p = q.shift(); if (p) ordered.push(p); });
  const times = opts.times.length ? opts.times : [''];
  const slots = times.length * Math.max(1, grounds.length); // distinct (time, ground) pairs in a day
  const perDay = Math.max(1, Math.min(opts.perDay, slots));
  const out: any[] = [];
  let queue = [...ordered], day = 0;
  while (queue.length) {
    const busy = new Set<string>(), today2: typeof pairs = [], rest: typeof pairs = [];
    for (const p of queue) {
      if (today2.length < perDay && !busy.has(String(p.a)) && !busy.has(String(p.b))) { today2.push(p); busy.add(String(p.a)); busy.add(String(p.b)); }
      else rest.push(p);
    }
    today2.forEach((p, k) => out.push({
      tournament_id: Number(t.tournament_id),
      team1_id: Number(p.a), team2_id: Number(p.b),
      stage: 'League', group: groupCount(t) > 1 ? p.group : '',
      match_date: addDays(opts.start, day),
      // fill every ground at a time slot before moving to the next slot
      match_time: times[Math.floor(k / Math.max(1, grounds.length)) % times.length] ?? '',
      venue: grounds.length ? grounds[k % grounds.length] : String(t.location ?? ''),
      ...(opts.rules ?? rulesOf(t)),
    }));
    queue = rest; day++;
  }
  return out;
}

export type GroupTable = { name: string; label: string; rows: TableRow[]; qualify: number; complete: boolean };

/** Qualifiers from each group for the knockouts (default: top 4 of one league, top 2 of each group). */
export const qualifiersPerGroup = (t: any) => num(t?.qualifiers) || (groupCount(t) === 1 ? 4 : 2);

/** One points table per group (league matches only). */
export function standings(d: CricketData, t: any, sums: MatchSummary[]): GroupTable[] {
  const fmt = formatOfTournament(t);
  const leagueSums = sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && s.match.stage !== 'KO');
  const all = pointsTable(d, leagueSums, t.tournament_id);
  return groupsOf(d, t).filter((g) => g.name).map((g) => {
    const ids = new Set(g.teams.map((x) => String(Number(x.team_id))));
    const mine = leagueSums.filter((s) => ids.has(String(Number(s.match.team1_id))) && ids.has(String(Number(s.match.team2_id))));
    return {
      name: g.name, label: g.label,
      rows: all.filter((r) => ids.has(String(Number(r.id)))),
      qualify: fmt === 'league_knockout' ? Math.min(qualifiersPerGroup(t), g.teams.length) : fmt === 'league' ? 1 : 0,
      complete: mine.length > 0 && mine.every((s) => s.status === 'finished'),
    };
  });
}

export type Slot = { label: string; teamId: any | null; group?: string; seedNo?: number };
export type KoMatch = { round: number; slot: number; name: string; a: Slot; b: Slot; summary: MatchSummary | null; winnerId: any | null; bye: boolean; winnerSeed?: number };
export type KoRound = { round: number; name: string; matches: KoMatch[] };

/** Seed positions in bracket order, so seeds 1 and 2 can only meet in the final: 4 -> [1,4,2,3]. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}
const roundName = (teams: number) => (teams <= 2 ? 'Final' : teams === 4 ? 'Semi-final' : teams === 8 ? 'Quarter-final' : `Round of ${teams}`);

/**
 * The knockout bracket. League + Knockout: seeds come from the group tables (A1, B1, …, A2, B2, …),
 * crossed so group winners meet runners-up. Knockout only: seeds are the teams in registration order.
 * Later rounds fill in with winners as matches finish. Missing seeds become byes.
 */
/** `tables` lets another sport supply its own group tables (default: cricket standings). */
export type TablesFn = (d: any, t: any, sums: any[]) => GroupTable[];
export function bracket(d: CricketData, t: any, sums: any[], tables: TablesFn = standings as TablesFn) {
  const fmt = formatOfTournament(t);
  if (fmt === 'league') return { rounds: [] as KoRound[], seeded: false, champion: null as any };
  let seeds: Slot[] = [];
  let seeded = true; // are the seeds final (league finished)?
  if (fmt === 'league_knockout') {
    const tbls = tables(d, t, sums);
    const q = qualifiersPerGroup(t);
    seeded = tbls.length > 0 && tbls.every((g) => g.complete);
    const single = tbls.length === 1;
    for (let r = 0; r < q; r++) for (const g of tbls) if (r < g.rows.length || !g.rows.length) {
      seeds.push({ label: `${single ? 'League' : `Group ${g.name}`} #${r + 1}`, teamId: g.rows[r]?.id ?? null, group: single ? undefined : g.name });
    }
  } else {
    // seeded entries first (seed 1, 2, …) so the draw keeps seeds apart; unseeded in registration order
    const byseed = [...tournamentTeams(d, t)].sort((x, y) => (num(x.seed) > 0 ? num(x.seed) : 1e6) - (num(y.seed) > 0 ? num(y.seed) : 1e6));
    seeds = byseed.map((x) => ({ label: x.team_name, teamId: x.team_id }));
  }
  if (seeds.length < 2) return { rounds: [] as KoRound[], seeded, champion: null };
  let size = 2;
  while (size < seeds.length) size *= 2;
  const ko = sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && s.match.stage === 'KO');
  const find = (round: number, slot: number) => ko.find((s) => num(s.match.ko_round) === round && num(s.match.ko_slot) === slot) ?? null;

  const rounds: KoRound[] = [];
  const order = seedOrder(size);
  let prev: KoMatch[] = [];
  for (let r = 1, teams = size; teams >= 2; r++, teams /= 2) {
    const name = roundName(teams);
    const matches: KoMatch[] = [];
    for (let i = 0; i < teams / 2; i++) {
      let a: Slot, b: Slot;
      if (r === 1) {
        const sa = seeds[order[2 * i] - 1], sb = seeds[order[2 * i + 1] - 1];
        a = sa ? { ...sa, seedNo: order[2 * i] } : { label: 'Bye', teamId: null };
        b = sb ? { ...sb, seedNo: order[2 * i + 1] } : { label: 'Bye', teamId: null };
      } else {
        const fa = prev[2 * i], fb = prev[2 * i + 1];
        a = { label: `Winner ${fa.name}`, teamId: fa.winnerId, seedNo: fa.winnerSeed };
        b = { label: `Winner ${fb.name}`, teamId: fb.winnerId, seedNo: fb.winnerSeed };
      }
      const s = find(r, i);
      if (s) { a = { ...a, teamId: s.match.team1_id }; b = { ...b, teamId: s.match.team2_id }; }
      const bye = r === 1 && (a.label === 'Bye' || b.label === 'Bye');
      let winnerId = bye ? (a.label === 'Bye' ? b.teamId : a.teamId) : s && s.status === 'finished' ? s.winnerId : null;
      // a finished knockout match without a winner (washed out / no result): the organiser's pick, else the higher seed goes through
      if (!bye && s && s.status === 'finished' && winnerId == null) {
        winnerId = s.match.ko_winner != null && s.match.ko_winner !== '' ? s.match.ko_winner : (a.seedNo ?? 99) <= (b.seedNo ?? 99) ? a.teamId : b.teamId;
      }
      const winnerSeed = winnerId == null ? undefined : same(winnerId, a.teamId) ? a.seedNo : b.seedNo;
      matches.push({ round: r, slot: i, name: teams === 2 ? 'Final' : `${name} ${i + 1}`, a, b, summary: s, winnerId, bye, winnerSeed });
    }
    if (r === 1) {
      const clash = (x: Slot, y: Slot) => !!x.group && x.group === y.group;
      for (const m of matches) {
        if (!clash(m.a, m.b) || m.summary) continue;
        const other = matches.find((o) => o !== m && !o.bye && !o.summary && !clash(m.a, o.b) && !clash(o.a, m.b));
        if (other) { const tmp = m.b; m.b = other.b; other.b = tmp; }
      }
    }
    rounds.push({ round: r, name, matches });
    prev = matches;
  }
  const final = rounds[rounds.length - 1]?.matches[0];
  return { rounds, seeded, champion: final?.winnerId ?? null };
}

/** Knockout matches that can be created now (both teams known, not created yet). */
export function nextKnockoutMatches(d: CricketData, t: any, sums: any[], o: { tables?: TablesFn; rules?: Record<string, any> } = {}) {
  const { rounds, seeded } = bracket(d, t, sums, o.tables);
  if (formatOfTournament(t) === 'league_knockout' && !seeded) return []; // seeds aren't final until every group match is played
  const lastDate = sums.filter((s) => same(s.match.tournament_id, t.tournament_id)).map((s) => String(s.match.match_date ?? '')).sort().pop();
  const date = lastDate && lastDate >= today() ? addDays(lastDate, 1) : today();
  const grounds = groundsOf(t);
  const out: any[] = [];
  for (const R of rounds) {
    const ready = R.matches.filter((m) => !m.bye && !m.summary && m.a.teamId != null && m.b.teamId != null);
    if (ready.length) {
      ready.forEach((m, i) => out.push({
        tournament_id: Number(t.tournament_id), team1_id: Number(m.a.teamId), team2_id: Number(m.b.teamId),
        stage: 'KO', ko_round: m.round, ko_slot: m.slot, ko_name: m.name,
        match_date: date, venue: grounds.length ? grounds[i % grounds.length] : String(t.location ?? ''),
        ...(o.rules ?? { ...rulesOf(t), tie_breaker: 'super_over' }), // a knockout needs a winner
      }));
      break; // one round at a time
    }
  }
  // third-place play-off (tournament option): the two losing semi-finalists
  const semis = rounds.length >= 2 ? rounds[rounds.length - 2] : null;
  if (t.third_place === 'Yes' && semis && semis.matches.length === 2 && semis.matches.every((m) => m.winnerId != null && !m.bye)) {
    const finalRound = rounds[rounds.length - 1].round;
    const exists = sums.some((s) => same(s.match.tournament_id, t.tournament_id) && s.match.stage === 'KO' && num(s.match.ko_round) === finalRound && num(s.match.ko_slot) === 1);
    const losers = semis.matches.map((m) => (same(m.winnerId, m.a.teamId) ? m.b.teamId : m.a.teamId));
    if (!exists && losers.every((x) => x != null)) out.push({
      tournament_id: Number(t.tournament_id), team1_id: Number(losers[0]), team2_id: Number(losers[1]), stage: 'KO', ko_round: finalRound, ko_slot: 1, ko_name: 'Third place',
      match_date: date, venue: grounds[0] ?? String(t.location ?? ''), ...(o.rules ?? { ...rulesOf(t), tie_breaker: 'super_over' }),
    });
  }
  return out;
}

/** Matches done / planned (league round robins + knockout games still to come). */
export function tournamentProgress(d: CricketData, t: any, sums: any[], tables?: TablesFn) {
  const mine = sums.filter((s) => same(s.match.tournament_id, t.tournament_id));
  const done = mine.filter((s) => s.status === 'finished').length;
  const fmt = formatOfTournament(t);
  let planned = 0;
  if (fmt !== 'knockout') {
    const league = mine.filter((s) => s.match.stage !== 'KO').length;
    const rr = groupsOf(d, t).filter((g) => g.name).reduce((sum, g) => sum + (g.teams.length * (g.teams.length - 1)) / 2 * (num(t.legs) === 2 ? 2 : 1), 0);
    planned += Math.max(league, rr);
  }
  if (fmt !== 'league') {
    const { rounds } = bracket(d, t, sums, tables);
    planned += rounds.flatMap((r) => r.matches).filter((m) => !m.bye).length;
  }
  return { done, total: Math.max(planned, mine.length) };
}

/** Best batter (runs), best bowler (wickets), player of the tournament (match impact added up), most sixes. */
export function tournamentAwards(d: CricketData, t: any, sums: MatchSummary[]) {
  const ids = new Set(d.matches.filter((m) => same(m.tournament_id, t.tournament_id)).map((m) => String(Number(m.match_id))));
  const lb = leaderboard(d, (m) => ids.has(String(Number(m.match_id))));
  const bestBat = [...lb].filter((r) => r.runs > 0).sort((a, b) => b.runs - a.runs || b.sr - a.sr)[0] ?? null;
  const bestBowl = [...lb].filter((r) => r.wickets > 0).sort((a, b) => b.wickets - a.wickets || a.econ - b.econ)[0] ?? null;
  const sixes = [...lb].filter((r) => r.sixes > 0).sort((a, b) => b.sixes - a.sixes)[0] ?? null;
  const impact: Record<string, number> = {};
  for (const s of sums) {
    if (!same(s.match.tournament_id, t.tournament_id) || s.status !== 'finished' || s.noResult) continue;
    for (const p of matchAwards(d, s).perfs) impact[p.id] = (impact[p.id] ?? 0) + p.impact;
  }
  const potId = Object.entries(impact).sort((a, b) => b[1] - a[1])[0]?.[0];
  const pot = potId ? lb.find((r) => r.id === potId) ?? { id: potId, name: playerNameOf(d, potId), team: '', runs: 0, wickets: 0 } as any : null;
  return { bestBat, bestBowl, sixes, pot };
}

/** A complete text report to share: details, champion, tables, awards, leaders and every result. */
export function tournamentReport(d: CricketData, t: any, sums: MatchSummary[]) {
  const mine = sums.filter((s) => same(s.match.tournament_id, t.tournament_id));
  const { champion, rounds } = bracket(d, t, sums);
  const tables = standings(d, t, sums);
  const aw = tournamentAwards(d, t, sums);
  const p = tournamentProgress(d, t, sums);
  const final = rounds[rounds.length - 1]?.matches[0];
  const runnerUp = final?.summary?.status === 'finished' && final.winnerId != null ? (same(final.a.teamId, final.winnerId) ? final.b.teamId : final.a.teamId) : null;
  const leagueWinner = formatOfTournament(t) === 'league' && tables[0]?.complete ? tables[0].rows[0]?.id : null;
  const L: string[] = [];
  L.push(`🏆 ${t.tournament_name}`);
  L.push([t.match_format, tourFormatLabel(t), t.ball_type ? `${t.ball_type} ball` : ''].filter(Boolean).join(' · '));
  L.push(`${t.start_date ?? ''} – ${t.end_date ?? ''}${t.location ? ` · ${t.location}` : ''}`);
  L.push(`${p.done} of ${p.total} matches completed`);
  if (champion != null || leagueWinner != null) L.push('', `Champions: ${teamNameOf(d, champion ?? leagueWinner)}`);
  if (runnerUp != null) L.push(`Runners-up: ${teamNameOf(d, runnerUp)}`);
  for (const g of tables) {
    L.push('', `${g.label} — P W L T/NR Pts NRR`);
    g.rows.forEach((r, i) => L.push(`${i + 1}. ${r.name}  ${r.played} ${r.won} ${r.lost} ${r.tied + r.nr} ${r.points} ${r.played - r.nr > 0 ? `${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(3)}` : '–'}`));
  }
  L.push('', 'Awards');
  if (aw.pot) L.push(`Player of the tournament: ${aw.pot.name}`);
  if (aw.bestBat) L.push(`Best batter: ${aw.bestBat.name} (${aw.bestBat.runs} runs)`);
  if (aw.bestBowl) L.push(`Best bowler: ${aw.bestBowl.name} (${aw.bestBowl.wickets} wickets)`);
  if (aw.sixes) L.push(`Most sixes: ${aw.sixes.name} (${aw.sixes.sixes})`);
  const done = mine.filter((s) => s.status === 'finished').sort((a, b) => String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')));
  if (done.length) {
    L.push('', 'Results');
    done.forEach((s) => L.push(`${s.match.ko_name ? `${s.match.ko_name}: ` : ''}${s.first.name} ${scoreText(s.first)} v ${s.second.name} ${scoreText(s.second)} — ${resultText(d, s)}`));
  }
  L.push('', 'Shared from SportsHub');
  return L.join('\n');
}
