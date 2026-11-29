import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import {
  byRecent, CricketData, MatchSummary, oversText, pickMyTeam, resultText, resultTone, scoreText, shortDate, summarize, teamNameOf, teamRecord, tournamentMeta,
} from '../../cricketData';
import { useMyTeamPref } from '../../storage';
import { C, F, matches as textMatch, Muted, SearchBar, Status, TIGHT, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Badge, Icon, Panel, teamColor } from './parts';
import { TONE_COLOR } from './Results';

type Filter = 'all' | 'live' | 'finished' | 'upcoming';
const LABEL: Record<Filter, string> = { all: 'All', live: 'Live', finished: 'Completed', upcoming: 'Upcoming' };
const ORDER = { live: 0, upcoming: 1, finished: 2 } as const;

/**
 * Matches with who played whom, scores and result. Tap one for the full details:
 * finished → match summary, live → live scorecard, upcoming → start scoring.
 * `teamId` shows one team's matches (results read from that team's side); `tournamentId` one tournament's.
 */
export default function MatchesList({ go, teamId, tournamentId }: { go: (r: Route) => void; teamId?: any; tournamentId?: any }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const pref = useMyTeamPref();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.matches.map((m) => summarize(data, m)).sort(byRecent);
    const scoped = all.filter(
      (m) =>
        (teamId == null || same(m.first.id, teamId) || same(m.second.id, teamId)) &&
        (tournamentId == null || same(m.match.tournament_id, tournamentId)),
    );
    // Live first, then upcoming (soonest first), then completed (newest first).
    scoped.sort((a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      (a.status === 'upcoming' ? String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')) : byRecent(a, b)),
    );
    const count = (f: Filter) => (f === 'all' ? scoped.length : scoped.filter((m) => m.status === f).length);
    const shown = scoped.filter(
      (m) => (filter === 'all' || m.status === filter) && textMatch(q, m.first.name, m.second.name, m.match.venue, m.match.match_id),
    );
    const perspective = teamId ?? pickMyTeam(data, all, pref)?.team_id; // whose "Won / Lost" we show
    const tour = tournamentId != null ? data.tournaments.find((t) => same(t.tournament_id, tournamentId)) : null;
    return { shown, count, perspective, record: teamId != null ? teamRecord(all, teamId) : null, tour };
  }, [data, teamId, tournamentId, filter, q, pref]);

  const open = (m: MatchSummary) =>
    go(m.status === 'finished' ? { name: 'summary', matchId: m.match.match_id } : { name: 'live', matchId: m.match.match_id });

  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      {!data && <Status loading={loading} error={error} onRetry={reload} />}
      {data && view && (
        <>
          {teamId != null && view.record && (
            <Panel style={x.teamHead} onPress={() => go({ name: 'team', teamId })}>
              <Badge icon="mci:shield-outline" color={teamColor(teamId)} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={x.teamName} numberOfLines={1}>{teamNameOf(data, teamId)}</Text>
                <Muted>
                  Played {view.record.played} · Won {view.record.won} · Lost {view.record.lost}
                  {view.record.tied ? ` · Tied ${view.record.tied}` : ''}
                </Muted>
              </View>
              <Text style={x.headLink}>Team page ›</Text>
            </Panel>
          )}
          {teamId == null && view.tour && (
            <Panel style={x.teamHead} onPress={() => go({ name: 'tournament', tournamentId })}>
              <View style={x.trophy}><Icon name="mci:trophy" size={24} color={C.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={x.teamName} numberOfLines={1}>{view.tour.tournament_name}</Text>
                <Muted>{tournamentMeta(data, view.tour)}</Muted>
              </View>
              <Text style={x.headLink}>Standings ›</Text>
            </Panel>
          )}

          <Pressable
            onPress={() => go({ name: 'schedule', tournamentId })}
            style={({ pressed }) => [x.schedule, pressed && { opacity: 0.85 }]}
          >
            <Icon name="plus-circle" size={20} color={C.onPrimary} />
            <Text style={x.scheduleText}>Schedule match</Text>
          </Pressable>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(Object.keys(LABEL) as Filter[]).map((f) => (
              <Pressable key={f} onPress={() => setFilter(f)} style={[x.chip, filter === f && x.chipOn]}>
                <Text style={[x.chipText, filter === f && { color: C.onPrimary }]}>{LABEL[f]} ({view.count(f)})</Text>
              </Pressable>
            ))}
          </ScrollView>

          <SearchBar value={q} onChange={setQ} placeholder="Search by team, venue or match no." />

          {view.shown.length === 0 && (
            <Panel><Muted>{q ? 'No match fits your search.' : filter === 'all' ? 'No matches yet. Schedule one above.' : `No ${LABEL[filter].toLowerCase()} matches.`}</Muted></Panel>
          )}
          {view.shown.map((m) => (
            <MatchRow key={m.match.match_id} data={data} m={m} perspective={view.perspective} onPress={() => open(m)} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

function MatchRow({ data, m, perspective, onPress }: { data: CricketData; m: MatchSummary; perspective?: any; onPress: () => void }) {
  const tName = data.tournaments.find((t) => same(t.tournament_id, m.match.tournament_id))?.tournament_name;
  const winner = (id: any) => m.winnerId != null && same(m.winnerId, id);
  const pill =
    m.status === 'live' ? { text: 'LIVE', bg: '#EF4444', fg: '#fff' }
      : m.status === 'upcoming' ? { text: 'UPCOMING', bg: 'rgba(96,165,250,0.18)', fg: '#60A5FA' }
      : { text: 'COMPLETED', bg: C.raised, fg: C.sub };

  const footer =
    m.status === 'finished'
      ? { text: resultText(data, m, perspective), color: TONE_COLOR[resultTone(m, perspective)], cta: 'Details' }
      : m.status === 'live'
        ? {
            text: m.innings === 2 && m.second.batted ? `${m.second.name} need ${m.first.runs + 1 - m.second.runs} to win` : 'In progress',
            color: C.text,
            cta: 'Live scorecard',
          }
        : { text: [shortDate(m.match.match_date), m.match.venue].filter(Boolean).join(' · ') || 'Not started', color: C.sub, cta: 'Start scoring' };

  return (
    <Panel onPress={onPress} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={x.meta} numberOfLines={1}>{[tName, `Match ${m.match.match_id}`, m.status !== 'upcoming' ? shortDate(m.match.match_date) : null].filter(Boolean).join(' · ')}</Text>
        <Text style={[x.pill, { backgroundColor: pill.bg, color: pill.fg }]}>{pill.text}</Text>
      </View>

      {[m.first, m.second].map((s) => (
        <View key={String(s.id)} style={x.side}>
          <Badge icon="mci:shield-outline" color={teamColor(s.id)} size={40} />
          <Text
            style={[x.team, (winner(s.id) || same(s.id, perspective)) && { fontFamily: F.xb }]}
            numberOfLines={1}
          >
            {s.name}
          </Text>
          {s.batted ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text maxFontSizeMultiplier={TIGHT} style={[x.score, m.winnerId != null && !winner(s.id) && { color: C.sub }]}>{scoreText(s)}</Text>
              <Text maxFontSizeMultiplier={TIGHT} style={x.overs}>{oversText(s)}</Text>
            </View>
          ) : (
            <Text style={x.overs}>{m.status === 'upcoming' ? '' : 'Yet to bat'}</Text>
          )}
        </View>
      ))}

      <View style={x.footer}>
        <Text style={[x.result, { color: footer.color }]} numberOfLines={1}>{footer.text}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={x.cta}>{footer.cta}</Text>
          <Icon name="chevron-right" size={18} color={C.primary} />
        </View>
      </View>
    </Panel>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teamName: { color: C.text, fontSize: 18, fontFamily: F.b },
  headLink: { color: C.primary, fontSize: 13, fontFamily: F.sb },
  trophy: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  schedule: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: C.primary, borderRadius: 14, paddingVertical: 14 },
  scheduleText: { color: C.onPrimary, fontSize: 16, fontFamily: F.b },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { color: C.text, fontSize: 14, fontFamily: F.sb },
  meta: { flex: 1, color: C.sub, fontSize: 13, fontFamily: F.r },
  pill: { fontSize: 11, fontFamily: F.b, letterSpacing: 0.5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, overflow: 'hidden' },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  team: { flex: 1, color: C.text, fontSize: 16, fontFamily: F.sb },
  score: { color: C.text, fontSize: 22, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  overs: { color: C.sub, fontSize: 12, fontFamily: F.r },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.line },
  result: { flex: 1, fontSize: 15, fontFamily: F.b },
  cta: { color: C.primary, fontSize: 14, fontFamily: F.sb },
});
