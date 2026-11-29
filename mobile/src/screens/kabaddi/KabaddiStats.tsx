import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { kTeamName, milestones, pct, playerStats, totalPts } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { getMe } from '../../storage';
import { Btn, C, F, Muted, RED as K, SearchSelect, Status, TIGHT, useLoader } from '../../ui';
import { Donut, LineChart } from '../cricket/charts';
import { BarChart, Panel } from '../cricket/parts';
import { samePhone } from '../cricket/PlayerForm';
import type { KRoute } from './KabaddiHub';
import { RAID_BLUE, TACKLE_GREEN } from './KCharts';

/** Statistics dashboard: one player's raiding and defensive numbers (mine by default), charts, and a link to the leaderboard. */
export default function KabaddiStats({ tournamentId, go }: { tournamentId?: any; tablesFirst?: boolean; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [phone, setPhone] = useState('');
  const [pid, setPid] = useState('');
  useEffect(() => { getMe().then((m) => setPhone(m.phone)); }, []);
  const mine = useMemo(() => (data && phone ? data.players.filter((p) => samePhone(p.phone_number, phone)) : []), [data, phone]);
  const id = pid || (mine[0] ? String(mine[0].player_id) : '');

  const view = useMemo(() => {
    if (!data || !id) return null;
    const keep = (m: any) => tournamentId == null || same(m.tournament_id, tournamentId);
    const s = playerStats(data, keep)[id];
    if (!s) return { s: null as any, ms: { super10: 0, high5: 0 }, games: [] as any[] };
    const ms = milestones({ ...data, matches: data.matches.filter(keep) }, id);
    const games = data.matches.filter((m) => keep(m) && s.matches.has(String(m.match_id)))
      .sort((a, b) => String(a.match_date ?? '').localeCompare(String(b.match_date ?? '')) || Number(a.match_id) - Number(b.match_id))
      .map((m) => ({ m, s: playerStats({ ...data, matches: [m] })[id] })).filter((g) => g.s);
    return { s, ms, games };
  }, [data, id, tournamentId]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const p = data.players.find((y) => same(y.player_id, id));
  const s = view?.s;
  const m = s ? s.matches.size : 0;
  const attempts = s ? s.tackles + s.tackleFails : 0;
  const last7 = (view?.games ?? []).slice(-7);
  const tkTrend = (view?.games ?? []).filter((g) => g.s.tackles + g.s.tackleFails > 0).slice(-7);
  const table = (rows: [string, string | number, string][]) => (
    <View>
      {rows.map(([l, v, how], i) => (
        <View key={l} style={[x.tr, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
          <View style={{ flex: 1 }}><Text style={x.tl}>{l}</Text><Text style={x.how}>{how}</Text></View>
          <Text maxFontSizeMultiplier={TIGHT} style={x.tv}>{v}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[x.h, { flex: 1, fontSize: 20 }]}>{mine.some((y) => same(y.player_id, id)) ? 'My Statistics' : 'Player statistics'}</Text>
        <Pressable onPress={() => go({ name: 'leaderboard', tournamentId })} hitSlop={8}><Text style={{ color: K.primary, fontFamily: F.sb }}>Leaderboard ›</Text></Pressable>
      </View>
      <SearchSelect label={mine.length ? 'Player (yours shown first)' : 'Player'} placeholder="Search by name" value={pid} onChange={setPid} listWhenEmpty={false}
        options={[...mine, ...data.players.filter((y) => !mine.includes(y))].map((y) => ({ value: String(y.player_id), label: y.player_name, sub: kTeamName(data, y.team_id) }))} />
      {!id && <Panel><Muted>Pick a player above, or save your mobile number under Profile → My details to see your own statistics here.</Muted></Panel>}

      {p && (
        <>
          <Pressable onPress={() => go({ name: 'player', playerId: p.player_id })} style={x.hero}>
            {[[m, 'Matches'], [s?.raidPts ?? 0, 'Raid points'], [s?.tacklePts ?? 0, 'Tackle points']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text><Text style={x.heroLbl}>{l}</Text>
              </View>
            ))}
          </Pressable>
          {!s && <Panel><Muted>{p.player_name} hasn't played a scored match yet.</Muted></Panel>}
        </>
      )}

      {s && (
        <>
          <Panel style={{ gap: 10 }}>
            <Text style={x.h}>Raid outcomes</Text>
            {s.raids ? <Donut center={`${s.raids}`} parts={[{ label: 'Empty', value: s.empty, color: '#B45309' }, { label: 'Successful', value: s.successful, color: RAID_BLUE }, { label: 'Unsuccessful', value: s.unsuccessful, color: TACKLE_GREEN }]} /> : <Muted>No raids yet.</Muted>}
          </Panel>
          <Panel style={{ gap: 10 }}>
            <Text style={x.h}>Raid points — last {last7.length} match{last7.length === 1 ? '' : 'es'}</Text>
            {last7.length ? <BarChart values={last7.map((g) => g.s.raidPts)} labels={last7.map((_, i) => `M${i + 1}`)} step={5} color={RAID_BLUE} /> : <Muted>No matches yet.</Muted>}
          </Panel>
          <Panel style={{ gap: 10 }}>
            <Text style={x.h}>Tackle success trend</Text>
            {tkTrend.length >= 2
              ? <LineChart decimals={0} unit="%" fromZero labels={tkTrend.map((_, i) => `M${i + 1}`)} series={[{ name: 'Tackle success', color: RAID_BLUE, values: tkTrend.map((g) => Math.round((g.s.tackles / (g.s.tackles + g.s.tackleFails)) * 100)) }]} />
              : <Muted>Needs tackle attempts in two matches.</Muted>}
          </Panel>
          <Panel style={{ gap: 6 }}>
            <Text style={x.h}>Raiding statistics</Text>
            {table([
              ['Total raids', s.raids, 'Raids attempted'],
              ['Successful raids', s.successful, 'Scored at least one point'],
              ['Unsuccessful raids', s.unsuccessful, 'Raider caught or out'],
              ['Empty raids', s.empty, 'No points either way'],
              ['Raid points', s.raidPts, 'Touch points + bonus points'],
              ['Touch points', s.touchPts, 'Defenders put out'],
              ['Bonus points', s.bonusPts, 'Bonus line crossed'],
              ['Super raids', s.superRaids, 'Raids with 3+ points'],
              ['Super 10s', view!.ms.super10, 'Matches with 10+ raid points'],
              ['Raid success rate', pct(s.successful, s.raids), 'Successful ÷ total raids'],
              ['Average raid points', s.raids ? (s.raidPts / s.raids).toFixed(2) : '–', 'Raid points ÷ total raids'],
              ['Do-or-die success rate', s.doOrDie ? `${pct(s.doOrDieWon, s.doOrDie)} (${s.doOrDieWon}/${s.doOrDie})` : '–', 'Successful do-or-die ÷ attempts'],
            ])}
          </Panel>
          <Panel style={{ gap: 6 }}>
            <Text style={x.h}>Defensive statistics</Text>
            {table([
              ['Total tackles', attempts, 'Tackle attempts recorded'],
              ['Successful tackles', s.tackles, 'Raider stopped'],
              ['Unsuccessful tackles', s.tackleFails, 'Touched out by the raider'],
              ['Tackle points', s.tacklePts, 'Individual tackle points'],
              ['Super tackles', s.superTackles, 'Tackles with 3 or fewer defenders'],
              ['High 5s', view!.ms.high5, 'Matches with 5+ tackle points'],
              ['Tackle success rate', pct(s.tackles, attempts), 'Successful ÷ attempts'],
              ['Average tackle points', m ? (s.tacklePts / m).toFixed(2) : '–', 'Tackle points ÷ matches'],
              ['Assisted tackles', s.assists, 'Assists recorded'],
            ])}
          </Panel>
          <Muted>Total points {totalPts(s)}{tournamentId != null ? ' in this tournament' : ' (all matches)'}.</Muted>
          <Btn title="Open full profile" variant="secondary" onPress={() => go({ name: 'player', playerId: id })} />
        </>
      )}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  hero: { flexDirection: 'row', backgroundColor: K.dark, borderRadius: 16, paddingVertical: 16 },
  heroNum: { color: '#fff', fontFamily: F.b, fontSize: 24 },
  heroLbl: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 10 },
  tl: { color: C.text, fontFamily: F.sb, fontSize: 14 },
  how: { color: C.faint, fontFamily: F.r, fontSize: 12 },
  tv: { color: K.primary, fontFamily: F.b, fontSize: 16 },
});
