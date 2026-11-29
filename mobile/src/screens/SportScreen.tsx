import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Sport } from '../sports';
import { C, F } from '../ui';
import CricketHub from './cricket/CricketHub';
import KabaddiHub from './kabaddi/KabaddiHub';
import BadmintonHub from './badminton/BadmintonHub';
import BasketballHub from './basketball/BasketballHub';
import FootballHub from './football/FootballHub';
import HandballHub from './handball/HandballHub';
import HockeyHub from './hockey/HockeyHub';
import SoftballHub from './softball/SoftballHub';
import VolleyballHub from './volleyball/VolleyballHub';
import CricketScoring from './CricketScoring';
import EventScoring from './EventScoring';
import { Matches, Players, Teams, Tournaments } from './Manage';
import Stats from './Stats';

const TABS = ['Live', 'Matches', 'Teams', 'Players', 'Tournaments', 'Stats'] as const;
type Tab = (typeof TABS)[number];

export default function SportScreen({ sport, onBack }: { sport: Sport; onBack: () => void }) {
  // Cricket has its own home, search and bottom tabs.
  if (sport.id === 'cricket') return <CricketHub sport={sport} onExit={onBack} />;
  if (sport.id === 'kabaddi') return <KabaddiHub sport={sport} onExit={onBack} />;
  if (sport.id === 'badminton') return <BadmintonHub sport={sport} onExit={onBack} />;
  if (sport.id === 'football') return <FootballHub sport={sport} onExit={onBack} />;
  if (sport.id === 'hockey') return <HockeyHub sport={sport} onExit={onBack} />;
  if (sport.id === 'handball') return <HandballHub sport={sport} onExit={onBack} />;
  if (sport.id === 'basketball') return <BasketballHub sport={sport} onExit={onBack} />;
  if (sport.id === 'volleyball') return <VolleyballHub sport={sport} onExit={onBack} />;
  if (sport.id === 'softball') return <SoftballHub sport={sport} onExit={onBack} />;
  return <TabbedSport sport={sport} onBack={onBack} />;
}

function TabbedSport({ sport, onBack }: { sport: Sport; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('Live');
  const [manageTid, setManageTid] = useState<any>(undefined); // set by "Manage tournament"

  const body = {
    Live: sport.id === 'cricket' ? <CricketScoring sport={sport} /> : <EventScoring sport={sport} />,
    Matches: <Matches sport={sport} initialTournamentId={manageTid} />,
    Teams: <Teams sport={sport} />,
    Players: <Players sport={sport} />,
    Tournaments: <Tournaments sport={sport} onManage={(t) => { setManageTid(t.tournament_id); setTab('Matches'); }} />,
    Stats: <Stats sport={sport} />,
  }[tab];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.header}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={st.back}>‹ Sports</Text>
        </Pressable>
        <Text style={st.title}>{sport.icon} {sport.name}</Text>
        <View style={{ width: 64 }} />
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
          {TABS.map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[st.tab, tab === t && st.tabOn]}>
              <Text style={[st.tabText, tab === t && { color: C.primary }]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {/* key forces a fresh load when switching tabs, so data is never stale */}
      <View key={tab} style={{ flex: 1 }}>{body}</View>
    </View>
  );
}

const st = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: C.bg,
  },
  back: { color: C.primary, fontSize: 16, fontFamily: F.sb, width: 64 },
  title: { fontSize: 18, fontFamily: F.xb, color: C.text },
  tabs: { paddingHorizontal: 8, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.primary },
  tabText: { fontSize: 15, fontFamily: F.sb, color: C.sub },
});
