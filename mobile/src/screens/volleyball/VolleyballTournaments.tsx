import type { Ctx } from '../team/TeamHub';
import { TeamTournament, TeamTournaments } from '../team/TeamOrg';

/** Volleyball tournaments: browse / create (with volleyball rules). */
export function VolleyballTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamTournaments ctx={ctx} create={create} />;
}

/** One volleyball tournament: teams, fixtures, points table, knockout draw, awards, settings. */
export function VolleyballTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  return <TeamTournament ctx={ctx} tournamentId={tournamentId} />;
}
