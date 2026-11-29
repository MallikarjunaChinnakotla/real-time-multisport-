import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { formatOf, LeaderRow, leaderboard, nrrText, pointsTable, SR_MIN_BALLS, summarize } from '../../cricketData';
import { overs } from '../../scoring';
import { C, F, Muted, SearchSelect, Select, Status, TIGHT, useLoader } from '../../ui';
import { tournamentOption } from '../TournamentCard';
import { loadCricket } from './CricketHome';
import { Badge, Icon, Panel, teamColor } from './parts';
import type { Route } from './CricketHub';
import { Avatar } from './TeamDetails';

type Tab = 'batting' | 'bowling' | 'fielding' | 'runouts' | 'sr' | 'allround' | 'teams';

/** All-rounder points: every run counts 1, a wicket 20, a catch or run out 10. */
const allRound = (r: LeaderRow) => r.runs + 20 * r.wickets + 10 * (r.catches + r.runOuts);

type PlayerTab = {
  label: string; unit: string;
  value: (r: LeaderRow) => number; show: (r: LeaderRow) => string;
  keep: (r: LeaderRow) => boolean; tie: (a: LeaderRow, b: LeaderRow) => number;
  sub: (r: LeaderRow) => string;
};

const join = (...p: (string | null | false | undefined)[]) => p.filter(Boolean).join(' · ');

const PLAYER_TABS: Record<Exclude<Tab, 'teams'>, PlayerTab> = {
  batting: {
    label: 'Batting', unit: 'Runs', value: (r) => r.runs, show: (r) => String(r.runs), keep: (r) => r.runs > 0, tie: (a, b) => b.sr - a.sr,
    sub: (r) => join(r.team, r.balls ? `SR ${r.sr.toFixed(1)}` : null, `${r.fours}×4 ${r.sixes}×6`),
  },
  bowling: {
    label: 'Bowling', unit: 'Wkts', value: (r) => r.wickets, show: (r) => String(r.wickets), keep: (r) => r.wickets > 0, tie: (a, b) => a.econ - b.econ,
    sub: (r) => join(r.team, `${overs(r.bowlBalls)} ov`, r.bowlBalls ? `Econ ${r.econ.toFixed(2)}` : null),
  },
  fielding: {
    label: 'Fielding', unit: 'Catches', value: (r) => r.catches, show: (r) => String(r.catches), keep: (r) => r.catches > 0, tie: (a, b) => b.runOuts - a.runOuts,
    sub: (r) => join(r.team, r.runOuts ? `${r.runOuts} run out${r.runOuts === 1 ? '' : 's'}` : null),
  },
  runouts: {
    label: 'Run outs', unit: 'Run outs', value: (r) => r.runOuts, show: (r) => String(r.runOuts), keep: (r) => r.runOuts > 0, tie: (a, b) => b.catches - a.catches,
    sub: (r) => join(r.team, r.catches ? `${r.catches} catch${r.catches === 1 ? '' : 'es'}` : null),
  },
  sr: {
    label: 'Strike rate', unit: 'SR', value: (r) => r.sr, show: (r) => r.sr.toFixed(1), keep: (r) => r.balls >= SR_MIN_BALLS, tie: (a, b) => b.runs - a.runs,
    sub: (r) => join(r.team, `${r.runs} runs (${r.balls} balls)`),
  },
  allround: {
    label: 'All-rounder', unit: 'Pts', value: allRound, show: (r) => String(allRound(r)), keep: (r) => allRound(r) > 0, tie: (a, b) => b.runs - a.runs,
    sub: (r) => join(`${r.runs} runs`, `${r.wickets} wkts`, r.catches + r.runOuts ? `${r.catches + r.runOuts} fielding` : null),
  },
};

const TABS: { key: Tab; label: string }[] = [
  ...(Object.keys(PLAYER_TABS) as Exclude<Tab, 'teams'>[]).map((k) => ({ key: k as Tab, label: PLAYER_TABS[k].label })),
  { key: 'teams', label: 'Teams' },
];

const MEDAL = ['#FACC15', '#CBD5E1', '#F59E0B']; // gold, silver, bronze (podium rings on dark green)
const MEDAL_TEXT = ['#B7791F', '#64748B', '#C2410C']; // darker versions for rank numbers on white

type Ranked = { key: string; name: string; sub: string; mat: number; value: string; teamId?: any; isTeam: boolean; uri?: string; isPlayer?: boolean };

