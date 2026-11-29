import type { Ctx } from '../team/TeamHub';
import { TeamSetup } from '../team/TeamMatch';

/** New basketball match: teams, basketball rules, starting line-ups, venue and officials. */
export default function BasketballSetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamSetup ctx={ctx} tournamentId={tournamentId} />;
}
