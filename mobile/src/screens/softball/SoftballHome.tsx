import TeamHome from '../team/TeamHome';
import type { Ctx } from '../team/TeamHub';

/** Softball home: tiles, search, my tournament, current and previous matches. */
export default function SoftballHome({ ctx }: { ctx: Ctx }) {
  return <TeamHome ctx={ctx} />;
}
