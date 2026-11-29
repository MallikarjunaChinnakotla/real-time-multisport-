import type { Ctx } from '../team/TeamHub';
import { TeamSummary } from '../team/TeamMatch';

/** Softball match result: score line, comparison, box score, timeline, PDF / CSV, approval. */
export default function SoftballSummary({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamSummary ctx={ctx} matchId={matchId} />;
}
