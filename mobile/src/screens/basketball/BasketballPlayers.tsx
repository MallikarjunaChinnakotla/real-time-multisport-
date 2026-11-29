import type { Ctx } from '../team/TeamHub';
import { TeamPlayer, TeamPlayers } from '../team/TeamPeople';

/** Basketball players: list, search and registration. */
export function BasketballPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamPlayers ctx={ctx} create={create} />;
}

/** Basketball player profile: career statistics, matches, details. */
export function BasketballPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  return <TeamPlayer ctx={ctx} playerId={playerId} />;
}
