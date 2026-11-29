import type { Ctx } from '../team/TeamHub';
import { TeamPlayer, TeamPlayers } from '../team/TeamPeople';

/** Softball players: list, search and registration. */
export function SoftballPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  return <TeamPlayers ctx={ctx} create={create} />;
}

/** Softball player profile: career statistics, matches, details. */
export function SoftballPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  return <TeamPlayer ctx={ctx} playerId={playerId} />;
}
