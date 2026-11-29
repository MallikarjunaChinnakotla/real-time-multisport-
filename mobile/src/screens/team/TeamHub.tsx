import React, { useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { alertsEnabled, setAlertsEnabled, useHighlights, type FeedSource } from '../../alerts';
import { usePerms } from '../../auth';
import { Sport } from '../../sports';
import { getMe, setMe } from '../../storage';
import { highlights, loadTeamSport, type SportRules } from '../../team/core';
import { TEAM_SPORTS } from '../../team/sports';
import { AccentContext, Btn, C, Card, F, Field, Muted, Sheet, useLoader, type Accent } from '../../ui';
import AccountCard from '../cricket/Account';
import Admin from '../cricket/Admin';
import Alerts from '../cricket/Alerts';
import { BottomBar, Header, Icon, type Tab } from '../cricket/parts';
import { phoneError, samePhone } from '../cricket/PlayerForm';

/** Each sport's colours (match its intro). */
export const ACCENTS: Record<string, Accent> = {
  football: { primary: '#1D4ED8', onPrimary: '#FFFFFF', soft: '#EFF6FF', dark: '#0B1F4D', darkSub: '#BFDBFE', hi: '#FFFFFF', bg: '#F5F7F9' },
  hockey: { primary: '#2563EB', onPrimary: '#FFFFFF', soft: '#EFF6FF', dark: '#172554', darkSub: '#BFDBFE', hi: '#FFFFFF', bg: '#F5F7F9' },
  handball: { primary: '#7C3AED', onPrimary: '#FFFFFF', soft: '#F5F3FF', dark: '#2E1065', darkSub: '#DDD6FE', hi: '#FFFFFF', bg: '#F5F7F9' },
  basketball: { primary: '#C2410C', onPrimary: '#FFFFFF', soft: '#FFF7ED', dark: '#431407', darkSub: '#FED7AA', hi: '#FFFFFF', bg: '#F5F7F9' },
  volleyball: { primary: '#0369A1', onPrimary: '#FFFFFF', soft: '#F0F9FF', dark: '#0C2A40', darkSub: '#BAE6FD', hi: '#FFFFFF', bg: '#F5F7F9' },
  softball: { primary: '#A16207', onPrimary: '#FFFFFF', soft: '#FEFCE8', dark: '#422006', darkSub: '#FDE68A', hi: '#FFFFFF', bg: '#F5F7F9' },
};

export type TRoute =
  | { name: 'home' } | { name: 'live'; matchId: any } | { name: 'setup'; tournamentId?: any } | { name: 'summary'; matchId: any }
  | { name: 'matches'; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }
  | { name: 'tournaments'; create?: boolean } | { name: 'tournament'; tournamentId: any }
  | { name: 'teams'; tournamentId?: any; create?: boolean } | { name: 'team'; teamId: any } | { name: 'squad'; teamId: any }
  | { name: 'players'; create?: boolean } | { name: 'player'; playerId: any }
  | { name: 'leaderboard'; tournamentId?: any } | { name: 'points'; tournamentId?: any }
  | { name: 'profile' } | { name: 'alerts' } | { name: 'admin' };
export type Ctx = { R: SportRules; K: Accent; go: (r: TRoute) => void };
type C1<P> = React.ComponentType<{ ctx: Ctx } & P>;
/** The screens of one sport (each sport folder, e.g. screens/football, supplies its own). */
export type SportScreens = {
  Home: C1<{}>; Live: C1<{ matchId: any }>; Setup: C1<{ tournamentId?: any }>; Summary: C1<{ matchId: any }>;
  Matches: C1<{ tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }>;
  Tournaments: C1<{ create?: boolean }>; Tournament: C1<{ tournamentId: any }>;
  Teams: C1<{ tournamentId?: any; create?: boolean }>; Team: C1<{ teamId: any; onDeleted: () => void }>; Squad: C1<{ teamId: any }>;
  Players: C1<{ create?: boolean }>; Player: C1<{ playerId: any }>; Leaderboard: C1<{ tournamentId?: any }>; Points: C1<{ tournamentId?: any }>;
};

const TITLE: Record<TRoute['name'], string> = {
  home: '', live: 'Live scoring', setup: 'New match', summary: 'Match result', matches: 'Matches', tournaments: 'Tournaments', tournament: 'Tournament', teams: 'Teams', team: 'Team',
  squad: 'Squad', players: 'Players', player: 'Player', leaderboard: 'Leaderboard', points: 'Points Table', profile: 'Profile', alerts: 'Alerts', admin: 'Platform admin',
};
const TAB_OF: Partial<Record<TRoute['name'], Tab>> = { home: 'home', matches: 'matches', leaderboard: 'stats', profile: 'profile' };

/** App shell shared by football, hockey, handball, basketball, volleyball and softball (same layout as kabaddi); each sport passes its own screens. */
export default function TeamHub({ sport, onExit, screens: S }: { sport: Sport; onExit: () => void; screens: SportScreens }) {
  const R = TEAM_SPORTS[sport.id];
  const K = ACCENTS[sport.id];
  const [stack, setStack] = useState<TRoute[]>([{ name: 'home' }]);
  const [creating, setCreating] = useState(false);
  const route = stack[stack.length - 1];
  const feed = useHighlights(useMemo<FeedSource>(() => ({ key: sport.id, load: async () => highlights(R, await loadTeamSport(R.id)) }), [sport.id]));
  const go = (r: TRoute) => setStack((s) => [...s, r]);
  const back = () => (stack.length > 1 ? setStack((s) => s.slice(0, -1)) : onExit());
  const tab = (t: Tab) => setStack(t === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, (t === 'stats' ? { name: 'leaderboard' } : { name: t }) as TRoute]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (creating) setCreating(false); else back(); return true; });
    return () => sub.remove();
  });
  const ctx: Ctx = { R, K, go };
  const body = (() => {
    switch (route.name) {
      case 'home': return <S.Home ctx={ctx} />;
      case 'live': return <S.Live ctx={ctx} matchId={route.matchId} />;
      case 'setup': return <S.Setup ctx={ctx} tournamentId={route.tournamentId} />;
      case 'summary': return <S.Summary ctx={ctx} matchId={route.matchId} />;
      case 'matches': return <S.Matches ctx={ctx} tournamentId={route.tournamentId} teamId={route.teamId} tab={route.tab} />;
      case 'tournaments': return <S.Tournaments ctx={ctx} create={route.create} />;
      case 'tournament': return <S.Tournament ctx={ctx} tournamentId={route.tournamentId} />;
      case 'teams': return <S.Teams ctx={ctx} tournamentId={route.tournamentId} create={route.create} />;
      case 'team': return <S.Team ctx={ctx} teamId={route.teamId} onDeleted={back} />;
      case 'squad': return <S.Squad ctx={ctx} teamId={route.teamId} />;
      case 'players': return <S.Players ctx={ctx} create={route.create} />;
      case 'player': return <S.Player ctx={ctx} playerId={route.playerId} />;
      case 'leaderboard': return <S.Leaderboard ctx={ctx} tournamentId={route.tournamentId} />;
      case 'points': return <S.Points ctx={ctx} tournamentId={route.tournamentId} />;
      case 'profile': return <Profile ctx={ctx} />;
      case 'alerts': return <Alerts items={feed.items} onSeen={feed.markSeen} go={go as any} intro="Results of matches. Turn on phone notifications under Profile." />;
      case 'admin': return <Admin go={go as any} sport={sport.id as any} />;
    }
  })();
  const CREATE: { icon: string; label: string; hint: string; route: TRoute }[] = [
    { icon: 'play-circle', label: 'New match', hint: 'Teams, rules, line-ups, officials, toss', route: { name: 'setup' } },
    { icon: 'mci:trophy-outline', label: 'New tournament', hint: 'League, knockout or both; groups', route: { name: 'tournaments', create: true } },
    { icon: 'users', label: 'New team', hint: 'Create a team and add players', route: { name: 'teams', create: true } },
    { icon: 'user-plus', label: 'Add player', hint: `Register a ${R.name.toLowerCase()} player`, route: { name: 'players', create: true } },
  ];
  return (
    <AccentContext.Provider value={K}>
      <View style={{ flex: 1, backgroundColor: K.bg }}>
        <Header title={route.name === 'home' ? R.name : route.name === 'tournaments' && route.create ? 'New tournament' : route.name === 'teams' && route.create ? 'New team' : TITLE[route.name]} onBack={back}
          onProfile={route.name === 'profile' ? undefined : () => go({ name: 'profile' })} onAlerts={route.name === 'alerts' ? undefined : () => go({ name: 'alerts' })} alerts={feed.unread} />
        <View key={stack.length + route.name} style={{ flex: 1 }}>{body}</View>
        <BottomBar active={TAB_OF[route.name] ?? null} onTab={tab} onCreate={() => setCreating(true)} />
        <Sheet visible={creating} onClose={() => setCreating(false)} title="Create">
          {CREATE.map((c) => (
            <Pressable key={c.label} onPress={() => { setCreating(false); go(c.route); }} style={({ pressed }) => [cs.row, pressed && { opacity: 0.7 }]}>
              <View style={[cs.icon, { backgroundColor: K.soft }]}><Icon name={c.icon} size={22} color={K.primary} /></View>
              <View style={{ flex: 1 }}><Text style={cs.label}>{c.label}</Text><Text style={cs.hint}>{c.hint}</Text></View>
              <Icon name="chevron-right" size={20} color={C.sub} />
            </Pressable>
          ))}
        </Sheet>
      </View>
    </AccentContext.Provider>
  );
}

