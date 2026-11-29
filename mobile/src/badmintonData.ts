import { api, same } from './api';
import { esc, kv, page, table } from './insights';
import { bPlayerStats, bPointsTable, bResultText, bRulesSummary, bSummary, bTeamName, bid, eventsOf, isDoublesEvent, TIE_FORMATS, winPct, type BData, type BSummary } from './badminton';
import { bracket, formatOfTournament, groupsOf, qualifiersPerGroup, tournamentProgress, tourFormatLabel, type GroupTable } from './tournament';

/** Everything the badminton screens need, in one load. */
export async function loadBadminton(): Promise<BData> {
  const [tournaments, teams, players, matches, scores] = await Promise.all([
    api.list('badminton', 'tournaments'), api.list('badminton', 'teams'), api.list('badminton', 'players'), api.list('badminton', 'matches'), api.list('badminton', 'scores'),
  ]);
  const idsIn = new Set(matches.map((m) => String(Number(m.match_id))));
  return { tournaments, teams, players, matches, scores: scores.filter((s) => idsIn.has(String(Number(s.match_id)))) };
}

export const allSummariesB = (d: BData) => d.matches.map((m) => bSummary(d, m));
export const byRecentB = (a: BSummary, b: BSummary) =>
  String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')) || Number(b.match.match_id) - Number(a.match.match_id);

/** Group tables (one table, or one per group) in the shape the shared knockout code expects. */
export function bStandings(d: BData, t: any, sums: BSummary[]): GroupTable[] {
  const league = sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && !String(s.match.stage ?? '').startsWith('KO'));
  const fmt = formatOfTournament(t);
  return groupsOf(d as any, t).filter((g) => g.name).map((g) => {
    const inG = new Set(g.teams.map((x: any) => String(Number(x.team_id))));
    const mine = league.filter((s) => inG.has(String(Number(s.match.team1_id))) && inG.has(String(Number(s.match.team2_id))));
    return {
      name: g.name, label: g.label, rows: bPointsTable(d, mine, t.tournament_id, inG) as any,
      qualify: fmt === 'league_knockout' ? Math.min(qualifiersPerGroup(t), g.teams.length) : fmt === 'league' ? 1 : 0,
      complete: mine.length > 0 && mine.every((s) => s.status === 'finished'),
    };
  });
}
export const bTablesFn = (d: any, t: any, s: any[]) => bStandings(d, t, s);

/** Match-format fields stored on a tournament and copied to every match it creates. */
export const B_RULE_KEYS = ['games_per_match', 'points_per_game', 'deuce', 'match_type', 'event', 'challenges'];
export const bRulesOf = (t: any) => Object.fromEntries(B_RULE_KEYS.filter((k) => t?.[k] != null && t[k] !== '').map((k) => [k, t[k]]));

// ---------- reports (PDF via expo-print) ----------

