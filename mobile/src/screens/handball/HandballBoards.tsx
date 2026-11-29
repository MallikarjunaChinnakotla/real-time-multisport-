import type { Ctx } from '../team/TeamHub';
import { TeamLeaderboard, TeamPointsTable } from '../team/TeamOrg';

/** Handball leaderboard: players and teams. */
export function HandballLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamLeaderboard ctx={ctx} tournamentId={tournamentId} />;
}

/** Handball points table, by tournament. */
export function HandballPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamPointsTable ctx={ctx} tournamentId={tournamentId} />;
}
