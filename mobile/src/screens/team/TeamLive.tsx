import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, dropLastPending, rememberScorerCode, same } from '../../api';
import { permsFor, useAuth } from '../../auth';
import { getPref } from '../../storage';
import { loadTeamSport, playerName, startProblem, teamName } from '../../team/core';
import { Btn, C, F, Field, Muted, Select, Sheet, Status, TIGHT, useLoader, mmss } from '../../ui';
import { useLiveScores } from '../MatchPicker';
import { Icon, Panel } from '../cricket/parts';
import type { Ctx } from './TeamHub';

const B_COLOR = '#EA580C';
const GOAL_SPORTS = ['football', 'hockey', 'handball'];
// clocks: football / handball count up, hockey / basketball count down
const COUNT_UP: Record<string, boolean> = { football: true, handball: true, hockey: false, basketball: false };
const CARDS: Record<string, [string, string][]> = {
  football: [['yellow', 'Yellow'], ['red', 'Red']], hockey: [['green', 'Green (2 min)'], ['yellow', 'Yellow (5 min)'], ['red', 'Red']],
  handball: [['yellow', 'Yellow (warning)'], ['red', 'Red'], ['blue', 'Blue (red + report)']], volleyball: [['yellow', 'Yellow (warning)'], ['red', 'Red (point to opponent)']],
};

/** Everything a sport's live-scoring panel needs from the shared shell. */
export type LiveKit = {
  R: Ctx['R']; K: Ctx['K']; g: any; match: any; d: any; t1: any; t2: any; saving: boolean;
  record: (ev: Record<string, any>) => Promise<boolean>; f: Record<string, any>; setF: (v: Record<string, any>) => void;
  sheet: string | null; setSheet: (v: string | null) => void; details: boolean; setDetails: (v: boolean) => void;
  tn: (id: any) => string; pn: (id: any) => string; squad: (t: any) => string[]; onField: (t: any) => string[];
  chips: (list: string[], val: string, set: (v: string) => void, allowNone?: boolean) => React.ReactNode;
  bigBtn: (t: any, label: string, sub: string, onPress: () => void, disabled?: boolean) => React.ReactNode;
  small: (items: [string, () => void, boolean?][]) => React.ReactNode;
  sideColor: (t: any) => string;
  /** save fields on the match row (e.g. a sport's own match settings) */
  patchMatch: (data: Record<string, any>) => Promise<boolean>;
  /** the match clock (seconds shown) and whether it is running */
  clock: number | null; clockOn: boolean; setClockOn: (on: boolean) => void;
  /** start a period (records it and sets the clock) */
  nextPeriod: (p: number) => void;
};
export type SportPanel = React.ComponentType<{ kit: LiveKit }>;

