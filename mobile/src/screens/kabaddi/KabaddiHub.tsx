import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sport } from '../../sports';
import { AccentContext, C, F, Sheet } from '../../ui';
import { BottomBar, Header, Icon, type Tab } from '../cricket/parts';
import KabaddiHome from './KabaddiHome';
import KabaddiMatches from './KabaddiMatches';
import KabaddiPlayer from './KabaddiPlayer';
import KabaddiProfile from './KabaddiProfile';
import KabaddiScoring from './KabaddiScoring';
import KabaddiSetup from './KabaddiSetup';
import KabaddiStats from './KabaddiStats';
import KabaddiSummary from './KabaddiSummary';
import { KabaddiTeam, KabaddiTeams } from './KabaddiTeams';
import { KabaddiTournament, KabaddiTournaments } from './KabaddiTournaments';
import KabaddiCompare from './KabaddiCompare';
import KabaddiReports, { type KReportKind } from './KabaddiReports';
import { KabaddiSeven, KabaddiSquad } from './KabaddiSquad';
import KabaddiPlayers from './KabaddiPlayers';
import KabaddiLeaderboard from './KabaddiLeaderboard';
import KabaddiPointsTable from './KabaddiPointsTable';
import Alerts from '../cricket/Alerts';
import Admin from '../cricket/Admin';
import { useHighlights, type FeedSource } from '../../alerts';
import { kHighlights } from '../../kabaddiAnalytics';
import { loadKabaddi } from '../../kabaddiData';
import { RED as K } from '../../ui';

const KFEED: FeedSource = { key: 'kabaddi', load: async () => kHighlights(await loadKabaddi()) };

export type KRoute =
  | { name: 'home' }
  | { name: 'live'; matchId: any }
  | { name: 'setup'; tournamentId?: any }
  | { name: 'summary'; matchId: any }
  | { name: 'matches'; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }
  | { name: 'tournaments'; create?: boolean }
  | { name: 'tournament'; tournamentId: any }
  | { name: 'teams'; tournamentId?: any; create?: boolean }
  | { name: 'team'; teamId: any }
  | { name: 'player'; playerId: any }
  | { name: 'stats'; tournamentId?: any; tables?: boolean }
  | { name: 'leaderboard'; tournamentId?: any }
  | { name: 'points'; tournamentId?: any }
  | { name: 'profile' }
  | { name: 'compare'; a?: any }
  | { name: 'reports'; kind?: KReportKind; id?: any }
  | { name: 'squad'; teamId: any }
  | { name: 'seven'; teamId: any }
  | { name: 'players'; teamId?: any }
  | { name: 'alerts' }
  | { name: 'admin' };

const TITLE: Record<KRoute['name'], string> = {
  home: 'Kabaddi', live: 'Live scoring', setup: 'New match', summary: 'Match summary', matches: 'Matches', tournaments: 'Tournaments',
  tournament: 'Tournament', teams: 'Teams', team: 'Team', player: 'Player', stats: 'Statistics', leaderboard: 'Leaderboard', points: 'Points Table', profile: 'Profile',
  compare: 'Compare players', reports: 'Reports & insights', squad: 'Squad', seven: 'Starting seven', players: 'Players', alerts: 'Alerts', admin: 'Platform admin',
};
const TAB_OF: Partial<Record<KRoute['name'], Tab>> = { home: 'home', matches: 'matches', stats: 'stats', profile: 'profile' };
const CREATE: { icon: string; label: string; hint: string; route: KRoute }[] = [
  { icon: 'play-circle', label: 'New match', hint: 'Teams, rules, starting seven, toss', route: { name: 'setup' } },
  { icon: 'mci:trophy-outline', label: 'New tournament', hint: 'League, knockout or both', route: { name: 'tournaments', create: true } },
  { icon: 'users', label: 'New team', hint: 'Create a team and add players', route: { name: 'teams', create: true } },
  { icon: 'user-plus', label: 'Add player', hint: 'Add a player to a team', route: { name: 'players' } },
  { icon: 'file-text', label: 'Reports', hint: 'Career, team, tournament, monthly and scouting PDFs', route: { name: 'reports' } },
];

