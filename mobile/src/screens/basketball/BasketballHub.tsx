import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { BasketballLeaderboard, BasketballPointsTable } from './BasketballBoards';
import BasketballHome from './BasketballHome';
import BasketballLive from './BasketballLive';
import BasketballMatches from './BasketballMatches';
import { BasketballPlayer, BasketballPlayers } from './BasketballPlayers';
import BasketballSetup from './BasketballSetup';
import BasketballSummary from './BasketballSummary';
import { BasketballSquad, BasketballTeam, BasketballTeams } from './BasketballTeams';
import { BasketballTournament, BasketballTournaments } from './BasketballTournaments';

const SCREENS: SportScreens = {
  Home: BasketballHome, Live: BasketballLive, Setup: BasketballSetup, Summary: BasketballSummary, Matches: BasketballMatches,
  Tournaments: BasketballTournaments, Tournament: BasketballTournament, Teams: BasketballTeams, Team: BasketballTeam, Squad: BasketballSquad,
  Players: BasketballPlayers, Player: BasketballPlayer, Leaderboard: BasketballLeaderboard, Points: BasketballPointsTable,
};

/** Basketball's own app (rules in src/basketball.ts, scoring controls in BasketballLive.tsx). */
export default function BasketballHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
