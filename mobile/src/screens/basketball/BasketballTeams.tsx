import type { Ctx } from '../team/TeamHub';
import { TeamPage, TeamSquad, TeamTeams } from '../team/TeamPeople';

/** Basketball teams: list and create. */
export function BasketballTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  return <TeamTeams ctx={ctx} tournamentId={tournamentId} create={create} />;
}

/** One basketball team: record, squad, matches, invite, edit. */
export function BasketballTeam({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  return <TeamPage ctx={ctx} teamId={teamId} onDeleted={onDeleted} />;
}

/** Basketball squad: positions, jersey numbers, captain, coach, default starting line-up. */
export function BasketballSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  return <TeamSquad ctx={ctx} teamId={teamId} />;
}
