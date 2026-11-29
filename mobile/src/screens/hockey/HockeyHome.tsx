import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Hockey home: tiles, search, my tournament, current and previous matches. */
export default function HockeyHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
