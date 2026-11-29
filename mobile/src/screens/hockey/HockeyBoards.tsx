import type { Ctx } from '../team/TeamHub';
import { TeamLeaderboard, TeamPointsTable } from '../team/TeamOrg';

/** Hockey leaderboard: players and teams. */
export function HockeyLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamLeaderboard ctx={ctx} tournamentId={tournamentId} />;
}

/** Hockey points table, by tournament. */
export function HockeyPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamPointsTable ctx={ctx} tournamentId={tournamentId} />;
}
