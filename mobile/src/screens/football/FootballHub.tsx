import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { FootballLeaderboard, FootballPointsTable } from './FootballBoards';
import FootballHome from './FootballHome';
import FootballLive from './FootballLive';
import FootballMatches from './FootballMatches';
import { FootballPlayer, FootballPlayers } from './FootballPlayers';
import FootballSetup from './FootballSetup';
import FootballSummary from './FootballSummary';
import { FootballSquad, FootballTeam, FootballTeams } from './FootballTeams';
import { FootballTournament, FootballTournaments } from './FootballTournaments';

const SCREENS: SportScreens = {
  Home: FootballHome, Live: FootballLive, Setup: FootballSetup, Summary: FootballSummary, Matches: FootballMatches,
  Tournaments: FootballTournaments, Tournament: FootballTournament, Teams: FootballTeams, Team: FootballTeam, Squad: FootballSquad,
  Players: FootballPlayers, Player: FootballPlayer, Leaderboard: FootballLeaderboard, Points: FootballPointsTable,
};

/** Football's own app (rules in src/football.ts, scoring controls in FootballLive.tsx). */
export default function FootballHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
