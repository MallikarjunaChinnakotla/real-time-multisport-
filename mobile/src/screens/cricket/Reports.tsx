import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { same } from '../../api';
import { playerCode, summarize, teamNameOf } from '../../cricketData';
import {
  comparisonReport, improvementReport, periodReport, periodsWithMatches, playerCareerReport, scoutingReport, teamReport, tournamentFullReport, type Report,
} from '../../insights';
import { matchReportHtml } from '../../report';
import { Btn, C, F, Muted, SearchSelect, Select, Status, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Icon, Panel } from './parts';

export type ReportKind = 'career' | 'match' | 'team' | 'tournament' | 'monthly' | 'annual' | 'compare' | 'improve' | 'scout';
const KINDS: { k: ReportKind; icon: string; title: string; sub: string }[] = [
  { k: 'career', icon: 'user', title: 'Player career report', sub: 'Complete career statistics' },
  { k: 'match', icon: 'clipboard', title: 'Individual match report', sub: 'Detailed match performance' },
  { k: 'team', icon: 'users', title: 'Team report', sub: 'Match history and team performance' },
  { k: 'tournament', icon: 'mci:trophy-outline', title: 'Tournament report', sub: 'Fixtures, results, points and awards' },
  { k: 'monthly', icon: 'calendar', title: 'Monthly report', sub: 'Performance during the month' },
  { k: 'annual', icon: 'bar-chart-2', title: 'Annual report', sub: 'Yearly cricket performance' },
  { k: 'compare', icon: 'git-pull-request', title: 'Player comparison', sub: 'Two-player performance comparison' },
  { k: 'improve', icon: 'trending-up', title: 'Improvement report', sub: 'Strengths and weaknesses' },
  { k: 'scout', icon: 'search', title: 'Scouting report', sub: 'Long-term performance and consistency' },
];

