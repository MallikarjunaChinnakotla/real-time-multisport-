import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { kTeamName, playerStats, totalPts, type KStat } from '../../kabaddi';
import { allSummaries, loadKabaddi } from '../../kabaddiData';
import { C, F, matches, Muted, RED as K, SearchBar, SearchSelect, Select, Status, TIGHT, useLoader } from '../../ui';
import { Icon, Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';

type Cat = 'raiders' | 'defenders' | 'allrounders' | 'teams';
type P = KStat & { super10: number; high5: number };
const METRICS: Record<Exclude<Cat, 'teams'>, { key: string; label: string; v: (s: P) => number }[]> = {
  raiders: [
    { key: 'raid', label: 'Raid points', v: (s) => s.raidPts },
    { key: 'succ', label: 'Successful raids', v: (s) => s.successful },
    { key: 'super', label: 'Super raids', v: (s) => s.superRaids },
    { key: 's10', label: 'Super 10s', v: (s) => s.super10 },
    { key: 'bonus', label: 'Bonus points', v: (s) => s.bonusPts },
  ],
  defenders: [
    { key: 'tackle', label: 'Tackle points', v: (s) => s.tacklePts },
    { key: 'succ', label: 'Successful tackles', v: (s) => s.tackles },
    { key: 'super', label: 'Super tackles', v: (s) => s.superTackles },
    { key: 'h5', label: 'High 5s', v: (s) => s.high5 },
  ],
  allrounders: [
    { key: 'total', label: 'Total points', v: (s) => totalPts(s) },
    // balance rewards doing both: the smaller of the two sides counts double
    { key: 'index', label: 'All-round index', v: (s) => totalPts(s) + Math.min(s.raidPts, s.tacklePts) },
  ],
};
const TEAM_METRICS = [
  { key: 'won', label: 'Wins' }, { key: 'points', label: 'Points' }, { key: 'diff', label: 'Score difference' }, { key: 'winPct', label: 'Win %' },
] as const;
const PERIODS = [{ value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 3 months' }, { value: 'year', label: 'This year' }];
const ageCat = (dob: any) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob ?? ''));
  if (!m) return '';
  const age = (Date.now() - new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()) / (365.25 * 864e5);
  return age < 16 ? 'Sub-junior' : age < 20 ? 'Junior' : 'Senior'; // AKFI age groups
};
const cityOf = (v: any) => String(v ?? '').split(',')[0].trim();
const stateOf = (v: any) => String(v ?? '').split(',').slice(1).join(',').trim();