/** Live scoring shell shared by the team sports (toss, scoreboard, clock, timeline, undo, spectators); each sport supplies its own scoring panel. */
export default function TeamLive({ ctx, matchId, Panel: SportPanelView }: { ctx: Ctx; matchId: any; Panel: SportPanel }) {
  const { R, K, go } = ctx;
  const base = useLoader(() => loadTeamSport(R.id), []);
  const live = useLiveScores(R.id, matchId);
  const auth = useAuth();
  const [view, setView] = useState<'live' | 'log'>('live');
  const [sheet, setSheet] = useState<null | string>(null);
  const [f, setF] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState(false);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [codeTry, setCodeTry] = useState('');
  const [clock, setClock] = useState<number | null>(null);
  const [clockOn, setClockOn] = useState(false);
  useEffect(() => { getPref(`scorer.${matchId}`).then((v) => setSavedCode(v ?? '')); }, [matchId]);
  useEffect(() => { if (!clockOn) return; const t = setInterval(() => setClock((c) => (c == null ? c : COUNT_UP[R.id] ? c + 1 : Math.max(0, c - 1))), 1000); return () => clearInterval(t); }, [clockOn]);

  const d = base.data;
  const match = live.matchRow ?? d?.matches.find((m) => same(m.match_id, matchId));
  const g = useMemo(() => (match && d ? R.state(live.scores, match, d) : null), [live.scores, match, d]);
  const periodLen = (p: number) => {
    const mins = Number(match?.period_minutes) || (R.id === 'basketball' ? (match?.ruleset === 'nba' ? 12 : 10) : Number(R.rules.find((x) => x.key === 'period_minutes')?.def) || 0);
    if (R.id === 'basketball' && p > 4) return (Number(match?.ot_minutes) || 5) * 60;
    if (GOAL_SPORTS.includes(R.id) && p > (g?.x.periods ?? 2) && p < 9) return (R.id === 'handball' ? 5 : 15) * 60;
    return mins * 60;
  };
  // restore the clock from the latest event of this period (another phone / reopening shows the same time)
  useEffect(() => {
    if (!g || clock != null || !(R.id in COUNT_UP)) return;
    const last = [...live.scores].reverse().find((e) => Number(e.period) === g.period && e.clock !== '' && e.clock != null && !isNaN(Number(e.clock)));
    setClock(last ? Number(last.clock) : COUNT_UP[R.id] ? R.clockStart?.(match, g.period) ?? 0 : periodLen(g.period));
  }, [g, clock]);
  useEffect(() => {
    if (!clockOn || clock == null || COUNT_UP[R.id]) return;
    if (clock === 0) { setClockOn(false); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); Alert.alert('Time up', `${g?.periodLabel} is over.`, [{ text: 'Later', style: 'cancel' }, { text: 'Match control', onPress: () => setSheet('control') }]); }
  }, [clock, clockOn]);

  if (!d || !live.loaded) return <ScrollView contentContainerStyle={x.page}><Status loading={base.loading || !live.loaded} error={base.error} onRetry={base.reload} /></ScrollView>;
  if (!match || !g) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;
  const perms = permsFor(auth, d as any);
  const canScore = perms.canScore(match) || (!!match.scorer_code_set && !!savedCode);
  const tn = (id: any) => teamName(d, id), pn = (id: any) => playerName(d, id);
  const t1 = match.team1_id, t2 = match.team2_id;
  const banned = R.banned?.(d, match) ?? {};
  const squad = (t: any) => d.players.filter((p) => same(p.team_id, t) && !banned[String(p.player_id)]).map((p) => String(p.player_id));
  // who is on the pitch: tracked by the engine (line-up → substitutions → sendings-off) when it can, else the squad
  const onField = (t: any): string[] => (g.x.onField ? g.x.onField[String(t)] ?? [] : squad(t).filter((p) => !(g.x.sentOff ?? []).includes(p) && !(g.x.fouledOut ?? []).includes(p)));
  const bench = (t: any, out?: string) => (g.x.onField
    ? squad(t).filter((p) => !onField(t).includes(p) && !(g.x.sentOff ?? []).includes(p) && !(g.x.noReentry && (g.x.off?.[String(t)] ?? []).includes(p)))
    : squad(t).filter((p) => p !== out));
  const level = g.x.agg ? g.x.agg.a === g.x.agg.b : g.a.score === g.b.score;
  /** with a running clock (R.periodEnd), time past the end of the period shows as 45+2 */
  const clockText = (c: number, p: number = g.period) => { if (R.periodEnd && p !== 9) { const end = R.periodEnd(match, p); if (c > end) return `${Math.floor(end / 60)}+${Math.floor((c - end) / 60) + 1}'`; } return mmss(c); };
  const push = (title: string, body: string) => { api.pushSend(R.id, match.match_id, title, body).catch(() => undefined); };
  const patchMatch = async (data: Record<string, any>) => {
    try { const row = await api.update(R.id, 'matches', Number(match.match_id), data); live.setMatchRow(row); return true; }
    catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); return false; }
  };
  const record = async (ev: Record<string, any>) => {
    setSaving(true);
    try {
      const row = { match_id: Number(match.match_id), period: g.period, timestamp: new Date().toISOString(), clock: clock ?? '', ...ev };
      await api.addScore(R.id, row);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const ng = R.state([...live.scores, row], match, d);
      if (ev.kind === 'goal' || ev.kind === 'own_goal') push(`GOAL! ${tn(ev.kind === 'own_goal' ? (same(ev.team, t1) ? t2 : t1) : ev.team)}`, `${tn(t1)} ${ng.a.score}-${ng.b.score} ${tn(t2)}`);
      if (ng.finished && !g.finished) push('Full time', `${tn(t1)} ${ng.a.score}-${ng.b.score} ${tn(t2)}`);
      await live.refresh();
      return true;
    } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); return false; } finally { setSaving(false); }
  };
  const undo = () => Alert.alert('Undo last event?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Undo', style: 'destructive', onPress: async () => {
    try { (live.pending ? await dropLastPending(R.id, match.match_id) : null) ?? (await api.undo(R.id, Number(match.match_id))); await live.refresh(); } catch (e: any) { Alert.alert('Could not undo', e?.message ?? String(e)); }
  } }]);
  const del = (ev: any) => {
    if (!canScore || !ev.ball_uid) return;
    Alert.alert('Delete this event?', 'The score after it is worked out again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api.deleteScore(R.id, Number(match.match_id), ev.ball_uid); await live.refresh(); } catch (e: any) { Alert.alert('Could not delete', e?.message ?? String(e)); } } }]);
  };
  const finish = () => {
    if (R.id === 'basketball' && g.a.score === g.b.score) return Alert.alert('Scores are level', 'Basketball can\'t end level: play overtime (Match control → Overtime).');
    const ko = match.stage === 'KO' || match.extra_time === 'et_so' || match.extra_time === 'so';
    if (GOAL_SPORTS.includes(R.id) && ko && level && !g.x.so?.decided) return Alert.alert('Level in a knockout', `Play ${match.extra_time === 'so' ? '' : 'extra time and then '}the ${g.x.soName.toLowerCase()} (Match control).`);
    Alert.alert('End the match?', `${tn(t1)} ${g.a.score}-${g.b.score} ${tn(t2)}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'End match', style: 'destructive', onPress: async () => { if (await patchMatch({ finished: 'Yes' })) { setClockOn(false); setSheet(null); push('Full time', `${tn(t1)} ${g.a.score}-${g.b.score} ${tn(t2)}`); } } }]);
  };
  const nextPeriod = (p: number) => { const c0 = COUNT_UP[R.id] ? (p === 9 ? 0 : R.clockStart?.(match, p) ?? 0) : periodLen(p); record({ kind: 'period', period: p, clock: c0 }); setClock(c0); setClockOn(false); setSheet(null); };
  const chips = (list: string[], val: string, set: (v: string) => void, allowNone = false) => (
    <View style={x.chips}>
      {allowNone && <Pressable onPress={() => set('')} style={[x.chip, !val && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={[x.chipText, !val && { color: '#fff' }]}>Not sure</Text></Pressable>}
      {list.map((p) => <Pressable key={p} onPress={() => set(p)} style={[x.chip, val === p && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={[x.chipText, val === p && { color: '#fff' }]} numberOfLines={1}>{pn(p)}</Text></Pressable>)}
      {list.length === 0 && <Muted>No players in this squad.</Muted>}
    </View>
  );

  // ---------- toss ----------
  if (!g.started && !g.finished) {
    const avail = [t1, t2].map((t) => (Object.keys(banned).length && squad(t).length < R.squadMin ? `${tn(t)} has only ${squad(t).length} players available (suspensions): at least ${R.squadMin} needed.` : '')).filter(Boolean);
    const why = [startProblem(R, match, d), ...avail].filter(Boolean).join('\n');
    const choices: [string, string][] = R.id === 'volleyball' ? [['serve', 'Serve first'], ['receive', 'Receive first'], ['court', 'Choose the court']]
      : R.id === 'basketball' ? [['ball', 'Jump ball won: first possession']] : R.id === 'softball' ? [['home', 'Bat second (home team)'], ['away', 'Bat first']] : R.tossChoices ?? [['kickoff', 'Take the kick-off / first possession'], ['ends', 'Choose the end']];
    return (
      <ScrollView contentContainerStyle={x.page}>
        <Panel style={{ gap: 10 }}>
          <Text style={x.h}>{tn(t1)} v {tn(t2)}</Text>
          <Muted>{R.rulesSummary(match)}</Muted>
          <Select label={R.id === 'basketball' ? 'Jump ball won by' : 'Toss won by'} value={f.tw ?? ''} onChange={(v) => setF({ tw: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
          {f.tw ? <Select label="Chose to" value={f.tc ?? ''} onChange={(v) => setF({ ...f, tc: v })} options={choices.map(([value, label]) => ({ value, label }))} /> : null}
          {R.id === 'softball' && <Muted>The visiting team ({tn(t1)}) bats first in the top of each inning. Swap the teams in setup if needed.</Muted>}
          {Object.keys(banned).length > 0 && <Muted>Suspended for this match: {Object.entries(banned).map(([p, why2]) => `${pn(p)} (${why2})`).join(', ')}.</Muted>}
          {!!why && <Text style={{ color: C.danger, fontFamily: F.r }}>{why}</Text>}
          <Btn title="Start match" disabled={!canScore || !f.tw || !f.tc || !!why} onPress={async () => {
            const firstServer = R.id === 'volleyball' ? (f.tc === 'receive' ? (same(f.tw, t1) ? t2 : t1) : f.tw) : '';
            if (await patchMatch({ toss_winner: Number(f.tw), toss_choice: f.tc, ...(firstServer ? { first_server: Number(firstServer) } : {}) })) push('Match started', `${tn(t1)} v ${tn(t2)}`);
          }} />
          {!canScore && <Muted>Only the organiser or the assigned scorer can start this match.</Muted>}
          {canScore && <Btn title="Walkover / forfeit" variant="secondary" onPress={() => setSheet('walkover')} />}
        </Panel>
        <Sheet visible={sheet === 'walkover'} onClose={() => setSheet(null)} title="Walkover">
          <Select label="Which team didn't turn up?" value={f.absent ?? ''} onChange={(v) => setF({ ...f, absent: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
          <Btn title="Record walkover" disabled={!f.absent} onPress={async () => { if (await patchMatch({ walkover: 'Yes', walkover_winner: Number(same(f.absent, t1) ? t2 : t1) })) setSheet(null); }} />
        </Sheet>
      </ScrollView>
    );
  }

  const sideColor = (t: any) => (same(t, t1) ? K.primary : B_COLOR);
  const bigBtn = (t: any, label: string, sub: string, onPress: () => void, disabled = false) => (
    <Pressable key={`${t}-${label}`} disabled={disabled || saving} onPress={onPress} style={({ pressed }) => [x.big, { backgroundColor: sideColor(t) }, (disabled || saving) && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
      <Text style={x.bigLabel}>{label}</Text><Text style={x.bigName} numberOfLines={1}>{tn(t)}</Text>{!!sub && <Text style={x.bigSub}>{sub}</Text>}
    </Pressable>
  );
  const small = (items: [string, () => void, boolean?][]) => (
    <View style={x.special}>{items.map(([l, on, dis]) => <Pressable key={l} onPress={on} disabled={!!dis || saving} style={({ pressed }) => [x.spBtn, (dis || saving) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}><Text style={[x.spText, { color: K.primary }]}>{l}</Text></Pressable>)}</View>
  );
  const goalSport = GOAL_SPORTS.includes(R.id);
  const inShootout = goalSport && g.period === 9;
  const kit: LiveKit = { R, K, g, match, d, t1, t2, saving, record, f, setF, sheet, setSheet, details, setDetails, tn, pn, squad, onField, chips, bigBtn, small, sideColor, patchMatch, clock, clockOn, setClockOn, nextPeriod };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        {(live.pending > 0 || !live.online) && <Text style={{ color: C.warn, fontFamily: F.b }}>{live.online ? `Syncing ${live.pending}…` : `Offline · ${live.pending} saved on this phone`}</Text>}
        {!!live.problem && <Text style={{ color: '#DC2626', fontFamily: 'Inter_700Bold' }}>Scores not sent yet: {live.problem} (they stay on this phone)</Text>}
        {/* scoreboard */}
        <View style={[x.board, { backgroundColor: K.dark }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[x.cap, { color: K.darkSub }]}>{g.finished ? 'FULL TIME' : g.periodLabel.toUpperCase()}</Text>
            {!g.finished && <View style={x.livePill}><Text style={x.livePillText}>Live</Text></View>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            {[g.a, g.b].map((s, i) => (
              <React.Fragment key={String(s.id)}>
                {i === 1 && (
                  <View style={{ alignItems: 'center', minWidth: 76 }}>
                    {R.id in COUNT_UP && !g.finished ? <><Text style={x.clock}>{clockText(clock ?? 0)}</Text>{!!g.x.added?.[g.period] && <Text style={[x.cap, { color: '#FDE68A' }]}>+{g.x.added[g.period]} MIN</Text>}{canScore && <Text onPress={() => setClockOn(!clockOn)} style={[x.cap, { color: K.darkSub, marginTop: 4 }]}>{clockOn ? '❚❚ PAUSE' : '▶ START'}</Text>}</>
                      : R.id === 'volleyball' ? <Text style={[x.cap, { color: K.darkSub }]}>SETS</Text> : R.id === 'softball' ? <Text style={[x.cap, { color: K.darkSub }]}>{g.x.outs} OUT{g.x.outs === 1 ? '' : 'S'}</Text> : <Text style={x.cap}>VS</Text>}
                  </View>
                )}
                <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                  <Text style={x.team} numberOfLines={1}>{R.id === 'volleyball' && !g.finished && same(g.x.server, s.id) ? '● ' : ''}{tn(s.id)}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{s.score}</Text>
                  {R.id === 'volleyball' && !g.finished && <Text style={[x.sub, { color: K.darkSub }]}>{s.points} pts this set</Text>}
                  {R.id === 'softball' && <Text style={[x.sub, { color: K.darkSub }]}>H {s.hits} · E {s.errors}</Text>}
                  {R.id === 'basketball' && !g.finished && <Text style={[x.sub, { color: K.darkSub }]}>Team fouls {g.x.teamFouls[String(s.id)]}{g.x.bonus[String(s.id)] ? ' · BONUS' : ''} · TO {g.x.timeoutsLeft[String(s.id)]}</Text>}
                </View>
              </React.Fragment>
            ))}
          </View>
          {g.line.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
              {g.line.map((l, i) => <Text key={i} style={x.lineChip}>{l.label} {l.a}-{l.b === '' ? '·' : l.b}</Text>)}
            </ScrollView>
          )}
          {g.x.agg && <Text style={[x.result, { color: K.darkSub, marginTop: 6 }]}>Aggregate {g.x.agg.a}-{g.x.agg.b}</Text>}
          {inShootout && <Text style={[x.result, { color: '#fff' }]}>{g.x.soName}: {g.x.so.a}-{g.x.so.b}{g.x.so.sudden ? ' · sudden death' : ''}{g.x.so.decided ? ` · ${tn(g.x.so.winner)} win` : ''}</Text>}
          {g.finished && <Text style={x.result}>{g.winnerId != null ? `${tn(g.winnerId)} won` : g.how === 'abandoned' ? 'Abandoned' : 'Draw'} · {g.detail}{g.how === 'short' ? ` · ${tn(g.x.short)} had too few players left` : ''}</Text>}
        </View>
        <View style={x.seg}>
          {([['live', 'Live'], ['log', 'Timeline']] as const).map(([k2, l]) => <Pressable key={k2} onPress={() => setView(k2)} style={[x.segBtn, view === k2 && { backgroundColor: K.primary }]}><Text style={[x.segText, view === k2 && { color: '#fff' }]}>{l}</Text></Pressable>)}
        </View>

        {view === 'live' && g.finished && (
          <Panel style={{ gap: 8 }}><Muted>The match is over.</Muted><Btn title="Match result" onPress={() => go({ name: 'summary', matchId: match.match_id })} />{perms.matchOwner(match) && <Btn title="Reopen match" variant="secondary" onPress={() => patchMatch({ finished: '' })} />}</Panel>
        )}

        {view === 'live' && !g.finished && !canScore && (
          <Panel style={{ gap: 8 }}>
            <Text style={x.h}>Live feed</Text>
            {[...g.log].reverse().slice(0, 10).map((l, i) => <Text key={i} style={{ color: C.text, fontFamily: F.r }}>{l.team != null ? `${tn(l.team)}: ` : ''}{l.text}</Text>)}
            {g.log.length === 0 && <Muted>Waiting for the first event.</Muted>}
            <Muted>Updates every few seconds.</Muted>
            {match.scorer_code_set && (<><Field label="Scorer code" value={codeTry} onChangeText={setCodeTry} keyboardType="number-pad" secureTextEntry /><Btn title="Unlock scoring" disabled={!codeTry.trim()} onPress={async () => { const r = await api.scorerCheck(R.id, Number(match.match_id), codeTry.trim()).catch(() => ({ ok: false })); if (!r.ok) return Alert.alert('Wrong code'); await rememberScorerCode(match.match_id, codeTry.trim()); setSavedCode(codeTry.trim()); }} /></>)}
          </Panel>
        )}

        {view === 'live' && !g.finished && canScore && (
          <>
            {/* the sport's own scoring controls (screens/<sport>/<Sport>Live.tsx) */}
            <SportPanelView kit={kit} />

            <Panel style={x.bottom}>
              {([['rotate-ccw', 'Undo', undo, saving || !live.scores.length], ['clock', 'Timeline', () => setView('log'), false], ['flag', 'Match control', () => setSheet('control'), false]] as [string, string, () => void, boolean][]).map(([ic, l, on, dis]) => (
                <Pressable key={l} onPress={on} disabled={dis} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: dis ? 0.4 : 1 }}><Icon name={ic} size={17} color={K.primary} /><Text style={{ color: C.text, fontFamily: F.m }}>{l}</Text></Pressable>
              ))}
            </Panel>
          </>
        )}

        {view === 'log' && (
          <Panel style={{ gap: 0 }}>
            {g.log.length === 0 && <Muted>Nothing yet.</Muted>}
            {[...g.log].reverse().map((l, i) => (
              <Pressable key={i} disabled={!canScore || !l.event.ball_uid} onPress={() => del(l.event)} style={[{ flexDirection: 'row', gap: 10, paddingVertical: 8 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={{ width: 40, color: K.primary, fontFamily: F.b, fontSize: 12 }}>{l.event.clock !== '' && l.event.clock != null && !isNaN(Number(l.event.clock)) ? clockText(Number(l.event.clock), l.period) : ''}</Text>
                <Text style={{ flex: 1, color: C.text, fontFamily: ['period', 'set', 'half'].includes(l.event.kind) ? F.b : F.r }}>{l.team != null ? `${tn(l.team)}: ` : ''}{l.text}</Text>
              </Pressable>
            ))}
            {canScore && g.log.length > 0 && <Muted>Tap an event to delete it; everything after it is worked out again.</Muted>}
          </Panel>
        )}
      </ScrollView>

      {/* ---------- sheets ---------- */}
      {['card', 'sub', 'miss', 'pc', 'susp', 'timeout', 'foul', 'bscore', 'bmiss', 'bstat', 'vpoint'].map((k2) => (
        <Sheet key={k2} visible={sheet === k2} onClose={() => setSheet(null)} title={({ card: 'Card', sub: 'Substitution', miss: 'Missed penalty', pc: 'Penalty corner', susp: '2-minute suspension', timeout: 'Timeout', foul: 'Foul', bscore: `+${f.points} · ${tn(f.team)}`, bmiss: 'Missed shot', bstat: 'Statistic', vpoint: `Point · ${tn(f.team)}` } as any)[k2]}>
          {!['bscore', 'vpoint'].includes(k2) && <Select label="Team" value={f.team ?? ''} onChange={(v) => v && setF({ ...f, team: v, player: '', in_player: '', out_player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />}
          {k2 === 'card' && <Select label="Card" value={f.color ?? ''} onChange={(v) => v && setF({ ...f, color: v })} options={(CARDS[R.id] ?? CARDS.football).map(([value, label]) => ({ value, label }))} />}
          {k2 === 'foul' && <Select label="Type" value={f.type ?? 'personal'} onChange={(v) => v && setF({ ...f, type: v })} options={[['personal', 'Personal'], ['technical', 'Technical'], ['unsportsmanlike', 'Unsportsmanlike'], ['disqualifying', 'Disqualifying']].map(([value, label]) => ({ value, label }))} />}
          {k2 === 'bmiss' && <Select label="Shot" value={String(f.points ?? 2)} onChange={(v) => v && setF({ ...f, points: Number(v) })} options={[['1', 'Free throw'], ['2', '2-point'], ['3', '3-point']].map(([value, label]) => ({ value, label }))} />}
          {k2 === 'bstat' && <Select label="Statistic" value={f.stat ?? 'reb'} onChange={(v) => v && setF({ ...f, stat: v })} options={[['reb', 'Rebound'], ['ast', 'Assist'], ['stl', 'Steal'], ['blk', 'Block'], ['tov', 'Turnover']].map(([value, label]) => ({ value, label }))} />}
          {k2 === 'vpoint' && <Select label="How" value={f.how ?? ''} onChange={(v) => v && setF({ ...f, how: v })} options={[['attack', 'Attack'], ['block', 'Block'], ['ace', 'Ace'], ['error', 'Opponent error']].map(([value, label]) => ({ value, label }))} />}
          {k2 === 'sub' ? (
            <>
              <Text style={x.label}>Player off</Text>{chips(onField(f.team), f.out_player ?? '', (v) => setF({ ...f, out_player: v }))}
              <Text style={x.label}>Player on</Text>{chips(bench(f.team, f.out_player), f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
              {R.id === 'football' && <Muted>{Number(match.subs_max) || 5} substitutions allowed; {tn(f.team)} have used {(same(f.team, t1) ? g.a : g.b).subs}.</Muted>}
            </>
          ) : k2 === 'pc' || k2 === 'timeout' ? null : (
            <><Text style={x.label}>{k2 === 'vpoint' && f.how === 'error' ? `Player who erred (${tn(same(f.team, t1) ? t2 : t1)}, optional)` : 'Player'}</Text>{chips(k2 === 'vpoint' && f.how === 'error' ? onField(same(f.team, t1) ? t2 : t1) : onField(f.team), f.player ?? '', (v) => setF({ ...f, player: v }), true)}</>
          )}
          {k2 === 'timeout' && R.id === 'handball' && <Muted>3 team timeouts per match, at most 2 in one half. {tn(f.team)} have used {(same(f.team, t1) ? g.a : g.b).timeouts}.</Muted>}
          <Btn title="Save" disabled={saving || (k2 === 'sub' && (!f.out_player || !f.in_player)) || (k2 === 'card' && !f.player && R.id !== 'volleyball') || (k2 === 'timeout' && R.id === 'handball' && (same(f.team, t1) ? g.a : g.b).timeouts >= 3) || (k2 === 'timeout' && R.id === 'basketball' && g.x.timeoutsLeft[String(f.team)] <= 0) || (k2 === 'timeout' && R.id === 'volleyball' && g.x.timeoutsLeft[String(f.team)] <= 0) || (k2 === 'sub' && R.id === 'football' && (same(f.team, t1) ? g.a : g.b).subs >= (Number(match.subs_max) || 5))} onPress={async () => {
            const T = Number(f.team);
            const ev = k2 === 'card' ? { kind: 'card', team: T, player: f.player ?? '', color: f.color } : k2 === 'sub' ? { kind: 'sub', team: T, out_player: f.out_player, in_player: f.in_player }
              : k2 === 'miss' ? { kind: 'miss', team: T, player: f.player ?? '', how: R.id === 'handball' ? '7-m throw' : R.id === 'hockey' ? 'Penalty stroke' : 'Penalty' } : k2 === 'pc' ? { kind: 'pc', team: T } : k2 === 'susp' ? { kind: 'suspension', team: T, player: f.player ?? '' }
              : k2 === 'timeout' ? { kind: 'timeout', team: T } : k2 === 'foul' ? { kind: 'foul', team: T, player: f.player ?? '', type: f.type ?? 'personal' } : k2 === 'bscore' ? { kind: 'score', team: T, player: f.player ?? '', points: f.points }
              : k2 === 'bmiss' ? { kind: 'miss', team: T, player: f.player ?? '', points: f.points ?? 2 } : k2 === 'bstat' ? { kind: 'stat', team: T, player: f.player ?? '', stat: f.stat ?? 'reb' } : { kind: 'rally', winner: T, how: f.how ?? '', player: f.player ?? '' };
            if (await record(ev)) setSheet(null);
          }} />
        </Sheet>
      ))}

      <Sheet visible={sheet === 'control'} onClose={() => setSheet(null)} title="Match control">
        <Muted>{R.rulesSummary(match)}</Muted>
        {goalSport && g.period < g.x.periods && <Btn title={`Start ${g.x.label(g.period + 1)}`} onPress={() => nextPeriod(g.period + 1)} />}
        {goalSport && g.period >= g.x.periods && g.period < g.x.periods + 2 && level && match.extra_time === 'et_so' && <Btn title={`Start ${g.x.label(g.period + 1)}`} onPress={() => nextPeriod(g.period + 1)} />}
        {goalSport && g.period >= g.x.periods && g.period < 9 && level && match.extra_time && match.extra_time !== 'none' && <Btn title={`Start the ${g.x.soName.toLowerCase()}`} onPress={() => nextPeriod(9)} />}
        {R.id === 'basketball' && g.period < 4 && <Btn title={`Start Q${g.period + 1}`} onPress={() => nextPeriod(g.period + 1)} />}
        {R.id === 'basketball' && g.period >= 4 && g.a.score === g.b.score && <Btn title={`Overtime ${g.period - 3}`} onPress={() => nextPeriod(g.period + 1)} />}
        {!['volleyball', 'softball'].includes(R.id) && <Btn title="End match" variant="danger" onPress={finish} />}
        {['volleyball', 'softball'].includes(R.id) && <Muted>The match ends by itself when {R.id === 'volleyball' ? 'a team wins the sets it needs' : 'the innings are complete, a walk-off, or the run-ahead rule'}.</Muted>}
        <Btn title="Abandon match (no result)" variant="secondary" onPress={() => Alert.alert('Abandon?', 'No result.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Abandon', style: 'destructive', onPress: async () => { setSheet(null); await patchMatch({ abandoned: 'Yes' }); } }])} />
      </Sheet>
    </View>
  );
}

export const liveStyles = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 820, alignSelf: 'center' },
  board: { borderRadius: 18, padding: 16 },
  cap: { fontFamily: F.b, fontSize: 12, letterSpacing: 0.8, color: '#fff' },
  livePill: { backgroundColor: 'rgba(239,68,68,0.25)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  livePillText: { color: '#FCA5A5', fontFamily: F.sb, fontSize: 12 },
  team: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  score: { color: '#fff', fontFamily: F.k, fontSize: 54, fontVariant: ['tabular-nums'] },
  sub: { fontFamily: F.r, fontSize: 12 },
  clock: { color: '#fff', fontFamily: F.b, fontSize: 22, fontVariant: ['tabular-nums'] },
  lineChip: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontFamily: F.sb, fontSize: 12 },
  result: { color: '#fff', fontFamily: F.b, fontSize: 15, textAlign: 'center', marginTop: 10 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  label: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, maxWidth: 170 },
  chipText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  big: { flex: 1, borderRadius: 16, paddingVertical: 22, alignItems: 'center', gap: 2 },
  bigLabel: { color: '#fff', fontFamily: F.k, fontSize: 26 },
  bigName: { color: '#fff', fontFamily: F.b, fontSize: 15, maxWidth: '90%' },
  bigSub: { color: 'rgba(255,255,255,0.8)', fontFamily: F.r, fontSize: 12 },
  pt: { flex: 1, borderRadius: 12, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  ptText: { color: '#fff', fontFamily: F.k, fontSize: 22 },
  special: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spBtn: { width: '48.5%', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  spText: { fontFamily: F.sb, fontSize: 14 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  diamond: { width: 78, height: 78 },
  base: { position: 'absolute', width: 24, height: 24, borderWidth: 2, borderColor: '#94A3B8', backgroundColor: '#F1F5F9', transform: [{ rotate: '45deg' }] },
});
const x = liveStyles;
