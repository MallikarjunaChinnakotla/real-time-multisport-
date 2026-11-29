import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { HockeyLeaderboard, HockeyPointsTable } from './HockeyBoards';
import HockeyHome from './HockeyHome';
import HockeyLive from './HockeyLive';
import HockeyMatches from './HockeyMatches';
import { HockeyPlayer, HockeyPlayers } from './HockeyPlayers';
import HockeySetup from './HockeySetup';
import HockeySummary from './HockeySummary';
import { HockeySquad, HockeyTeam, HockeyTeams } from './HockeyTeams';
import { HockeyTournament, HockeyTournaments } from './HockeyTournaments';

const SCREENS: SportScreens = {
  Home: HockeyHome, Live: HockeyLive, Setup: HockeySetup, Summary: HockeySummary, Matches: HockeyMatches,
  Tournaments: HockeyTournaments, Tournament: HockeyTournament, Teams: HockeyTeams, Team: HockeyTeam, Squad: HockeySquad,
  Players: HockeyPlayers, Player: HockeyPlayer, Leaderboard: HockeyLeaderboard, Points: HockeyPointsTable,
};

/** Hockey's own app (rules in src/hockey.ts, scoring controls in HockeyLive.tsx). */
export default function HockeyHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
