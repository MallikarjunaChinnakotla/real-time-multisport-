import type { Ctx } from '../team/TeamHub';
import { TeamTournament, TeamTournaments } from '../team/TeamOrg';

/** Basketball tournaments: browse / create (with basketball rules). */
export function BasketballTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamTournaments ctx={ctx} create={create} />;
}

/** One basketball tournament: teams, fixtures, points table, knockout draw, awards, settings. */
export function BasketballTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  return <TeamTournament ctx={ctx} tournamentId={tournamentId} />;
}
