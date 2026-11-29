import type { Ctx } from '../team/TeamHub';
import { TeamTournament, TeamTournaments } from '../team/TeamOrg';

/** Hockey tournaments: browse / create (with hockey rules). */
export function HockeyTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamTournaments ctx={ctx} create={create} />;
}

/** One hockey tournament: teams, fixtures, points table, knockout draw, awards, settings. */
export function HockeyTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  return <TeamTournament ctx={ctx} tournamentId={tournamentId} />;
}
