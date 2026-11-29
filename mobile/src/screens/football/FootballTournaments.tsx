import type { Ctx } from '../team/TeamHub';
import { TeamTournament, TeamTournaments } from '../team/TeamOrg';

/** Football tournaments: browse / create (with football rules). */
export function FootballTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamTournaments ctx={ctx} create={create} />;
}

/** One football tournament: teams, fixtures, points table, knockout draw, awards, settings. */
export function FootballTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  return <TeamTournament ctx={ctx} tournamentId={tournamentId} />;
}
