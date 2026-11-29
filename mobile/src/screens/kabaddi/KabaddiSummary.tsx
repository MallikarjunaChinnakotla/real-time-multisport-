import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useRef, useState } from 'react';
import { captureRef } from 'react-native-view-shot';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { kAwards, kResultText, kSummary, kTeamName, periodLabel, playerStats, scoreByMinute, scoreProgression, totalPts, type KData, type KSummary } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { Btn, C, F, Field, Muted, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { LineChart, MiniTable } from '../cricket/charts';
import { Icon, Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';

const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Printable kabaddi match report. */
export function kMatchReportHtml(d: KData, s: KSummary) {
  const st = playerStats({ ...d, matches: [s.match] });
  const g = s.state, aw = kAwards(d, s.match);
  const nm = (id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? id;
  const team = (tid: any) => {
    const rows = Object.entries(st).filter(([id]) => same(d.players.find((p) => same(p.player_id, id))?.team_id, tid)).sort((a, b) => totalPts(b[1]) - totalPts(a[1]));
    return `<h2>${esc(kTeamName(d, tid))}</h2><table><tr><th class="l">Player</th><th>Raids</th><th>Successful</th><th>Raid pts</th><th>Bonus</th><th>Tackles</th><th>Tackle pts</th><th>Total</th></tr>${rows.map(([id, x]) => `<tr><td class="l">${esc(nm(id))}</td><td>${x.raids}</td><td>${x.successful}</td><td>${x.raidPts}</td><td>${x.bonusPts}</td><td>${x.tackles}</td><td>${x.tacklePts}</td><td><b>${totalPts(x)}</b></td></tr>`).join('')}</table>`;
  };
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:-apple-system,Roboto,Arial,sans-serif;padding:24px;font-size:12px;color:#0F172A}h1{font-size:22px;margin:0}h2{font-size:15px;border-bottom:2px solid #16784A;padding-bottom:4px;margin-top:20px}.res{background:#E8F3EC;color:#16784A;font-weight:bold;padding:10px;border-radius:8px;font-size:15px;margin:10px 0}table{width:100%;border-collapse:collapse}th,td{padding:5px;border-bottom:1px solid #E2E8F0;text-align:right}th{background:#F1F5F9}.l{text-align:left}.muted{color:#64748B}</style></head><body>
  <h1>${esc(s.first.name)} ${s.first.score} – ${s.second.score} ${esc(s.second.name)}</h1>
  <div class="muted">${esc([d.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name, s.match.match_date, s.match.venue].filter(Boolean).join(' · '))}</div>
  <div class="res">${esc(kResultText(d, s))}</div>
  <table><tr><th class="l"></th><th>${esc(s.first.name)}</th><th>${esc(s.second.name)}</th></tr>
  ${[['Raid points', g.a.raid, g.b.raid], ['Tackle points', g.a.tackle, g.b.tackle], ['All out points', g.a.allOut, g.b.allOut], ['Extras / technical', g.a.extras, g.b.extras], ['All outs suffered', g.a.allOutsSuffered, g.b.allOutsSuffered]].map((r) => `<tr><td class="l">${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>
  <p>${aw.mvp ? `<b>Most valuable player:</b> ${esc(aw.mvp.name)} · ` : ''}${aw.raider ? `<b>Best raider:</b> ${esc(aw.raider.name)} (${aw.raider.s.raidPts}) · ` : ''}${aw.defender ? `<b>Best defender:</b> ${esc(aw.defender.name)} (${aw.defender.s.tacklePts})` : ''}</p>
  ${team(s.first.id)}${team(s.second.id)}
  <p class="muted">Referee: ${esc(s.match.referee || '–')} · Umpires: ${esc([s.match.umpire1, s.match.umpire2].filter(Boolean).join(', ') || '–')} · Scorer: ${esc(s.match.scorer || '–')}</p>
  <p class="muted" style="text-align:right">SPORTSHUB</p></body></html>`;
}

export default function KabaddiSummary({ matchId, go }: { matchId: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTab] = useState<'summary' | 'card' | 'log' | 'graph'>('summary');
  const [mvpOpen, setMvpOpen] = useState(false);
  const [pick, setPick] = useState('');
  const [issue, setIssue] = useState<{ kind: string; text: string } | null>(null);
  const shot = useRef<any>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const m = data.matches.find((x) => same(x.match_id, matchId));
    if (!m) return null;
    const s = kSummary(data, m);
    const evs = data.scores.filter((e) => same(e.match_id, matchId));
    return { s, aw: kAwards(data, m), st: playerStats({ ...data, matches: [m] }), prog: scoreProgression(evs, m, data.players), byMin: scoreByMinute(evs, m, data.players) };
  }, [data, matchId]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;
  const { s, aw, st, prog, byMin } = view;
  const g = s.state;
  const nm = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  const canPick = perms.canPickPotm(s.match);
  const tnA = kTeamName(data, g.a.id), tnB = kTeamName(data, g.b.id);

  const pdf = async () => {
    try {
      const { uri } = await Print.printToFileAsync({ html: kMatchReportHtml(data, s) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); else Alert.alert('Saved', uri);
    } catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); }
  };
  const text = () => Share.share({ message: `${s.first.name} ${s.first.score} – ${s.second.score} ${s.second.name}\n${kResultText(data, s)}${aw.mvp ? `\nMVP: ${aw.mvp.name}` : ''}${aw.raider ? `\nBest raider: ${aw.raider.name} (${aw.raider.s.raidPts})` : ''}${aw.defender ? `\nBest defender: ${aw.defender.name} (${aw.defender.s.tacklePts})` : ''}\n— SportsHub` });
  const shareImage = async () => {
    try { const uri = await captureRef(shot, { format: 'png', quality: 1 }); await Sharing.shareAsync(uri, { mimeType: 'image/png' }); }
    catch { text(); }
  };
  const sendIssue = async () => {
    if (!issue) return;
    if (!perms.signedIn) return Alert.alert('Sign in first', 'Profile → Account.');
    if (issue.text.trim().length < 5) return Alert.alert('Describe the problem');
    try { await api.addDispute({ sport: 'kabaddi', match_id: s.match.match_id, kind: issue.kind, text: issue.text.trim() }); setIssue(null); Alert.alert('Reported', 'The platform admin will review it.'); }
    catch (e: any) { Alert.alert('Could not send', e?.message ?? String(e)); }
  };
  const update = async (patch: any) => { try { await api.update('kabaddi', 'matches', Number(s.match.match_id), patch); reload(); } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); } };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View ref={shot} collapsable={false} style={x.hero}>
          <Text style={x.heroMeta} numberOfLines={1}>{[data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name, `Match ${s.match.match_no ?? s.match.match_id}`].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            {[s.first, s.second].map((t, i) => (
              <React.Fragment key={String(t.id)}>
                {i === 1 && <Text style={x.heroVs}>VS</Text>}
                <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Icon name="mci:shield-outline" size={32} color={i === 0 ? '#fff' : '#93C5FD'} />
                  <Text style={x.heroTeam} numberOfLines={1}>{t.name}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.heroScore}>{t.score}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          <View style={x.heroLine} />
          <Text style={x.heroResult}>{kResultText(data, s)}</Text>
          <Text style={{ color: K.darkSub, fontFamily: F.r, fontSize: 12, textAlign: 'center', marginTop: 4 }}>{[s.match.match_date, s.match.venue].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={x.tabs}>
          {([['summary', 'Summary'], ['card', 'Scorecard'], ['log', 'Raid History'], ['graph', 'Graphs']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]}><Text maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={[x.tabText, tab === k && { color: K.primary }]}>{l}</Text></Pressable>
          ))}
        </View>

        {tab === 'summary' && (
          <>
            {aw.mvp && (
              <Panel style={{ gap: 8 }} onPress={() => go({ name: 'player', playerId: aw.mvp!.id })}>
                <Text style={x.cap}>PLAYER OF THE MATCH{aw.official ? '' : ' (SUGGESTED)'}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={x.pAv}><Icon name="user" size={28} color={K.primary} /></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={x.mvpName}>{aw.mvp.name}</Text>
                    <Muted>{kTeamName(data, data.players.find((p) => same(p.player_id, aw.mvp!.id))?.team_id)}</Muted>
                    <Text style={{ color: K.primary, fontFamily: F.sb }}>{aw.mvp.s.raidPts} raid points · {aw.mvp.s.tacklePts} tackle points</Text>
                  </View>
                  <Icon name="award" size={30} color="#CA8A04" />
                </View>
              </Panel>
            )}
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Match comparison</Text>
              {(() => {
                const by = (team: any, f: (r: any) => boolean) => g.raids.filter((r) => same(r.raidingTeam, team) && f(r)).length;
                const rows: [string, number, number][] = [
                  ['Raid points', g.a.raid, g.b.raid], ['Tackle points', g.a.tackle, g.b.tackle], ['All-out points', g.a.allOut, g.b.allOut], ['Technical points', g.a.extras, g.b.extras],
                  ['Super raids', by(g.a.id, (r) => r.raidPts >= 3), by(g.b.id, (r) => r.raidPts >= 3)], ['Super tackles', by(g.b.id, (r) => r.superTackle), by(g.a.id, (r) => r.superTackle)],
                ];
                // g.a / g.b are team1 / team2; s.first is team1 as well
                return rows.map(([l, a, b]) => (
                  <View key={l} style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                      <Text style={x.cmpNum}>{a}</Text><Text style={x.cmpLbl}>{l}</Text><Text style={[x.cmpNum, { textAlign: 'right' }]}>{b}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      <View style={[x.bar, { flex: a + b ? Math.max(a, 0.0001) : 1, backgroundColor: K.primary }]} />
                      <View style={[x.bar, { flex: a + b ? Math.max(b, 0.0001) : 1, backgroundColor: '#1D4ED8' }]} />
                    </View>
                  </View>
                ));
              })()}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: K.primary, fontFamily: F.sb, fontSize: 12 }}>{tnA}</Text><Text style={{ color: '#1D4ED8', fontFamily: F.sb, fontSize: 12 }}>{tnB}</Text></View>
            </Panel>
            {s.status === 'finished' && canPick && <Btn title={aw.official ? 'Change MVP' : 'Choose / approve MVP'} variant="secondary" onPress={() => { setPick(''); setMvpOpen(true); }} />}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {aw.raider && <Panel style={{ flex: 1, gap: 2 }} onPress={() => go({ name: 'player', playerId: aw.raider!.id })}><Text style={x.awardLabel}>BEST RAIDER</Text><Text style={x.awardName}>{aw.raider.name}</Text><Muted>{aw.raider.s.raidPts} raid pts · {aw.raider.s.successful}/{aw.raider.s.raids} successful</Muted></Panel>}
              {aw.defender && <Panel style={{ flex: 1, gap: 2 }} onPress={() => go({ name: 'player', playerId: aw.defender!.id })}><Text style={x.awardLabel}>BEST DEFENDER</Text><Text style={x.awardName}>{aw.defender.name}</Text><Muted>{aw.defender.s.tacklePts} tackle pts · {aw.defender.s.superTackles} super</Muted></Panel>}
            </View>
            {s.status === 'finished' && (
              <Panel style={{ gap: 6 }}>
                <Text style={x.h}>Umpire approval</Text>
                {s.match.umpire_approved === 'Yes' ? <Text style={{ color: C.success, fontFamily: F.b }}>✓ Result approved{s.match.approved_by ? ` by ${s.match.approved_by}` : ''}</Text> : <Muted>Not approved yet.</Muted>}
                {s.match.umpire_approved !== 'Yes' && (perms.isUmpire(s.match) || perms.matchOwner(s.match)) && <Btn title="Approve result" onPress={() => update({ umpire_approved: 'Yes', approved_by: perms.me?.name ?? 'Umpire', approved_at: new Date().toISOString().slice(0, 10) })} />}
              </Panel>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn title="PDF report" variant="secondary" onPress={pdf} style={{ flex: 1 }} />
              <Btn title="Share as text" variant="secondary" onPress={text} style={{ flex: 1 }} />
            </View>
            <Btn title="Share scorecard image" onPress={shareImage} />
            <Pressable onPress={() => setIssue({ kind: 'score', text: '' })} style={{ alignItems: 'center', padding: 6 }}><Text style={{ color: C.danger, fontFamily: F.sb }}>Report a problem with this match</Text></Pressable>
            {s.status !== 'finished' && <Btn title="Open live scoring" onPress={() => go({ name: 'live', matchId: s.match.match_id })} />}
          </>
        )}

        {tab === 'card' && (
          <>
            {[g.a, g.b].map((side) => {
              const rows = Object.entries(st).filter(([id]) => same(data.players.find((p) => same(p.player_id, id))?.team_id, side.id)).sort((a, b) => totalPts(b[1]) - totalPts(a[1]));
              const raid = rows.reduce((n, [, v]) => n + v.raidPts, 0), tkl = rows.reduce((n, [, v]) => n + v.tacklePts, 0);
              return (
                <Panel key={String(side.id)} style={{ gap: 8 }}>
                  <Text style={x.h}>{kTeamName(data, side.id)}</Text>
                  {rows.length ? <MiniTable head={['Player', 'Raid points', 'Tackle points', 'Total']} firstWide={1.4} rows={[...rows.map(([id, v]) => [nm(id), v.raidPts, v.tacklePts, totalPts(v)]), ['Total', raid, tkl, raid + tkl]]} /> : <Muted>No player data.</Muted>}
                  <Muted>Additional team points: {side.allOut} all-out point{side.allOut === 1 ? '' : 's'} and {side.extras} technical point{side.extras === 1 ? '' : 's'}.{side.raid + side.tackle !== raid + tkl ? ` Other raid/tackle points (out of bounds, do-or-die): ${side.raid + side.tackle - raid - tkl}.` : ''}</Muted>
                  <Text style={{ color: C.text, fontFamily: F.b }}>Final team score: {side.score}</Text>
                </Panel>
              );
            })}
            <Panel style={{ gap: 6 }}>
              <Text style={x.h}>Team statistics</Text>
              <MiniTable head={['', s.first.name, s.second.name]} firstWide={1.2} rows={[
                ['Successful raids', g.raids.filter((r) => same(r.raidingTeam, s.first.id) && r.raidPts > 0).length, g.raids.filter((r) => same(r.raidingTeam, s.second.id) && r.raidPts > 0).length],
                ['Empty raids', g.raids.filter((r) => same(r.raidingTeam, s.first.id) && r.empty).length, g.raids.filter((r) => same(r.raidingTeam, s.second.id) && r.empty).length],
                ['Do-or-die raids', g.raids.filter((r) => same(r.raidingTeam, s.first.id) && r.doOrDie).length, g.raids.filter((r) => same(r.raidingTeam, s.second.id) && r.doOrDie).length],
                ['All outs suffered', g.a.allOutsSuffered, g.b.allOutsSuffered],
              ]} />
            </Panel>
          </>
        )}

        {tab === 'graph' && (
          <Panel style={{ gap: 8 }}>
            <Text style={x.h}>Score progression</Text>
            <LineChart fromZero decimals={0} labels={(byMin ?? prog).map((p) => p.label)} series={[{ name: s.first.name, color: '#1F4E99', values: (byMin ?? prog).map((p) => p.a) }, { name: s.second.name, color: '#2E7D32', values: (byMin ?? prog).map((p) => p.b) }]} />
            <Muted>{byMin ? 'Score at each match minute.' : 'Score after each raid (run the match clock while scoring to see it by minute).'}</Muted>
          </Panel>
        )}

        {tab === 'log' && (
          <Panel>
            {g.log.length === 0 && <Muted>No events.</Muted>}
            {g.log.map((l, i) => (
              <View key={i} style={[x.logRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={x.logP}>{l.period === 9 ? 'GR' : `H${l.period}`}</Text>
                <Text style={{ flex: 1, color: C.text, fontFamily: F.r }}>{l.event.kind === 'raid' ? `${nm(l.event.raider)} (${kTeamName(data, l.team)}): ` : l.team != null ? `${kTeamName(data, l.team)}: ` : ''}{l.text}{l.event.kind === 'period' ? '' : ''}</Text>
              </View>
            ))}
            {g.period > 1 && <Muted>Last period: {periodLabel(g.period)}</Muted>}
          </Panel>
        )}
      </ScrollView>
      <Sheet visible={!!issue} onClose={() => setIssue(null)} title="Report a problem">
        {issue && (
          <>
            <Select label="What's wrong?" value={issue.kind} onChange={(v) => v && setIssue({ ...issue, kind: v })} options={[['score', 'Wrong score'], ['player', 'Wrong player details'], ['fraud', 'Fraud / fake match'], ['conduct', 'Conduct'], ['other', 'Other']].map(([value, label]) => ({ value, label }))} />
            <Field label="Details" value={issue.text} onChangeText={(v) => setIssue({ ...issue, text: v })} multiline />
            <Btn title="Send to admin" onPress={sendIssue} />
          </>
        )}
      </Sheet>
      <Sheet visible={mvpOpen} onClose={() => setMvpOpen(false)} title="Most valuable player">
        <SearchSelect label="Player" placeholder="Search" value={pick} onChange={setPick} options={aw.rows.sort((a, b) => b.mvp - a.mvp).map((r) => ({ value: r.id, label: r.name, sub: `${totalPts(r.s)} points` }))} />
        <Btn title="Save" disabled={!pick} onPress={async () => { await update({ potm_id: pick }); setMvpOpen(false); }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 16 },
  heroMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13, textAlign: 'center' },
  heroVs: { color: K.darkSub, fontFamily: F.m, paddingHorizontal: 8 },
  heroTeam: { color: '#fff', fontFamily: F.sb, fontSize: 14 },
  heroScore: { color: '#fff', fontFamily: F.b, fontSize: 48, fontVariant: ['tabular-nums'] },
  heroLine: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 12 },
  heroResult: { color: '#fff', fontFamily: F.b, fontSize: 17, textAlign: 'center' },
  cap: { color: C.sub, fontFamily: F.m, fontSize: 12.5, letterSpacing: 0.4 },
  pAv: { width: 56, height: 56, borderRadius: 28, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  cmpNum: { width: 40, color: C.text, fontFamily: F.sb, fontSize: 15 },
  cmpLbl: { flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.r, fontSize: 13 },
  bar: { height: 6, borderRadius: 3 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: K.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  team: { flex: 1, color: C.text, fontFamily: F.b, fontSize: 17 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 32, fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: K.soft, borderRadius: 12, padding: 12 },
  bannerText: { color: K.primary, fontFamily: F.b, fontSize: 15, flex: 1 },
  mvp: { flexDirection: 'row', alignItems: 'center', gap: 14, borderColor: K.primary, borderWidth: 2 },
  mvpLabel: { color: K.primary, fontFamily: F.b, fontSize: 11, letterSpacing: 1 },
  mvpName: { color: C.text, fontFamily: F.xb, fontSize: 20 },
  awardLabel: { color: C.sub, fontFamily: F.b, fontSize: 11, letterSpacing: 1 },
  awardName: { color: C.text, fontFamily: F.b, fontSize: 16 },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 9 },
  logP: { width: 30, color: C.sub, fontFamily: F.b },
});
