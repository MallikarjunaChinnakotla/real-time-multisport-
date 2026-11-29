import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { bPlayerName, bResultText, bRulesSummary, bSummary } from '../../badminton';
import { bMatchReportHtml, loadBadminton, shareCsv } from '../../badmintonData';
import { Btn, C, F, Field, Muted, Select, Sheet, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import { LineChart, MiniTable } from '../cricket/charts';
import { Panel } from '../cricket/parts';
import type { BRoute } from './BadmintonHub';
import TieView from './BadmintonTie';
import { minutesBetween } from '../../badminton';
const clock = (iso: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–');

/** Match result: header, comparison, games, score progression, rally history, PDF / share, approval, disputes. */
export default function BadmintonSummary({ matchId, go }: { matchId: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTab] = useState<'summary' | 'games' | 'log' | 'graph'>('summary');
  const [gsel, setGsel] = useState(1);
  const [issue, setIssue] = useState<{ kind: string; text: string } | null>(null);
  const s = useMemo(() => { const m = data?.matches.find((x) => same(x.match_id, matchId)); return data && m ? bSummary(data, m) : null; }, [data, matchId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!s) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;
  if (s.match.tie === 'Yes') return <ScrollView contentContainerStyle={x.page}><TieView match={s.match} data={data} go={go} reload={reload} /></ScrollView>;
  const g = s.state, pn = (id: any) => bPlayerName(data, id);
  const tour = data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id));
  const pdf = async () => {
    try { const { uri } = await Print.printToFileAsync({ html: bMatchReportHtml(data, s) }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); }
    catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); }
  };
  const update = async (patch: any) => { try { await api.update('badminton', 'matches', Number(s.match.match_id), patch); reload(); } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); } };
  const prog = (() => {
    const rs = g.rallies.filter((r) => r.game === gsel);
    return [{ a: 0, b: 0, label: '0' }, ...rs.map((r, i) => ({ a: r.scoreA, b: r.scoreB, label: String(i + 1) }))];
  })();
  const played = g.games.filter((x2) => x2.a + x2.b > 0);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <Text style={x.heroMeta} numberOfLines={1}>{[tour?.tournament_name, s.match.ko_name || (s.match.group ? `Group ${s.match.group}` : ''), `Match ${s.match.match_id}`].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            {[s.first, s.second].map((t, i) => (
              <React.Fragment key={String(t.id)}>
                {i === 1 && <Text style={x.vs}>VS</Text>}
                <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                  <Text style={[x.heroTeam, same(s.winnerId, t.id) && { color: '#FDE68A' }]} numberOfLines={1}>{t.name}</Text>
                  <Text style={x.heroPl} numberOfLines={1}>{(g.lineups[String(t.id)] ?? []).map(pn).join(' / ')}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.heroScore}>{t.score}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          {played.length > 0 && <View style={x.games}>{played.map((x2, i) => <Text key={i} style={x.gameChip}>{x2.a}-{x2.b}</Text>)}</View>}
          <View style={x.line} />
          <Text style={x.heroResult}>{bResultText(data, s)}</Text>
          <Text style={[x.heroMeta, { marginTop: 4 }]}>{[s.match.match_date, s.match.venue, s.match.court].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={x.tabs}>
          {([['summary', 'Summary'], ['games', 'Games'], ['log', 'Rallies'], ['graph', 'Graph']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]}><Text style={[x.tabText, tab === k && { color: K.primary }]}>{l}</Text></Pressable>
          ))}
        </View>

        {tab === 'summary' && (
          <>
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Match comparison</Text>
              {([['Total points', g.a.points, g.b.points], ['Points on serve', g.a.servePts, g.b.servePts], ['Points on receive', g.a.receivePts, g.b.receivePts], ['Longest run', g.a.longest, g.b.longest], ['Winners', g.a.winners, g.b.winners], ['Errors', g.a.errorsMade, g.b.errorsMade]] as [string, number, number][]).map(([l, a, b]) => (
                <View key={l} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}><Text style={x.cmpNum}>{a}</Text><Text style={x.cmpLbl}>{l}</Text><Text style={[x.cmpNum, { textAlign: 'right' }]}>{b}</Text></View>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    <View style={[x.bar, { flex: a + b ? Math.max(a, 0.0001) : 1, backgroundColor: '#0E7490' }]} />
                    <View style={[x.bar, { flex: a + b ? Math.max(b, 0.0001) : 1, backgroundColor: '#EA580C' }]} />
                  </View>
                </View>
              ))}
              <Muted>Winners and errors count only when the scorer recorded how points were won.</Muted>
            </Panel>
            {g.startedAt ? (
              <Panel style={{ gap: 4 }}>
                <Text style={x.h}>Match time</Text>
                <Muted>Started {clock(g.startedAt)}{g.endedAt ? ` · ended ${clock(g.endedAt)}` : ''} · {g.minutes} min{g.endedAt ? '' : ' so far'}</Muted>
                {played.map((x2, i) => <Muted key={i}>Game {i + 1}: {x2.a}-{x2.b}{x2.start && x2.end ? ` · ${minutesBetween(x2.start, x2.end)} min` : ''}</Muted>)}
              </Panel>
            ) : null}
            <Muted>{bRulesSummary(s.match)}</Muted>
            {s.status === 'finished' && (
              <Panel style={{ gap: 6 }}>
                <Text style={x.h}>Umpire approval</Text>
                {s.match.umpire_approved === 'Yes' ? <Text style={{ color: C.success, fontFamily: F.b }}>✓ Result approved{s.match.approved_by ? ` by ${s.match.approved_by}` : ''}</Text> : <Muted>Not approved yet.</Muted>}
                {s.match.umpire_approved !== 'Yes' && (perms.isUmpire(s.match) || perms.matchOwner(s.match)) && <Btn title="Approve result" onPress={() => update({ umpire_approved: 'Yes', approved_by: perms.me?.name ?? 'Umpire', approved_at: new Date().toISOString().slice(0, 10) })} />}
              </Panel>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn title="PDF report" variant="secondary" onPress={pdf} style={{ flex: 1 }} />
              <Btn title="CSV" variant="secondary" onPress={async () => { try { await shareCsv(`${s.first.name} v ${s.second.name}`, bMatchReportHtml(data, s)); } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } }} style={{ flex: 1 }} />
              <Btn title="Share" variant="secondary" onPress={() => Share.share({ message: `${s.first.name} v ${s.second.name}\n${bResultText(data, s)}\n— SportsHub` })} style={{ flex: 1 }} />
            </View>
            {s.status !== 'finished' && <Btn title="Open live scoring" onPress={() => go({ name: 'live', matchId: s.match.match_id })} />}
            <Pressable onPress={() => setIssue({ kind: 'score', text: '' })} style={{ alignItems: 'center', padding: 6 }}><Text style={{ color: C.danger, fontFamily: F.sb }}>Report a problem with this match</Text></Pressable>
          </>
        )}

        {tab === 'games' && (
          <Panel style={{ gap: 8 }}>
            {played.length ? <MiniTable head={['Game', s.first.name, s.second.name, 'Rallies']} rows={played.map((x2, i) => [`Game ${i + 1}`, x2.a, x2.b, x2.rallies])} /> : <Muted>No points yet.</Muted>}
            <Muted>Points per game: {g.rules.points}{g.rules.deuce ? `, win by 2, max ${g.rules.cap}` : ''}.</Muted>
          </Panel>
        )}

        {tab === 'log' && (
          <Panel style={{ gap: 0 }}>
            {g.log.length === 0 && <Muted>No rallies yet.</Muted>}
            {g.log.map((l, i) => (
              <View key={i} style={[{ flexDirection: 'row', gap: 10, paddingVertical: 8 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={{ width: 26, color: K.primary, fontFamily: F.b }}>G{l.game}</Text>
                <Text style={{ flex: 1, color: C.text, fontFamily: l.event.kind === 'game' ? F.b : F.r }}>{l.text}{l.event.player ? ` · ${pn(l.event.player)}` : ''}</Text>
              </View>
            ))}
          </Panel>
        )}

        {tab === 'graph' && (
          <Panel style={{ gap: 8 }}>
            {played.length > 1 && <Select label="Game" value={String(gsel)} onChange={(v) => v && setGsel(Number(v))} options={played.map((_, i) => ({ value: String(i + 1), label: `Game ${i + 1}` }))} />}
            <Text style={x.h}>Score progression · game {gsel}</Text>
            {prog.length > 1 ? <LineChart fromZero decimals={0} labels={prog.map((p) => p.label)} series={[{ name: s.first.name, color: '#0E7490', values: prog.map((p) => p.a) }, { name: s.second.name, color: '#EA580C', values: prog.map((p) => p.b) }]} /> : <Muted>No rallies in this game.</Muted>}
            <Muted>Score after each rally.</Muted>
          </Panel>
        )}
      </ScrollView>
      <Sheet visible={!!issue} onClose={() => setIssue(null)} title="Report a problem">
        {issue && (
          <>
            <Select label="What's wrong?" value={issue.kind} onChange={(v) => v && setIssue({ ...issue, kind: v })} options={[{ value: 'score', label: 'Wrong score' }, { value: 'player', label: 'Wrong player' }, { value: 'fraud', label: 'Fake match' }, { value: 'conduct', label: 'Conduct' }, { value: 'other', label: 'Other' }]} />
            <Field label="Details" value={issue.text} onChangeText={(v) => setIssue({ ...issue, text: v })} multiline />
            <Btn title="Send to admin" onPress={async () => {
              if (!perms.signedIn) return Alert.alert('Sign in first', 'Profile → Account.');
              if (issue.text.trim().length < 5) return Alert.alert('Describe the problem');
              try { await api.addDispute({ sport: 'badminton', match_id: s.match.match_id, kind: issue.kind, text: issue.text.trim() }); setIssue(null); Alert.alert('Reported', 'The platform admin will review it.'); }
              catch (e: any) { Alert.alert('Could not send', e?.message ?? String(e)); }
            }} />
          </>
        )}
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 16 },
  heroMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13, textAlign: 'center' },
  vs: { color: K.darkSub, fontFamily: F.m, paddingHorizontal: 8 },
  heroTeam: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  heroPl: { color: K.darkSub, fontFamily: F.r, fontSize: 12 },
  heroScore: { color: '#fff', fontFamily: F.b, fontSize: 48, fontVariant: ['tabular-nums'] },
  games: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 },
  gameChip: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3, fontFamily: F.sb },
  line: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 12 },
  heroResult: { color: '#fff', fontFamily: F.b, fontSize: 16, textAlign: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: K.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  cmpNum: { width: 40, color: C.text, fontFamily: F.sb, fontSize: 15 },
  cmpLbl: { flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.r, fontSize: 13 },
  bar: { height: 6, borderRadius: 3 },
});
