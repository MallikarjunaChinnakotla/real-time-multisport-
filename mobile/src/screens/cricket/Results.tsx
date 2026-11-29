import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same, today } from '../../api';
import {
  byRecent, CricketData, formatOf, MatchSummary, oversText, pickMyTeam, resultText, resultTone, scoreText, summarize, teamNameOf, teamRecord,
} from '../../cricketData';
import { useMyTeamPref } from '../../storage';
import { C, F, matches as textMatch, Muted, SearchBar, Status, TIGHT, useLoader } from '../../ui';
import { longDate } from '../TournamentCard';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Badge, Icon, Panel, teamColor } from './parts';

export const TONE_COLOR = { win: C.success, loss: C.danger, neutral: C.sub };

type Scope = 'mine' | 'all';
type Outcome = 'all' | 'won' | 'lost' | 'tied' | 'nr';
type Row = { m: MatchSummary; outcome: Exclude<Outcome, 'all'> | 'done' };

/**
 * Results: completed matches (plus "No result" = started but never finished, date already past).
 * My Matches = my team's games with a summary and recent form; All Matches = everyone's.
 */
export default function Results({ go, teamId }: { go: (r: Route) => void; teamId?: any }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const pref = useMyTeamPref();
  const [scope, setScope] = useState<Scope>('mine');
  const [outcome, setOutcome] = useState<Outcome>('all');
  const [q, setQ] = useState('');

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.matches.map((m) => summarize(data, m)).sort(byRecent);
    const me = teamId ?? pickMyTeam(data, all, pref)?.team_id; // whose results "My Matches" shows
    const now = today();
    const involves = (m: MatchSummary) => me != null && (same(m.first.id, me) || same(m.second.id, me));

    const rows: Row[] = all
      .filter((m) => m.status === 'finished' || (m.status === 'live' && String(m.match.match_date ?? '') < now && !!m.match.match_date))
      .map((m) => {
        if (m.status !== 'finished' || m.noResult) return { m, outcome: 'nr' as const };
        if (m.winnerId == null) return { m, outcome: 'tied' as const };
        if (scope === 'mine' && involves(m)) return { m, outcome: same(m.winnerId, me) ? ('won' as const) : ('lost' as const) };
        return { m, outcome: 'done' as const };
      });

    const scoped = rows.filter((r) => scope === 'all' || involves(r.m));
    const tName = (m: MatchSummary) => data.tournaments.find((t) => same(t.tournament_id, m.match.tournament_id))?.tournament_name;
    const searched = scoped.filter((r) => textMatch(q, r.m.first.name, r.m.second.name, tName(r.m)));
    const count = (o: Outcome) => (o === 'all' ? searched.length : searched.filter((r) => r.outcome === o).length);
    const shown = searched.filter((r) => outcome === 'all' || r.outcome === outcome);

    // Summary + recent form for my team (oldest → newest, newest on the right).
    const rec = me != null ? teamRecord(all, me) : null;
    const form = all
      .filter((m) => m.status === 'finished' && involves(m))
      .slice(0, 5)
      .reverse()
      .map((m) => (m.winnerId == null ? 'T' : same(m.winnerId, me) ? 'W' : 'L'));

    return { me, rows: shown, count, rec, form, myName: me != null ? teamNameOf(data, me) : null };
  }, [data, pref, teamId, scope, outcome, q]);

  const outcomes: { key: Outcome; label: string }[] =
    scope === 'mine'
      ? [{ key: 'all', label: 'All' }, { key: 'won', label: 'Won' }, { key: 'lost', label: 'Lost' }, { key: 'tied', label: 'Tied' }, { key: 'nr', label: 'No result' }]
      : [{ key: 'all', label: 'All' }, { key: 'tied', label: 'Tied' }, { key: 'nr', label: 'No result' }];

  return (
    <ScrollView contentContainerStyle={r.page} keyboardShouldPersistTaps="handled">
      <SearchBar value={q} onChange={setQ} placeholder="Search teams or tournaments…" />

      {/* My Matches / All Matches */}
      <View style={r.seg}>
        {([['mine', 'My Matches'], ['all', 'All Matches']] as const).map(([k, label]) => (
          <Pressable key={k} onPress={() => { setScope(k); setOutcome('all'); }} style={[r.segBtn, scope === k && r.segOn]}>
            <Text style={[r.segText, scope === k && { color: C.text }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {!data && <Status loading={loading} error={error} onRetry={reload} />}

      {data && view && (
        <>
          {scope === 'mine' && view.rec && (
            <View style={r.summary}>
              <Text style={r.summaryTitle}>{(view.myName ?? 'MY TEAM').toUpperCase()} · MATCH SUMMARY</Text>
              <View style={{ flexDirection: 'row' }}>
                {[[view.rec.played, 'Played'], [view.rec.won, 'Won'], [view.rec.lost, 'Lost'], [`${view.rec.winRate}%`, 'Win rate']].map(([v, l]) => (
                  <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                    <Text maxFontSizeMultiplier={TIGHT} style={r.sumNum}>{v}</Text>
                    <Text maxFontSizeMultiplier={TIGHT} style={r.sumLabel}>{l}</Text>
                  </View>
                ))}
              </View>
              <View style={r.formRow}>
                <Text style={r.sumLabel}>Recent form</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {view.form.length === 0 && <Text style={r.sumLabel}>No results yet</Text>}
                  {view.form.map((f, i) => (
                    <View key={i} style={[r.formDot, f === 'W' && { backgroundColor: C.lime }, f === 'T' && { backgroundColor: '#FBBF24' }]}>
                      <Text style={[r.formText, (f === 'W' || f === 'T') && { color: C.onLime }]}>{f}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          )}
          {scope === 'mine' && view.me == null && <Panel><Muted>Pick your team under Profile → My team to see your matches.</Muted></Panel>}

          {/* Outcome filter */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {outcomes.map((o) => (
              <Pressable key={o.key} onPress={() => setOutcome(o.key)} style={[r.chip, outcome === o.key && r.chipOn]}>
                <Text style={[r.chipText, outcome === o.key && { color: C.onPrimary }]}>{o.label} ({view.count(o.key)})</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={r.listHead}>
            <Text style={r.listTitle}>{outcome === 'nr' ? 'Unfinished matches' : 'Completed matches'}</Text>
            <Muted>Latest first</Muted>
          </View>

          {view.rows.length === 0 && (
            <Panel><Muted>{q ? 'No match fits your search.' : 'Nothing here yet.'}</Muted></Panel>
          )}
          {view.rows.map(({ m, outcome: o }) => (
            <ResultCard key={m.match.match_id} data={data} m={m} perspective={scope === 'mine' ? view.me : undefined} noResult={o === 'nr'} onPress={() => go({ name: 'summary', matchId: m.match.match_id })} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

export function ResultCard({ data, m, perspective, noResult, onPress }: { data: CricketData; m: MatchSummary; perspective?: any; noResult?: boolean; onPress: () => void }) {
  const tName = data.tournaments.find((t) => same(t.tournament_id, m.match.tournament_id))?.tournament_name;
  const winner = (id: any) => m.winnerId != null && same(m.winnerId, id);
  const tone = noResult ? 'nr' : m.winnerId == null ? 'tie' : resultTone(m, perspective);
  const banner = {
    win: { bg: C.successSoft, fg: C.success, icon: 'check-circle' },
    loss: { bg: C.dangerSoft, fg: C.danger, icon: 'x-circle' },
    neutral: { bg: C.primarySoft, fg: C.primary, icon: 'check-circle' },
    tie: { bg: '#FEF3C7', fg: '#B45309', icon: 'minus-circle' },
    nr: { bg: C.raised, fg: C.sub, icon: 'slash' },
  }[tone];
  const text = m.noResult ? 'No result · match abandoned' : noResult ? 'No result · match not completed' : resultText(data, m, perspective);

  return (
    <Panel onPress={onPress} style={{ gap: 12 }}>
      <View style={r.cardTop}>
        <Icon name="mci:trophy-outline" size={16} color={C.primary} />
        <Text style={r.cardTour} numberOfLines={1}>{tName ?? 'Friendly'}</Text>
        <Text style={r.format}>{formatOf(m.match)}</Text>
      </View>

      {[m.first, m.second].map((s) => (
        <View key={String(s.id)} style={r.side}>
          <Badge icon="mci:shield-outline" color={teamColor(s.id)} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[r.team, winner(s.id) && { fontFamily: F.xb }]} numberOfLines={1}>{s.name}</Text>
            <Text style={r.overs}>{s.batted ? oversText(s) : 'Did not bat'}</Text>
          </View>
          <Text maxFontSizeMultiplier={TIGHT} style={[r.score, m.winnerId != null && !winner(s.id) && { color: C.sub }]}>{s.batted ? scoreText(s) : '–'}</Text>
        </View>
      ))}

      <View style={[r.banner, { backgroundColor: banner.bg }]}>
        <Icon name={banner.icon} size={18} color={banner.fg} />
        <Text style={[r.bannerText, { color: banner.fg }]} numberOfLines={1}>{text}</Text>
      </View>

      <View style={r.footer}>
        <Text style={r.date}>{[m.match.match_date ? longDate(m.match.match_date) : null, `Match ${m.match.match_id}`].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={r.link}>View scorecard</Text>
          <Icon name="chevron-right" size={18} color={C.primary} />
        </View>
      </View>
    </Panel>
  );
}

const r = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  seg: { flexDirection: 'row', gap: 6 },
  segBtn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999 },
  segOn: { backgroundColor: C.raised },
  segText: { color: C.sub, fontSize: 16, fontFamily: F.b },
  summary: { backgroundColor: '#123D2C', borderRadius: 18, padding: 18, gap: 16, borderWidth: 1, borderColor: '#1F5A40' },
  summaryTitle: { color: '#B6CFC2', fontSize: 12, fontFamily: F.sb, letterSpacing: 0.6 },
  sumNum: { color: C.lime, fontSize: 26, fontFamily: F.xb },
  sumLabel: { color: '#B6CFC2', fontSize: 13, fontFamily: F.r },
  formRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  formDot: { width: 32, height: 32, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  formText: { color: '#fff', fontSize: 14, fontFamily: F.xb },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { color: C.text, fontSize: 14, fontFamily: F.sb },
  listHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  listTitle: { color: C.text, fontSize: 19, fontFamily: F.b },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  cardTour: { flex: 1, color: C.sub, fontSize: 13, fontFamily: F.r },
  format: { color: C.sub, fontSize: 12, fontFamily: F.sb },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  team: { color: C.text, fontSize: 16, fontFamily: F.b },
  overs: { color: C.sub, fontSize: 13, fontFamily: F.r },
  score: { color: C.text, fontSize: 24, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  bannerText: { flex: 1, fontSize: 14, fontFamily: F.b },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  date: { color: C.sub, fontSize: 13, fontFamily: F.r, flexShrink: 1 },
  link: { color: C.primary, fontSize: 14, fontFamily: F.sb },
});
