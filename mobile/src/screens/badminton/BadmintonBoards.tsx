import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { bPlayerStats, bTeamName, EVENTS, eventsOf, winPct, type BStat } from '../../badminton';
import { allSummariesB, bStandings, forEvent, loadBadminton } from '../../badmintonData';
import { formatOfTournament } from '../../tournament';
import { C, F, matches, Muted, SearchBar, SearchSelect, Select, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { Icon, Panel } from '../cricket/parts';
import type { BRoute } from './BadmintonHub';

const P_METRICS: { key: string; label: string; v: (s: BStat) => number; fmt?: (n: number) => string; keep?: (s: BStat) => boolean }[] = [
  { key: 'won', label: 'Matches won', v: (s) => s.won },
  { key: 'pct', label: 'Win %', v: (s) => winPct(s), fmt: (n) => `${n}%`, keep: (s) => s.won + s.lost >= 3 },
  { key: 'games', label: 'Games won', v: (s) => s.gamesWon },
  { key: 'points', label: 'Points won', v: (s) => s.pointsWon },
  { key: 'serve', label: 'Serve points %', v: (s) => (s.serveRallies ? Math.round((s.servePts / s.serveRallies) * 100) : 0), fmt: (n) => `${n}%`, keep: (s) => s.serveRallies >= 20 },
  { key: 'run', label: 'Longest run', v: (s) => s.longest },
  { key: 'winners', label: 'Winners', v: (s) => s.winners },
];
const PERIODS = [{ value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 3 months' }, { value: 'year', label: 'This year' }];

/** Leaderboard: players (wins, win %, games, points, serve, runs, winners) or teams & pairs, with filters. */
export function BadmintonLeaderboard({ tournamentId, go }: { tournamentId?: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const [cat, setCat] = useState<'players' | 'entries'>('players');
  const [metric, setMetric] = useState('won');
  const [f, setF] = useState({ tid: tournamentId != null ? String(tournamentId) : '', period: '', type: '', city: '' });
  const [q, setQ] = useState('');
  const [showF, setShowF] = useState(false);
  const view = useMemo(() => {
    if (!data) return null;
    const since = f.period === 'year' ? `${new Date().getFullYear()}-01-01` : f.period ? new Date(Date.now() - Number(f.period) * 864e5).toISOString().slice(0, 10) : '';
    const keep = (m: any) => (!f.tid || same(m.tournament_id, f.tid)) && (!since || String(m.match_date ?? '') >= since) && (!f.type || (m.match_type === 'doubles') === (f.type === 'doubles'));
    let rows: { id: string; name: string; sub: string; value: number; shown: string; entry?: boolean }[] = [];
    if (cat === 'players') {
      const M = P_METRICS.find((x) => x.key === metric) ?? P_METRICS[0];
      const st = bPlayerStats(data, keep);
      rows = Object.entries(st).filter(([id, s]) => {
        const p = data.players.find((y) => same(y.player_id, id));
        return (!M.keep || M.keep(s)) && (!f.city || String(p?.city ?? '').split(',')[0].trim().toLowerCase() === f.city.toLowerCase());
      }).map(([id, s]) => {
        const p = data.players.find((y) => same(y.player_id, id));
        return { id, name: p?.player_name ?? id, sub: `${s.won}-${s.lost} · ${s.matches.size} matches${p?.club ? ` · ${p.club}` : ''}`, value: M.v(s), shown: M.fmt ? M.fmt(M.v(s)) : String(M.v(s)) };
      });
    } else {
      const T: Record<string, { w: number; l: number; gw: number; gl: number }> = {};
      for (const s of allSummariesB(data)) {
        if (s.status !== 'finished' || s.winnerId == null || s.match.parent_tie != null || !keep(s.match)) continue; // rubbers count inside their tie
        for (const [me, op] of [[s.first, s.second], [s.second, s.first]]) {
          const r = (T[String(me.id)] ??= { w: 0, l: 0, gw: 0, gl: 0 });
          if (same(s.winnerId, me.id)) r.w++; else r.l++;
          r.gw += me.score; r.gl += op.score;
        }
      }
      rows = Object.entries(T).map(([id, r]) => {
        const v = metric === 'pct' ? Math.round((r.w / (r.w + r.l)) * 100) : metric === 'games' ? r.gw - r.gl : r.w;
        return { id, entry: true, name: bTeamName(data, id), sub: `${r.w}-${r.l} · games ${r.gw}-${r.gl}`, value: v, shown: metric === 'pct' ? `${v}%` : metric === 'games' && v > 0 ? `+${v}` : String(v) };
      });
    }
    rows = rows.filter((r) => r.value !== 0).sort((a, b) => b.value - a.value).slice(0, 50);
    const cities = [...new Set(data.players.map((p) => String(p.city ?? '').split(',')[0].trim()).filter(Boolean))].sort();
    return { rows, cities, label: cat === 'players' ? (P_METRICS.find((x) => x.key === metric) ?? P_METRICS[0]).label : metric === 'pct' ? 'Win %' : metric === 'games' ? 'Games diff' : 'Wins' };
  }, [data, cat, metric, f]);
  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const metrics = cat === 'players' ? P_METRICS : [{ key: 'won', label: 'Wins' }, { key: 'pct', label: 'Win %' }, { key: 'games', label: 'Games difference' }];
  const open = (r: { id: string; entry?: boolean }) => go(r.entry ? { name: 'entry', teamId: r.id } : { name: 'player', playerId: r.id });
  const active = Object.values(f).filter(Boolean).length;
  const top = view.rows.slice(0, 3);
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['players', 'Players'], ['entries', 'Teams & pairs']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => { setCat(k); setMetric('won'); }} style={[x.pill, cat === k && x.pillOn]}><Text style={[x.pillText, cat === k && { color: '#fff' }]}>{l}</Text></Pressable>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {metrics.map((m) => <Pressable key={m.key} onPress={() => setMetric(m.key)} style={[x.metric, metric === m.key && { borderColor: K.primary, backgroundColor: K.soft }]}><Text style={[x.metricText, metric === m.key && { color: K.primary }]}>{m.label}</Text></Pressable>)}
      </ScrollView>
      <Pressable onPress={() => setShowF(!showF)} style={x.filterBtn}>
        <Icon name="sliders" size={16} color={K.primary} />
        <Text style={{ color: C.text, fontFamily: F.sb, flex: 1 }}>Filters{active ? ` (${active})` : ''}</Text>
        {active > 0 && <Text onPress={() => setF({ tid: '', period: '', type: '', city: '' })} style={{ color: K.primary, fontFamily: F.sb }}>Clear</Text>}
        <Icon name={showF ? 'chevron-up' : 'chevron-down'} size={18} color={C.sub} />
      </Pressable>
      {showF && (
        <Panel style={{ gap: 10 }}>
          <SearchSelect label="Tournament" placeholder="Search tournament" value={f.tid} onChange={(v) => setF({ ...f, tid: v })} options={data.tournaments.map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournaments." />
          <Select label="Singles / doubles" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: 'singles', label: 'Singles' }, { value: 'doubles', label: 'Doubles' }]} />
          <Select label="Time period" value={f.period} onChange={(v) => setF({ ...f, period: v })} options={PERIODS} />
          {cat === 'players' && <Select label="City" value={f.city} onChange={(v) => setF({ ...f, city: v })} options={view.cities.map((c) => ({ value: c, label: c }))} empty="Add a city to players." />}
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
                  <View style={[x.podAv, first && { width: 64, height: 64, borderRadius: 32, borderColor: '#FCD34D' }]}><Icon name={r.entry ? 'users' : 'user'} size={first ? 28 : 22} color="#fff" /></View>
                  <Text style={x.podName} numberOfLines={1}>{r.name}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.podVal}>{r.shown}</Text>
                  <View style={[x.podBlock, { height: first ? 64 : i === 1 ? 46 : 32 }, first && { backgroundColor: '#FCD34D' }]}><Text style={[x.podRank, first && { color: K.dark }]}>{i + 1}</Text></View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <SearchBar value={q} onChange={setQ} placeholder="Find a name in the list" />
      <Panel style={{ paddingVertical: 4 }}>
        <View style={[x.row, { paddingVertical: 12 }]}><Text style={[x.th, { width: 36 }]}>Rank</Text><Text style={[x.th, { flex: 1 }]}>Name</Text><Text style={x.th}>{view.label}</Text></View>
        {view.rows.length === 0 && <View style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line }}><Muted>Nothing to rank for these filters yet.</Muted></View>}
        {view.rows.map((r, i) => ({ r, i })).filter(({ r }) => matches(q, r.name, r.sub)).map(({ r, i }) => (
          <Pressable key={r.id} onPress={() => open(r)} style={[x.row, { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Text style={x.rank}>{i + 1}</Text>
            <View style={x.av}><Icon name={r.entry ? 'users' : 'user'} size={18} color={K.primary} /></View>
            <View style={{ flex: 1 }}><Text style={x.name} numberOfLines={1}>{r.name}</Text><Muted>{r.sub}</Muted></View>
            <Text maxFontSizeMultiplier={TIGHT} style={x.val}>{r.shown}</Text>
          </Pressable>
        ))}
      </Panel>
    </ScrollView>
  );
}

/** Points tables for any badminton tournament with a league stage (one table, or one per group). */
export function BadmintonPointsTable({ tournamentId, go }: { tournamentId?: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const [picked, setPicked] = useState(tournamentId != null ? String(tournamentId) : '');
  const [q, setQ] = useState('');
  const [evPick, setEvPick] = useState('');
  const view = useMemo(() => {
    if (!data) return null;
    const order = { Ongoing: 0, Upcoming: 1, Completed: 2 } as Record<string, number>;
    const list = data.tournaments.filter((t) => t.visibility !== 'private' && formatOfTournament(t) !== 'knockout').sort((a, b) => (order[tournamentStatus(a)] ?? 3) - (order[tournamentStatus(b)] ?? 3) || String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')));
    const t = list.find((y) => String(y.tournament_id) === picked) ?? list[0];
    const evs = t && t.team_event !== 'Yes' ? eventsOf(t) : ['OPEN'], ev = evs.includes(evPick) ? evPick : evs[0];
    const dE = t ? forEvent(data, t, ev) : data;
    return { list, t, evs, ev, team: t?.team_event === 'Yes', tables: t ? bStandings(dE, t, allSummariesB(dE)) : [] };
  }, [data, picked, evPick]);
  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const { list, t, tables, evs, ev } = view;
  if (!t) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>No league tournaments yet (knockout draws have no table).</Muted></Panel></ScrollView>;
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <SearchBar value={q} onChange={setQ} placeholder="Search tournament by name, city or organiser" />
      {q.trim() !== '' && (
        <Panel style={{ paddingVertical: 4 }}>
          {list.filter((y) => matches(q, y.tournament_name, y.location, y.organizer)).slice(0, 10).map((y, i) => (
            <Pressable key={y.tournament_id} onPress={() => { setPicked(String(y.tournament_id)); setQ(''); }} style={[{ paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Text style={x.name}>{y.tournament_name}</Text><Muted>{[tournamentStatus(y), y.location].filter(Boolean).join(' · ')}</Muted>
            </Pressable>
          ))}
          {!list.some((y) => matches(q, y.tournament_name, y.location, y.organizer)) && <View style={{ paddingVertical: 11 }}><Muted>No tournament matches “{q.trim()}”.</Muted></View>}
        </Panel>
      )}
      {list.length > 1 && !q.trim() && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {list.map((y) => { const on = same(y.tournament_id, t.tournament_id); return <Pressable key={y.tournament_id} onPress={() => setPicked(String(y.tournament_id))} style={[x.pill, on && x.pillOn, { maxWidth: 220 }]}><Text style={[x.pillText, on && { color: '#fff' }]} numberOfLines={1}>{y.tournament_name}</Text></Pressable>; })}
        </ScrollView>
      )}
      {evs.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {evs.map((k) => <Pressable key={k} onPress={() => setEvPick(k)} style={[x.metric, ev === k && { borderColor: K.primary, backgroundColor: K.soft }]}><Text style={[x.metricText, ev === k && { color: K.primary }]}>{EVENTS.find(([e]) => e === k)?.[1] ?? k}</Text></Pressable>)}
        </ScrollView>
      )}
      <Pressable onPress={() => go({ name: 'tournament', tournamentId: t.tournament_id })} style={x.head}>
        <Text style={x.headName}>{t.tournament_name}</Text>
        <Text style={x.headMeta}>{[String(t.start_date ?? '').slice(0, 4) && `Season ${String(t.start_date).slice(0, 4)}`, tournamentStatus(t), tables.length > 1 ? `${tables.length} groups` : ''].filter(Boolean).join(' · ')}</Text>
      </Pressable>
      {tables.length === 0 && <Panel><Muted>No entries approved yet.</Muted></Panel>}
      {tables.map((g: any) => (
        <Panel key={g.name} style={{ gap: 0 }}>
          {tables.length > 1 && <Text style={[x.name, { marginBottom: 4 }]}>{g.label}</Text>}
          <View style={x.tr}><Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Entry</Text>{['P', 'W', 'L', 'GD', 'PD', 'Pts'].map((hd) => <Text key={hd} style={[x.th, { width: hd === 'PD' ? 44 : hd === 'Pts' ? 36 : 28, textAlign: 'right' }]}>{hd}</Text>)}</View>
          {g.rows.map((r: any, i: number) => (
            <Pressable key={String(r.id)} onPress={() => go({ name: 'entry', teamId: r.id })} style={[x.tr, { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Text style={[x.td, { flex: 1 }, i < g.qualify && r.played > 0 && { color: K.primary, fontFamily: F.b }]} numberOfLines={1}>{i + 1}. {r.name}</Text>
              {[r.played, r.won, r.lost].map((v, j) => <Text key={j} style={[x.td, { width: 28, textAlign: 'right' }]}>{v}</Text>)}
              <Text style={[x.td, { width: 28, textAlign: 'right' }]}>{r.gd > 0 ? '+' : ''}{r.gd}</Text>
              <Text style={[x.td, { width: 44, textAlign: 'right' }]}>{r.pd > 0 ? '+' : ''}{r.pd}</Text>
              <Text style={[x.td, { width: 36, textAlign: 'right', fontFamily: F.xb, color: K.primary }]}>{r.points}</Text>
            </Pressable>
          ))}
        </Panel>
      ))}
      {tables.length > 0 && <Muted>{view.team ? 'Team event: W/L are ties · GD: rubbers difference · PD: games difference.' : 'P: Played · W: Won · L: Lost · GD: Games difference · PD: Points difference.'} Win = 2 points. Two tied: head-to-head; three or more tied: games difference, then points difference.</Muted>}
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
  head: { backgroundColor: K.dark, borderRadius: 14, padding: 16, gap: 4 },
  headName: { color: '#fff', fontFamily: F.b, fontSize: 19 },
  headMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  td: { color: C.text, fontFamily: F.r, fontSize: 15 },
});
