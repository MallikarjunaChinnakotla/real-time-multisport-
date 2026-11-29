import type { Ctx } from '../team/TeamHub';
import { TeamPage, TeamSquad, TeamTeams } from '../team/TeamPeople';

/** Softball teams: list and create. */
export function SoftballTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  return <TeamTeams ctx={ctx} tournamentId={tournamentId} create={create} />;
}

/** One softball team: record, squad, matches, invite, edit. */
export function SoftballTeam({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  return <TeamPage ctx={ctx} teamId={teamId} onDeleted={onDeleted} />;
}

/** Softball squad: positions, jersey numbers, captain, coach, default starting line-up. */
export function SoftballSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  return <TeamSquad ctx={ctx} teamId={teamId} />;
}