export default function Leaderboard({ tournamentId, go }: { tournamentId?: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [tour, setTour] = useState(tournamentId != null ? String(tournamentId) : 'all');
  const [format, setFormat] = useState('');
  const [tab, setTab] = useState<Tab>('batting');

  const view = useMemo(() => {
    if (!data) return null;
    const inTour = (m: any) => tour === 'all' || tour === '' || same(m.tournament_id, tour);
    const formats = [...new Set(data.matches.filter(inTour).map(formatOf))].sort();
    const keep = (m: any) => inTour(m) && (!format || formatOf(m) === format);

    let ranked: Ranked[];
    let unit: string;
    if (tab === 'teams') {
      unit = 'Points';
      const sums = data.matches.filter(keep).map((m) => summarize(data, m));
      const tid = tour === 'all' || tour === '' ? undefined : tour;
      ranked = pointsTable(data, sums, tid).map((r) => ({
        key: String(r.id), name: r.name, isTeam: true, teamId: r.id, mat: r.played, value: String(r.points),
        sub: join(`Won ${r.won}`, `Lost ${r.lost}`, r.tied ? `Tied ${r.tied}` : null, r.nr ? `NR ${r.nr}` : null, r.played - r.nr > 0 ? `NRR ${nrrText(r.nrr)}` : null),
      }));
    } else {
      const t = PLAYER_TABS[tab];
      unit = t.unit;
      ranked = leaderboard(data, keep).filter(t.keep).sort((a, b) => t.value(b) - t.value(a) || t.tie(a, b)).slice(0, 50)
        .map((r) => {
          const pl = data.players.find((p) => same(p.player_id, r.id));
          return { key: r.id, name: r.name, isTeam: false, isPlayer: !!pl, uri: pl?.profile_image, mat: r.matches, value: t.show(r), sub: t.sub(r) };
        });
    }
    return { ranked, unit, formats };
  }, [data, tour, format, tab]);

  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      {/* ---------- Filters ---------- */}
      <Panel style={{ gap: 14 }}>
        <SearchSelect
          label="Tournament"
          placeholder="Search tournament"
          value={tour}
          onChange={(v) => { setTour(v || ''); setFormat(''); }}
          options={[{ value: 'all', label: 'All tournaments', sub: 'Every match' }, ...(data?.tournaments ?? []).map(tournamentOption)]}
          limit={6}
        />
        {view && view.formats.length > 0 && (
          <Select
            label="Format"
            value={format || 'all'}
            onChange={(v) => setFormat(v === 'all' ? '' : v)}
            options={[{ value: 'all', label: 'All formats' }, ...view.formats.map((f) => ({ value: f, label: f }))]}
          />
        )}
      </Panel>

      {/* ---------- Category tabs ---------- */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => setTab(t.key)} style={[x.chip, tab === t.key && x.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }}>
            <Text style={[x.chipText, tab === t.key && { color: C.onPrimary }]}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {!data && <Status loading={loading} error={error} onRetry={reload} />}

      {view && (tour === '' ? (
        <Panel><Muted>Pick a tournament above, or “All tournaments”.</Muted></Panel>
      ) : view.ranked.length === 0 ? (
        <Panel>
          <Muted>
            {tab === 'fielding' || tab === 'runouts'
              ? `No ${tab === 'fielding' ? 'catches' : 'run outs'} recorded yet. When scoring a wicket, pick who took the catch or did the run out.`
              : tab === 'sr' ? `No one has faced ${SR_MIN_BALLS}+ balls yet.` : 'Nothing to rank yet for this selection.'}
          </Muted>
        </Panel>
      ) : (
        <>
          <Podium items={view.ranked.slice(0, 3)} unit={view.unit} />

          <View style={x.rankHead}>
            <Text style={x.rankTitle}>{tab === 'teams' ? 'Team rankings' : 'Player rankings'}</Text>
            <Text style={x.rankUnit}>{view.unit}{tab === 'sr' ? ` · min ${SR_MIN_BALLS} balls` : ''}</Text>
          </View>
          <Panel style={{ paddingVertical: 6 }}>
            <View style={x.thead}>
              <Text style={[x.th, { width: 34 }]}>Rank</Text>
              <Text style={[x.th, { flex: 1 }]}>Name</Text>
              <Text style={[x.th, x.num]}>Mat</Text>
              <Text style={[x.th, x.val]}>{view.unit}</Text>
            </View>
            {view.ranked.map((r, i) => (
              <Pressable
                key={r.key}
                style={x.tr}
                disabled={!r.isTeam && !r.isPlayer}
                onPress={() => go(r.isTeam ? { name: 'team', teamId: r.teamId } : { name: 'player', playerId: r.key })}
              >
                <Text maxFontSizeMultiplier={TIGHT} style={[x.rank, i < 3 && { color: MEDAL_TEXT[i] }]}>{String(i + 1).padStart(2, '0')}</Text>
                {r.isTeam ? <Badge icon="mci:shield-outline" color={teamColor(r.teamId)} size={38} /> : <Avatar name={r.name} size={38} uri={r.uri} />}
                <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                  <Text style={x.name} numberOfLines={1}>{r.name}</Text>
                  <Text style={x.sub} numberOfLines={1}>{r.sub}</Text>
                </View>
                <Text maxFontSizeMultiplier={TIGHT} style={[x.matVal, x.num]}>{r.mat}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={[x.value, x.val, i === 0 && { color: C.primary }]}>{r.value}</Text>
              </Pressable>
            ))}
          </Panel>
        </>
      ))}
    </ScrollView>
  );
}

