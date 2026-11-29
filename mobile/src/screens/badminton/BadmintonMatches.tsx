import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { bResultText } from '../../badminton';
import { allSummariesB, byRecentB, loadBadminton } from '../../badmintonData';
import { Btn, C, F, matches, Muted, SearchBar, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import { Panel } from '../cricket/parts';
import type { BRoute } from './BadmintonHub';

/** All badminton matches (optionally one tournament / entry): live (not completed), upcoming, completed. */
export default function BadmintonMatches({ tournamentId, teamId, tab: initial, go }: { tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished'; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const [tab, setTab] = useState<'live' | 'upcoming' | 'finished' | ''>(initial ?? '');
  const [q, setQ] = useState('');
  const sums = useMemo(() => (data ? allSummariesB(data).filter((s) => s.match.parent_tie == null && (tournamentId == null || same(s.match.tournament_id, tournamentId)) && (teamId == null || same(s.first.id, teamId) || same(s.second.id, teamId))).sort(byRecentB) : []), [data, tournamentId, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const found = sums.filter((s) => matches(q, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name, data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name));
  const groups = { live: found.filter((s) => s.status === 'live'), upcoming: found.filter((s) => s.status === 'upcoming').reverse(), finished: found.filter((s) => s.status === 'finished') };
  const active = tab || (groups.live.length ? 'live' : groups.upcoming.length ? 'upcoming' : 'finished');
  return (
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search player, pair, tournament, venue or date" />
      <View style={x.seg}>
        {([['live', 'Live'], ['upcoming', 'Upcoming'], ['finished', 'Completed']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[x.segBtn, active === k && { backgroundColor: K.primary }]}><Text style={[x.segText, active === k && { color: '#fff' }]}>{l} ({groups[k].length})</Text></Pressable>
        ))}
      </View>
      {groups[active].length === 0 && <Muted>{q.trim() ? `No match for “${q.trim()}” here.` : 'No matches here.'}</Muted>}
      {groups[active].map((s) => (
        <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 6 }}>
          <Muted>{[s.match.ko_name, s.match.tie === 'Yes' ? 'Team tie' : s.match.match_type === 'doubles' ? 'Doubles' : 'Singles', s.match.match_date, s.match.match_time, s.match.venue, s.match.court].filter(Boolean).join(' · ')}</Muted>
          {[s.first, s.second].map((t) => (
            <View key={String(t.id)} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[x.team, same(s.winnerId, t.id) && { fontFamily: F.xb }]} numberOfLines={1}>{t.name}</Text>
              {s.status !== 'upcoming' && <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{t.score}</Text>}
            </View>
          ))}
          {s.status !== 'upcoming' && s.state.gameText ? <Muted>{s.state.gameText}{s.status === 'live' ? ` · game ${s.state.game}` : ''}</Muted> : null}
          <Text style={{ color: s.status === 'live' ? C.danger : K.primary, fontFamily: F.b }}>{s.status === 'live' ? '● LIVE · not completed' : bResultText(data, s)}</Text>
        </Panel>
      ))}
      <Btn title="New match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  team: { flex: 1, color: C.text, fontFamily: F.sb, fontSize: 16 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 22, fontVariant: ['tabular-nums'] },
});
