import type { Ctx } from '../team/TeamHub';
import { TeamSetup } from '../team/TeamMatch';

/** New softball match: teams, softball rules, starting line-ups, venue and officials. */
export default function SoftballSetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamSetup ctx={ctx} tournamentId={tournamentId} />;
}