/** Reports & insights: pick a report and its subject, preview the key lines, then share it as a PDF. */
export default function Reports({ kind: initialKind, id: initialId }: { kind?: ReportKind; id?: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [kind, setKind] = useState<ReportKind | null>(initialKind ?? null);
  const [subject, setSubject] = useState(initialId != null ? String(initialId) : '');
  const [other, setOther] = useState('');
  const [period, setPeriod] = useState('');
  const [scope, setScope] = useState<'all' | 'team' | 'player'>('all');
  const [busy, setBusy] = useState(false);

  const periods = useMemo(() => (data ? periodsWithMatches(data) : { months: [], years: [] }), [data]);
  const playerOpts = useMemo(() => (data?.players ?? []).map((p) => ({ value: String(p.player_id), label: p.player_name, sub: [playerCode(p.player_id), data ? teamNameOf(data, p.team_id) : ''].join(' · ') })), [data]);
  const teamOpts = useMemo(() => (data?.teams ?? []).map((t) => ({ value: String(t.team_id), label: t.team_name })), [data]);

  const report: Report | null = useMemo(() => {
    if (!data || !kind) return null;
    try {
      switch (kind) {
        case 'career': return subject ? playerCareerReport(data, subject) : null;
        case 'improve': return subject ? improvementReport(data, subject) : null;
        case 'scout': return subject ? scoutingReport(data, subject) : null;
        case 'team': return subject ? teamReport(data, subject) : null;
        case 'tournament': return subject ? tournamentFullReport(data, subject) : null;
        case 'compare': return subject && other ? comparisonReport(data, subject, other) : null;
        case 'match': {
          const m = data.matches.find((x) => same(x.match_id, subject));
          if (!m) return null;
          const s = summarize(data, m);
          return { title: `${s.first.name} v ${s.second.name} — match report`, summary: [`Match ${m.match_id} · ${m.match_date ?? ''}`], html: matchReportHtml(data, s) };
        }
        case 'monthly': case 'annual': {
          if (!period || (scope !== 'all' && !subject)) return null;
          return periodReport(data, period, { kind: scope, id: subject || undefined });
        }
      }
    } catch (e: any) {
      return { title: 'Report', summary: [`Could not build this report: ${e?.message ?? e}`], html: '' };
    }
    return null;
  }, [data, kind, subject, other, period, scope]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  const pick = (k: ReportKind) => { setKind(k); setSubject(''); setOther(''); setPeriod(''); setScope('all'); };
  const share = async () => {
    if (!report?.html) return;
    setBusy(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: report.html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: report.title });
      else Alert.alert('Report saved', uri);
    } catch (e: any) {
      Alert.alert('Could not create the PDF', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!kind) {
    return (
      <ScrollView contentContainerStyle={x.page}>
        <Muted>Turn everything recorded into a report you can save or share as a PDF.</Muted>
        {KINDS.map((r) => (
          <Panel key={r.k} onPress={() => pick(r.k)} style={x.kind}>
            <View style={x.icon}><Icon name={r.icon} size={20} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={x.title}>{r.title}</Text>
              <Muted>{r.sub}</Muted>
            </View>
            <Icon name="chevron-right" size={18} color={C.sub} />
          </Panel>
        ))}
      </ScrollView>
    );
  }

  const meta = KINDS.find((r) => r.k === kind)!;
  const matchOpts = data.matches.map((m) => summarize(data, m)).filter((s) => s.status !== 'upcoming')
    .sort((a, b) => String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')))
    .map((s) => ({ value: String(s.match.match_id), label: `${s.first.name} v ${s.second.name}`, sub: `${s.match.match_date ?? ''} · #${s.match.match_id}` }));

  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => setKind(null)} hitSlop={8}><Text style={x.back}>‹ All reports</Text></Pressable>
      <Text style={x.h}>{meta.title}</Text>
      <Panel style={{ gap: 10 }}>
        {(kind === 'career' || kind === 'improve' || kind === 'scout') && <SearchSelect label="Player" placeholder="Name or Player ID" value={subject} onChange={setSubject} options={playerOpts} listWhenEmpty={false} empty="No players yet." />}
        {kind === 'compare' && (
          <>
            <SearchSelect label="Player 1" placeholder="Name or Player ID" value={subject} onChange={setSubject} options={playerOpts.filter((o) => o.value !== other)} listWhenEmpty={false} />
            <SearchSelect label="Player 2" placeholder="Name or Player ID" value={other} onChange={setOther} options={playerOpts.filter((o) => o.value !== subject)} listWhenEmpty={false} />
          </>
        )}
        {kind === 'team' && <SearchSelect label="Team" placeholder="Search team" value={subject} onChange={setSubject} options={teamOpts} />}
        {kind === 'tournament' && <SearchSelect label="Tournament" placeholder="Search tournament" value={subject} onChange={setSubject} options={data.tournaments.map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} />}
        {kind === 'match' && <SearchSelect label="Match" placeholder="Search teams" value={subject} onChange={setSubject} options={matchOpts} empty="No matches played yet." />}
        {(kind === 'monthly' || kind === 'annual') && (
          <>
            <Select label={kind === 'monthly' ? 'Month' : 'Year'} value={period} onChange={setPeriod}
              options={(kind === 'monthly' ? periods.months : periods.years).map((v) => ({ value: v, label: kind === 'monthly' ? new Date(`${v}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : v }))}
              empty="No dated matches yet." />
            <Select label="For" value={scope} onChange={(v) => { if (v) { setScope(v as any); setSubject(''); } }} options={[{ value: 'all', label: 'Everyone' }, { value: 'team', label: 'A team' }, { value: 'player', label: 'A player' }]} />
            {scope === 'team' && <SearchSelect label="Team" placeholder="Search team" value={subject} onChange={setSubject} options={teamOpts} />}
            {scope === 'player' && <SearchSelect label="Player" placeholder="Name or Player ID" value={subject} onChange={setSubject} options={playerOpts} listWhenEmpty={false} />}
          </>
        )}
      </Panel>

      {report && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.title}>{report.title}</Text>
          {report.summary.map((l) => <Text key={l} style={x.line}>• {l}</Text>)}
          {'strengths' in report && (
            <>
              {(report as any).strengths.slice(0, 3).map((s: string) => <Text key={s} style={[x.line, { color: C.success }]}>+ {s}</Text>)}
              {(report as any).weaknesses.slice(0, 3).map((s: string) => <Text key={s} style={[x.line, { color: C.danger }]}>− {s}</Text>)}
            </>
          )}
        </Panel>
      )}
      <Btn title={busy ? 'Creating PDF…' : 'Create PDF'} disabled={!report?.html || busy} onPress={share} />
      {!report && <Muted>Choose what the report is about.</Muted>}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontFamily: F.b, fontSize: 16 },
  h: { color: C.text, fontFamily: F.b, fontSize: 20 },
  back: { color: C.primary, fontFamily: F.b },
  line: { color: C.text, fontFamily: F.r, fontSize: 14 },
});
