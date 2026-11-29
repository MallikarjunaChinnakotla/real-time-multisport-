import type { Ctx } from '../team/TeamHub';
import { TeamLeaderboard, TeamPointsTable } from '../team/TeamOrg';

/** Volleyball leaderboard: players and teams. */
export function VolleyballLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamLeaderboard ctx={ctx} tournamentId={tournamentId} />;
}

/** Volleyball points table, by tournament. */
export function VolleyballPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamPointsTable ctx={ctx} tournamentId={tournamentId} />;
}