/** Kabaddi leaderboard: raiders, defenders, all-rounders and teams, with tournament / place / age / period filters. */
export default function KabaddiLeaderboard({ tournamentId, go }: { tournamentId?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [cat, setCat] = useState<Cat>('raiders');
  const [metric, setMetric] = useState<Record<Cat, string>>({ raiders: 'raid', defenders: 'tackle', allrounders: 'total', teams: 'points' });
  const [f, setF] = useState({ tid: tournamentId != null ? String(tournamentId) : '', city: '', state: '', country: '', age: '', period: '' });
  const [showF, setShowF] = useState(false);
  const [q, setQ] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const view = useMemo(() => {
    if (!data) return null;
    const since = f.period === 'year' ? `${new Date().getFullYear()}-01-01` : f.period ? new Date(Date.now() - Number(f.period) * 864e5).toISOString().slice(0, 10) : '';
    const keep = (m: any) => (!f.tid || same(m.tournament_id, f.tid)) && (!since || String(m.match_date ?? '') >= since);
    const place = (o: any) => (!f.city || cityOf(o?.city).toLowerCase() === f.city.toLowerCase()) && (!f.state || stateOf(o?.city ?? '').toLowerCase() === f.state.toLowerCase() || String(o?.state ?? '').toLowerCase() === f.state.toLowerCase()) && (!f.country || String(o?.country ?? '').toLowerCase() === f.country.toLowerCase());
    // per-player totals plus Super 10s / High 5s (needs one pass per match)
    const tot = playerStats(data, keep) as Record<string, P>;
    Object.values(tot).forEach((s) => { s.super10 = 0; s.high5 = 0; });
    for (const m of data.matches.filter(keep)) {
      const per = playerStats({ ...data, matches: [m] });
      for (const [id, s] of Object.entries(per)) { if (!tot[id]) continue; if (s.raidPts >= 10) tot[id].super10++; if (s.tacklePts >= 5) tot[id].high5++; }
    }
    const pl = (id: string) => data.players.find((p) => same(p.player_id, id));
    const okPlayer = (id: string) => { const p = pl(id); return !!p && place(p) && (!f.age || ageCat(p.dob) === f.age); };
    let rows: { id: string; name: string; sub: string; value: number; shown: string; team?: boolean }[] = [];
    if (cat === 'teams') {
      const sums = allSummaries(data).filter((s) => s.status === 'finished' && !s.noResult && keep(s.match));
      const T: Record<string, { p: number; w: number; l: number; t: number; pts: number; diff: number }> = {};
      for (const s of sums) for (const [me, op] of [[s.first, s.second], [s.second, s.first]]) {
        const r = (T[String(me.id)] ??= { p: 0, w: 0, l: 0, t: 0, pts: 0, diff: 0 });
        // the match's tournament decides the points (PKL 5/3/1/0 or 2/1/0); friendlies use PKL
        const simple = (data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.points_system ?? s.match.points_system) === 'simple';
        r.p++; r.diff += me.score - op.score;
        if (s.winnerId == null) { r.t++; r.pts += simple ? 1 : 3; } else if (same(s.winnerId, me.id)) { r.w++; r.pts += simple ? 2 : 5; } else { r.l++; r.pts += !simple && op.score - me.score <= 7 ? 1 : 0; }
      }
      rows = Object.entries(T).filter(([id]) => place(data.teams.find((t) => same(t.team_id, id)))).map(([id, r]) => {
        const v = metric.teams === 'won' ? r.w : metric.teams === 'diff' ? r.diff : metric.teams === 'winPct' ? Math.round((r.w / r.p) * 100) : r.pts;
        return { id, team: true, name: kTeamName(data, id), sub: `P${r.p} W${r.w} L${r.l}${r.t ? ` T${r.t}` : ''} · SD ${r.diff > 0 ? '+' : ''}${r.diff}`, value: v, shown: metric.teams === 'winPct' ? `${v}%` : metric.teams === 'diff' && v > 0 ? `+${v}` : String(v) };
      });
    } else {
      const M = METRICS[cat].find((x) => x.key === metric[cat]) ?? METRICS[cat][0];
      rows = Object.entries(tot)
        .filter(([id, s]) => okPlayer(id) && (cat !== 'allrounders' || (s.raidPts > 0 && s.tacklePts > 0) || pl(id)?.position === 'All-rounder'))
        .map(([id, s]) => ({ id, name: pl(id)?.player_name ?? id, sub: cat === 'allrounders' ? `${kTeamName(data, pl(id)?.team_id)} · ${s.raidPts} raid + ${s.tacklePts} tackle` : kTeamName(data, pl(id)?.team_id), value: M.v(s), shown: String(M.v(s)) }));
    }
    rows = rows.filter((r) => r.value !== 0 || cat === 'teams').sort((a, b) => b.value - a.value).slice(0, 50);
    const opts = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort().map((v) => ({ value: v, label: v }));
    return {
      rows,
      label: cat === 'teams' ? TEAM_METRICS.find((m) => m.key === metric.teams)!.label : (METRICS[cat].find((x) => x.key === metric[cat]) ?? METRICS[cat][0]).label,
      cities: opts([...data.players.map((p) => cityOf(p.city)), ...data.teams.map((t) => cityOf(t.city))]),
      states: opts([...data.players.map((p) => stateOf(p.city)), ...data.teams.map((t) => String(t.state ?? ''))]),
      countries: opts([...data.players.map((p) => String(p.country ?? '')), ...data.teams.map((t) => String(t.country ?? ''))]),
    };
  }, [data, cat, metric, f]);

  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const active = Object.values(f).filter(Boolean).length;
  const open = (r: { id: string; team?: boolean }) => go(r.team ? { name: 'team', teamId: r.id } : { name: 'player', playerId: r.id });
  const metrics = cat === 'teams' ? TEAM_METRICS.map((m) => ({ key: m.key, label: m.label })) : METRICS[cat];
  const top = view.rows.slice(0, 3);

  return (
    <ScrollView contentContainerStyle={x.page}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {([['raiders', 'Raiders'], ['defenders', 'Defenders'], ['allrounders', 'All-rounders'], ['teams', 'Teams']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setCat(k)} style={[x.pill, cat === k && x.pillOn]}><Text style={[x.pillText, cat === k && { color: '#fff' }]}>{l}</Text></Pressable>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {metrics.map((m) => (
          <Pressable key={m.key} onPress={() => setMetric({ ...metric, [cat]: m.key })} style={[x.metric, metric[cat] === m.key && { borderColor: K.primary, backgroundColor: K.soft }]}>
            <Text style={[x.metricText, metric[cat] === m.key && { color: K.primary }]}>{m.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={() => setShowF(!showF)} style={x.filterBtn}>
        <Icon name="sliders" size={16} color={K.primary} />
        <Text style={{ color: C.text, fontFamily: F.sb, flex: 1 }}>Filters{active ? ` (${active})` : ''}</Text>
        {active > 0 && <Text onPress={() => setF({ tid: '', city: '', state: '', country: '', age: '', period: '' })} style={{ color: K.primary, fontFamily: F.sb }}>Clear</Text>}
        <Icon name={showF ? 'chevron-up' : 'chevron-down'} size={18} color={C.sub} />
      </Pressable>
      {showF && (
        <Panel style={{ gap: 10 }}>
          <SearchSelect label="Tournament" placeholder="Search tournament" value={f.tid} onChange={set('tid')} options={data.tournaments.map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournaments." />
          <Select label="Time period" value={f.period} onChange={set('period')} options={PERIODS} />
          <Select label="City" value={f.city} onChange={set('city')} options={view.cities} empty="Add a city to players or teams." />
          <Select label="State" value={f.state} onChange={set('state')} options={view.states} empty="Enter city as “City, State” to filter by state." />
          {view.countries.length > 0 && <Select label="Country" value={f.country} onChange={set('country')} options={view.countries} />}
          {cat !== 'teams' && <Select label="Age category" value={f.age} onChange={set('age')} options={['Senior', 'Junior', 'Sub-junior'].map((v) => ({ value: v, label: v }))} />}
          {cat !== 'teams' && f.age ? <Muted>From date of birth: sub-junior under 16, junior under 20.</Muted> : null}
        </Panel>
      )}

      {top.length >= 3 && (
        <View style={x.podium}>
          <Text style={x.podTitle}>TOP PERFORMERS</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            {[1, 0, 2].map((i) => {
              const r = top[i], first = i === 0;
              return (
                <Pressable key={r.id} onPress={() => open(r)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  {first && <Icon name="mci:crown-outline" size={24} color="#FCD34D" />}
                  <View style={[x.podAv, first && { width: 64, height: 64, borderRadius: 32, borderColor: '#FCD34D' }]}><Icon name={r.team ? 'mci:shield-outline' : 'user'} size={first ? 28 : 22} color="#fff" /></View>
                  <Text style={x.podName} numberOfLines={1}>{r.name}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.podVal}>{r.shown}</Text>
                  <View style={[x.podBlock, { height: first ? 64 : i === 1 ? 46 : 32 }, first && { backgroundColor: '#FCD34D' }]}>
                    <Text style={[x.podRank, first && { color: K.dark }]}>{i + 1}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <SearchBar value={q} onChange={setQ} placeholder={cat === 'teams' ? 'Find a team in the list' : 'Find a player or team in the list'} />
      <Panel style={{ paddingVertical: 4 }}>
        <View style={[x.row, { paddingVertical: 12 }]}>
          <Text style={[x.th, { width: 36 }]}>Rank</Text><Text style={[x.th, { flex: 1 }]}>Name</Text><Text style={x.th}>{view.label}</Text>
        </View>
        {view.rows.length === 0 && <View style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line }}><Muted>Nothing to rank for these filters yet.</Muted></View>}
        {q.trim() !== '' && !view.rows.some((r) => matches(q, r.name, r.sub)) && <View style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line }}><Muted>No one called “{q.trim()}” in this ranking.</Muted></View>}
        {view.rows.map((r, i) => ({ r, i })).filter(({ r }) => matches(q, r.name, r.sub)).map(({ r, i }) => (
          <Pressable key={r.id} onPress={() => open(r)} style={[x.row, { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Text style={[x.rank]}>{i + 1}</Text>
            <View style={x.av}><Icon name={r.team ? 'mci:shield-outline' : 'user'} size={18} color={K.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={x.name} numberOfLines={1}>{r.name}</Text>
              <Muted>{r.sub}</Muted>
            </View>
            <Text maxFontSizeMultiplier={TIGHT} style={x.val}>{r.shown}</Text>
          </Pressable>
        ))}
      </Panel>
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  pillOn: { backgroundColor: K.primary, borderColor: K.primary },
  pillText: { color: '#475569', fontFamily: F.sb, fontSize: 14 },
  metric: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  metricText: { color: C.sub, fontFamily: F.m, fontSize: 13 },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 },
  podium: { backgroundColor: K.dark, borderRadius: 18, padding: 16, paddingBottom: 14, gap: 10 },
  podTitle: { color: K.darkSub, fontFamily: F.m, fontSize: 12.5, textAlign: 'center', letterSpacing: 0.5 },
  podAv: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
  podName: { color: '#fff', fontFamily: F.m, fontSize: 13 },
  podVal: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  podBlock: { alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.13)', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  podRank: { color: '#fff', fontFamily: F.b, fontSize: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  th: { color: C.sub, fontFamily: F.r, fontSize: 14 },
  rank: { width: 26, color: '#64748B', fontFamily: F.r, fontSize: 15 },
  av: { width: 40, height: 40, borderRadius: 20, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontFamily: F.sb, fontSize: 15 },
  val: { color: K.primary, fontFamily: F.b, fontSize: 18 },
});
