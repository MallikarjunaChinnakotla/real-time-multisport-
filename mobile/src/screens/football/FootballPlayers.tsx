import type { Ctx } from '../team/TeamHub';
import { TeamPlayer, TeamPlayers } from '../team/TeamPeople';

/** Football players: list, search and registration. */
export function FootballPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamPlayers ctx={ctx} create={create} />;
}

/** Football player profile: career statistics, matches, details. */
export function FootballPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  return <TeamPlayer ctx={ctx} playerId={playerId} />;
}
