import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Handball home: tiles, search, my tournament, current and previous matches. */
export default function HandballHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