/** Top 3 on a podium: 2nd left, 1st centre (crowned, tallest), 3rd right. */
function Podium({ items, unit }: { items: Ranked[]; unit: string }) {
  const slots: { item?: Ranked; rank: 1 | 2 | 3 }[] = [{ item: items[1], rank: 2 }, { item: items[0], rank: 1 }, { item: items[2], rank: 3 }];
  const BLOCK = { 1: 74, 2: 56, 3: 44 };
  const RING = { 1: 76, 2: 60, 3: 56 };
  return (
    <View style={x.podium}>
      <Text style={x.podiumTitle}>TOP PERFORMERS</Text>
      <View style={x.podiumRow}>
        {slots.map(({ item, rank }) => (
          <View key={rank} style={x.slot}>
            {item ? (
              <>
                {rank === 1 && <Icon name="mci:crown-outline" size={26} color={MEDAL[0]} />}
                <View style={[x.ring, { width: RING[rank], height: RING[rank], borderRadius: RING[rank] / 2, borderColor: MEDAL[rank - 1] }]}>
                  {item.isTeam ? (
                    <Icon name="mci:shield-outline" size={RING[rank] * 0.45} color={teamColor(item.teamId)} />
                  ) : (
                    <Text style={{ color: '#fff', fontFamily: F.b, fontSize: RING[rank] * 0.32 }}>
                      {item.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')}
                    </Text>
                  )}
                </View>
                <Text style={x.podName} numberOfLines={2}>{item.name}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={x.podValue}>{item.value}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={x.podUnit}>{unit}</Text>
              </>
            ) : null}
            <View style={[x.block, { height: BLOCK[rank] }, rank === 1 && { backgroundColor: C.lime }]}>
              <Text style={[x.blockNum, rank === 1 && { color: C.onLime }]}>{rank}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { color: C.text, fontSize: 14, fontFamily: F.sb },
  podium: { backgroundColor: '#123D2C', borderRadius: 18, borderWidth: 1, borderColor: '#1F5A40', paddingTop: 16, paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  podiumTitle: { color: C.lime, fontSize: 13, fontFamily: F.b, letterSpacing: 1, textAlign: 'center' },
  podiumRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  slot: { flex: 1, alignItems: 'center', gap: 4 },
  ring: { borderWidth: 2.5, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  podName: { color: '#fff', fontSize: 13, fontFamily: F.b, textAlign: 'center', marginTop: 4 },
  podValue: { color: C.lime, fontSize: 22, fontFamily: F.xb },
  podUnit: { color: '#B6CFC2', fontSize: 11, fontFamily: F.m, marginBottom: 6 },
  block: { alignSelf: 'stretch', borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  blockNum: { color: '#fff', fontSize: 20, fontFamily: F.xb },
  rankHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rankTitle: { color: C.text, fontSize: 19, fontFamily: F.b },
  rankUnit: { color: C.primary, fontSize: 13, fontFamily: F.sb },
  thead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  th: { color: C.sub, fontSize: 12, fontFamily: F.sb },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  rank: { width: 24, color: C.sub, fontSize: 15, fontFamily: F.xb },
  name: { color: C.text, fontSize: 15, fontFamily: F.b },
  sub: { color: C.sub, fontSize: 12, fontFamily: F.r },
  num: { width: 36, textAlign: 'center' },
  val: { width: 56, textAlign: 'right' },
  matVal: { color: C.sub, fontSize: 14, fontFamily: F.m },
  value: { color: C.text, fontSize: 18, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
});