function Profile({ ctx }: { ctx: Ctx }) {
  const { R, K, go } = ctx;
  const { data } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [me, setMeState] = useState({ name: '', phone: '' });
  const [alerts, setAlerts] = useState(false);
  useEffect(() => { getMe().then(setMeState); alertsEnabled().then(setAlerts); }, []);
  const mine = data && me.phone ? data.players.filter((p) => samePhone(p.phone_number, me.phone)) : [];
  return (
    <ScrollView contentContainerStyle={cs.page}>
      <AccountCard data={(data as any) ?? null} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Players" variant="secondary" onPress={() => go({ name: 'players' })} style={{ flex: 1 }} />
        <Btn title="Teams" variant="secondary" onPress={() => go({ name: 'teams' })} style={{ flex: 1 }} />
        {perms.admin && perms.me && <Btn title="Admin" variant="secondary" onPress={() => go({ name: 'admin' })} style={{ flex: 1 }} />}
      </View>
      <Card title="My details">
        <Field label="Name" value={me.name} onChangeText={(v) => setMeState({ ...me, name: v })} />
        <Field label="Mobile number" value={me.phone} onChangeText={(v) => setMeState({ ...me, phone: v })} keyboardType="phone-pad" />
        <Btn title="Save" variant="secondary" onPress={async () => { if (me.phone && phoneError(me.phone)) return Alert.alert('Mobile', phoneError(me.phone)); await setMe(me.name, me.phone); }} />
      </Card>
      <Card title="Live alerts">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><Text style={{ color: C.text, fontFamily: F.sb }}>Phone notifications</Text><Muted>Results and match highlights. While the app is open; when closed too in an installed build.</Muted></View>
          <Switch value={alerts} onValueChange={async (on) => { const ok = await setAlertsEnabled(on); if (!ok) Alert.alert('Notifications are off', 'Allow notifications in phone settings.'); setAlerts(ok ? on : false); }} trackColor={{ true: K.primary, false: C.line }} thumbColor="#fff" />
        </View>
      </Card>
      {mine.length > 0 && <Card title={`My ${R.name.toLowerCase()} statistics`}>{mine.map((p) => <Btn key={p.player_id} title={p.player_name} onPress={() => go({ name: 'player', playerId: p.player_id })} />)}</Card>}
      <Card title={`${R.name} rules used`}><Muted>{R.rulesSummary({})}. {R.tableNote}</Muted></Card>
    </ScrollView>
  );
}

const cs = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { color: C.text, fontSize: 16, fontFamily: F.b },
  hint: { color: C.sub, fontSize: 13, fontFamily: F.r },
});
