import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Volleyball home: tiles, search, my tournament, current and previous matches. */
export default function VolleyballHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
