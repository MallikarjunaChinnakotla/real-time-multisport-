import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { periodsWithMatches, type Report } from '../../insights';
import { kSummary } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { kCareerReport, kComparisonReport, kDefenderReport, kImprovementReport, kMatchReport, kPeriodReport, kRaiderReport, kScoutingReport, kTeamReport, kTournamentReport, reportCsv } from '../../kabaddiReports';
import { Btn, C, F, Muted, SearchSelect, Select, Status, useLoader } from '../../ui';
import { Icon, Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';
import { kMatchReportHtml } from './KabaddiSummary';
import { RED as K } from '../../ui';
import { File, Paths } from 'expo-file-system';

export type KReportKind = 'career' | 'raider' | 'defender' | 'match' | 'team' | 'tournament' | 'monthly' | 'annual' | 'compare' | 'improve' | 'scout';
const KINDS: { k: KReportKind; icon: string; title: string; sub: string }[] = [
  { k: 'career', icon: 'user', title: 'Player report', sub: 'Career raid and tackle statistics' },
  { k: 'raider', icon: 'mci:run-fast', title: 'Raider report', sub: 'Raid success, touch points, bonus points' },
  { k: 'defender', icon: 'mci:shield-outline', title: 'Defender report', sub: 'Tackles, super tackles, success rate' },
  { k: 'match', icon: 'clipboard', title: 'Individual match report', sub: 'Detailed match performance' },
  { k: 'team', icon: 'users', title: 'Team report', sub: 'Match history and team performance' },
  { k: 'tournament', icon: 'mci:trophy-outline', title: 'Tournament report', sub: 'Fixtures, results, points and awards' },
  { k: 'monthly', icon: 'calendar', title: 'Monthly report', sub: 'Performance during the month' },
  { k: 'annual', icon: 'bar-chart-2', title: 'Annual report', sub: 'Yearly kabaddi performance' },
  { k: 'compare', icon: 'git-pull-request', title: 'Player comparison', sub: 'Two-player comparison and head-to-head' },
  { k: 'improve', icon: 'trending-up', title: 'Improvement report', sub: 'Strengths, weaknesses and practice' },
  { k: 'scout', icon: 'search', title: 'Scouting report', sub: 'Long-term performance and consistency' },
];

/** Kabaddi reports: pick, preview, PDF. */
export default function KabaddiReports({ kind: k0, id: id0 }: { kind?: KReportKind; id?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [kind, setKind] = useState<KReportKind | null>(k0 ?? null);
  const [a, setA] = useState(id0 != null ? String(id0) : '');
  const [b, setB] = useState('');
  const [period, setPeriod] = useState('');
  const [scope, setScope] = useState<'all' | 'team' | 'player'>('all');
  const [busy, setBusy] = useState(false);
  const periods = useMemo(() => (data ? periodsWithMatches(data as any) : { months: [], years: [] }), [data]);
  const report: Report | null = useMemo(() => {
    if (!data || !kind) return null;
    try {
      switch (kind) {
        case 'career': return a ? kCareerReport(data, a) : null;
        case 'raider': return a ? kRaiderReport(data, a) : null;
        case 'defender': return a ? kDefenderReport(data, a) : null;
        case 'improve': return a ? kImprovementReport(data, a) : null;
        case 'scout': return a ? kScoutingReport(data, a) : null;
        case 'team': return a ? kTeamReport(data, a) : null;
        case 'tournament': return a ? kTournamentReport(data, a) : null;
        case 'compare': return a && b ? kComparisonReport(data, a, b) : null;
        case 'match': return a ? kMatchReport(data, a, kMatchReportHtml) : null;
        case 'monthly': case 'annual': return period && (scope === 'all' || a) ? kPeriodReport(data, period, { kind: scope, id: a || undefined }) : null;
      }
    } catch (e: any) { return { title: 'Report', summary: [`Could not build: ${e?.message ?? e}`], html: '' }; }
    return null;
  }, [data, kind, a, b, period, scope]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const players = data.players.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: data.teams.find((t) => String(t.team_id) === String(p.team_id))?.team_name }));
  const teams = data.teams.map((t) => ({ value: String(t.team_id), label: t.team_name }));
  const excel = async () => {
    if (!report?.html) return;
    setBusy(true);
    try {
      const f = new File(Paths.cache, `${report.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'kabaddi_report'}.csv`);
      f.create({ overwrite: true });
      await f.write('﻿' + reportCsv(report)); // BOM so Excel reads the UTF-8 correctly
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: report.title });
      else Alert.alert('Saved', f.uri);
    } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } finally { setBusy(false); }
  };
  const pdf = async () => {
    if (!report?.html) return;
    setBusy(true);
    try { const { uri } = await Print.printToFileAsync({ html: report.html }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); else Alert.alert('Saved', uri); }
    catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); } finally { setBusy(false); }
  };
  if (!kind) return (
    <ScrollView contentContainerStyle={x.page}>
      <Muted>Turn everything recorded into a PDF you can save or share.</Muted>
      {KINDS.map((r) => (
        <Panel key={r.k} onPress={() => { setKind(r.k); setA(''); setB(''); setPeriod(''); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={x.icon}><Icon name={r.icon} size={20} color={K.primary} /></View>
          <View style={{ flex: 1 }}><Text style={x.title}>{r.title}</Text><Muted>{r.sub}</Muted></View>
          <Icon name="chevron-right" size={18} color={C.sub} />
        </Panel>
      ))}
    </ScrollView>
  );
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => setKind(null)}><Text style={{ color: K.primary, fontFamily: F.b }}>‹ All reports</Text></Pressable>
      <Text style={x.h}>{KINDS.find((r) => r.k === kind)!.title}</Text>
      <Panel style={{ gap: 10 }}>
        {(kind === 'career' || kind === 'raider' || kind === 'defender' || kind === 'improve' || kind === 'scout' || kind === 'compare') && <SearchSelect label={kind === 'compare' ? 'Player 1' : 'Player'} placeholder="Search player" value={a} onChange={setA} options={players} listWhenEmpty={false} />}
        {kind === 'compare' && <SearchSelect label="Player 2" placeholder="Search player" value={b} onChange={setB} options={players.filter((p) => p.value !== a)} listWhenEmpty={false} />}
        {kind === 'team' && <SearchSelect label="Team" placeholder="Search team" value={a} onChange={setA} options={teams} />}
        {kind === 'tournament' && <SearchSelect label="Tournament" placeholder="Search tournament" value={a} onChange={setA} options={data.tournaments.map((t) => ({ value: String(t.tournament_id), label: t.tournament_name }))} />}
        {kind === 'match' && <SearchSelect label="Match" placeholder="Search teams" value={a} onChange={setA} options={data.matches.map((m) => kSummary(data, m)).filter((s) => s.status !== 'upcoming').map((s) => ({ value: String(s.match.match_id), label: `${s.first.name} v ${s.second.name}`, sub: String(s.match.match_date ?? '') }))} />}
        {(kind === 'monthly' || kind === 'annual') && (
          <>
            <Select label={kind === 'monthly' ? 'Month' : 'Year'} value={period} onChange={setPeriod} options={(kind === 'monthly' ? periods.months : periods.years).map((v) => ({ value: v, label: v }))} empty="No dated matches yet." />
            <Select label="For" value={scope} onChange={(v) => { if (v) { setScope(v as any); setA(''); } }} options={[{ value: 'all', label: 'Everyone' }, { value: 'team', label: 'A team' }, { value: 'player', label: 'A player' }]} />
            {scope === 'team' && <SearchSelect label="Team" placeholder="Search team" value={a} onChange={setA} options={teams} />}
            {scope === 'player' && <SearchSelect label="Player" placeholder="Search player" value={a} onChange={setA} options={players} listWhenEmpty={false} />}
          </>
        )}
      </Panel>
      {report && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.title}>{report.title}</Text>
          {report.summary.map((l) => <Text key={l} style={{ color: C.text, fontFamily: F.r }}>• {l}</Text>)}
          {'strengths' in report && (report as any).strengths.slice(0, 3).map((s: string) => <Text key={s} style={{ color: C.success, fontFamily: F.r }}>+ {s}</Text>)}
          {'weaknesses' in report && (report as any).weaknesses.slice(0, 3).map((s: string) => <Text key={s} style={{ color: C.danger, fontFamily: F.r }}>− {s}</Text>)}
        </Panel>
      )}
      <Btn title={busy ? 'Creating PDF…' : 'Create PDF'} disabled={!report?.html || busy} onPress={pdf} />
      <Btn title="Export to Excel (CSV)" variant="secondary" disabled={!report?.html || busy} onPress={excel} />
      <Muted>The CSV opens in Excel, Google Sheets or Numbers.</Muted>
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontFamily: F.b, fontSize: 16 },
  h: { color: C.text, fontFamily: F.b, fontSize: 20 },
});
