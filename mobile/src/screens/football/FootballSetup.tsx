import type { Ctx } from '../team/TeamHub';
import { TeamSetup } from '../team/TeamMatch';

/** New football match: teams, football rules, starting line-ups, venue and officials. */
export default function FootballSetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamSetup ctx={ctx} tournamentId={tournamentId} />;
}
