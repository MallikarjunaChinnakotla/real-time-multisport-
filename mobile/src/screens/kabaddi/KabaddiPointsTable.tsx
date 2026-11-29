import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { allSummaries, kStandings, loadKabaddi } from '../../kabaddiData';
import { formatOfTournament } from '../../tournament';
import { C, F, matches, Muted, RED as K, SearchBar, Status, TIGHT, useLoader } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';

/** Points tables for any kabaddi tournament (one table, or one per group). */
export default function KabaddiPointsTable({ tournamentId, go }: { tournamentId?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [picked, setPicked] = useState<string>(tournamentId != null ? String(tournamentId) : '');
  const [q, setQ] = useState('');
  const view = useMemo(() => {
    if (!data) return null;
    // tournaments with a league stage: ongoing first, then upcoming, then past (newest first)
    const order = { Ongoing: 0, Upcoming: 1, Completed: 2 } as Record<string, number>;
    const list = data.tournaments.filter((t) => t.visibility !== 'private' && formatOfTournament(t) !== 'knockout')
      .sort((a, b) => (order[tournamentStatus(a)] ?? 3) - (order[tournamentStatus(b)] ?? 3) || String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')));
    const t = list.find((x) => String(x.tournament_id) === picked) ?? list[0];
    if (!t) return { list, t: null as any, tables: [] as any[], ko: false };
    return { list, t, tables: kStandings(data, t, allSummaries(data)), ko: data.matches.some((m) => same(m.tournament_id, t.tournament_id) && m.stage === 'KO') };
  }, [data, picked]);

  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const { list, t, tables } = view;
  if (!t) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>No league tournaments yet. Create one from the home screen.</Muted></Panel></ScrollView>;
  const year = String(t.start_date ?? '').slice(0, 4);
  const status = tournamentStatus(t);

  return (
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search tournament by name, city or organiser" />
      {q.trim() !== '' && (
        <Panel style={{ paddingVertical: 4 }}>
          {list.filter((tr) => matches(q, tr.tournament_name, tr.location, tr.organizer)).slice(0, 10).map((tr, i) => (
            <Pressable key={tr.tournament_id} onPress={() => { setPicked(String(tr.tournament_id)); setQ(''); }} style={[{ paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Text style={{ color: C.text, fontFamily: F.sb, fontSize: 15 }}>{tr.tournament_name}</Text>
              <Muted>{[tournamentStatus(tr), tr.location, String(tr.start_date ?? '').slice(0, 4)].filter(Boolean).join(' · ')}</Muted>
            </Pressable>
          ))}
          {!list.some((tr) => matches(q, tr.tournament_name, tr.location, tr.organizer)) && <View style={{ paddingVertical: 11 }}><Muted>No tournament matches “{q.trim()}”.</Muted></View>}
        </Panel>
      )}
      {list.length > 1 && !q.trim() && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {list.map((tr) => {
            const on = same(tr.tournament_id, t.tournament_id);
            return (
              <Pressable key={tr.tournament_id} onPress={() => setPicked(String(tr.tournament_id))} style={[x.chip, on && x.chipOn]}>
                <Text style={[x.chipText, on && { color: '#fff' }]} numberOfLines={1}>{tr.tournament_name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Pressable onPress={() => go({ name: 'tournament', tournamentId: t.tournament_id })} style={x.head}>
        <Text style={x.headName}>{t.tournament_name}</Text>
        <Text style={x.headMeta}>{[year && `Season ${year}`, status === 'Completed' ? 'Completed' : status === 'Upcoming' ? 'Upcoming' : view.ko ? 'Knockout stage' : 'League stage', tables.length > 1 ? `${tables.length} groups` : ''].filter(Boolean).join(' · ')}</Text>
      </Pressable>

      {tables.length === 0 && <Panel><Muted>No teams approved yet{Number(t.groups) > 1 ? ', or teams still need a group (tournament → Teams)' : ''}.</Muted></Panel>}
      {tables.map((g: any) => (
        <Panel key={g.name} style={{ gap: 0 }}>
          {tables.length > 1 && <Text style={x.group}>{g.label}</Text>}
          <View style={x.tr}>
            <Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Team</Text>
            {['P', 'W', 'L', 'T', 'SD', 'Pts'].map((hd) => <Text key={hd} style={[x.th, { width: hd === 'SD' ? 46 : hd === 'Pts' ? 38 : 28 }]}>{hd}</Text>)}
          </View>
          {g.rows.map((r: any, i: number) => {
            const q = i < g.qualify && r.played > 0;
            return (
              <Pressable key={String(r.id)} onPress={() => go({ name: 'team', teamId: r.id })} style={[x.tr, { borderTopWidth: 1, borderTopColor: C.line }]}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[x.rank, q && { color: K.primary }]}>{i + 1}</Text>
                  <Text style={[x.td, { flex: 1, textAlign: 'left' }, q && { fontFamily: F.b }]} numberOfLines={1}>{r.name}</Text>
                </View>
                {[r.played, r.won, r.lost, r.tied + r.nr].map((v, j) => <Text key={j} maxFontSizeMultiplier={TIGHT} style={[x.td, { width: 28 }]}>{v}</Text>)}
                <Text maxFontSizeMultiplier={TIGHT} style={[x.td, { width: 46 }]}>{r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}{Math.abs(r.diff)}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={[x.td, { width: 38, fontFamily: F.xb, color: K.primary }]}>{r.points}</Text>
              </Pressable>
            );
          })}
        </Panel>
      ))}
      {tables.length > 0 && (
        <>
          <Muted>P: Played · W: Won · L: Lost · T: Tied · SD: Score difference</Muted>
          <Muted>{t.points_system === 'simple' ? 'Win 2, tie 1, loss 0.' : 'PKL points: win 5, tie 3, loss by 7 or fewer 1, bigger loss 0.'} Ties on points: score difference, then wins, then head-to-head.{tables.some((g: any) => g.qualify > 0) ? ' Highlighted teams are in the qualifying places.' : ''}</Muted>
        </>
      )}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, maxWidth: 220 },
  chipOn: { backgroundColor: K.primary, borderColor: K.primary },
  chipText: { color: C.text, fontFamily: F.sb, fontSize: 14 },
  head: { backgroundColor: K.dark, borderRadius: 14, padding: 16, gap: 4 },
  headName: { color: '#fff', fontFamily: F.b, fontSize: 19 },
  headMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  group: { color: C.text, fontFamily: F.b, fontSize: 16, marginBottom: 4 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  th: { color: C.text, fontFamily: F.sb, fontSize: 14, textAlign: 'right' },
  td: { color: C.text, fontFamily: F.r, fontSize: 15, textAlign: 'right' },
  rank: { width: 18, color: C.sub, fontFamily: F.sb, fontSize: 13 },
});
