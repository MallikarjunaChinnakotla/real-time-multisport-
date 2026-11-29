import { useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { kid, kTeamName, milestones, pct, playerStats, totalPts } from '../../kabaddi';
import { kAchievements, kPlayerAnalytics } from '../../kabaddiAnalytics';
import { allSummaries, loadKabaddi } from '../../kabaddiData';
import { GroupedBars, RAID_BLUE, TACKLE_GREEN } from './KCharts';
import { attempt, Btn, C, F, Muted, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { Donut, LineChart, MiniTable } from '../cricket/charts';
import { BarChart, Icon, Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import type { KRoute } from './KabaddiHub';
import KabaddiPlayerForm, { kPlayerError, kPlayerFrom, kPlayerRecord, type KPlayerDraft } from './KabaddiPlayerForm';
import { RED as K } from '../../ui';

type Tab = 'overview' | 'raiding' | 'defending' | 'analytics' | 'history';
const ZERO = { raids: 0, successful: 0, empty: 0, unsuccessful: 0, raidPts: 0, touchPts: 0, bonusPts: 0, superRaids: 0, doOrDie: 0, doOrDieWon: 0, tacklePts: 0, tackles: 0, superTackles: 0, assists: 0, tackleFails: 0, timesOut: 0, greens: 0, yellows: 0, reds: 0, matches: new Set<string>() };

/** Kabaddi player profile: header, Overview / Raiding / Defending / Analytics, achievements, compare, invite, edit. */
export default function KabaddiPlayer({ playerId, go }: { playerId: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTab] = useState<Tab>('overview');
  const [edit, setEdit] = useState<KPlayerDraft | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const p = data.players.find((x) => same(x.player_id, playerId));
    if (!p) return null;
    const A = kPlayerAnalytics(data, playerId);
    const sums = allSummaries(data);
    const hist = A.games.map((g) => {
      const sm = sums.find((x) => same(x.match.match_id, g.matchId));
      const mine = sm && same(sm.second.id, p.team_id) ? sm.second : sm?.first;
      const opp = sm ? (mine === sm.first ? sm.second : sm.first) : null;
      const res = !sm || sm.status !== 'finished' ? '' : sm.winnerId == null ? (sm.noResult ? 'NR' : 'T') : same(sm.winnerId, mine?.id) ? 'W' : 'L';
      return { ...g, opp: opp?.name ?? '', score: sm ? `${mine?.score} – ${opp?.score}` : '', res, tid: sm?.match.tournament_id };
    });
    const tours = [...new Set(hist.map((h) => h.tid).filter((v) => v != null && v !== ''))].map((id) => data.tournaments.find((t) => same(t.tournament_id, id))).filter(Boolean) as any[];
    return { p, s: playerStats(data)[String(playerId)] ?? ZERO, ms: milestones(data, playerId), A, ach: kAchievements(data, playerId), hist, tours };
  }, [data, playerId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This player no longer exists.</Muted></Panel></ScrollView>;
  const { p, s, ms, A, ach, hist, tours } = view;
  const m = s.matches.size, last = A.games.slice(-10), recent = hist.slice(-5);
  const pickI = sel != null && sel < recent.length ? sel : null;
  const grid = (items: [string, string | number][]) => <View style={x.grid}>{items.map(([l, v]) => <View key={l} style={x.cell}><Text maxFontSizeMultiplier={TIGHT} style={x.num}>{v}</Text><Text style={x.lbl} numberOfLines={1}>{l}</Text></View>)}</View>;
  const invite = () => {
    const msg = `Hi ${String(p.player_name).split(' ')[0]}! You're invited to play kabaddi with ${kTeamName(data, p.team_id)} on SportsHub. Your Player ID: ${kid(p.player_id)}.`;
    Alert.alert('Invite', undefined, [
      { text: 'Share', onPress: () => Share.share({ message: msg }) },
      ...(p.phone_number ? [{ text: 'SMS', onPress: () => Linking.openURL(`sms:${String(p.phone_number).replace(/[^\d+]/g, '')}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(msg)}`) }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={x.ring}><Avatar name={p.player_name} uri={p.profile_image} size={76} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={x.name}>{p.player_name}</Text>
              <Text style={x.meta}>{[p.position, p.city].filter(Boolean).join(' · ') || 'Kabaddi player'}</Text>
              <Text style={{ color: '#fff', fontFamily: F.sb, fontSize: 13 }}>Player ID: {kid(p.player_id)}{p.phone_verified === 'Yes' ? '  ✓ Verified' : ''}</Text>
              <Text style={x.meta} onPress={() => go({ name: 'team', teamId: p.team_id })}>{kTeamName(data, p.team_id)} ›</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[m, 'Matches'], [s.raidPts, 'Raid points'], [s.tacklePts, 'Tackle points']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text><Text style={x.meta}>{l}</Text></View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {perms.canEditPlayer(p) && <Btn title="Edit" variant="secondary" onPress={() => setEdit(kPlayerFrom(p))} style={{ flex: 1 }} />}
          <Btn title="Compare" variant="secondary" onPress={() => go({ name: 'compare', a: p.player_id })} style={{ flex: 1 }} />
          <Btn title="Invite" variant="secondary" onPress={invite} style={{ flex: 1 }} />
        </View>
        <Panel style={{ paddingVertical: 0, paddingHorizontal: 8 }}>
          <View style={x.tabs}>
            {([['overview', 'Overview'], ['raiding', 'Raiding'], ['defending', 'Defence'], ['analytics', 'Analytics'], ['history', 'History']] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]}><Text maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={[x.tabText, tab === k && { color: K.primary }]}>{l}</Text></Pressable>
            ))}
          </View>
        </Panel>

        {tab === 'overview' && (
          <>
            <Panel style={{ gap: 12 }}><Text style={x.h}>Career statistics</Text>{grid([['Total points', totalPts(s)], ['Raid success', pct(s.successful, s.raids)], ['Super 10s', ms.super10], ['Super raids', s.superRaids], ['Bonus points', s.bonusPts], ['High 5s', ms.high5]])}</Panel>
            <Panel style={{ gap: 12 }}>
              <Text style={x.h}>Points in recent matches</Text>
              {recent.length ? (
                <>
                  <GroupedBars labels={recent.map((_, i) => `M${i + 1}`)} selected={pickI} onSelect={setSel}
                    series={[{ name: 'Raid points', color: RAID_BLUE, values: recent.map((g) => g.raid) }, { name: 'Tackle points', color: TACKLE_GREEN, values: recent.map((g) => g.tackle) }]} />
                  {pickI != null
                    ? <Pressable onPress={() => go({ name: 'summary', matchId: recent[pickI].matchId })}><Text style={{ color: C.text, fontFamily: F.sb }}>M{pickI + 1}{recent[pickI].opp ? ` · vs ${recent[pickI].opp}` : ''}{recent[pickI].date ? ` · ${recent[pickI].date}` : ''}</Text><Muted>{recent[pickI].raid} raid · {recent[pickI].tackle} tackle{recent[pickI].res ? ` · ${{ W: 'Won', L: 'Lost', T: 'Tied', NR: 'No result' }[recent[pickI].res as 'W']}` : ''} · open scorecard ›</Muted></Pressable>
                    : <Muted>Last {recent.length} matches, oldest first. Tap a match for details.</Muted>}
                </>
              ) : <Muted>No matches yet.</Muted>}
            </Panel>
            <Panel style={{ gap: 8 }}>
              <Text style={x.h}>Achievements</Text>
              {ach.length === 0 && <Muted>Awards, milestones and records appear as they play.</Muted>}
              {(['award', 'milestone', 'record'] as const).map((k) => {
                const items = ach.filter((a) => a.kind === k);
                return items.length ? (
                  <View key={k} style={{ gap: 6 }}>
                    <Text style={x.kind}>{k === 'award' ? 'Awards' : k === 'milestone' ? 'Milestones' : 'Records'}</Text>
                    {items.map((a) => <View key={a.title} style={x.award}><View style={x.awardIcon}><Icon name={a.icon} size={16} color={k === 'record' ? '#B7791F' : K.primary} /></View><View style={{ flex: 1 }}><Text style={{ color: C.text, fontFamily: F.sb }}>{a.title}</Text><Muted>{a.detail}</Muted></View></View>)}
                  </View>
                ) : null;
              })}
            </Panel>
            <Panel style={{ gap: 6 }}>
              <Text style={x.h}>Player details</Text>
              {[['Player ID', kid(p.player_id)], ['Date of birth', p.dob], ['Gender', p.gender], ['City and state', p.city], ['Country', p.country], ['Role', p.position], ['Raider preference', p.raid_side], ['Defensive position', p.spot], ['Jersey', p.jersey_number ? `#${p.jersey_number}` : ''], ['Height', p.height ? `${p.height} cm` : ''], ['Weight', p.weight ? `${p.weight} kg` : '']].filter(([, v]) => v).map(([l, v]) => (
                <View key={l} style={{ flexDirection: 'row' }}><Text style={{ width: 140, color: C.sub }}>{l}</Text><Text style={{ color: C.text, fontFamily: F.m }}>{v}</Text></View>
              ))}
            </Panel>
          </>
        )}

        {tab === 'raiding' && (
          <>
            <Panel>{grid([['Raids', s.raids], ['Successful', s.successful], ['Success %', pct(s.successful, s.raids)], ['Raid points', s.raidPts], ['Touch points', s.touchPts], ['Bonus points', s.bonusPts], ['Super raids', s.superRaids], ['Super 10s', ms.super10], ['Empty raids', s.empty], ['Times caught', s.unsuccessful], ['Do-or-die', `${s.doOrDieWon}/${s.doOrDie}`], ['Raid pts / match', m ? (s.raidPts / m).toFixed(1) : '–']])}</Panel>
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Raid outcomes</Text>
              <Donut center={`${s.raids}`} parts={[{ label: 'Successful', value: s.successful, color: '#2E8B57' }, { label: 'Empty', value: s.empty, color: '#94A3B8' }, { label: 'Caught / out', value: s.unsuccessful, color: '#DC2626' }]} />
            </Panel>
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Raid success trend</Text>
              {A.games.filter((g) => g.raids).length >= 2 ? <LineChart decimals={0} unit="%" labels={A.games.filter((g) => g.raids).slice(-10).map((_, i) => `M${i + 1}`)} series={[{ name: 'Success %', values: A.games.filter((g) => g.raids).slice(-10).map((g) => Math.round((g.succ / g.raids) * 100)) }]} /> : <Muted>Needs two matches of raiding.</Muted>}
            </Panel>
          </>
        )}

        {tab === 'defending' && (
          <>
            <Panel>{grid([['Tackle points', s.tacklePts], ['Successful tackles', s.tackles], ['Super tackles', s.superTackles], ['High 5s', ms.high5], ['Assists', s.assists], ['Tackle pts / match', m ? (s.tacklePts / m).toFixed(1) : '–'], ['Green cards', s.greens], ['Yellow cards', s.yellows], ['Red cards', s.reds]])}</Panel>
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Tackle points by match</Text>
              {last.length ? <BarChart values={last.map((g) => g.tackle)} labels={last.map((_, i) => String(i + 1))} step={2} color={K.primary} /> : <Muted>No matches yet.</Muted>}
            </Panel>
          </>
        )}

        {tab === 'analytics' && (
          <>
            <Panel style={{ gap: 6 }}>
              <Text style={x.h}>Recent form & consistency</Text>
              <Text style={{ color: C.text, fontFamily: F.b }}>{A.form.last.join('  ') || '–'}</Text>
              {grid([['Avg (last 10)', A.form.avg], ['Consistency', A.form.consistency != null ? `${A.form.consistency}/100` : '–'], ['Trend', A.form.trend ?? '–']])}
            </Panel>
            <Panel style={{ gap: 6 }}><Text style={x.h}>By half</Text><MiniTable head={['', 'Raids', 'Success', 'Raid', 'Tackle']} rows={A.byHalf.map((r) => [r.label, r.raids, r.success, r.raid, r.tackle])} /></Panel>
            <Panel style={{ gap: 6 }}><Text style={x.h}>Under pressure</Text><MiniTable head={['Situation', 'Raids', 'Success', 'Raid pts']} rows={A.pressure.map((r) => [r.label, r.raids, r.success, r.raid])} /><Muted>Score at the start of each raid.</Muted></Panel>
            <Panel style={{ gap: 6 }}><Text style={x.h}>Wins vs losses</Text><MiniTable head={['Result', 'Matches', 'Points', 'Per match']} rows={A.byResult.map((r) => [r.label, r.matches, r.total, r.perMatch])} /></Panel>
            <Panel style={{ gap: 6 }}><Text style={x.h}>Against each opponent</Text>{A.byOpponent.length ? <MiniTable head={['Opponent', 'M', 'Raid', 'Tackle', 'Per match']} rows={A.byOpponent.map((r) => [r.label, r.matches, r.raid, r.tackle, r.perMatch])} /> : <Muted>No matches yet.</Muted>}</Panel>
            <Panel style={{ gap: 6 }}><Text style={x.h}>Venue-wise</Text>{A.byVenue.length ? <MiniTable head={['Venue', 'M', 'Raid', 'Tackle', 'Per match']} rows={A.byVenue.map((r) => [r.label, r.matches, r.raid, r.tackle, r.perMatch])} /> : <Muted>Matches need a venue.</Muted>}</Panel>
            <Btn title="Head-to-head with another player" variant="secondary" onPress={() => go({ name: 'compare', a: p.player_id })} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Career report" variant="secondary" onPress={() => go({ name: 'reports', kind: 'career', id: p.player_id })} style={{ flex: 1 }} />
              <Btn title="Improvement" variant="secondary" onPress={() => go({ name: 'reports', kind: 'improve', id: p.player_id })} style={{ flex: 1 }} />
              <Btn title="Scouting" variant="secondary" onPress={() => go({ name: 'reports', kind: 'scout', id: p.player_id })} style={{ flex: 1 }} />
            </View>
          </>
        )}
        {tab === 'history' && (
          <>
            <Panel style={{ paddingVertical: 4 }}>
              <Text style={[x.h, { paddingVertical: 10 }]}>Match history ({hist.length})</Text>
              {hist.length === 0 && <View style={{ paddingBottom: 12 }}><Muted>No matches yet.</Muted></View>}
              {[...hist].reverse().map((g) => (
                <Pressable key={String(g.matchId)} onPress={() => go({ name: 'summary', matchId: g.matchId })} style={x.hrow}>
                  <View style={[x.res, { backgroundColor: g.res === 'W' ? C.successSoft : g.res === 'L' ? C.dangerSoft : C.raised }]}><Text style={{ color: g.res === 'W' ? C.success : g.res === 'L' ? C.danger : C.sub, fontFamily: F.b, fontSize: 12 }}>{g.res || '•'}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.text, fontFamily: F.sb }} numberOfLines={1}>vs {g.opp || 'opponent'}{g.score ? `  ${g.score}` : ''}</Text>
                    <Muted>{[g.date, `${g.raid} raid`, `${g.tackle} tackle`].filter(Boolean).join(' · ')}</Muted>
                  </View>
                  <Text style={{ color: K.primary, fontFamily: F.xb, fontSize: 17 }}>{g.raid + g.tackle}</Text>
                </Pressable>
              ))}
            </Panel>
            {tours.length > 0 && (
              <Panel style={{ gap: 6 }}>
                <Text style={x.h}>Tournaments played</Text>
                {tours.map((t) => <Text key={t.tournament_id} onPress={() => go({ name: 'tournament', tournamentId: t.tournament_id })} style={{ color: C.text, fontFamily: F.m, paddingVertical: 4 }}>{t.tournament_name} ›</Text>)}
              </Panel>
            )}
          </>
        )}
      </ScrollView>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Edit profile">
        {edit && <KabaddiPlayerForm value={edit} onChange={setEdit} playerId={p.player_id} />}
        <Btn title="Save" onPress={async () => {
          if (!edit) return;
          const err = kPlayerError(edit, data.players, p.player_id, p.team_id);
          if (err) return Alert.alert('Check the details', err);
          if (await attempt(() => api.update('kabaddi', 'players', Number(p.player_id), kPlayerRecord(edit)))) { setEdit(null); reload(); }
        }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 14 },
  name: { color: '#fff', fontFamily: F.b, fontSize: 22 },
  meta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  heroNum: { color: '#fff', fontFamily: F.b, fontSize: 24 },
  ring: { borderWidth: 3, borderColor: '#fff', borderRadius: 44 },
  hrow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  res: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: K.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 12.5 },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  cell: { width: '33.33%', gap: 2 },
  num: { color: K.primary, fontFamily: F.m, fontSize: 22 },
  lbl: { color: C.sub, fontFamily: F.r, fontSize: 12 },
  kind: { color: C.sub, fontFamily: F.b, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 },
  award: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  awardIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
});
