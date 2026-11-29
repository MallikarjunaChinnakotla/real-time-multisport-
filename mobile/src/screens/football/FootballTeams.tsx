import type { Ctx } from '../team/TeamHub';
import { TeamPage, TeamSquad, TeamTeams } from '../team/TeamPeople';

/** Football teams: list and create. */
export function FootballTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  return <TeamTeams ctx={ctx} tournamentId={tournamentId} create={create} />;
}

/** One football team: record, squad, matches, invite, edit. */
export function FootballTeam({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  return <TeamPage ctx={ctx} teamId={teamId} onDeleted={onDeleted} />;
}

/** Football squad: positions, jersey numbers, captain, coach, default starting line-up. */
export function FootballSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  return <TeamSquad ctx={ctx} teamId={teamId} />;
}
