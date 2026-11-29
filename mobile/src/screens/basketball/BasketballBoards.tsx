import type { Ctx } from '../team/TeamHub';
import { TeamLeaderboard, TeamPointsTable } from '../team/TeamOrg';

/** Basketball leaderboard: players and teams. */
export function BasketballLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamLeaderboard ctx={ctx} tournamentId={tournamentId} />;
}

/** Basketball points table, by tournament. */
export function BasketballPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamPointsTable ctx={ctx} tournamentId={tournamentId} />;
}
