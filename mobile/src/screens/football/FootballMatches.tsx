import type { Ctx } from '../team/TeamHub';
import { TeamMatches } from '../team/TeamMatch';

/** Football matches: live, upcoming and completed, with search. */
export default function FootballMatches(props: { ctx: Ctx; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }) {
  return <TeamMatches {...props} />;
}
