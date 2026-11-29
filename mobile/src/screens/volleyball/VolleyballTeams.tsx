import type { Ctx } from '../team/TeamHub';
import { TeamPage, TeamSquad, TeamTeams } from '../team/TeamPeople';

/** Volleyball teams: list and create. */
export function VolleyballTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  return <TeamTeams ctx={ctx} tournamentId={tournamentId} create={create} />;
}

/** One volleyball team: record, squad, matches, invite, edit. */
export function VolleyballTeam({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  return <TeamPage ctx={ctx} teamId={teamId} onDeleted={onDeleted} />;
}

/** Volleyball squad: positions, jersey numbers, captain, coach, default starting line-up. */
export function VolleyballSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  return <TeamSquad ctx={ctx} teamId={teamId} />;
}