/** Kabaddi's own app shell: page history, bottom tabs and the Create menu (same layout as cricket). */
export default function KabaddiHub({ sport, onExit }: { sport: Sport; onExit: () => void }) {
  const [stack, setStack] = useState<KRoute[]>([{ name: 'home' }]);
  const [creating, setCreating] = useState(false);
  const route = stack[stack.length - 1];
  const feed = useHighlights(KFEED); // bell badge + notifications
  const go = (r: KRoute) => setStack((s) => [...s, r]);
  const back = () => (stack.length > 1 ? setStack((s) => s.slice(0, -1)) : onExit());
  const tab = (t: Tab) => setStack(t === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, { name: t } as KRoute]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (creating) setCreating(false); else back(); return true; });
    return () => sub.remove();
  });

  const body = (() => {
    switch (route.name) {
      case 'home': return <KabaddiHome go={go} />;
      case 'live': return <KabaddiScoring matchId={route.matchId} go={go} />;
      case 'setup': return <KabaddiSetup tournamentId={route.tournamentId} go={go} />;
      case 'summary': return <KabaddiSummary matchId={route.matchId} go={go} />;
      case 'matches': return <KabaddiMatches tournamentId={route.tournamentId} teamId={route.teamId} tab={route.tab} go={go} />;
      case 'tournaments': return <KabaddiTournaments create={route.create} go={go} />;
      case 'tournament': return <KabaddiTournament tournamentId={route.tournamentId} go={go} />;
      case 'teams': return <KabaddiTeams tournamentId={route.tournamentId} create={route.create} go={go} />;
      case 'team': return <KabaddiTeam teamId={route.teamId} go={go} onDeleted={back} />;
      case 'player': return <KabaddiPlayer playerId={route.playerId} go={go} />;
      case 'stats': return <KabaddiStats tournamentId={route.tournamentId} tablesFirst={route.tables} go={go} />;
      case 'points': return <KabaddiPointsTable tournamentId={route.tournamentId} go={go} />;
      case 'leaderboard': return <KabaddiLeaderboard tournamentId={route.tournamentId} go={go} />;
      case 'profile': return <KabaddiProfile go={go} />;
      case 'compare': return <KabaddiCompare a={route.a} go={go} />;
      case 'reports': return <KabaddiReports kind={route.kind} id={route.id} go={go} />;
      case 'squad': return <KabaddiSquad teamId={route.teamId} go={go} />;
      case 'seven': return <KabaddiSeven teamId={route.teamId} onSaved={back} />;
      case 'players': return <KabaddiPlayers teamId={route.teamId} go={go} />;
      case 'alerts': return <Alerts items={feed.items} onSeen={feed.markSeen} go={go} intro="Super raids, super tackles, all outs, Super 10s, High 5s and results. Turn on phone notifications under Profile." />;
      case 'admin': return <Admin go={go as any} sport="kabaddi" />;
    }
  })();

  return (
    <AccentContext.Provider value={K}>
    <View style={{ flex: 1, backgroundColor: K.bg }}>
      <Header title={route.name === 'tournaments' && route.create ? 'New tournament' : route.name === 'teams' && route.create ? 'New team' : TITLE[route.name]} onBack={back} onProfile={route.name === 'profile' ? undefined : () => go({ name: 'profile' })} onAlerts={route.name === 'alerts' ? undefined : () => go({ name: 'alerts' })} alerts={feed.unread} />
      <View key={stack.length + route.name} style={{ flex: 1 }}>{body}</View>
      <BottomBar active={TAB_OF[route.name] ?? null} onTab={tab} onCreate={() => setCreating(true)} />
      <Sheet visible={creating} onClose={() => setCreating(false)} title="Create">
        {CREATE.map((c) => (
          <Pressable key={c.label} onPress={() => { setCreating(false); go(c.route); }} style={({ pressed }) => [cs.row, pressed && { opacity: 0.7 }]}>
            <View style={cs.icon}><Icon name={c.icon} size={22} color={K.primary} /></View>
            <View style={{ flex: 1 }}><Text style={cs.label}>{c.label}</Text><Text style={cs.hint}>{c.hint}</Text></View>
            <Icon name="chevron-right" size={20} color={C.sub} />
          </Pressable>
        ))}
      </Sheet>
    </View>
    </AccentContext.Provider>
  );
}

const cs = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  label: { color: C.text, fontSize: 16, fontFamily: F.b },
  hint: { color: C.sub, fontSize: 13, fontFamily: F.r },
});
