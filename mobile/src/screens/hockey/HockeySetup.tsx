import type { Ctx } from '../team/TeamHub';
import { TeamSetup } from '../team/TeamMatch';

/** New hockey match: teams, hockey rules, starting line-ups, venue and officials. */
export default function HockeySetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  return <TeamSetup ctx={ctx} tournamentId={tournamentId} />;
}
