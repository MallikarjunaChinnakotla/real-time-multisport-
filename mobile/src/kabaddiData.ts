import { api, same } from './api';
import { kPointsTable, kSummary, type KData, type KSummary } from './kabaddi';
import { formatOfTournament, groupsOf, qualifiersPerGroup, type GroupTable } from './tournament';

/** Everything the kabaddi screens need, in one load. */
export async function loadKabaddi(): Promise<KData> {
  const [tournaments, teams, players, matches, scores] = await Promise.all([
    api.list('kabaddi', 'tournaments'), api.list('kabaddi', 'teams'), api.list('kabaddi', 'players'), api.list('kabaddi', 'matches'), api.list('kabaddi', 'scores'),
  ]);
  const ids = new Set(matches.map((m) => String(Number(m.match_id))));
  return { tournaments, teams, players, matches, scores: scores.filter((s) => ids.has(String(Number(s.match_id)))) };
}

export const allSummaries = (d: KData) => d.matches.map((m) => kSummary(d, m));
export const byRecentK = (a: KSummary, b: KSummary) =>
  String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')) || Number(b.match.match_id) - Number(a.match.match_id);

/** Group tables for a kabaddi tournament (PKL or simple points), in the shape the shared bracket code expects. */
export function kStandings(d: KData, t: any, sums: KSummary[]): GroupTable[] {
  const system = t?.points_system === 'simple' ? 'simple' : 'pkl';
  const league = sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && s.match.stage !== 'KO');
  const all = kPointsTable(d, league, t.tournament_id, system);
  const fmt = formatOfTournament(t);
  return groupsOf(d as any, t).filter((g) => g.name).map((g) => {
    const idsIn = new Set(g.teams.map((x: any) => String(Number(x.team_id))));
    const mine = league.filter((s) => idsIn.has(String(Number(s.match.team1_id))) && idsIn.has(String(Number(s.match.team2_id))));
    return {
      name: g.name, label: g.label,
      rows: all.filter((r) => idsIn.has(String(Number(r.id)))) as any,
      qualify: fmt === 'league_knockout' ? Math.min(qualifiersPerGroup(t), g.teams.length) : fmt === 'league' ? 1 : 0,
      complete: mine.length > 0 && mine.every((s) => s.status === 'finished'),
    };
  });
}

/** Kabaddi match-rule fields (stored on a tournament as defaults and copied to each match). */
export const K_RULE_KEYS = ['half_minutes', 'players_on_mat', 'raid_seconds', 'bonus_min', 'super_tackle_max', 'all_out_points', 'do_or_die', 'timeouts_per_half', 'subs_per_half', 'points_system', 'tie_breaker', 'extra_minutes', 'category', 'ruleset', 'break_minutes', 'bonus', 'super_tackle', 'revival'];
export const kRulesOf = (t: any) => Object.fromEntries(K_RULE_KEYS.filter((k) => t?.[k] != null && t[k] !== '').map((k) => [k, t[k]]));
