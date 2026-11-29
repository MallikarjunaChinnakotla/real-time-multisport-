import { Alert, Image, ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, API_URL } from '../api';
import { Sport, SPORTS } from '../sports';
import { BRAND, C, F, useLoader } from '../ui';
import { BoltLogo } from './Splash';
import { useAuth } from '../auth';
import { openInbox } from '../invite';

// Photos: Wikimedia Commons, credits in assets/sports/CREDITS.md
const PHOTOS: Record<string, ImageSourcePropType> = {
  cricket: require('../../assets/sports/cricket.jpg'),
  football: require('../../assets/sports/football.jpg'),
  basketball: require('../../assets/sports/basketball.jpg'),
  volleyball: require('../../assets/sports/volleyball.jpg'),
  kabaddi: require('../../assets/sports/kabaddi.jpg'),
  handball: require('../../assets/sports/handball.jpg'),
  badminton: require('../../assets/sports/badminton.jpg'),
  hockey: require('../../assets/sports/hockey.jpg'),
  softball: require('../../assets/sports/softball.jpg'),
};

const PAD = 16;
const GAP = 12;

export default function Home({ onPick }: { onPick: (s: Sport) => void }) {
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 700) - PAD * 2 - GAP * 2) / 3);
  const ping = useLoader(() => api.list('cricket', 'tournaments'), []);
  const online = !ping.loading && !ping.error;
  const auth = useAuth();
  const pending = useLoader(() => (auth.me ? api.requests('inbox') : Promise.resolve([] as any[])), [auth.me?.phone]);
  const waiting = pending.data?.length ?? 0;

  const showConnection = () =>
    Alert.alert(
      online ? 'Connected' : ping.loading ? 'Connecting…' : 'Backend not reachable',
      `${API_URL}${online ? '' : '\n\nStart the backend on your PC and keep the phone on the same Wi-Fi.'}`,
      online ? [{ text: 'OK' }] : [{ text: 'Close', style: 'cancel' }, { text: 'Retry', onPress: ping.reload }],
    );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={st.page}>
      {/* Header: wordmark + profile button (the dot shows the backend connection) */}
      <View style={st.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <BoltLogo size={38} />
          <View>
            <Text style={st.logo} accessibilityRole="header">SPORTS<Text style={{ color: BRAND.lime }}>HUB</Text></Text>
            <Text style={st.tagline}>EVERY SPORT. ONE PLATFORM.</Text>
          </View>
        </View>
        <Pressable onPress={showConnection} style={st.avatar} hitSlop={8} accessibilityLabel="Connection status">
          <View style={st.head} />
          <View style={st.shoulders} />
          <View style={[st.dot, { backgroundColor: online ? C.success : ping.loading ? C.faint : C.danger }]} />
        </Pressable>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={st.title}>Choose your sport</Text>
        <Text style={st.sub}>Select a sport to get started.</Text>
      </View>

      {!ping.loading && !online && (
        <Pressable onPress={ping.reload} style={st.offline}>
          <Text style={{ color: C.danger, fontFamily: F.sb }}>Backend not reachable · tap to retry</Text>
          <Text style={[st.sub, { fontSize: 12 }]} numberOfLines={1}>{API_URL}</Text>
        </Pressable>
      )}

      {auth.me && (
        <Pressable onPress={() => { openInbox(); setTimeout(pending.reload, 1500); }} style={[st.offline, { borderColor: waiting ? BRAND.lime : C.line, backgroundColor: waiting ? '#F7FDE8' : C.card }]} accessibilityRole="button">
          <Text style={{ color: C.text, fontFamily: F.b }}>{waiting ? `${waiting} join request${waiting === 1 ? '' : 's'} waiting for your approval` : 'Requests'}</Text>
          <Text style={[st.sub, { fontSize: 12 }]}>Players asking to join your teams · teams asking to enter your tournaments · requests you sent</Text>
        </Pressable>
      )}

      <View style={[st.grid, { gap: GAP }]}>
        {SPORTS.map((sp) => (
          <Pressable
            key={sp.id}
            onPress={() => onPick(sp)}
            style={({ pressed }) => [st.card, { width: tile }, pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityLabel={sp.name}
          >
            <Image source={PHOTOS[sp.id]} style={{ width: tile, height: tile }} resizeMode="cover" />
            <Text style={st.cardText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3}>{sp.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={st.footer}>Every Sport. One Platform.</Text>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  page: { padding: PAD, paddingBottom: 40, gap: 20, width: '100%', maxWidth: 700, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: BRAND.navy, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 },
  logo: { fontSize: 30, fontFamily: F.h, color: '#FFFFFF', letterSpacing: 1, includeFontPadding: false },
  tagline: { color: '#A9B8CF', fontFamily: F.m, fontSize: 10, letterSpacing: 2 },
  avatar: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: C.card, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', overflow: 'visible',
  },
  head: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.text, marginBottom: 2 },
  shoulders: { width: 20, height: 9, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderWidth: 2, borderBottomWidth: 0, borderColor: C.text },
  dot: { position: 'absolute', right: 1, top: 1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: C.bg },
  title: { fontSize: 28, fontFamily: F.b, color: C.text },
  sub: { fontSize: 15, fontFamily: F.r, color: C.sub },
  offline: { backgroundColor: C.dangerSoft, borderRadius: 12, padding: 12, gap: 2, borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: { backgroundColor: C.card, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  cardText: { color: C.text, fontFamily: F.sb, fontSize: 13, textAlign: 'center', paddingVertical: 12, paddingHorizontal: 4 },
  footer: { textAlign: 'center', color: C.faint, fontFamily: F.r, fontSize: 13, marginTop: 8 },
});
