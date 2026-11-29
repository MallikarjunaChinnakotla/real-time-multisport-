import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Basketball home: tiles, search, my tournament, current and previous matches. */
export default function BasketballHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
