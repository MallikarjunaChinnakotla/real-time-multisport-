import type { Ctx } from '../team/TeamHub';
import { TeamPage, TeamSquad, TeamTeams } from '../team/TeamPeople';

/** Handball teams: list and create. */
export function HandballTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  return <TeamTeams ctx={ctx} tournamentId={tournamentId} create={create} />;
}

/** One handball team: record, squad, matches, invite, edit. */
export function HandballTeam({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  return <TeamPage ctx={ctx} teamId={teamId} onDeleted={onDeleted} />;
}

/** Handball squad: positions, jersey numbers, captain, coach, default starting line-up. */
export function HandballSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  return <TeamSquad ctx={ctx} teamId={teamId} />;
}
