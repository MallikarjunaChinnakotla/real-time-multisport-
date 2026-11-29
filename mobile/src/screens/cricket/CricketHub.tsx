import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sport } from '../../sports';
import { C, F, Sheet } from '../../ui';
import CricketScoring from '../CricketScoring';
import { Players, Tournaments } from '../Manage';
import Stats from '../Stats';
import { useHighlights } from '../../alerts';
import Alerts from './Alerts';
import CricketHome from './CricketHome';
import CricketSearch from './CricketSearch';
import Leaderboard from './Leaderboard';
import MatchesList from './MatchesList';
import MatchSummary from './MatchSummary';
import Results from './Results';
import PlayerProfile from './PlayerProfile';
import PlayerCompare from './PlayerCompare';
import MatchWizard from './MatchWizard';
import Reports, { type ReportKind } from './Reports';
import Admin from './Admin';
import PlayingXI from './PlayingXI';
import TeamDetails from './TeamDetails';
import TeamSquad from './TeamSquad';
import TeamsHome from './TeamsHome';
import TournamentManage from './TournamentManage';
import { BottomBar, Header, Icon, Tab } from './parts';
import Profile from './Profile';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'live'; matchId?: any; tab?: 'live' | 'card' | 'balls' }
  | { name: 'results'; teamId?: any }
  | { name: 'team'; teamId: any }
  | { name: 'squad'; teamId: any }
  | { name: 'player'; playerId: any }
  | { name: 'compare'; a?: any; b?: any }
  | { name: 'reports'; kind?: ReportKind; id?: any }
  | { name: 'admin' }
  | { name: 'xi'; teamId: any }
  | { name: 'summary'; matchId: any }
  | { name: 'matches'; tournamentId?: any; teamId?: any }
  | { name: 'schedule'; tournamentId?: any }
  | { name: 'leaderboard'; tournamentId?: any }
  | { name: 'teams'; tournamentId?: any }
  | { name: 'tournament'; tournamentId: any }
  | { name: 'players'; teamId?: any }
  | { name: 'tournaments'; create?: boolean }
  | { name: 'stats'; only?: 'standings' | 'leaders' | 'results'; tournamentId?: any; title?: string }
  | { name: 'profile' }
  | { name: 'alerts' };

const TAB_OF: Partial<Record<Route['name'], Tab>> = { home: 'home', matches: 'matches', stats: 'stats', profile: 'profile' };

const CREATE: { icon: string; label: string; hint: string; route: Route }[] = [
  { icon: 'edit-3', label: 'Start scoring', hint: 'Score a scheduled match ball by ball', route: { name: 'live' } },
  { icon: 'calendar', label: 'Schedule match', hint: 'Pick two teams, date and venue', route: { name: 'schedule' } },
  { icon: 'mci:trophy-outline', label: 'New tournament', hint: 'Name, dates and location', route: { name: 'tournaments', create: true } },
  { icon: 'users', label: 'Add team', hint: 'Add a team to a tournament', route: { name: 'teams' } },
  { icon: 'user-plus', label: 'Add player', hint: 'Add a player to a team', route: { name: 'players' } },
  { icon: 'file-text', label: 'Reports', hint: 'Career, team, tournament, monthly and scouting PDFs', route: { name: 'reports' } },
];

const titleOf = (r: Route) =>
  ({
    home: 'Cricket',
    search: 'Search cricket',
    live: 'matchId' in r && r.matchId != null ? 'Live scorecard' : 'Live scoring',
    matches: 'teamId' in r && r.teamId != null ? 'Team matches' : 'tournamentId' in r && r.tournamentId != null ? 'Fixtures' : 'Matches',
    schedule: 'New match',
    leaderboard: 'Leaderboard',
    results: 'Results',
    team: 'Team details',
    squad: 'Squad',
    player: 'Player',
    compare: 'Compare players',
    reports: 'Reports & insights',
    admin: 'Platform admin',
    xi: 'Playing XI',
    summary: 'Match summary',
    teams: 'Teams',
    tournament: 'Manage tournament',
    players: 'Players',
    tournaments: 'create' in r && r.create ? 'New tournament' : 'Tournaments',
    stats: ('title' in r && r.title) || 'Statistics',
    profile: 'Profile',
    alerts: 'Alerts',
  })[r.name];

