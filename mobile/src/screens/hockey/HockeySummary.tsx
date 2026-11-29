import type { Ctx } from '../team/TeamHub';
import { TeamSummary } from '../team/TeamMatch';

/** Hockey match result: score line, comparison, box score, timeline, PDF / CSV, approval. */
export default function HockeySummary({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamSummary ctx={ctx} matchId={matchId} />;
}
