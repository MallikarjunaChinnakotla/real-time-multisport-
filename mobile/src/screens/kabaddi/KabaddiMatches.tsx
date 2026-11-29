import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { kResultText, kTeamName } from '../../kabaddi';
import { allSummaries, byRecentK, loadKabaddi } from '../../kabaddiData';
import { Btn, C, F, matches, Muted, SearchBar, Status, TIGHT, useLoader } from '../../ui';
import { Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';

/** All kabaddi matches (optionally one tournament / team): live, upcoming and completed with scores and results. */
export default function KabaddiMatches({ tournamentId, teamId, tab: initial, go }: { tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished'; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [tab, setTab] = useState<'live' | 'upcoming' | 'finished' | ''>(initial ?? '');
  const [q, setQ] = useState('');
  const sums = useMemo(() => (data ? allSummaries(data).filter((s) =>
    (tournamentId == null || same(s.match.tournament_id, tournamentId)) && (teamId == null || same(s.first.id, teamId) || same(s.second.id, teamId))).sort(byRecentK) : []), [data, tournamentId, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  // search: team names, tournament, venue, date, knockout round
  const found = sums.filter((s) => matches(q, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name, data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name));
  // live = started, not ended (any date) · upcoming = not started · completed = ended
  const groups = { live: found.filter((s) => s.status === 'live'), upcoming: found.filter((s) => s.status === 'upcoming').reverse(), finished: found.filter((s) => s.status === 'finished') };
  const active = tab || (groups.live.length ? 'live' : groups.upcoming.length ? 'upcoming' : 'finished');
  return (
    <ScrollView contentContainerStyle={x.page}>
      {(tournamentId != null || teamId != null) && <Text style={x.h}>{tournamentId != null ? data.tournaments.find((t) => same(t.tournament_id, tournamentId))?.tournament_name : kTeamName(data, teamId)}</Text>}
      <SearchBar value={q} onChange={setQ} placeholder="Search team, tournament, venue or date" />
      <View style={x.seg}>
        {([['live', 'Live'], ['upcoming', 'Upcoming'], ['finished', 'Completed']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[x.segBtn, active === k && x.segOn]}><Text style={[x.segText, active === k && { color: K.onPrimary }]}>{l} ({groups[k].length})</Text></Pressable>
        ))}
      </View>
      {groups[active].length === 0 && <Muted>{q.trim() ? `No match for “${q.trim()}” here.` : 'No matches here.'}</Muted>}
      {groups[active].map((s) => (
        <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 6 }}>
          <Muted>{[s.match.ko_name, s.match.match_date, s.match.match_time, s.match.venue].filter(Boolean).join(' · ')}</Muted>
          {[s.first, s.second].map((t) => (
            <View key={String(t.id)} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[x.team, same(s.winnerId, t.id) && { fontFamily: F.xb }]} numberOfLines={1}>{t.name}</Text>
              {s.status !== 'upcoming' && <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{t.score}</Text>}
            </View>
          ))}
          <Text style={{ color: s.status === 'live' ? C.danger : K.primary, fontFamily: F.b }}>{s.status === 'live' ? '● LIVE · not completed' : kResultText(data, s)}</Text>
        </Panel>
      ))}
      <Btn title="New match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 19 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segOn: { backgroundColor: K.primary },
  segText: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  team: { flex: 1, color: C.text, fontFamily: F.b, fontSize: 16 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 20, fontVariant: ['tabular-nums'] },
});
