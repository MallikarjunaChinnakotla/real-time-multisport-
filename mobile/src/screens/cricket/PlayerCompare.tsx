import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { playerAchievements, playerCode, playerProfile, roleLabel, teamNameOf } from '../../cricketData';
import { C, F, Muted, SearchSelect, Status, TIGHT, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Panel } from './parts';
import { headToHead } from '../../analytics';
import { MiniTable } from './charts';
import { Avatar } from './TeamDetails';

type Better = 'high' | 'low' | null;
type Row = [label: string, a: string | number, b: string | number, better: Better];

/** Number from a stat like "43.86", "112*", "5/18" (wickets, then fewer runs), "–". */
const val = (v: string | number, label: string) => {
  const s = String(v);
  if (s === '–' || s === '') return null;
  if (label === 'Best bowling') {
    const [w, r] = s.split('/').map(Number);
    return w * 1000 - r; // more wickets first, then fewer runs
  }
  return parseFloat(s.replace(/[*,]/g, ''));
};

/** Two players side by side: batting, bowling, fielding and awards; the better number is highlighted. */
export default function PlayerCompare({ a: initialA, b: initialB, go }: { a?: any; b?: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [a, setA] = useState(initialA != null ? String(initialA) : '');
  const [b, setB] = useState(initialB != null ? String(initialB) : '');

  const opts = useMemo(
    () => (data?.players ?? []).map((p) => ({
      value: String(p.player_id),
      label: p.player_name,
      sub: [playerCode(p.player_id), data ? teamNameOf(data, p.team_id) : '', roleLabel(p.role)].filter(Boolean).join(' · '),
    })),
    [data],
  );

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const pa = data.players.find((p) => same(p.player_id, a));
  const pb = data.players.find((p) => same(p.player_id, b));
  const ca = pa ? playerProfile(data, pa.player_id) : null;
  const cb = pb ? playerProfile(data, pb.player_id) : null;
  const potm = (id: any) => playerAchievements(data, id).find((x) => x.title === 'Player of the Match')?.detail.split(' ')[0] ?? '0';

  const sections: [string, Row[]][] = ca && cb ? [
    ['Overall', [
      ['Matches', ca.matches, cb.matches, 'high'],
      ['Player of the Match', pa ? potm(pa.player_id) : 0, pb ? potm(pb.player_id) : 0, 'high'],
    ]],
    ['Batting', [
      ['Innings', ca.innings, cb.innings, null],
      ['Runs', ca.runs, cb.runs, 'high'],
      ['Highest score', ca.highest, cb.highest, 'high'],
      ['Average', ca.average, cb.average, 'high'],
      ['Strike rate', ca.strikeRate, cb.strikeRate, 'high'],
      ['50s', ca.fifties, cb.fifties, 'high'],
      ['100s', ca.hundreds, cb.hundreds, 'high'],
      ['4s', ca.fours, cb.fours, 'high'],
      ['6s', ca.sixes, cb.sixes, 'high'],
    ]],
    ['Bowling', [
      ['Wickets', ca.wickets, cb.wickets, 'high'],
      ['Best bowling', ca.best, cb.best, 'high'],
      ['Economy', ca.economy, cb.economy, 'low'],
      ['Average', ca.bowlAverage, cb.bowlAverage, 'low'],
      ['Strike rate', ca.bowlStrikeRate, cb.bowlStrikeRate, 'low'],
      ['3W / 5W hauls', ca.threeW + ca.fiveW, cb.threeW + cb.fiveW, 'high'],
    ]],
    ['Fielding', [
      ['Catches', ca.catches, cb.catches, 'high'],
      ['Run outs', ca.runOuts, cb.runOuts, 'high'],
      ['Stumpings', ca.stumpings, cb.stumpings, 'high'],
    ]],
  ] : [];

  const win = (r: Row): 'a' | 'b' | null => {
    if (!r[3]) return null;
    const x1 = val(r[1], r[0]), x2 = val(r[2], r[0]);
    if (x1 == null || x2 == null || x1 === x2) return x1 != null && x2 == null ? 'a' : x2 != null && x1 == null ? 'b' : null;
    return (r[3] === 'high') === x1 > x2 ? 'a' : 'b';
  };
  const score = sections.flatMap(([, rows]) => rows).reduce((s, r) => { const w = win(r); if (w) s[w]++; return s; }, { a: 0, b: 0 });

  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <Panel style={{ gap: 10 }}>
        <SearchSelect label="Player 1" placeholder="Search name or ID (CR-P-…)" value={a} onChange={setA} options={opts.filter((o) => o.value !== b)} listWhenEmpty={false} empty="No players yet." />
        <SearchSelect label="Player 2" placeholder="Search name or ID (CR-P-…)" value={b} onChange={setB} options={opts.filter((o) => o.value !== a)} listWhenEmpty={false} empty="No players yet." />
      </Panel>

      {!(pa && pb) && <Muted>Pick two players to compare their careers.</Muted>}

      {pa && pb && (
        <>
          <View style={x.heads}>
            {[pa, pb].map((p, i) => (
              <Pressable key={i} style={x.head} onPress={() => go({ name: 'player', playerId: p.player_id })}>
                <Avatar name={p.player_name} uri={p.profile_image} size={56} />
                <Text style={x.headName} numberOfLines={2}>{p.player_name}</Text>
                <Muted>{teamNameOf(data, p.team_id)}</Muted>
                <Text style={x.headScore}>{i === 0 ? score.a : score.b} <Text style={x.headScoreLabel}>categories ahead</Text></Text>
              </Pressable>
            ))}
          </View>
          {sections.map(([title, rows]) => (
            <Panel key={title} style={{ paddingVertical: 6 }}>
              <Text style={x.section}>{title}</Text>
              {rows.map((r, i) => {
                const w = win(r);
                return (
                  <View key={r[0]} style={[x.row, i > 0 && x.line]}>
                    <Text maxFontSizeMultiplier={TIGHT} style={[x.v, w === 'a' && x.best]}>{r[1]}</Text>
                    <Text maxFontSizeMultiplier={TIGHT} style={x.label}>{r[0]}</Text>
                    <Text maxFontSizeMultiplier={TIGHT} style={[x.v, { textAlign: 'right' }, w === 'b' && x.best]}>{r[2]}</Text>
                  </View>
                );
              })}
            </Panel>
          ))}
          <Muted>Highlighted = better (lower is better for economy, bowling average and strike rate).</Muted>

          {/* Player-to-player: each one batting against the other's bowling */}
          <Panel style={{ gap: 8 }}>
            <Text style={x.section}>Head-to-head</Text>
            {[[pa, pb], [pb, pa]].map(([bat, bowl]) => {
              const h = headToHead(data, bat.player_id, bowl.player_id);
              return (
                <View key={`${bat.player_id}-${bowl.player_id}`} style={{ gap: 4, marginBottom: 6 }}>
                  <Text style={{ color: C.text, fontFamily: F.b }}>{bat.player_name} batting vs {bowl.player_name}</Text>
                  {h.balls || h.outs ? (
                    <MiniTable firstWide={1} head={['Balls', 'Runs', 'Outs', 'SR', 'Dots', '4s/6s']} rows={[[h.balls, h.runs, h.outs, h.sr, h.dots, `${h.fours}/${h.sixes}`]]} />
                  ) : <Muted>Haven't faced each other yet.</Muted>}
                </View>
              );
            })}
          </Panel>
        </>
      )}
    </ScrollView>
  );
}


const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  heads: { flexDirection: 'row', gap: 10 },
  head: { flex: 1, alignItems: 'center', gap: 4, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14 },
  headName: { color: C.text, fontFamily: F.b, fontSize: 16, textAlign: 'center' },
  headScore: { color: C.primary, fontFamily: F.xb, fontSize: 18, marginTop: 4 },
  headScoreLabel: { color: C.sub, fontFamily: F.r, fontSize: 12 },
  section: { color: C.text, fontFamily: F.b, fontSize: 16, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  v: { width: 80, color: C.text, fontFamily: F.m, fontSize: 15 },
  best: { color: C.primary, fontFamily: F.xb },
  label: { flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.r, fontSize: 13 },
});
