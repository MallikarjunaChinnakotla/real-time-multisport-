import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { api, OfflineError, same } from '../../api';
import { matchGraphs } from '../../analytics';
import { usePerms } from '../../auth';
import { matchReportHtml, matchReportText } from '../../report';
import { Commentary, InningsCard } from '../CricketScoring';
import { LineChart, OverBars } from './charts';
import {
  byRecent, firstBattingId, matchAwards, matchXI, oversText, Performance, pickMyTeam, playerNameOf, resultText, resultTone, scoreText, shortDate, summarize,
} from '../../cricketData';
import { econ, matchRules, overs, powerplayFor, sr } from '../../scoring';
import { useMyTeamPref } from '../../storage';
import { Btn, C, Columns, F, Field, Muted, SearchSelect, Select, Sheet, Status, TIGHT, useLayout, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Badge, Icon, Panel, teamColor } from './parts';
import { TONE_COLOR } from './Results';

/** One match: final scores, result, Player of the Match, best batsman and best bowler. */
export default function MatchSummary({ matchId, go }: { matchId: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const pref = useMyTeamPref();
  const { wide } = useLayout();
  const shotRef = useRef<any>(null); // the card captured as an image
  const [sharing, setSharing] = useState(false);
  const [tab, setTab] = useState<'summary' | 'card' | 'balls' | 'graphs'>('summary');
  const [potmOpen, setPotmOpen] = useState(false);
  const [potmPick, setPotmPick] = useState('');
  const [reporting, setReporting] = useState(false);
  const [issue, setIssue] = useState({ kind: 'score', text: '' });
  const perms = usePerms(data ?? null);

  const view = useMemo(() => {
    if (!data) return null;
    const match = data.matches.find((m) => same(m.match_id, matchId));
    if (!match) return { missing: true as const };
    const s = summarize(data, match);
    const myTeam = pickMyTeam(data, data.matches.map((m) => summarize(data, m)).sort(byRecent), pref);
    const tName = data.tournaments.find((t) => same(t.tournament_id, match.tournament_id))?.tournament_name;
    const balls = data.scores.filter((b) => same(b.match_id, match.match_id));
    const first = firstBattingId(balls, match);
    return { missing: false as const, s, awards: matchAwards(data, s), myTeamId: myTeam?.team_id, tName, balls, graphs: matchGraphs(balls, match, first), R: matchRules(match) };
  }, [data, matchId, pref]);

  if (!data || !view) return <ScrollView contentContainerStyle={m.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (view.missing) return <ScrollView contentContainerStyle={m.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;

  const { s, awards } = view;
  // Award winners open their profile (old name-only records have no profile).
  const openPlayer = (id: any) => (data.players.some((p) => same(p.player_id, id)) ? () => go({ name: 'player', playerId: id }) : undefined);
  const tone = resultTone(s, view.myTeamId);
  const winner = (id: any) => s.winnerId != null && same(s.winnerId, id);

  const name = (id: any) => playerNameOf(data, id);
  const lefty = (id: any) => data.players.find((p) => same(p.player_id, id))?.batting_style === 'Left-hand bat';

  /** Player of the Match is the organiser's call: approve the suggestion or pick someone else (organiser PIN when one is set). */
  const setPotm = async (id: string) => {
    try {
      if (!perms.canPickPotm(s.match)) return Alert.alert('Organiser or umpire only', 'Only the organiser or an assigned umpire chooses the Player of the Match.');
      await api.update('cricket', 'matches', Number(s.match.match_id), { potm_id: id ? Number(id) : '' });
      setPotmOpen(false);
      reload();
    } catch (e: any) {
      Alert.alert(e instanceof OfflineError ? 'Offline' : 'Could not save', e?.message ?? String(e));
    }
  };

  /** Full report as a PDF (expo-print), then the share sheet to save or send it. */
  const downloadPdf = async () => {
    setSharing(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: matchReportHtml(data, s) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Match report' });
      else Alert.alert('Report saved', uri);
    } catch (e: any) {
      Alert.alert('Could not create the PDF', e?.message ?? String(e));
    } finally {
      setSharing(false);
    }
  };
  const shareText = () => Share.share({ message: matchReportText(data, s) }).catch(() => undefined);

  /** Umpire approval locks the result (only the organiser can still change it). */
  const approve = async (on: boolean) => {
    try {
      await api.update('cricket', 'matches', Number(s.match.match_id), on
        ? { umpire_approved: 'Yes', approved_by: perms.me?.name ?? 'Umpire', approved_at: new Date().toISOString().slice(0, 10) }
        : { umpire_approved: '', approved_by: '', approved_at: '' });
      reload();
    } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); }
  };
  /** Disputes go to the platform admin. */
  const sendIssue = async () => {
    if (!perms.signedIn) return Alert.alert('Sign in first', 'Sign in (Profile → Account) to report a problem.');
    if (issue.text.trim().length < 5) return Alert.alert('Describe the problem', 'A sentence or two helps the admin check it.');
    try {
      await api.addDispute({ sport: 'cricket', match_id: s.match.match_id, kind: issue.kind, text: issue.text.trim() });
      setReporting(false);
      Alert.alert('Reported', 'The platform admin will review it.');
    } catch (e: any) { Alert.alert('Could not send', e?.message ?? String(e)); }
  };

  /** Share the score card as a picture (falls back to text if image sharing isn't available). */
  const share = async () => {
    setSharing(true);
    try {
      const uri = await captureRef(shotRef, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share scorecard' });
      else throw new Error('no image sharing');
    } catch {
      await Share.share({
        message: `${s.first.name} ${scoreText(s.first)} (${oversText(s.first)}) vs ${s.second.name} ${scoreText(s.second)} (${oversText(s.second)})
${resultText(data, s)}${awards.potm ? `
Player of the Match: ${awards.potm.name}` : ''}
- SportsHub`,
      }).catch(() => Alert.alert('Could not share'));
    } finally {
      setSharing(false);
    }
  };

  const scoreCard = (
    <View ref={shotRef} collapsable={false} style={{ backgroundColor: C.bg, borderRadius: 16 }}>
    <Panel style={{ gap: 14 }}>
      <Text style={m.sub}>
        {[view.tName, `Match ${s.match.match_id}`, shortDate(s.match.match_date), s.match.venue].filter(Boolean).join(' · ')}
      </Text>
      {[s.first, s.second].map((side, i) => (
        <View key={String(side.id)} style={m.side}>
          <Badge icon="mci:shield-outline" color={teamColor(side.id)} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[m.team, winner(side.id) && { fontFamily: F.xb }]} numberOfLines={1}>{side.name}</Text>
            <Text style={m.sub}>{i === 0 ? '1st innings' : '2nd innings'} · {oversText(side)}</Text>
          </View>
          <Text maxFontSizeMultiplier={TIGHT} style={[m.bigScore, s.winnerId != null && !winner(side.id) && { color: C.sub }]}>{scoreText(side)}</Text>
        </View>
      ))}
      <View style={[m.banner, { backgroundColor: tone === 'loss' ? C.dangerSoft : tone === 'win' ? C.successSoft : C.primarySoft }]}>
        <Icon name="mci:trophy-outline" size={20} color={tone === 'neutral' ? C.primary : TONE_COLOR[tone]} />
        <Text style={[m.bannerText, { color: tone === 'neutral' ? C.primary : TONE_COLOR[tone] }]}>{resultText(data, s, view.myTeamId)}</Text>
      </View>
      {s.superOver && (
        <Text style={m.sub}>Super Over: {s.superOver.first.name} {scoreText(s.superOver.first)} · {s.superOver.second.name} {scoreText(s.superOver.second)}</Text>
      )}
      {s.toss ? <Text style={m.sub}>{s.toss}</Text> : null}
      {awards.potm ? <Text style={m.sub}>Player of the Match: <Text style={{ color: C.text, fontFamily: F.b }}>{awards.potm.name}</Text></Text> : null}
      <Text style={m.brand}>SPORTS<Text style={{ color: C.primary }}>HUB</Text></Text>
    </Panel>
    </View>
  );

  const awardsBlock = (
    <>
      {awards.potm ? (
        <Panel style={m.potm} onPress={openPlayer(awards.potm.id)}>
          <View style={m.potmIcon}><Icon name="mci:medal" size={30} color={C.onPrimary} /></View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={m.potmLabel}>PLAYER OF THE MATCH</Text>
            <Text style={m.potmName} numberOfLines={1}>{awards.potm.name}</Text>
            <Text style={m.sub} numberOfLines={1}>{[awards.potm.team, potmLine(awards.potm)].filter(Boolean).join(' · ')}</Text>
          </View>
        </Panel>
      ) : (
        <Panel><Muted>No ball-by-ball data for this match, so there are no player awards.</Muted></Panel>
      )}
      {s.match.under_review === 'Yes' && (
        <Panel style={{ borderColor: C.warn, borderWidth: 2 }}><Text style={{ color: C.warn, fontFamily: F.b }}>Under review by the platform admin</Text><Muted>A dispute was raised about this match.</Muted></Panel>
      )}
      {s.status === 'finished' && (
        <Panel style={{ gap: 8 }}>
          <Text style={m.cardTitle}>Umpire approval</Text>
          {s.match.umpire_approved === 'Yes'
            ? <Text style={{ color: C.success, fontFamily: F.b }}>✓ Result approved{s.match.approved_by ? ` by ${s.match.approved_by}` : ''}{s.match.approved_at ? ` on ${s.match.approved_at}` : ''}</Text>
            : <Muted>{s.match.umpire1 || s.match.umpire2 ? `Waiting for ${[s.match.umpire1, s.match.umpire2].filter(Boolean).join(' / ')} to approve.` : 'No umpire assigned.'}</Muted>}
          {s.match.umpire_approved !== 'Yes' && (perms.isUmpire(s.match) || perms.matchOwner(s.match)) && <Btn title="Approve result" onPress={() => approve(true)} />}
          {s.match.umpire_approved === 'Yes' && perms.matchOwner(s.match) && <Btn title="Reopen for corrections" variant="secondary" onPress={() => approve(false)} />}
        </Panel>
      )}
      {awards.potm && s.status === 'finished' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -4 }}>
          <Text style={[m.sub, { flex: 1 }]}>{awards.potmOfficial ? 'Selected by the organiser' : 'Suggested by SportsHub from the scorecard'}</Text>
          {perms.canPickPotm(s.match) && !awards.potmOfficial && <Pressable onPress={() => setPotm(String(awards.potm!.id))} hitSlop={8}><Text style={m.link}>Approve</Text></Pressable>}
          {perms.canPickPotm(s.match) && <Pressable onPress={() => { setPotmPick(''); setPotmOpen(true); }} hitSlop={8}><Text style={m.link}>Change</Text></Pressable>}
        </View>
      )}

      {awards.bestBat?.bat && (
        <AwardCard
          icon="mci:cricket"
          title="Best batsman"
          p={awards.bestBat}
          onPress={openPlayer(awards.bestBat.id)}
          headline={`${awards.bestBat.bat.runs}`}
          headlineSub={`runs off ${awards.bestBat.bat.balls} balls`}
          stats={[
            ['Runs', awards.bestBat.bat.runs],
            ['Balls', awards.bestBat.bat.balls],
            ['Strike rate', sr(awards.bestBat.bat.runs, awards.bestBat.bat.balls)],
            ['4s / 6s', `${awards.bestBat.bat.fours} / ${awards.bestBat.bat.sixes}`],
          ]}
        />
      )}

      {awards.bestBowl?.bowl && (
        <AwardCard
          icon="mci:baseball"
          title="Best bowler"
          p={awards.bestBowl}
          onPress={openPlayer(awards.bestBowl.id)}
          headline={`${awards.bestBowl.bowl.wickets}/${awards.bestBowl.bowl.runs}`}
          headlineSub={`in ${overs(awards.bestBowl.bowl.balls)} overs`}
          stats={[
            ['Wickets', awards.bestBowl.bowl.wickets],
            ['Runs', awards.bestBowl.bowl.runs],
            ['Overs', overs(awards.bestBowl.bowl.balls)],
            ['Economy', econ(awards.bestBowl.bowl.runs, awards.bestBowl.bowl.balls)],
          ]}
        />
      )}

      <Pressable onPress={() => setTab('card')} style={({ pressed }) => [m.fullBtn, pressed && { opacity: 0.8 }]}>
        <Icon name="list" size={20} color={C.text} />
        <Text style={m.fullBtnText}>Full scorecard</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={downloadPdf} disabled={sharing} style={({ pressed }) => [m.fullBtn, { flex: 1 }, (pressed || sharing) && { opacity: 0.8 }]}>
          <Icon name="download" size={18} color={C.text} />
          <Text style={m.fullBtnText}>PDF report</Text>
        </Pressable>
        <Pressable onPress={shareText} style={({ pressed }) => [m.fullBtn, { flex: 1 }, pressed && { opacity: 0.8 }]}>
          <Icon name="message-square" size={18} color={C.text} />
          <Text style={m.fullBtnText}>Share as text</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => { setIssue({ kind: 'score', text: '' }); setReporting(true); }} style={{ alignItems: 'center', paddingVertical: 6 }}>
        <Text style={{ color: C.danger, fontFamily: F.sb }}>Report a problem with this match</Text>
      </Pressable>
      <Pressable onPress={share} disabled={sharing} style={({ pressed }) => [m.fullBtn, { backgroundColor: C.primary, borderColor: C.primary }, (pressed || sharing) && { opacity: 0.8 }]}>
        <Icon name="share-2" size={20} color={C.onPrimary} />
        <Text style={[m.fullBtnText, { color: C.onPrimary }]}>{sharing ? 'Preparing…' : 'Share scorecard'}</Text>
      </Pressable>
    </>
  );

  const { balls, graphs, R } = view;
  const soInnings = [...new Set(balls.filter((b) => Number(b.innings) >= 3).map((b) => Number(b.innings)))].sort((a, b) => a - b);
  const maxOvers = Math.max(0, ...graphs.map((g) => g.cumulative.length));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[m.page, wide && { maxWidth: 1100 }]}>
        <View style={m.tabs}>
          {([['summary', 'Summary'], ['card', 'Scorecard'], ['balls', 'Commentary'], ['graphs', 'Graphs']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[m.tab, tab === k && m.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text maxFontSizeMultiplier={TIGHT} style={[m.tabText, tab === k && { color: C.primary }]}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'summary' && <Columns wide={wide} left={scoreCard} right={awardsBlock} leftFlex={1} />}

        {tab === 'card' && (
          <>
            {[s.first, s.second].map((side, i) => {
              const list = balls.filter((b) => Number(b.innings) < 3 && same(b.batting_team, side.id));
              if (!list.length) return null;
              const other = i === 0 ? s.second.id : s.first.id;
              return <InningsCard key={String(side.id)} title={`${side.name} innings`} balls={list} name={name} bpo={R.bpo} pp={powerplayFor(s.match, same(side.id, s.first.id) ? 1 : 2)} lefty={lefty} xi={matchXI(s.match, side.id)} keeper={String(s.match[`wk_${Number(other)}`] ?? '')} />;
            })}
            {soInnings.map((n) => {
              const list = balls.filter((b) => Number(b.innings) === n);
              return <InningsCard key={n} title={`Super Over ${Math.floor((n - 1) / 2)} · ${data.teams.find((x) => same(x.team_id, list[0]?.batting_team))?.team_name ?? ''}`} balls={list} name={name} bpo={R.bpo} />;
            })}
            {!balls.length && <Panel><Muted>No ball-by-ball data for this match.</Muted></Panel>}
          </>
        )}

        {tab === 'balls' && <Commentary balls={balls} name={name} />}

        {tab === 'graphs' && (
          <>
            <Panel style={{ gap: 10 }}>
              <Text style={m.cardTitle}>Run progression</Text>
              <Muted>Total at the end of each over.</Muted>
              <LineChart
                fromZero decimals={0}
                labels={Array.from({ length: maxOvers }, (_, i) => String(i))}
                series={graphs.map((g, i) => ({ name: data.teams.find((x) => same(x.team_id, g.team))?.team_name ?? `Team ${i + 1}`, values: Array.from({ length: maxOvers }, (_, k) => g.cumulative[k] ?? null) }))}
              />
            </Panel>
            <Panel style={{ gap: 10 }}>
              <Text style={m.cardTitle}>Runs per over</Text>
              <OverBars series={graphs.map((g, i) => ({ name: data.teams.find((x) => same(x.team_id, g.team))?.team_name ?? `Team ${i + 1}`, overs: g.perOver }))} />
            </Panel>
          </>
        )}
      </ScrollView>

      <Sheet visible={reporting} onClose={() => setReporting(false)} title="Report a problem">
        <Select label="What's wrong?" value={issue.kind} onChange={(v) => v && setIssue({ ...issue, kind: v })}
          options={[['score', 'Wrong score'], ['player', 'Wrong player details'], ['fraud', 'Fraud / fake match'], ['conduct', 'Conduct'], ['other', 'Other']].map(([value, label]) => ({ value, label }))} />
        <Field label="Details" value={issue.text} onChangeText={(v) => setIssue({ ...issue, text: v })} multiline placeholder="e.g. Over 14 has a four that was actually a two" style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Btn title="Send to admin" onPress={sendIssue} />
      </Sheet>

      <Sheet visible={potmOpen} onClose={() => setPotmOpen(false)} title="Player of the Match">
        <Muted>Pick the award winner. Sorted by SportsHub's impact score (runs, strike rate, wickets, economy).</Muted>
        <SearchSelect
          label="Player" placeholder="Search player" value={potmPick} onChange={setPotmPick}
          options={[...awards.perfs].sort((a, b) => b.impact - a.impact).map((p) => ({ value: String(p.id), label: p.name, sub: [p.team, potmLine(p)].filter(Boolean).join(' · ') }))}
          empty="No players in this match."
        />
        <Btn title="Save" disabled={!potmPick} onPress={() => setPotm(potmPick)} />
        {awards.potmOfficial && <Btn title="Back to the automatic suggestion" variant="secondary" onPress={() => setPotm('')} />}
      </Sheet>
    </View>
  );
}

const potmLine = (p: Performance) =>
  [
    p.bat && (p.bat.balls > 0 || p.bat.runs > 0) ? `${p.bat.runs} (${p.bat.balls})` : null,
    p.bowl && p.bowl.balls > 0 ? `${p.bowl.wickets}/${p.bowl.runs}` : null,
  ].filter(Boolean).join(' & ');

function AwardCard({ icon, title, p, headline, headlineSub, stats, onPress }: {
  icon: string; title: string; p: Performance; headline: string; headlineSub: string; stats: [string, string | number][]; onPress?: () => void;
}) {
  return (
    <Panel style={{ gap: 14 }} onPress={onPress}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Badge icon={icon} color={teamColor(p.teamId)} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={m.awardLabel}>{title.toUpperCase()}</Text>
          <Text style={m.awardName} numberOfLines={1}>{p.name}</Text>
          {p.team ? <Text style={m.sub} numberOfLines={1}>{p.team}</Text> : null}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text maxFontSizeMultiplier={TIGHT} style={m.headline}>{headline}</Text>
          <Text maxFontSizeMultiplier={TIGHT} style={m.sub}>{headlineSub}</Text>
        </View>
      </View>
      <View style={m.statRow}>
        {stats.map(([label, v], i) => (
          <View key={label} style={[m.stat, i > 0 && m.statLine]}>
            <Text maxFontSizeMultiplier={TIGHT} style={m.statNum}>{v}</Text>
            <Text maxFontSizeMultiplier={TIGHT} style={m.statLabel} numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>
    </Panel>
  );
}

const m = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  sub: { color: C.sub, fontSize: 13, fontFamily: F.r },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  team: { color: C.text, fontSize: 17, fontFamily: F.b },
  bigScore: { color: C.text, fontSize: 28, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  bannerText: { flex: 1, fontSize: 16, fontFamily: F.b },
  potm: { flexDirection: 'row', alignItems: 'center', gap: 14, borderColor: C.primary, borderWidth: 2 },
  potmIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  potmLabel: { color: C.primary, fontSize: 12, fontFamily: F.b, letterSpacing: 1 },
  potmName: { color: C.text, fontSize: 20, fontFamily: F.xb },
  awardLabel: { color: C.sub, fontSize: 11, fontFamily: F.b, letterSpacing: 1 },
  awardName: { color: C.text, fontSize: 17, fontFamily: F.b },
  headline: { color: C.primary, fontSize: 28, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  statRow: { flexDirection: 'row', backgroundColor: C.raised, borderRadius: 12, paddingVertical: 10 },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 2 },
  statLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  statNum: { color: C.text, fontSize: 17, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  statLabel: { color: C.sub, fontSize: 11, fontFamily: F.m },
  fullBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 12, paddingVertical: 14,
    backgroundColor: C.raised, borderWidth: 1, borderColor: C.line,
  },
  fullBtnText: { color: C.text, fontSize: 16, fontFamily: F.b },
  brand: { color: C.faint, fontSize: 12, fontFamily: F.xb, letterSpacing: 1, textAlign: 'right' },
  link: { color: C.primary, fontFamily: F.b, fontSize: 14 },
  cardTitle: { color: C.text, fontSize: 17, fontFamily: F.b },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
});