/** Cricket's own app shell: page history, bottom tabs and the Create menu. */
export default function CricketHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [creating, setCreating] = useState(false);
  const route = stack[stack.length - 1];
  const feed = useHighlights(); // bell badge + notifications

  const go = (r: Route) => setStack((s) => [...s, r]);
  const back = () => (stack.length > 1 ? setStack((s) => s.slice(0, -1)) : onExit());
  const tab = (t: Tab) => setStack(t === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, { name: t } as Route]);

  // Android back button: step back through pages, then leave cricket.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (creating) setCreating(false);
      else back();
      return true;
    });
    return () => sub.remove();
  });

  const body = (() => {
    switch (route.name) {
      case 'home': return <CricketHome go={go} />;
      case 'search': return <CricketSearch go={go} />;
      case 'live': return <CricketScoring sport={sport} initialMatchId={route.matchId} initialView={route.tab} />;
      case 'results': return <Results go={go} teamId={route.teamId} />;
      case 'team': return <TeamDetails teamId={route.teamId} go={go} onDeleted={back} />;
      case 'squad': return <TeamSquad teamId={route.teamId} go={go} />;
      case 'player': return <PlayerProfile playerId={route.playerId} go={go} />;
      case 'compare': return <PlayerCompare a={route.a} b={route.b} go={go} />;
      case 'reports': return <Reports kind={route.kind} id={route.id} go={go} />;
      case 'admin': return <Admin go={go} />;
      case 'xi': return <PlayingXI teamId={route.teamId} onSaved={back} />;
      case 'summary': return <MatchSummary matchId={route.matchId} go={go} />;
      case 'matches': return <MatchesList go={go} teamId={route.teamId} tournamentId={route.tournamentId} />;
      case 'schedule': return <MatchWizard tournamentId={route.tournamentId} go={go} />;
      case 'leaderboard': return <Leaderboard tournamentId={route.tournamentId} go={go} />;
      case 'teams': return <TeamsHome go={go} tournamentId={route.tournamentId} />;
      case 'tournament': return <TournamentManage tournamentId={route.tournamentId} go={go} />;
      case 'players': return <Players sport={sport} initialTeamId={route.teamId} onOpen={(id) => go({ name: 'player', playerId: id })} onCompare={() => go({ name: 'compare' })} />;
      case 'tournaments': return <Tournaments sport={sport} mode={route.create ? 'create' : 'browse'} onManage={(t) => go({ name: 'tournament', tournamentId: t.tournament_id })} />;
      case 'stats': return <Stats sport={sport} only={route.only} tournamentId={route.tournamentId} />;
      case 'profile': return <Profile go={go} />;
      case 'alerts': return <Alerts items={feed.items} onSeen={feed.markSeen} go={go} />;
    }
  })();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header title={titleOf(route)} onBack={back} onProfile={route.name === 'profile' ? undefined : () => go({ name: 'profile' })} onAlerts={route.name === 'alerts' ? undefined : () => go({ name: 'alerts' })} alerts={feed.unread} />
      {/* key: a fresh page (and fresh data) every time you navigate */}
      <View key={stack.length + route.name} style={{ flex: 1 }}>{body}</View>
      <BottomBar active={TAB_OF[route.name] ?? null} onTab={tab} onCreate={() => setCreating(true)} />

      <Sheet visible={creating} onClose={() => setCreating(false)} title="Create">
        {CREATE.map((c) => (
          <Pressable
            key={c.label}
            onPress={() => { setCreating(false); go(c.route); }}
            style={({ pressed }) => [cs.row, pressed && { opacity: 0.7 }]}
          >
            <View style={cs.icon}><Icon name={c.icon} size={22} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={cs.label}>{c.label}</Text>
              <Text style={cs.hint}>{c.hint}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={C.sub} />
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

const cs = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  label: { color: C.text, fontSize: 16, fontFamily: F.b },
  hint: { color: C.sub, fontSize: 13, fontFamily: F.r },
});
