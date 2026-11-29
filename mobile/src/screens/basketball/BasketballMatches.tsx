import type { Ctx } from '../team/TeamHub';
import { TeamMatches } from '../team/TeamMatch';

/** Basketball matches: live, upcoming and completed, with search. */
export default function BasketballMatches(props: { ctx: Ctx; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }) {
  return <TeamMatches {...props} />;
}
