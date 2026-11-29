import type { Ctx } from '../team/TeamHub';
import { TeamLeaderboard, TeamPointsTable } from '../team/TeamOrg';

/** Softball leaderboard: players and teams. */
export function SoftballLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamLeaderboard ctx={ctx} tournamentId={tournamentId} />;
}

/** Softball points table, by tournament. */
export function SoftballPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamPointsTable ctx={ctx} tournamentId={tournamentId} />;
}
