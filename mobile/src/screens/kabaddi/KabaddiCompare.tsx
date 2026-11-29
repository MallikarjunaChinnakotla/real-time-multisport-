import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { kTeamName, milestones, playerStats, totalPts } from '../../kabaddi';
import { kHeadToHead } from '../../kabaddiAnalytics';
import { loadKabaddi } from '../../kabaddiData';
import { C, F, Muted, SearchSelect, Status, TIGHT, useLoader } from '../../ui';
import { MiniTable } from '../cricket/charts';
import { Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';

/** Two kabaddi players side by side, better number highlighted, plus head-to-head (raider vs defender). */
export default function KabaddiCompare({ a: a0, go }: { a?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [a, setA] = useState(a0 != null ? String(a0) : '');
  const [b, setB] = useState('');
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const opts = data.players.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: kTeamName(data, p.team_id) }));
  const pa = data.players.find((p) => same(p.player_id, a)), pb = data.players.find((p) => same(p.player_id, b));
  const all = playerStats(data);
  const rows: [string, number, number, boolean][] = [];
  if (pa && pb) {
    const sa = all[a], sb = all[b], ma = milestones(data, a), mb = milestones(data, b);
    const v = (s: any, f: (s: any) => number) => (s ? f(s) : 0);
    rows.push(['Matches', v(sa, (s) => s.matches.size), v(sb, (s) => s.matches.size), true], ['Total points', v(sa, totalPts), v(sb, totalPts), true],
      ['Raid points', v(sa, (s) => s.raidPts), v(sb, (s) => s.raidPts), true], ['Raid success %', v(sa, (s) => (s.raids ? Math.round((s.successful / s.raids) * 100) : 0)), v(sb, (s) => (s.raids ? Math.round((s.successful / s.raids) * 100) : 0)), true],
      ['Super raids', v(sa, (s) => s.superRaids), v(sb, (s) => s.superRaids), true], ['Super 10s', ma.super10, mb.super10, true], ['Bonus points', v(sa, (s) => s.bonusPts), v(sb, (s) => s.bonusPts), true],
      ['Times caught', v(sa, (s) => s.unsuccessful), v(sb, (s) => s.unsuccessful), false], ['Tackle points', v(sa, (s) => s.tacklePts), v(sb, (s) => s.tacklePts), true],
      ['Super tackles', v(sa, (s) => s.superTackles), v(sb, (s) => s.superTackles), true], ['High 5s', ma.high5, mb.high5, true], ['Cards', v(sa, (s) => s.yellows + s.reds), v(sb, (s) => s.yellows + s.reds), false]);
  }
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <Panel style={{ gap: 10 }}>
        <SearchSelect label="Player 1" placeholder="Search player" value={a} onChange={setA} options={opts.filter((o) => o.value !== b)} listWhenEmpty={false} />
        <SearchSelect label="Player 2" placeholder="Search player" value={b} onChange={setB} options={opts.filter((o) => o.value !== a)} listWhenEmpty={false} />
      </Panel>
      {!(pa && pb) && <Muted>Pick two players.</Muted>}
      {pa && pb && (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[pa, pb].map((p) => (
              <Panel key={p.player_id} style={{ flex: 1, alignItems: 'center', gap: 4 }} onPress={() => go({ name: 'player', playerId: p.player_id })}>
                <Avatar name={p.player_name} uri={p.profile_image} size={52} />
                <Text style={x.name} numberOfLines={2}>{p.player_name}</Text>
                <Muted>{p.position || kTeamName(data, p.team_id)}</Muted>
              </Panel>
            ))}
          </View>
          <Panel style={{ paddingVertical: 4 }}>
            {rows.map(([l, va, vb, hi], i) => {
              const w = va === vb ? null : (va > vb) === hi ? 'a' : 'b';
              return (
                <View key={l} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                  <Text maxFontSizeMultiplier={TIGHT} style={[x.v, w === 'a' && x.best]}>{va}</Text>
                  <Text style={x.label}>{l}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={[x.v, { textAlign: 'right' }, w === 'b' && x.best]}>{vb}</Text>
                </View>
              );
            })}
          </Panel>
          <Panel style={{ gap: 8 }}>
            <Text style={x.name}>Head-to-head</Text>
            {[[pa, pb], [pb, pa]].map(([r, dfd]) => {
              const h = kHeadToHead(data, r.player_id, dfd.player_id);
              return <View key={r.player_id} style={{ gap: 4 }}><Text style={{ color: C.text, fontFamily: F.b }}>{r.player_name} raiding vs {dfd.player_name}</Text><MiniTable firstWide={1} head={['Raids', 'Put him out', 'Tackled by him']} rows={[[h.raids, h.touches, h.tackled]]} /></View>;
            })}
            <Muted>Raids = all raids by the raider in matches in the data; "put him out" = the defender was touched out; "tackled by him" = the defender made the tackle.</Muted>
          </Panel>
          <Muted>Highlighted = better (fewer is better for times caught and cards).</Muted>
        </>
      )}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  name: { color: C.text, fontFamily: F.b, fontSize: 16, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  v: { width: 70, color: C.text, fontFamily: F.m, fontSize: 15 },
  best: { color: K.primary, fontFamily: F.xb },
  label: { flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.r, fontSize: 13 },
});
