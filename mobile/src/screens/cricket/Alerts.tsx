import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F, Muted } from '../../ui';
import { Icon, Panel } from './parts';

const LOOK: Record<string, { icon: string; color: string }> = {
  raid: { icon: 'zap', color: '#D97706' },
  tackle: { icon: 'shield', color: '#7C3AED' },
  allout: { icon: 'users', color: '#EF4444' },
  super10: { icon: 'mci:star', color: '#B7791F' },
  high5: { icon: 'mci:star-outline', color: '#2563EB' },
  wicket: { icon: 'mci:cricket', color: '#EF4444' },
  fifty: { icon: 'mci:star-outline', color: '#D97706' },
  hundred: { icon: 'mci:star', color: '#B7791F' },
  result: { icon: 'mci:trophy-outline', color: '#16784A' },
};

/** "5 min ago" from an ISO timestamp. */
function ago(ts: string) {
  const t = new Date(ts).getTime();
  if (isNaN(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Bell feed: wickets, fifties, hundreds and results from recent matches. */
export default function Alerts({ items, onSeen, go, intro }: { items: { id: string; ts: string; kind: string; title: string; body: string; matchId: any; finished: boolean }[]; onSeen: () => void; go: (r: any) => void; intro?: string }) {
  useEffect(() => { onSeen(); }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ScrollView contentContainerStyle={x.page}>
      <Muted>{intro ?? 'Wickets, milestones and results from recent matches. Turn on phone notifications under Profile.'}</Muted>
      {items.length === 0 && <Panel><Muted>Nothing yet — highlights appear here as matches are scored.</Muted></Panel>}
      {items.length > 0 && (
        <Panel style={{ paddingVertical: 4 }}>
          {items.map((h, i) => (
            <Pressable
              key={h.id}
              onPress={() => go(h.finished ? { name: 'summary', matchId: h.matchId } : { name: 'live', matchId: h.matchId })}
              style={({ pressed }) => [x.row, i > 0 && x.line, pressed && { opacity: 0.7 }]}
            >
              <View style={[x.icon, { backgroundColor: (LOOK[h.kind] ?? LOOK.result).color + '22' }]}>
                <Icon name={(LOOK[h.kind] ?? LOOK.result).icon} size={20} color={(LOOK[h.kind] ?? LOOK.result).color} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={x.title} numberOfLines={2}>{h.title}</Text>
                <Text style={x.body} numberOfLines={1}>{h.body}</Text>
              </View>
              <Text style={x.time}>{ago(h.ts)}</Text>
            </Pressable>
          ))}
        </Panel>
      )}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 14, fontFamily: F.b },
  body: { color: C.sub, fontSize: 12, fontFamily: F.r },
  time: { color: C.faint, fontSize: 11, fontFamily: F.m },
});
