import { Sport } from '../../sports';
import TeamHub, { type SportScreens } from '../team/TeamHub';
import { SoftballLeaderboard, SoftballPointsTable } from './SoftballBoards';
import SoftballHome from './SoftballHome';
import SoftballLive from './SoftballLive';
import SoftballMatches from './SoftballMatches';
import { SoftballPlayer, SoftballPlayers } from './SoftballPlayers';
import SoftballSetup from './SoftballSetup';
import SoftballSummary from './SoftballSummary';
import { SoftballSquad, SoftballTeam, SoftballTeams } from './SoftballTeams';
import { SoftballTournament, SoftballTournaments } from './SoftballTournaments';

const SCREENS: SportScreens = {
  Home: SoftballHome, Live: SoftballLive, Setup: SoftballSetup, Summary: SoftballSummary, Matches: SoftballMatches,
  Tournaments: SoftballTournaments, Tournament: SoftballTournament, Teams: SoftballTeams, Team: SoftballTeam, Squad: SoftballSquad,
  Players: SoftballPlayers, Player: SoftballPlayer, Leaderboard: SoftballLeaderboard, Points: SoftballPointsTable,
};

/** Softball's own app (rules in src/softball.ts, scoring controls in SoftballLive.tsx). */
export default function SoftballHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  return <TeamHub sport={sport} onExit={onExit} screens={SCREENS} />;
}
