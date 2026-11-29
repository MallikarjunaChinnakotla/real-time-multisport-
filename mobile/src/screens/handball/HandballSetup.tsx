import type { Ctx } from '../team/TeamHub';
import { TeamSetup } from '../team/TeamMatch';

/** New handball match: teams, handball rules, starting line-ups, venue and officials. */
export default function HandballSetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamSetup ctx={ctx} tournamentId={tournamentId} />;
}
