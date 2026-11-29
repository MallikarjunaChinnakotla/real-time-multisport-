import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Football home: tiles, search, my tournament, current and previous matches. */
export default function FootballHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
