import type { Ctx } from '../team/TeamHub';
import { TeamPlayer, TeamPlayers } from '../team/TeamPeople';

/** Volleyball players: list, search and registration. */
export function VolleyballPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamPlayers ctx={ctx} create={create} />;
}

/** Volleyball player profile: career statistics, matches, details. */
export function VolleyballPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  return <TeamPlayer ctx={ctx} playerId={playerId} />;
}
