import type { Ctx } from '../team/TeamHub';
import { TeamPlayer, TeamPlayers } from '../team/TeamPeople';

/** Hockey players: list, search and registration. */
export function HockeyPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamPlayers ctx={ctx} create={create} />;
}

/** Hockey player profile: career statistics, matches, details. */
export function HockeyPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  return <TeamPlayer ctx={ctx} playerId={playerId} />;
}
