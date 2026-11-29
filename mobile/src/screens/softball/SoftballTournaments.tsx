import type { Ctx } from '../team/TeamHub';
import { TeamTournament, TeamTournaments } from '../team/TeamOrg';

/** Softball tournaments: browse / create (with softball rules). */
export function SoftballTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamTournaments ctx={ctx} create={create} />;
}

/** One softball tournament: teams, fixtures, points table, knockout draw, awards, settings. */
export function SoftballTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  return <TeamTournament ctx={ctx} tournamentId={tournamentId} />;
}
