import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { VolleyballLeaderboard, VolleyballPointsTable } from './VolleyballBoards';
import VolleyballHome from './VolleyballHome';
import VolleyballLive from './VolleyballLive';
import VolleyballMatches from './VolleyballMatches';
import { VolleyballPlayer, VolleyballPlayers } from './VolleyballPlayers';
import VolleyballSetup from './VolleyballSetup';
import VolleyballSummary from './VolleyballSummary';
import { VolleyballSquad, VolleyballTeam, VolleyballTeams } from './VolleyballTeams';
import { VolleyballTournament, VolleyballTournaments } from './VolleyballTournaments';

const SCREENS: SportScreens = {
  Home: VolleyballHome, Live: VolleyballLive, Setup: VolleyballSetup, Summary: VolleyballSummary, Matches: VolleyballMatches,
  Tournaments: VolleyballTournaments, Tournament: VolleyballTournament, Teams: VolleyballTeams, Team: VolleyballTeam, Squad: VolleyballSquad,
  Players: VolleyballPlayers, Player: VolleyballPlayer, Leaderboard: VolleyballLeaderboard, Points: VolleyballPointsTable,
};

/** Volleyball's own app (rules in src/volleyball.ts, scoring controls in VolleyballLive.tsx). */
export default function VolleyballHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
