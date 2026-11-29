import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useHighlights, type FeedSource } from '../../alerts';
import { bHighlights } from '../../badminton';
import { loadBadminton } from '../../badmintonData';
import { Sport } from '../../sports';
import { AccentContext, C, F, Sheet, TEAL as K } from '../../ui';
import Admin from '../cricket/Admin';
import Alerts from '../cricket/Alerts';
import { BottomBar, Header, Icon, type Tab } from '../cricket/parts';
import { BadmintonLeaderboard, BadmintonPointsTable } from './BadmintonBoards';
import { BadmintonEntries, BadmintonEntry } from './BadmintonEntries';
import BadmintonHome from './BadmintonHome';
import BadmintonMatches from './BadmintonMatches';
import { BadmintonPlayer, BadmintonPlayers } from './BadmintonPlayers';
import BadmintonProfile from './BadmintonProfile';
import BadmintonScoring from './BadmintonScoring';
import BadmintonSetup from './BadmintonSetup';
import BadmintonSummary from './BadmintonSummary';
import { BadmintonTournament, BadmintonTournaments } from './BadmintonTournaments';

const BFEED: FeedSource = { key: 'badminton', load: async () => bHighlights(await loadBadminton()) };

export type BRoute =
  | { name: 'home' }
  | { name: 'live'; matchId: any }
  | { name: 'setup'; tournamentId?: any }
  | { name: 'summary'; matchId: any }
  | { name: 'matches'; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }
  | { name: 'tournaments'; create?: boolean }
  | { name: 'tournament'; tournamentId: any }
  | { name: 'entries'; tournamentId?: any; create?: boolean }
  | { name: 'entry'; teamId: any }
  | { name: 'players'; create?: boolean }
  | { name: 'player'; playerId: any }
  | { name: 'leaderboard'; tournamentId?: any }
  | { name: 'points'; tournamentId?: any }
  | { name: 'profile' }
  | { name: 'alerts' }
  | { name: 'admin' };

const TITLE: Record<BRoute['name'], string> = {
  home: 'Badminton', live: 'Live scoring', setup: 'New match', summary: 'Match result', matches: 'Matches', tournaments: 'Tournaments', tournament: 'Tournament',
  entries: 'Teams & pairs', entry: 'Team', players: 'Players', player: 'Player', leaderboard: 'Leaderboard', points: 'Points Table', profile: 'Profile', alerts: 'Alerts', admin: 'Platform admin',
};
const TAB_OF: Partial<Record<BRoute['name'], Tab>> = { home: 'home', matches: 'matches', leaderboard: 'stats', profile: 'profile' };
const CREATE: { icon: string; label: string; hint: string; route: BRoute }[] = [
  { icon: 'play-circle', label: 'New match', hint: 'Singles or doubles, 1 or 3 games, toss', route: { name: 'setup' } },
  { icon: 'mci:trophy-outline', label: 'New tournament', hint: 'League, knockout or both; groups', route: { name: 'tournaments', create: true } },
  { icon: 'users', label: 'New team / pair', hint: 'A singles entry or a doubles pair', route: { name: 'entries', create: true } },
  { icon: 'user-plus', label: 'Add player', hint: 'Register a badminton player', route: { name: 'players', create: true } },
];

/** Badminton's own app shell: page history, bottom tabs and the Create menu (same layout as cricket and kabaddi). */
export default function BadmintonHub({ onExit }: { sport: Sport; onExit: () => void }) {
  const [stack, setStack] = useState<BRoute[]>([{ name: 'home' }]);
  const [creating, setCreating] = useState(false);
  const route = stack[stack.length - 1];
  const feed = useHighlights(BFEED);
  const go = (r: BRoute) => setStack((s) => [...s, r]);
  const back = () => (stack.length > 1 ? setStack((s) => s.slice(0, -1)) : onExit());
  const tab = (t: Tab) => setStack(t === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, (t === 'stats' ? { name: 'leaderboard' } : { name: t }) as BRoute]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (creating) setCreating(false); else back(); return true; });
    return () => sub.remove();
  });

  const body = (() => {
    switch (route.name) {
      case 'home': return <BadmintonHome go={go} />;
      case 'live': return <BadmintonScoring matchId={route.matchId} go={go} />;
      case 'setup': return <BadmintonSetup tournamentId={route.tournamentId} go={go} />;
      case 'summary': return <BadmintonSummary matchId={route.matchId} go={go} />;
      case 'matches': return <BadmintonMatches tournamentId={route.tournamentId} teamId={route.teamId} tab={route.tab} go={go} />;
      case 'tournaments': return <BadmintonTournaments create={route.create} go={go} />;
      case 'tournament': return <BadmintonTournament tournamentId={route.tournamentId} go={go} />;
      case 'entries': return <BadmintonEntries tournamentId={route.tournamentId} create={route.create} go={go} />;
      case 'entry': return <BadmintonEntry teamId={route.teamId} go={go} onDeleted={back} />;
      case 'players': return <BadmintonPlayers create={route.create} go={go} />;
      case 'player': return <BadmintonPlayer playerId={route.playerId} go={go} />;
      case 'leaderboard': return <BadmintonLeaderboard tournamentId={route.tournamentId} go={go} />;
      case 'points': return <BadmintonPointsTable tournamentId={route.tournamentId} go={go} />;
      case 'profile': return <BadmintonProfile go={go} />;
      case 'alerts': return <Alerts items={feed.items} onSeen={feed.markSeen} go={go as any} intro="Results and long runs of points. Turn on phone notifications under Profile." />;
      case 'admin': return <Admin go={go as any} sport="badminton" />;
    }
  })();

  return (
    <AccentContext.Provider value={K}>
      <View style={{ flex: 1, backgroundColor: K.bg }}>
        <Header title={route.name === 'tournaments' && route.create ? 'New tournament' : route.name === 'entries' && route.create ? 'New team / pair' : TITLE[route.name]} onBack={back}
          onProfile={route.name === 'profile' ? undefined : () => go({ name: 'profile' })} onAlerts={route.name === 'alerts' ? undefined : () => go({ name: 'alerts' })} alerts={feed.unread} />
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