export function bMatchReportHtml(d: BData, s: BSummary) {
  const g = s.state, nm = (id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  const side = (x: typeof g.a) => (g.lineups[String(x.id)] ?? []).map(nm).join(' / ');
  const body = `<h2>${esc(s.first.name)} v ${esc(s.second.name)}</h2><p class="muted">${esc([d.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name, s.match.match_date, s.match.venue].filter(Boolean).join(' · '))}</p>
    <h2>${esc(bResultText(d, s))}</h2>
    ${table(['Game', s.first.name, s.second.name], g.games.filter((x) => x.a + x.b > 0).map((x, i) => [`Game ${i + 1}`, x.a, x.b]))}
    <h2>Statistics</h2>${table(['', s.first.name, s.second.name], [['Players', side(g.a), side(g.b)], ['Total points', g.a.points, g.b.points], ['Points on own serve', g.a.servePts, g.b.servePts], ['Points on receive', g.a.receivePts, g.b.receivePts], ['Longest run', g.a.longest, g.b.longest], ['Winners', g.a.winners, g.b.winners], ['Errors', g.a.errorsMade, g.b.errorsMade]])}
    ${g.startedAt ? `<p class="muted">Started ${esc(new Date(g.startedAt).toLocaleString())}${g.endedAt ? ` · finished ${esc(new Date(g.endedAt).toLocaleTimeString())}` : ''} · ${g.minutes} minutes</p>` : ''}
    <p class="muted">${esc(bRulesSummary(s.match))}</p>`;
  return page(`${s.first.name} v ${s.second.name}`, 'Badminton match report', body);
}

export function bPlayerReport(d: BData, id: any) {
  const p = d.players.find((x) => same(x.player_id, id));
  const s = bPlayerStats(d)[String(id)];
  const name = p?.player_name ?? String(id);
  const games = d.matches.map((m) => bSummary(d, m)).filter((x) => x.status === 'finished' && (x.state.lineups[String(x.first.id)] ?? []).concat(x.state.lineups[String(x.second.id)] ?? []).includes(String(id)));
  const body = `<h2>Profile</h2>${kv([['Player ID', bid(id)], ['Plays', p?.handedness ? `${p.handedness}-handed` : '–'], ['Category', p?.category || '–'], ['City', p?.city || '–']])}
    <h2>Career</h2>${s ? kv([['Matches', s.matches.size], ['Won', s.won], ['Lost', s.lost], ['Win %', `${winPct(s)}%`], ['Games won', s.gamesWon], ['Games lost', s.gamesLost], ['Points won', s.pointsWon], ['Points lost', s.pointsLost], ['Serve points won', s.serveRallies ? `${Math.round((s.servePts / s.serveRallies) * 100)}%` : '–'], ['Winners', s.winners], ['Errors', s.errors], ['Longest run', s.longest]]) : '<p class="muted">No matches yet.</p>'}
    <h2>Matches</h2>${table(['Date', 'Match', 'Result'], games.map((x) => [String(x.match.match_date ?? ''), `${x.first.name} v ${x.second.name}`, bResultText(d, x)]))}`;
  return { title: `${name} — badminton report`, html: page(`${name} — career report`, bid(id), body) };
}

export function bTournamentReport(d: BData, t: any) {
  const sums = allSummariesB(d).filter((s) => same(s.match.tournament_id, t.tournament_id));
  const tables = bStandings(d, t, allSummariesB(d));
  const br = bracket(d as any, t, allSummariesB(d), bTablesFn), pr = tournamentProgress(d as any, t, allSummariesB(d), bTablesFn);
  const body = `${kv([['Format', tourFormatLabel(t)], ['Matches', `${pr.done} of ${pr.total}`], ['Champion', br.champion != null ? bTeamName(d, br.champion) : '–'], ['Scoring', bRulesSummary(t)]])}
    ${tables.map((g) => `<h2>${esc(g.label)}</h2>${table(['Team', 'P', 'W', 'L', 'GD', 'PD', 'Pts'], g.rows.map((r: any) => [r.name, r.played, r.won, r.lost, r.gd, r.pd, r.points]))}`).join('')}
    <h2>Results</h2>${table(['Date', 'Match', 'Result'], sums.filter((s) => s.status === 'finished').map((s) => [String(s.match.match_date ?? ''), `${s.match.ko_name ? `${s.match.ko_name}: ` : ''}${s.first.name} v ${s.second.name}`, bResultText(d, s)]))}`;
  return page(t.tournament_name, 'Badminton tournament report', body);
}

// ---------- several events in one tournament ----------

/** The tournament as seen by one event (MS, WS…): only that event's entries and matches. One-event tournaments are unchanged. */
export function forEvent(d: BData, t: any, e: string): BData {
  const evs = eventsOf(t);
  if (evs.length < 2) return d;
  const mineT = (x: any) => same(x.tournament_id, t.tournament_id);
  const ev = (x: any) => String(x.event || evs[0]);
  return { ...d, teams: d.teams.filter((x) => !mineT(x) || ev(x) === e), matches: d.matches.filter((m) => !mineT(m) || ev(m) === e) };
}
/** Match rules for an event of a tournament (doubles events play doubles). */
export function eventRules(t: any, e: string) {
  const base = bRulesOf(t);
  const team = t?.team_event === 'Yes';
  return { ...base, event: e, match_type: team ? 'team' : isDoublesEvent(e) ? 'doubles' : e === 'OPEN' ? (base.match_type ?? 'singles') : 'singles', ...(team ? { tie: 'Yes', tie_format: t.tie_format || 'bo3' } : {}) };
}

// ---------- team ties ----------

/** Create a team tie and its rubbers (each rubber is a normal match; players are picked when it starts). */
export async function createTie(base: Record<string, any>, format: string) {
  const f = TIE_FORMATS[format] ?? TIE_FORMATS.bo3;
  const tie = await api.add('badminton', 'matches', { ...base, tie: 'Yes', tie_format: format, match_type: 'team' });
  const { tournament_id: _t, stage: _s, group: _g, ko_round: _r, ko_slot: _k, ko_name: _n, tie: _x, tie_format: _f, match_type: _m, ...rest } = base;
  for (let i = 0; i < f.rubbers.length; i++) {
    await api.add('badminton', 'matches', { ...rest, parent_tie: tie.match_id, rubber_no: i + 1, match_type: f.rubbers[i], tournament_id: '', stage: '', team1_players: '', team2_players: '' });
  }
  return tie;
}
/** Add a match (a tie with rubbers when the tournament is a team event). */
export const addFixture = (m: Record<string, any>) => (m.tie === 'Yes' ? createTie(m, m.tie_format || 'bo3') : api.add('badminton', 'matches', m));

// ---------- 3rd place ----------

/** The 3rd / 4th place play-off: the two semi-final losers, once both semi-finals are finished. */
export function thirdPlaceMatch(d: BData, t: any, sums: BSummary[], rules: Record<string, any>) {
  if (t?.third_place !== 'Yes') return null;
  const br = bracket(d as any, t, sums, bTablesFn);
  const semi = br.rounds.find((r) => r.matches.length === 2);
  if (!semi || semi.matches.some((m) => m.winnerId == null || !m.summary)) return null;
  if (sums.some((s) => same(s.match.tournament_id, t.tournament_id) && s.match.stage === 'KO3')) return null;
  const loser = (m: any) => (same(m.winnerId, m.a.teamId) ? m.b.teamId : m.a.teamId);
  return { tournament_id: Number(t.tournament_id), team1_id: Number(loser(semi.matches[0])), team2_id: Number(loser(semi.matches[1])), stage: 'KO3', ko_name: '3rd place', match_date: semi.matches[0].summary?.match.match_date ?? '', ...rules };
}

// ---------- CSV (Excel) export ----------

/** Share any badminton report as a CSV file that Excel / Sheets open (built from the report's HTML tables). */
export async function shareCsv(title: string, html: string) {
  const { reportCsv } = await import('./kabaddiReports');
  const { File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const f = new File(Paths.cache, `${title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'badminton_report'}.csv`);
  f.create({ overwrite: true });
  await f.write('\uFEFF' + reportCsv({ title, summary: [], html }));
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: title });
  return f.uri;
}
