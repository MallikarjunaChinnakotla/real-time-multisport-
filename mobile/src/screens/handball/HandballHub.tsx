import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { HandballLeaderboard, HandballPointsTable } from './HandballBoards';
import HandballHome from './HandballHome';
import HandballLive from './HandballLive';
import HandballMatches from './HandballMatches';
import { HandballPlayer, HandballPlayers } from './HandballPlayers';
import HandballSetup from './HandballSetup';
import HandballSummary from './HandballSummary';
import { HandballSquad, HandballTeam, HandballTeams } from './HandballTeams';
import { HandballTournament, HandballTournaments } from './HandballTournaments';

const SCREENS: SportScreens = {
  Home: HandballHome, Live: HandballLive, Setup: HandballSetup, Summary: HandballSummary, Matches: HandballMatches,
  Tournaments: HandballTournaments, Tournament: HandballTournament, Teams: HandballTeams, Team: HandballTeam, Squad: HandballSquad,
  Players: HandballPlayers, Player: HandballPlayer, Leaderboard: HandballLeaderboard, Points: HandballPointsTable,
};

/** Handball's own app (rules in src/handball.ts, scoring controls in HandballLive.tsx). */
export default function HandballHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
