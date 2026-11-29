import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, dropLastPending, rememberScorerCode, same } from '../../api';
import { permsFor, useAuth } from '../../auth';
import { kabaddiState, kStartProblem, kTeamName, MIN_SQUAD, periodLabel, playerStats, totalPts } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { kWinProbability } from '../../kabaddiAnalytics';
import { getPref } from '../../storage';
import { Btn, C, F, Field, Muted, Select, Sheet, Status, TIGHT, useLoader, mmss } from '../../ui';
import { useLiveScores } from '../MatchPicker';
import { Icon, Panel } from '../cricket/parts';
import { MiniTable } from '../cricket/charts';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';
const YELLOW_SECONDS = 120; // a yellow card suspends the player for 2 minutes of match time
const TIMEOUT_SECONDS = 30;
const yes = (v: any) => v === true || String(v ?? '').toLowerCase() === 'yes';
import { Court, TEAM_A, TEAM_B } from './KCourt';

const TACKLES = ['Ankle hold', 'Thigh hold', 'Waist hold', 'Block', 'Dash', 'Chain tackle'];

type Mode = null | 'touch' | 'tackle' | 'defoob';

/** Live kabaddi scoring: raids, tackles, bonus, all outs, do-or-die, cards, subs, timeouts and halves. */
export default function KabaddiScoring({ matchId, go }: { matchId: any; go: (r: KRoute) => void }) {
  const base = useLoader(loadKabaddi, []);
  const live = useLiveScores('kabaddi', matchId);
  const auth = useAuth();
  const [view, setView] = useState<'live' | 'stats' | 'log'>('live');
  const [raider, setRaider] = useState('');
  const [mode, setMode] = useState<Mode>(null);
  const [touches, setTouches] = useState<string[]>([]);
  const [defOob, setDefOob] = useState<string[]>([]);
  const [bonus, setBonus] = useState(false);
  const [tackler, setTackler] = useState('');
  const [assists, setAssists] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | 'technical' | 'card' | 'sub' | 'more' | 'raiderOut' | 'injury' | 'review'>(null);
  const [tackleType, setTackleType] = useState('');
  const [defList, setDefList] = useState(false);
  const [assistList, setAssistList] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Clocks (on this phone): match clock counts down the half; raid clock counts down the raid.
  const [clock, setClock] = useState<number | null>(null);
  const [clockOn, setClockOn] = useState(false);
  const [raidLeft, setRaidLeft] = useState<number | null>(null);
  const [breakLeft, setBreakLeft] = useState<number | null>(null);
  const [timeoutLeft, setTimeoutLeft] = useState<number | null>(null);
  const [editEv, setEditEv] = useState<any>(null);
  const [ef, setEf] = useState<any>({});
  const decidedAsked = useRef('');
  const canScoreRef = useRef(false);
  const finishRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (timeoutLeft == null) return;
    if (timeoutLeft <= 0) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setTimeoutLeft(null); return; }
    const t = setTimeout(() => setTimeoutLeft((v) => (v == null ? v : v - 1)), 1000);
    return () => clearTimeout(t);
  }, [timeoutLeft]);
  useEffect(() => {
    if (breakLeft == null || breakLeft <= 0) return;
    const t = setTimeout(() => setBreakLeft((b) => (b == null ? b : b - 1)), 1000);
    return () => clearTimeout(t);
  }, [breakLeft]);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [codeTry, setCodeTry] = useState('');

  useEffect(() => { getPref(`scorer.${matchId}`).then((v) => setSavedCode(v ?? '')); }, [matchId]);
  useEffect(() => {
    if (!clockOn) return;
    const t = setInterval(() => setClock((c) => (c == null ? c : Math.max(0, c - 1))), 1000);
    return () => clearInterval(t);
  }, [clockOn]);
  useEffect(() => {
    if (raidLeft == null) return;
    if (raidLeft <= 0) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); return; }
    const t = setTimeout(() => setRaidLeft((r) => (r == null ? r : r - 1)), 1000);
    return () => clearTimeout(t);
  }, [raidLeft]);

  const d = base.data;
  const match = live.matchRow ?? d?.matches.find((m) => same(m.match_id, matchId));
  const g = useMemo(() => (match && d ? kabaddiState(live.scores, match, d.players) : null), [live.scores, match, d]);
  const periodLength = (p: number, R0: any) => (p === 8 || p === 9 ? 0 : (p >= 3 ? R0.extraMinutes : R0.halfMinutes) * 60);
  /** Time left as saved with the latest event of the current period (so reopening the screen or a second phone agrees). */
  const savedClock = (gg: any, evs: any[]) => {
    const last = [...evs].reverse().find((e) => (Number(e.period ?? e.half) || 1) === gg.period && e.clock !== '' && e.clock != null && !isNaN(Number(e.clock)));
    return last ? Number(last.clock) : periodLength(gg.period, gg.rules);
  };
  useEffect(() => { if (g && clock == null) setClock(savedClock(g, live.scores)); }, [g, clock, live.scores]);
  useEffect(() => {
    if (!clockOn || clock !== 0 || !g) return;
    setClockOn(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert('Time up', `${periodLabel(g.period)} is over.`, [{ text: 'Later', style: 'cancel' }, { text: 'Match control', onPress: () => setSheet('more') }]);
  }, [clock, clockOn]);
  // Golden raid / tie-breaker raids decided → offer to end the match.
  useEffect(() => {
    if (!g || !d || g.finished || !canScoreRef.current || g.a.score === g.b.score) return;
    const used = (id: any) => (g.shootout[String(id)] ?? []).length;
    const how = g.period === 9 ? 'golden raid' : g.period === 8 && used(g.a.id) >= 5 && used(g.b.id) >= 5 ? 'tie-breaker raids' : '';
    const key = `${g.period}-${g.raids.length}`;
    if (!how || decidedAsked.current === key) return;
    decidedAsked.current = key;
    Alert.alert('Match decided', `${kTeamName(d, g.a.score > g.b.score ? g.a.id : g.b.id)} won the ${how}. End the match now?`, [{ text: 'Not yet', style: 'cancel' }, { text: 'End match', onPress: () => finishRef.current() }]);
  }, [g]);

  if (!d || !live.loaded) return <ScrollView contentContainerStyle={x.page}><Status loading={base.loading || !live.loaded} error={base.error} onRetry={base.reload} /></ScrollView>;
  if (!match || !g) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;

  const perms = permsFor(auth, d as any);
  const canScore = perms.canScore(match) || (!!match.scorer_code_set && !!savedCode);
  canScoreRef.current = canScore;
  const shownClock = canScore ? clock : savedClock(g, live.scores); // spectators: time as of the latest event
  const name = (id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id ?? '');
  const tn = (id: any) => kTeamName(d, id);
  const A = g.sides[String(g.nextRaider)], B = same(g.nextRaider, match.team1_id) ? g.b : g.a;
  const R = g.rules;
  const bonusOn = B.onMat.length >= R.bonusMin;
  const superOn = B.onMat.length <= R.superTackleMax && B.onMat.length > 0;

  const patchMatch = async (data: Record<string, any>) => {
    try { const row = await api.update('kabaddi', 'matches', Number(match.match_id), data); live.setMatchRow(row); return true; }
    catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); return false; }
  };
  const push = (title: string, body: string) => { api.pushSend('kabaddi', match.match_id, title, body).catch(() => undefined); };
  const scoreLine = (gg: any) => `${tn(match.team1_id)} ${gg.a.score} – ${gg.b.score} ${tn(match.team2_id)}`;
  /** Background push for the big moments (only reaches phones that turned alerts on in a full build). */
  const announce = (row: any) => {
    try {
      if (row.kind === 'period') return push(`${periodLabel(row.period)} starts`, scoreLine(g));
      if (row.kind !== 'raid') return;
      const ng = kabaddiState([...live.scores, row], match, d.players);
      const r = ng.raids[ng.raids.length - 1];
      if (!r) return;
      if (r.allOut != null) push('ALL OUT!', `${tn(same(r.allOut, match.team1_id) ? match.team2_id : match.team1_id)} inflict an all out on ${tn(r.allOut)} · ${scoreLine(ng)}`);
      else if (r.superTackle) push('SUPER TACKLE', `${name(r.event.tackler)} stops ${name(r.raider)} · ${scoreLine(ng)}`);
      else if (r.raidPts >= 3) push('SUPER RAID', `${name(r.raider)} scores ${r.raidPts} · ${scoreLine(ng)}`);
    } catch { /* never block scoring */ }
  };
  const record = async (ev: Record<string, any>) => {
    setSaving(true);
    try {
      const row = { match_id: Number(match.match_id), period: g.period, half: g.period, timestamp: new Date().toISOString(), clock: clock ?? '', ...ev };
      await api.addScore('kabaddi', row);
      announce(row);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await live.refresh();
      return true;
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? String(e));
      return false;
    } finally { setSaving(false); }
  };
  const resetRaid = () => { setRaider(''); setMode(null); setTouches([]); setDefOob([]); setBonus(false); setTackler(''); setAssists([]); setRaidLeft(null); setTackleType(''); setDefList(false); setAssistList(false); };
  const saveRaid = async (o: Record<string, any>) => {
    if (!raider) return Alert.alert('Pick the raider', 'Tap the player who went on the raid.');
    const ok = await record({ kind: 'raid', raiding_team: g.nextRaider, raider, ...o });
    if (ok) resetRaid();
  };
  const undo = () => Alert.alert('Undo last event?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Undo', style: 'destructive', onPress: async () => {
      try { (live.pending ? await dropLastPending('kabaddi', match.match_id) : null) ?? (await api.undo('kabaddi', Number(match.match_id))); await live.refresh(); resetRaid(); }
      catch (e: any) { Alert.alert('Could not undo', e?.message ?? String(e)); }
    } },
  ]);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((v) => v !== id) : [...list, id]);
  const level = g.a.score === g.b.score;
  const finish = async () => {
    if (!(await patchMatch({ finished: 'Yes' }))) return;
    setClockOn(false);
    push('Full time', g.a.score === g.b.score ? `${scoreLine(g)} · match tied` : `${tn(g.a.score > g.b.score ? g.a.id : g.b.id)} win · ${scoreLine(g)}`);
  };
  finishRef.current = finish;
  const endMatch = () => {
    if (level && R.tieBreaker !== 'tie' && (g.period < 9 || String(match.stage ?? '') === 'KO')) {
      return Alert.alert('Scores are level', R.tieBreaker === 'extra_time' && g.period < 3 ? 'Play extra time first (then a golden raid if still level).'
        : R.tieBreaker === 'shootout' && g.period < 8 ? 'Play the tie-breaker (5 raids each) first, then a golden raid if still level.' : g.period === 9 ? 'Golden raid: keep raiding alternately until one side scores.' : 'Decide it with a golden raid.');
    }
    Alert.alert('End the match?', `${tn(match.team1_id)} ${g.a.score} – ${g.b.score} ${tn(match.team2_id)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End match', style: 'destructive', onPress: () => finish() },
    ]);
  };
  const nextPeriod = (p: number) => { setBreakLeft(null); record({ kind: 'period', period: p, clock: periodLength(p, R) }); setClock(periodLength(p, R)); setClockOn(false); setSheet(null); };
  const timeoutsLeft = (s: any) => R.timeoutsPerHalf - (s.timeouts[g.period] ?? 0);
  const subsLeft = (s: any) => R.subsPerHalf - (s.subs[g.period] ?? 0);

  // ---------- Toss ----------
  if (!g.started && !g.finished) {
    return (
      <ScrollView contentContainerStyle={x.page}>
        <Panel style={{ gap: 10 }}>
          <Text style={x.h}>Toss</Text>
          <Select label="Toss won by" value={form.tw ?? ''} onChange={(v) => setForm({ ...form, tw: v })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
          {form.tw ? <Select label="Chose to" value={form.td ?? ''} onChange={(v) => setForm({ ...form, td: v })} options={[{ value: 'raid', label: 'Raid first' }, { value: 'court', label: 'Choose court side' }]} /> : null}
          <Muted>The toss winner either raids first or picks the court; in the 2nd half the other team raids first.</Muted>
          {(() => {
            const why = kStartProblem(match, d.players, tn);
            return why ? (
              <View style={{ gap: 6, backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12 }}>
                <Text style={{ color: C.danger, fontFamily: F.b }}>Can't start yet</Text>
                <Text style={{ color: C.danger, fontFamily: F.r }}>{why}</Text>
                <Muted>Add players on each team's page (Teams → team → Add Player). Every kabaddi team needs at least {MIN_SQUAD}.</Muted>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[match.team1_id, match.team2_id].filter((tid) => d.players.filter((p) => same(p.team_id, tid)).length < MIN_SQUAD).map((tid) => (
                    <Btn key={String(tid)} title={`Add players: ${tn(tid)}`} variant="secondary" onPress={() => go({ name: 'team', teamId: tid })} style={{ flex: 1 }} />
                  ))}
                </View>
              </View>
            ) : null;
          })()}
          <Btn title="Start match" disabled={!form.tw || !form.td || !canScore || !!kStartProblem(match, d.players, tn)} onPress={async () => { if (await patchMatch({ toss_winner: Number(form.tw), toss_decision: form.td })) push('Match started', `${tn(match.team1_id)} v ${tn(match.team2_id)} · ${tn(form.tw)} won the toss`); }} />
          {!canScore && <Muted>Only the organiser or the assigned scorer can start this match.</Muted>}
        </Panel>
      </ScrollView>
    );
  }

  const chip = (id: string, on: boolean, onPress: () => void, sub?: string) => (
    <Pressable key={id} onPress={onPress} style={[x.pchip, on && x.pchipOn]}>
      <Text style={[x.pchipText, on && { color: K.onPrimary }]} numberOfLines={1}>{name(id)}</Text>
      {sub ? <Text style={[x.pchipSub, on && { color: K.onPrimary }]}>{sub}</Text> : null}
    </Pressable>
  );
  const stats = playerStats({ matches: [match], scores: live.scores, players: d.players });
  const court = () => {
    const swap = g.period === 2 || g.period === 4;
    const L = swap ? g.b : g.a, Rt = swap ? g.a : g.b;
    return <Court left={{ name: tn(L.id), color: same(L.id, match.team1_id) ? TEAM_A : TEAM_B, ids: L.onMat }} right={{ name: tn(Rt.id), color: same(Rt.id, match.team1_id) ? TEAM_A : TEAM_B, ids: Rt.onMat }} raider={raider || undefined} raiderSide={raider ? (same(L.id, g.nextRaider) ? 'left' : 'right') : undefined} names={name} />;
  };
  const nowClock = shownClock ?? 0;
  const suspensions = [...g.a.suspended.map((p: any) => ({ ...p, team: g.a.id })), ...g.b.suspended.map((p: any) => ({ ...p, team: g.b.id }))].map((p: any) => ({
    ...p, left: p.color === 'yellow' && p.clock != null ? Math.max(0, YELLOW_SECONDS - (p.period === g.period ? p.clock - nowClock
      : p.clock + [1, 2, 3, 4].filter((q) => q > p.period && q < g.period).reduce((n, q) => n + periodLength(q, R), 0) + (periodLength(g.period, R) - nowClock))) : null,
  }));
  const usedTB = (id: any) => (g.shootout[String(id)] ?? []) as string[];
  const raiderPool = A.onMat.filter((id: string) => g.period !== 8 || !usedTB(A.id).includes(id));
  const teamPlayers = (tid: any) => {
    const sevenKey = same(tid, match.team1_id) ? 'team1_seven' : 'team2_seven', subKey = same(tid, match.team1_id) ? 'team1_subs' : 'team2_subs';
    const extra = String(match[sevenKey] ?? '').split(',').concat(String(match[subKey] ?? '').split(',')).filter(Boolean);
    return d.players.filter((p) => same(p.team_id, tid) || extra.includes(String(p.player_id))).map((p) => String(p.player_id));
  };
  const openEdit = (ev: any) => {
    if (!canScore) return;
    if (!ev.ball_uid) return Alert.alert('Older event', 'This event was saved before editing existed. Use Undo for the latest event.');
    if (live.pending > 0) return Alert.alert('Still syncing', 'Wait until every event is sent, then edit.');
    const outcome = yes(ev.tackled) ? 'tackle' : yes(ev.raider_oob) ? 'raiderOut' : String(ev.touches ?? '') ? 'touch' : String(ev.def_oob ?? '') ? 'defOut' : yes(ev.bonus) ? 'bonus' : 'empty';
    setEf({ raider: String(ev.raider ?? ''), outcome, touches: String(ev.touches ?? '').split(',').filter(Boolean), defOob: String(ev.def_oob ?? '').split(',').filter(Boolean), bonus: yes(ev.bonus), tackler: String(ev.tackler ?? '') });
    setEditEv(ev);
  };
  const saveEdit = async () => {
    const o = ef.outcome;
    const patch = {
      raider: ef.raider, touches: o === 'touch' ? ef.touches.join(',') : '', def_oob: o === 'touch' || o === 'defOut' ? ef.defOob.join(',') : '',
      bonus: o === 'bonus' || ((o === 'touch' || o === 'tackle') && ef.bonus) ? 'Yes' : 'No', tackled: o === 'tackle' ? 'Yes' : '', tackler: o === 'tackle' ? ef.tackler : '',
      raider_oob: o === 'raiderOut' ? 'Yes' : '', assists: o === 'tackle' ? editEv.assists ?? '' : '',
    };
    try { await api.updateScore('kabaddi', Number(match.match_id), editEv.ball_uid, patch); setEditEv(null); await live.refresh(); }
    catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); }
  };
  const deleteEv = (ev: any) => Alert.alert('Delete this event?', 'Scores, outs and revivals after it are worked out again.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { try { await api.deleteScore('kabaddi', Number(match.match_id), ev.ball_uid); setEditEv(null); await live.refresh(); } catch (e: any) { Alert.alert('Could not delete', e?.message ?? String(e)); } } },
  ]);
  const banners = (
    <>
      {timeoutLeft != null && <View style={x.banner}><Icon name="clock" size={16} color="#fff" /><Text style={x.bannerText}>Timeout · {mmss(timeoutLeft)}</Text><Text onPress={() => setTimeoutLeft(null)} style={[x.bannerText, { opacity: 0.8 }]}>Resume</Text></View>}
      {suspensions.map((p) => (
        <View key={p.id} style={[x.banner, { backgroundColor: p.color === 'red' ? '#991B1B' : '#A16207' }]}>
          <Icon name="square" size={16} color="#fff" />
          <Text style={x.bannerText} numberOfLines={1}>{name(p.id)} ({tn(p.team)}) · {p.color === 'red' ? 'red card, off for the match' : p.left != null ? (p.left > 0 ? `back in ${mmss(p.left)}` : 'suspension over') : 'yellow card, 2 min'}</Text>
          {canScore && p.color === 'yellow' && (p.left == null || p.left <= 0) && <Text onPress={() => record({ kind: 'return', team: Number(p.team), player: p.id })} style={[x.bannerText, { textDecorationLine: 'underline' }]}>Returns</Text>}
        </View>
      ))}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        {(live.pending > 0 || !live.online) && <Text style={x.offline}>{live.online ? `Syncing ${live.pending}…` : `Offline · ${live.pending} saved on this phone`}</Text>}
        {!!live.problem && <Text style={{ color: '#DC2626', fontFamily: 'Inter_700Bold' }}>Scores not sent yet: {live.problem} (they stay on this phone)</Text>}
        {/* Scoreboard */}
        <View style={x.board}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={x.period}>{g.finished ? (g.noResult ? 'ABANDONED' : 'FULL TIME') : breakLeft != null ? `HALF-TIME BREAK · ${mmss(breakLeft)}` : periodLabel(g.period).replace('1st', 'First').replace('2nd', 'Second').toUpperCase()}</Text>
            {!g.finished && <View style={x.livePill}><Text style={x.livePillText}>Live</Text></View>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            <View style={x.side}>
              <Icon name="mci:shield-outline" size={32} color="#fff" />
              <Text style={x.team} numberOfLines={1}>{tn(g.a.id)}</Text>
              <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{g.a.score}</Text>
            </View>
            <View style={{ alignItems: 'center', minWidth: 76 }}>
              {!g.finished ? (
                <>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.clock}>{g.period === 8 ? 'TB' : mmss(shownClock ?? 0)}</Text>
                  <Text style={x.matText}>Time left</Text>
                </>
              ) : <Text style={x.matText}>VS</Text>}
            </View>
            <View style={x.side}>
              <Icon name="mci:shield-outline" size={32} color="#93C5FD" />
              <Text style={x.team} numberOfLines={1}>{tn(g.b.id)}</Text>
              <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{g.b.score}</Text>
            </View>
          </View>
          {!g.finished && (
            <>
              <View style={x.boardLine} />
              {canScore ? (
                <Pressable onPress={() => setClockOn(!clockOn)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }} accessibilityRole="button">
                  <Icon name={clockOn ? 'pause-circle' : 'play-circle'} size={18} color="#fff" />
                  <Text style={{ color: '#fff', fontFamily: F.sb }}>{clockOn ? 'Pause match' : clock === R.halfMinutes * 60 ? 'Start match clock' : 'Resume match'}</Text>
                </Pressable>
              ) : null}
              {g.raids.length > 0 && (() => {
                const pa = Math.min(99, Math.max(1, Math.round(kWinProbability(g, match.team1_id) * 100)));
                return (
                  <View style={{ marginTop: 10, gap: 4 }}>
                    <View style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' }}>
                      <View style={{ flex: pa, backgroundColor: '#fff' }} /><View style={{ flex: 100 - pa, backgroundColor: '#93C5FD' }} />
                    </View>
                    <Text style={[x.matText, { textAlign: 'center' }]}>Win probability (est.) {pa}% – {100 - pa}%</Text>
                  </View>
                );
              })()}
            </>
          )}
          {g.finished && <Text style={x.result}>{g.noResult ? 'No result' : g.winnerId == null ? 'Match tied' : `${tn(g.winnerId)} won by ${g.margin}`}</Text>}
        </View>

        <View style={x.seg}>
          {([['live', 'Live'], ['stats', 'Stats'], ['log', 'Raid history']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setView(k)} style={[x.segBtn, view === k && x.segOn]}><Text style={[x.segText, view === k && { color: K.onPrimary }]}>{l}</Text></Pressable>
          ))}
        </View>

        {view === 'live' && g.finished && (
          <Panel style={{ gap: 8 }}>
            <Muted>The match is over.</Muted>
            <Btn title="Match summary" onPress={() => go({ name: 'summary', matchId: match.match_id })} />
            {perms.matchOwner(match) && <Btn title="Reopen match" variant="secondary" onPress={() => patchMatch({ finished: '' })} />}
          </Panel>
        )}

        {view === 'live' && !g.finished && !canScore && (
          <>
            {banners}
            <Panel style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[x.cap, { flex: 1 }]}>NEXT RAID · {tn(g.nextRaider).toUpperCase()}</Text>
                <Text style={{ color: K.primary, fontFamily: F.sb }}>Raid #{g.raidNo}</Text>
              </View>
              {g.period === 8 && <Text style={x.tag}>Tie-breaker raid {usedTB(g.nextRaider).length + 1} of 5</Text>}
              {g.doOrDieNext && <Text style={x.dod}>Do-or-die raid</Text>}
              {g.log.length > 0 && <Text style={{ color: C.text, fontFamily: F.m }}>Last: {g.log[g.log.length - 1].event.kind === 'raid' ? `${name(g.log[g.log.length - 1].event.raider)}: ` : ''}{g.log[g.log.length - 1].text}</Text>}
            </Panel>
            <Text style={x.h}>Players on court</Text>
            <Panel>{court()}</Panel>
            <Text style={x.h}>Live feed</Text>
            <Panel style={{ gap: 0, paddingVertical: 6 }}>
              {g.log.length === 0 && <Muted>Waiting for the first raid.</Muted>}
              {[...g.log].reverse().slice(0, 8).map((l, i) => (
                <View key={i} style={[x.logRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                  <Text style={x.logP}>{l.period === 9 ? 'GR' : l.period === 8 ? 'TB' : `H${l.period}`}</Text>
                  <Text style={[x.logT, { flex: 1 }]}>{l.event.kind === 'raid' ? `${name(l.event.raider)} (${tn(l.team)}): ` : l.team != null ? `${tn(l.team)}: ` : ''}{l.text}</Text>
                </View>
              ))}
              <Muted>Updates every few seconds.</Muted>
            </Panel>
          <Panel style={{ gap: 8 }}>
            <Text style={x.h}>Scorer only</Text>
            <Muted>{perms.signedIn ? 'Only the organiser or the assigned scorer can score this match.' : 'Sign in (Profile → Account) as the scorer or organiser to score.'} Everyone else can follow along.</Muted>
            {match.scorer_code_set && (
              <>
                <Field label="Scorer code" value={codeTry} onChangeText={setCodeTry} keyboardType="number-pad" secureTextEntry />
                <Btn title="Unlock scoring" disabled={!codeTry.trim()} onPress={async () => {
                  const r = await api.scorerCheck('kabaddi', Number(match.match_id), codeTry.trim()).catch(() => ({ ok: false }));
                  if (!r.ok) return Alert.alert('Wrong code');
                  await rememberScorerCode(match.match_id, codeTry.trim()); setSavedCode(codeTry.trim());
                }} />
              </>
            )}
          </Panel>
          </>
        )}

        {view === 'live' && !g.finished && canScore && live.scores.length === 0 && !!kStartProblem(match, d.players, tn) && (
          <Panel style={{ gap: 8, borderColor: C.danger }}>
            <Text style={{ color: C.danger, fontFamily: F.b, fontSize: 16 }}>Can't start scoring yet</Text>
            <Text style={{ color: C.danger, fontFamily: F.r }}>{kStartProblem(match, d.players, tn)}</Text>
            {[match.team1_id, match.team2_id].filter((tid) => d.players.filter((p) => same(p.team_id, tid)).length < MIN_SQUAD).map((tid) => (
              <Btn key={String(tid)} title={`Add players: ${tn(tid)}`} variant="secondary" onPress={() => go({ name: 'team', teamId: tid })} />
            ))}
          </Panel>
        )}

        {view === 'live' && !g.finished && canScore && !(live.scores.length === 0 && !!kStartProblem(match, d.players, tn)) && (
          <>
            {banners}
            {/* Current raider */}
            <Panel style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[x.cap, { flex: 1 }]}>CURRENT RAIDER · {tn(g.nextRaider).toUpperCase()}{g.period === 8 ? ` · TIE-BREAKER ${Math.min(5, usedTB(g.nextRaider).length + 1)}/5` : ''}</Text>
                <Text style={{ color: K.primary, fontFamily: F.sb }}>Raid #{g.raidNo}</Text>
              </View>
              {raider ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={x.rAv}><Icon name="user" size={24} color={K.primary} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={x.rName} numberOfLines={1}>{name(raider)}</Text>
                    <Text style={x.rSub}>{tn(g.nextRaider)} · {stats[raider]?.raidPts ?? 0} raid points{!mode ? '  ' : ''}{!mode ? <Text onPress={() => { setRaider(''); setRaidLeft(null); }} style={{ color: K.primary, fontFamily: F.sb }}>Change</Text> : null}</Text>
                  </View>
                  <Pressable onPress={() => setRaidLeft(R.raidSeconds)} style={[x.timer, raidLeft != null && raidLeft <= 5 && { backgroundColor: '#FDE2E2' }]} accessibilityLabel="Raid timer, tap to restart">
                    <Text maxFontSizeMultiplier={TIGHT} style={x.timerNum}>{raidLeft ?? R.raidSeconds}s</Text>
                    <Text style={x.timerLbl}>Raid timer</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <Muted>Tap the player going on the raid (the raid timer starts).</Muted>
                  <View style={x.chips}>{raiderPool.map((id: string) => chip(id, false, () => { setRaider(id); setRaidLeft(R.raidSeconds); }))}</View>
                  {raiderPool.length === 0 && <Muted>{g.period === 8 ? (usedTB(A.id).length >= 5 ? `${tn(A.id)} have had their 5 tie-breaker raids.` : 'Every player has raided once.') : 'No one on the mat.'}</Muted>}
                  {g.period === 8 && <Muted>Tie-breaker: 5 raids each by different raiders. Nobody goes out and there is no revival or all out.</Muted>}
                </>
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {g.doOrDieNext && <Text style={x.dod}>Do-or-die raid</Text>}
                <Text style={[x.tag, { color: bonusOn ? C.success : C.sub }]}>Bonus line {bonusOn ? 'active' : `off (needs ${R.bonusMin}+ defenders)`}</Text>
                {superOn && <Text style={[x.tag, { color: TEAM_B }]}>Super tackle on</Text>}
              </View>
            </Panel>

            {/* Players on court (teams switch ends at half-time) */}
            <Text style={x.h}>Players on court</Text>
            <Panel>{court()}</Panel>

            {!mode && (
              <>
                <Text style={x.h}>Record raid outcome</Text>
                {!raider && <Muted>Pick the raider first.</Muted>}
                <View style={x.grid}>
                  <Outcome label="Successful Raid" icon="check-circle" fg="#15803D" bg="#E8F5EC" onPress={() => setMode('touch')} disabled={!raider || saving} />
                  <Outcome label="Empty Raid" icon="mci:circle" fg="#64748B" bg={C.card} sub={g.doOrDieNext ? 'Do-or-die: raider out' : undefined} onPress={() => saveRaid({})} disabled={!raider || saving} />
                  <Outcome label="Successful Tackle" icon="mci:shield-check-outline" fg={TEAM_B} bg="#EFF6FF" sub={superOn ? 'Super tackle +2' : undefined} onPress={() => setMode('tackle')} disabled={!raider || saving} />
                  <Outcome label="Raider Out" icon="x-circle" fg="#B91C1C" bg="#FEF2F2" sub="Boundary / time / cant" onPress={() => setSheet('raiderOut')} disabled={!raider || saving} />
                </View>

                <Text style={x.h}>Special events</Text>
                <View style={x.special}>
                  {([
                    ['Bonus Point', () => saveRaid({ bonus: 'Yes' }), !raider || !bonusOn],
                    ['Technical Point', () => { setForm({ team: String(match.team1_id), points: '1' }); setSheet('technical'); }, false],
                    ['Super Tackle', () => setMode('tackle'), !raider || !superOn],
                    ['All Out', () => Alert.alert('All out', `${tn(B.id)} has ${B.onMat.length} on the mat. Putting all of them out is an ALL OUT: +${R.allOutPoints} to ${tn(A.id)} and the whole team comes back. The app adds it automatically when the last defender goes out.`), false],
                    ['Substitution', () => { setForm({ team: String(match.team1_id) }); setSheet('sub'); }, false],
                    ['Timeout', () => { setForm({ team: String(g.nextRaider) }); setSheet('more'); }, false],
                    ['Card', () => { setForm({ team: String(match.team1_id), color: 'green' }); setSheet('card'); }, false],
                    ['Defender Out', () => setMode('defoob'), !raider],
                    ['Injury', () => { setForm({ team: String(match.team1_id) }); setClockOn(false); setSheet('injury'); }, false],
                    ['Review', () => { setForm({ team: String(match.team1_id), outcome: 'stands' }); setSheet('review'); }, false],
                  ] as [string, () => void, boolean][]).map(([l, on, dis]) => (
                    <Pressable key={l} onPress={on} disabled={dis || saving} style={({ pressed }) => [x.spBtn, (dis || saving) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}>
                      <Text maxFontSizeMultiplier={TIGHT} style={x.spText} numberOfLines={1}>{l}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {mode === 'touch' && (
              <>
                <Text style={x.h}>Successful raid</Text>
                <Panel style={{ gap: 10 }}>
                  <Text style={x.cap}>RAIDER</Text>
                  <Text style={x.rName}>{name(raider)}</Text>
                  <View style={x.hr} />
                  <Text style={x.sub2}>Select defenders eliminated</Text>
                  {B.onMat.map((id: string) => <Check key={id} label={name(id)} on={touches.includes(id)} onPress={() => { toggle(touches, setTouches, id); setDefOob(defOob.filter((v) => v !== id)); }} />)}
                  {B.onMat.length > touches.length && (
                    <>
                      <Text style={[x.sub2, { marginTop: 4 }]}>Defenders out of bounds (optional)</Text>
                      <View style={x.chips}>{B.onMat.filter((id: string) => !touches.includes(id)).map((id: string) => chip(id, defOob.includes(id), () => toggle(defOob, setDefOob, id)))}</View>
                    </>
                  )}
                  <View style={x.hr} />
                  <Check label={bonusOn ? 'Referee awarded bonus point' : `Bonus point (needs ${R.bonusMin}+ defenders)`} on={bonus} disabled={!bonusOn} onPress={() => setBonus(!bonus)} />
                </Panel>
                <View style={x.sum}>
                  {[['Touch points', touches.length], ['Bonus point', bonus ? 1 : 0], ...(defOob.length ? [['Defenders out of bounds', defOob.length]] : [])].map(([l, v]) => (
                    <View key={String(l)} style={x.sumRow}><Text style={x.sumL}>{l}</Text><Text style={x.sumV}>{v}</Text></View>
                  ))}
                  <View style={x.boardLine} />
                  <View style={[x.sumRow, { alignItems: 'center' }]}><Text style={[x.sumL, { color: '#fff', fontFamily: F.b }]}>Team points earned</Text><Text maxFontSizeMultiplier={TIGHT} style={x.sumBig}>+{touches.length + defOob.length + (bonus ? 1 : 0)}</Text></View>
                  <Text style={x.sumL}>{touches.length + defOob.length ? `${touches.length + defOob.length} ${tn(g.nextRaider)} player(s) revive. Bonus points never revive.` : 'Bonus only: no revival.'}{B.onMat.length && touches.length + defOob.length >= B.onMat.length ? ` ALL OUT +${R.allOutPoints}.` : ''}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn title="Cancel" variant="secondary" onPress={() => setMode(null)} style={{ flex: 1 }} />
                  <Btn title="Confirm raid" disabled={(!touches.length && !defOob.length && !bonus) || saving} onPress={() => saveRaid({ touches: touches.join(','), def_oob: defOob.join(','), bonus: bonus ? 'Yes' : 'No' })} style={{ flex: 2 }} />
                </View>
              </>
            )}

            {mode === 'tackle' && (
              <>
                <Text style={x.h}>Successful tackle</Text>
                <Panel style={{ gap: 10 }}>
                  <Text style={x.cap}>RAIDER ELIMINATED</Text>
                  <Text style={x.rName}>{name(raider)}</Text>
                  <View style={x.hr} />
                  <Text style={x.cap}>PRIMARY DEFENDER</Text>
                  <Pressable onPress={() => setDefList(!defList)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="user" size={18} color={K.primary} />
                    <Text style={[x.rName, { flex: 1, fontSize: 16 }]}>{tackler ? name(tackler) : 'Choose defender'}</Text>
                    <Icon name={defList ? 'chevron-up' : 'chevron-down'} size={18} color={C.sub} />
                  </Pressable>
                  {(defList || !tackler) && <View style={x.chips}>{B.onMat.map((id: string) => chip(id, tackler === id, () => { setTackler(id); setAssists(assists.filter((v) => v !== id)); setDefList(false); }))}</View>}
                  <Text style={x.cap}>SELECT TACKLE TYPE</Text>
                  <View style={x.ttGrid}>
                    {TACKLES.map((t) => (
                      <Pressable key={t} onPress={() => setTackleType(tackleType === t ? '' : t)} style={[x.tt, tackleType === t && x.ttOn]}>
                        <Text style={[x.ttText, tackleType === t && { color: K.primary }]}>{t}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={x.hr} />
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[x.sub2, { flex: 1, fontFamily: F.r, color: C.sub }]}>Assisting defenders{assists.length ? `: ${assists.map(name).join(', ')}` : ''}</Text>
                    <Text onPress={() => setAssistList(!assistList)} style={{ color: K.primary, fontFamily: F.sb }}>{assistList ? 'Done' : '+ Add'}</Text>
                  </View>
                  {assistList && <View style={x.chips}>{B.onMat.filter((id: string) => id !== tackler).map((id: string) => chip(id, assists.includes(id), () => toggle(assists, setAssists, id)))}</View>}
                  {bonusOn && <Check label="Raider got the bonus before being caught" on={bonus} onPress={() => setBonus(!bonus)} />}
                </Panel>
                <View style={x.superBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.text, fontFamily: F.b, fontSize: 16 }}>{superOn ? 'Super Tackle' : 'Tackle'}</Text>
                    <Muted>{superOn ? `Only ${B.onMat.length} defenders on court · one player revives` : `${B.onMat.length} defenders on court`}</Muted>
                  </View>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.superPts}>+{superOn ? 2 : 1}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn title="Cancel" variant="secondary" onPress={() => setMode(null)} style={{ flex: 1 }} />
                  <Btn title="Confirm tackle" disabled={saving} onPress={() => saveRaid({ tackled: 'Yes', tackler, assists: assists.join(','), bonus: bonus ? 'Yes' : 'No', tackle_type: tackleType })} style={{ flex: 2 }} />
                </View>
              </>
            )}

            {mode === 'defoob' && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>Defender out of bounds</Text>
                <Muted>Each defender who stepped out is out, and the raiding team gets a point for each.</Muted>
                <View style={x.chips}>{B.onMat.map((id: string) => chip(id, defOob.includes(id), () => toggle(defOob, setDefOob, id)))}</View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn title="Cancel" variant="secondary" onPress={() => setMode(null)} style={{ flex: 1 }} />
                  <Btn title="Save" disabled={!defOob.length || saving} onPress={() => saveRaid({ def_oob: defOob.join(',') })} style={{ flex: 2 }} />
                </View>
              </Panel>
            )}

            {raidLeft === 0 && raider && !mode && (
              <Panel style={{ borderColor: '#DC2626', borderWidth: 2, gap: 6 }}>
                <Text style={{ color: '#DC2626', fontFamily: F.b }}>Raid time ({R.raidSeconds}s) is up</Text>
                <Btn title="Raider out: time violation (+1 defenders)" variant="danger" onPress={() => saveRaid({ raider_oob: 'Yes', reason: 'raid time' })} />
              </Panel>
            )}

            <Panel style={x.bottom}>
              {([['rotate-ccw', 'Undo', undo, saving || !live.scores.length], ['clock', 'Raid history', () => setView('log'), false], ['flag', 'End half', () => setSheet('more'), false]] as [string, string, () => void, boolean][]).map(([ic, l, on, dis]) => (
                <Pressable key={l} onPress={on} disabled={dis} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: dis ? 0.4 : 1 }}>
                  <Icon name={ic} size={17} color={K.primary} /><Text style={{ color: C.text, fontFamily: F.m }}>{l}</Text>
                </Pressable>
              ))}
            </Panel>
          </>
        )}

        {view === 'stats' && (
          <>
            <Panel style={{ gap: 6 }}>
              <MiniTable head={['', tn(match.team1_id), tn(match.team2_id)]} firstWide={1.2} rows={[
                ['Raid points', g.a.raid, g.b.raid], ['Tackle points', g.a.tackle, g.b.tackle], ['All out points', g.a.allOut, g.b.allOut], ['Extras / technical', g.a.extras, g.b.extras],
                ['All outs suffered', g.a.allOutsSuffered, g.b.allOutsSuffered], ['Total', g.a.score, g.b.score],
              ]} />
            </Panel>
            {[match.team1_id, match.team2_id].map((tid) => {
              const rows = Object.entries(stats).filter(([id]) => same(d.players.find((p) => same(p.player_id, id))?.team_id, tid)).sort((a, b) => totalPts(b[1]) - totalPts(a[1]));
              return (
                <Panel key={String(tid)} style={{ gap: 6 }}>
                  <Text style={x.h}>{tn(tid)}</Text>
                  {rows.length ? <MiniTable head={['Player', 'Raids', 'Raid', 'Tkl', 'Tot']} rows={rows.map(([id, s]) => [name(id), s.raids, s.raidPts, s.tacklePts, totalPts(s)])} /> : <Muted>No points yet.</Muted>}
                </Panel>
              );
            })}
          </>
        )}

        {view === 'log' && (
          <Panel style={{ gap: 0 }}>
            {g.log.length === 0 && <Muted>Nothing yet.</Muted>}
            {[...g.log].reverse().map((l, i) => (
              <Pressable key={i} disabled={!canScore} onPress={() => openEdit(l.event)} style={[x.logRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={x.logP}>{l.period === 9 ? 'GR' : l.period === 8 ? 'TB' : `H${l.period}`}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={x.logT}>{l.event.kind === 'raid' ? `${name(l.event.raider)} (${tn(l.team)}): ` : l.team != null ? `${tn(l.team)}: ` : ''}{l.text}</Text>
                  {l.event.kind === 'raid' && <Muted>{[l.event.touches && `out: ${String(l.event.touches).split(',').filter(Boolean).map(name).join(', ')}`, l.event.tackler && `tackled by ${name(l.event.tackler)}${l.event.tackle_type ? ` (${String(l.event.tackle_type).toLowerCase()})` : ''}`, l.event.reason && l.event.raider_oob === 'Yes' && `out: ${l.event.reason}`, l.event.bonus === 'Yes' && 'bonus'].filter(Boolean).join(' · ')}</Muted>}
                  {l.event.kind === 'card' && <Muted>{name(l.event.player)}</Muted>}
                  {l.event.kind === 'sub' && <Muted>{name(l.event.in_player)} for {name(l.event.out_player)}</Muted>}
                  {l.event.kind === 'injury' && <Muted>{name(l.event.out_player)}{l.event.in_player ? ` → ${name(l.event.in_player)}` : ''}</Muted>}
                </View>
                {canScore && <Icon name="edit-2" size={14} color={C.faint} />}
              </Pressable>
            ))}
            {canScore && g.log.length > 0 && <Muted>Tap an event to fix or delete it. Everything after it is worked out again.</Muted>}
          </Panel>
        )}
      </ScrollView>

      {/* Edit an earlier event */}
      <Sheet visible={!!editEv} onClose={() => setEditEv(null)} title={editEv?.kind === 'raid' ? 'Edit raid' : 'Event'}>
        {editEv && editEv.kind === 'raid' && (() => {
          const atk = editEv.raiding_team, def = same(atk, match.team1_id) ? match.team2_id : match.team1_id;
          const tog = (k: 'touches' | 'defOob', id: string) => setEf({ ...ef, [k]: ef[k].includes(id) ? ef[k].filter((v: string) => v !== id) : [...ef[k], id] });
          return (
            <>
              <Select label={`Raider (${tn(atk)})`} value={ef.raider} onChange={(v) => v && setEf({ ...ef, raider: v })} options={teamPlayers(atk).map((id) => ({ value: id, label: name(id) }))} />
              <Select label="Outcome" value={ef.outcome} onChange={(v) => v && setEf({ ...ef, outcome: v })} options={[['touch', 'Touch points'], ['bonus', 'Bonus only'], ['tackle', 'Tackled'], ['empty', 'Empty'], ['raiderOut', 'Raider out'], ['defOut', 'Defender out of bounds']].map(([value, label]) => ({ value, label }))} />
              {ef.outcome === 'touch' && <><Text style={x.label}>Defenders touched out</Text><View style={x.chips}>{teamPlayers(def).map((id) => chip(id, ef.touches.includes(id), () => tog('touches', id)))}</View></>}
              {ef.outcome === 'tackle' && <><Text style={x.label}>Tackled by</Text><View style={x.chips}>{teamPlayers(def).map((id) => chip(id, ef.tackler === id, () => setEf({ ...ef, tackler: id })))}</View></>}
              {(ef.outcome === 'touch' || ef.outcome === 'defOut') && <><Text style={x.label}>Defenders out of bounds</Text><View style={x.chips}>{teamPlayers(def).filter((id) => !ef.touches.includes(id)).map((id) => chip(id, ef.defOob.includes(id), () => tog('defOob', id)))}</View></>}
              {(ef.outcome === 'touch' || ef.outcome === 'tackle') && <Pressable onPress={() => setEf({ ...ef, bonus: !ef.bonus })} style={[x.toggle, ef.bonus && x.toggleOn]}><Text style={[x.toggleText, ef.bonus && { color: K.onPrimary }]}>{ef.bonus ? '✓ ' : ''}Bonus point</Text></Pressable>}
              <Btn title="Save changes" onPress={saveEdit} />
            </>
          );
        })()}
        {editEv && editEv.kind !== 'raid' && <Muted>{String(editEv.kind ?? 'Point')} event{editEv.team != null ? ` · ${tn(editEv.team)}` : ''}. It can't be edited, only deleted.</Muted>}
        {editEv && <Btn title="Delete event" variant="danger" onPress={() => deleteEv(editEv)} />}
      </Sheet>

      {/* Raider out */}
      <Sheet visible={sheet === 'raiderOut'} onClose={() => setSheet(null)} title={`${name(raider)} is out`}>
        <Muted>The raider is out and {tn(B.id)} gets 1 point.</Muted>
        {[['boundary', 'Stepped out of bounds'], ['raid time', `Raid time over (${R.raidSeconds}s)`], ['cant', 'Lost the cant / breath'], ['referee', 'Other referee decision']].map(([k, l]) => (
          <Btn key={k} title={l} variant="secondary" onPress={async () => { setSheet(null); await saveRaid({ raider_oob: 'Yes', reason: k }); }} />
        ))}
      </Sheet>

      {/* Injury */}
      <Sheet visible={sheet === 'injury'} onClose={() => setSheet(null)} title="Injury">
        <Select label="Team" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v, out: '', in: '' })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        {(() => {
          const s = g.sides[String(form.team)];
          if (!s) return null;
          const inGame = new Set([...s.onMat, ...s.out, ...s.suspended.map((p: any) => p.id)]);
          const listed = String(match[same(form.team, match.team1_id) ? 'team1_subs' : 'team2_subs'] ?? '').split(',').filter(Boolean);
          const bench = d.players.filter((p) => same(p.team_id, form.team) && !inGame.has(String(p.player_id)) && (!listed.length || listed.includes(String(p.player_id))));
          return (
            <>
              <Select label="Injured player" value={form.out ?? ''} onChange={(v) => setForm({ ...form, out: v })} options={[...s.onMat, ...s.out].map((id: string) => ({ value: id, label: name(id) }))} />
              <Select label="Replacement (optional)" value={form.in ?? ''} onChange={(v) => setForm({ ...form, in: v })} options={bench.map((p) => ({ value: String(p.player_id), label: p.player_name }))} empty="No one on the bench." />
              <Field label="Note" value={form.note ?? ''} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="e.g. knee, 3 minute stoppage" />
              <Muted>The match clock is paused. An injury replacement doesn't use up a substitution.</Muted>
              <Btn title="Record injury" disabled={!form.out} onPress={async () => { if (await record({ kind: 'injury', team: Number(form.team), out_player: form.out, in_player: form.in ?? '', note: form.note ?? '' })) setSheet(null); }} />
            </>
          );
        })()}
      </Sheet>

      {/* Review */}
      <Sheet visible={sheet === 'review'} onClose={() => setSheet(null)} title="Review">
        <Select label="Asked for by" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Decision" value={form.outcome ?? 'stands'} onChange={(v) => v && setForm({ ...form, outcome: v })} options={[{ value: 'stands', label: 'Original decision stands' }, { value: 'overturned', label: 'Overturned' }]} />
        <Field label="Note" value={form.note ?? ''} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="e.g. toe touch confirmed" />
        <Btn title="Record review" onPress={async () => {
          if (!(await record({ kind: 'review', team: Number(form.team), outcome: form.outcome ?? 'stands', note: form.note ?? '' }))) return;
          setSheet(null);
          if (form.outcome === 'overturned') Alert.alert('Decision overturned', 'Undo the raid that was reviewed, then score it again the right way.');
        }} />
      </Sheet>

      {/* Technical point */}
      <Sheet visible={sheet === 'technical'} onClose={() => setSheet(null)} title="Technical point">
        <Select label="Awarded to" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Points" value={form.points ?? '1'} onChange={(v) => v && setForm({ ...form, points: v })} options={['1', '2'].map((v) => ({ value: v, label: v }))} />
        <Field label="Reason" value={form.reason ?? ''} onChangeText={(v) => setForm({ ...form, reason: v })} placeholder="e.g. delaying the game, coaching from outside" />
        <Btn title="Award" onPress={async () => { if (await record({ kind: 'technical', team: Number(form.team), points: Number(form.points || 1), reason: form.reason ?? '' })) setSheet(null); }} />
      </Sheet>

      {/* Cards */}
      <Sheet visible={sheet === 'card'} onClose={() => setSheet(null)} title="Card">
        <Select label="Team" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v, player: '' })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Player" value={form.player ?? ''} onChange={(v) => setForm({ ...form, player: v })} options={(() => { const s = g.sides[String(form.team)]; return s ? [...s.onMat, ...s.out].map((id: string) => ({ value: id, label: name(id) })) : []; })()} />
        <Select label="Card" value={form.color ?? 'green'} onChange={(v) => v && setForm({ ...form, color: v })} options={[{ value: 'green', label: 'Green (warning)' }, { value: 'yellow', label: 'Yellow (suspended)' }, { value: 'red', label: 'Red (off for the match)' }]} />
        <Btn title="Give card" disabled={!form.player} onPress={async () => { if (await record({ kind: 'card', team: Number(form.team), player: form.player, color: form.color || 'green' })) setSheet(null); }} />
        {(() => {
          const susp = [...g.a.suspended.map((p: any) => ({ ...p, team: g.a.id })), ...g.b.suspended.map((p: any) => ({ ...p, team: g.b.id }))].filter((p) => p.color === 'yellow');
          return susp.length ? (
            <>
              <Text style={x.label}>Suspended (tap when the suspension ends)</Text>
              {susp.map((p) => <Btn key={p.id} title={`${name(p.id)} returns`} variant="secondary" onPress={async () => { if (await record({ kind: 'return', team: Number(p.team), player: p.id })) setSheet(null); }} />)}
            </>
          ) : null;
        })()}
      </Sheet>

      {/* Substitution */}
      <Sheet visible={sheet === 'sub'} onClose={() => setSheet(null)} title="Substitution">
        <Select label="Team" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v, out: '', in: '' })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        {(() => {
          const s = g.sides[String(form.team)];
          if (!s) return null;
          const inGame = new Set([...s.onMat, ...s.out, ...s.suspended.map((p: any) => p.id)]);
          const listed = String(match[same(form.team, match.team1_id) ? 'team1_subs' : 'team2_subs'] ?? '').split(',').filter(Boolean);
          const bench = d.players.filter((p) => same(p.team_id, form.team) && !inGame.has(String(p.player_id)) && (!listed.length || listed.includes(String(p.player_id))));
          return (
            <>
              <Muted>{subsLeft(s)} substitution{subsLeft(s) === 1 ? '' : 's'} left this half. The substitute takes over the player's status (on the mat or out).</Muted>
              <Select label="Player going off" value={form.out ?? ''} onChange={(v) => setForm({ ...form, out: v })} options={[...s.onMat, ...s.out].map((id: string) => ({ value: id, label: `${name(id)}${s.out.includes(id) ? ' (out)' : ''}` }))} />
              <Select label="Substitute coming on" value={form.in ?? ''} onChange={(v) => setForm({ ...form, in: v })} options={bench.map((p) => ({ value: String(p.player_id), label: p.player_name }))} empty="No substitutes on the bench." />
              <Btn title="Substitute" disabled={!form.out || !form.in || subsLeft(s) <= 0} onPress={async () => { if (await record({ kind: 'sub', team: Number(form.team), out_player: form.out, in_player: form.in })) setSheet(null); }} />
            </>
          );
        })()}
      </Sheet>

      {/* Timeout, halves, end */}
      <Sheet visible={sheet === 'more'} onClose={() => setSheet(null)} title="Match control">
        <Text style={x.label}>Timeout (30 seconds)</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[g.a, g.b].map((s) => (
            <Btn key={String(s.id)} title={`${tn(s.id)} (${timeoutsLeft(s)} left)`} variant="secondary" disabled={timeoutsLeft(s) <= 0} style={{ flex: 1 }}
              onPress={async () => { if (await record({ kind: 'timeout', team: Number(s.id) })) { setClockOn(false); setTimeoutLeft(TIMEOUT_SECONDS); setSheet(null); } }} />
          ))}
        </View>
        {g.period === 1 && breakLeft == null && <Btn title={`Half-time break (${R.breakMinutes} min)`} variant="secondary" onPress={() => { setClockOn(false); setBreakLeft(R.breakMinutes * 60); setSheet(null); }} />}
        {g.period === 1 && <Btn title="Start 2nd half (teams switch ends)" onPress={() => nextPeriod(2)} />}
        {g.period === 2 && level && R.tieBreaker === 'extra_time' && <Btn title="Extra time (1st half)" onPress={() => nextPeriod(3)} />}
        {g.period === 3 && <Btn title="Extra time (2nd half)" onPress={() => nextPeriod(4)} />}
        <Btn title="Official timeout (referee)" variant="secondary" onPress={async () => { if (await record({ kind: 'timeout', official: 'Yes' })) { setClockOn(false); setSheet(null); } }} />
        {g.period === 2 && level && R.tieBreaker === 'shootout' && <Btn title="Tie-breaker: 5 raids each" onPress={() => nextPeriod(8)} />}
        {(g.period === 2 || g.period === 4) && level && R.tieBreaker !== 'tie' && R.tieBreaker !== 'shootout' && (R.tieBreaker === 'golden_raid' || g.period === 4) && <Btn title="Golden raid" onPress={() => nextPeriod(9)} />}
        {g.period === 8 && level && usedTB(g.a.id).length >= 5 && usedTB(g.b.id).length >= 5 && <Btn title="Still level: golden raid" onPress={() => nextPeriod(9)} />}
        <Btn title="End match" variant="danger" onPress={() => { setSheet(null); endMatch(); }} />
        <Btn title="Walkover / forfeit" variant="secondary" onPress={() => Alert.alert('Walkover', 'Which team forfeits (did not turn up / refused to play)?', [{ text: 'Cancel', style: 'cancel' }, ...[match.team1_id, match.team2_id].map((tid: any) => ({ text: tn(tid), onPress: () => { setSheet(null); patchMatch({ walkover: 'Yes', walkover_winner: Number(same(tid, match.team1_id) ? match.team2_id : match.team1_id), finished: 'Yes' }); } }))])} />
        {g.period === 9 && g.raids.every((r: any) => !same(r.event.period, 9) || true) && !match.golden_raider && <Btn title="Golden raid toss: who raids first?" variant="secondary" onPress={() => Alert.alert('Golden raid toss', 'Toss winner raids first.', [{ text: 'Cancel', style: 'cancel' }, ...[match.team1_id, match.team2_id].map((tid: any) => ({ text: tn(tid), onPress: () => patchMatch({ golden_raider: Number(tid) }) }))])} />}
        <Btn title="Abandon match (no result)" variant="secondary" onPress={() => Alert.alert('Abandon?', 'No result.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Abandon', style: 'destructive', onPress: () => { setSheet(null); patchMatch({ abandoned: 'Yes' }); } }])} />
      </Sheet>
    </View>
  );
}

function Outcome({ label, icon, fg, bg, sub, onPress, disabled }: { label: string; icon: string; fg: string; bg: string; sub?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [x.out, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]} accessibilityRole="button">
      <Icon name={icon} size={22} color={fg} />
      <Text maxFontSizeMultiplier={TIGHT} style={[x.outText, { color: fg }]} numberOfLines={1}>{label}</Text>
      {sub ? <Text maxFontSizeMultiplier={TIGHT} style={[x.keySub, { color: fg }]} numberOfLines={1}>{sub}</Text> : null}
    </Pressable>
  );
}

function Check({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, opacity: disabled ? 0.45 : 1 }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[x.circle, on && { backgroundColor: C.text, borderColor: C.text }]}>{on && <Icon name="check" size={14} color="#fff" />}</View>
      <Text style={{ color: C.text, fontFamily: F.r, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 820, alignSelf: 'center' },
  offline: { color: C.warn, fontFamily: F.b },
  board: { backgroundColor: K.dark, borderRadius: 18, padding: 16 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1E293B', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  bannerText: { color: '#fff', fontFamily: F.sb, fontSize: 14, flexShrink: 1 },
  livePill: { backgroundColor: 'rgba(239,68,68,0.25)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  livePillText: { color: '#FCA5A5', fontFamily: F.sb, fontSize: 12 },
  side: { flex: 1, alignItems: 'center', gap: 4 },
  boardLine: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 12 },
  cap: { color: C.sub, fontFamily: F.m, fontSize: 12.5, letterSpacing: 0.4 },
  rAv: { width: 48, height: 48, borderRadius: 24, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  rName: { color: C.text, fontFamily: F.b, fontSize: 17 },
  rSub: { color: C.sub, fontFamily: F.r, fontSize: 13 },
  timer: { backgroundColor: K.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  timerNum: { color: K.primary, fontFamily: F.b, fontSize: 22, fontVariant: ['tabular-nums'] },
  timerLbl: { color: K.primary, fontFamily: F.r, fontSize: 11 },
  dod: { color: '#C2410C', fontFamily: F.sb, fontSize: 13 },
  tag: { fontFamily: F.sb, fontSize: 13 },
  out: { width: '48.5%', alignItems: 'center', gap: 4, paddingVertical: 16, borderRadius: 14, borderWidth: 1, borderColor: C.line },
  outText: { fontFamily: F.sb, fontSize: 15 },
  special: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spBtn: { width: '31.8%', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  spText: { color: K.primary, fontFamily: F.sb, fontSize: 13 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  hr: { height: 1, backgroundColor: C.line, marginVertical: 2 },
  sub2: { color: C.text, fontFamily: F.b, fontSize: 15 },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  sum: { backgroundColor: K.dark, borderRadius: 14, padding: 16, gap: 8 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumL: { color: K.darkSub, fontFamily: F.r, fontSize: 14 },
  sumV: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  sumBig: { color: '#fff', fontFamily: F.b, fontSize: 40 },
  ttGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tt: { width: '48.5%', borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  ttOn: { borderColor: K.primary, backgroundColor: K.soft },
  ttText: { color: '#64748B', fontFamily: F.r, fontSize: 14 },
  superBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EFF6FF', borderRadius: 14, padding: 16 },
  superPts: { color: TEAM_B, fontFamily: F.m, fontSize: 40 },
  period: { color: K.darkSub, fontFamily: F.b, fontSize: 12, letterSpacing: 1 },
  clock: { color: '#fff', fontFamily: F.b, fontSize: 22, fontVariant: ['tabular-nums'] },
  team: { color: '#FEE2E2', fontFamily: F.b, fontSize: 14 },
  score: { color: '#fff', fontFamily: F.k, fontSize: 52, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center', maxWidth: 140 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  matText: { color: K.darkSub, fontFamily: F.r, fontSize: 11 },
  result: { color: K.hi, fontFamily: F.b, fontSize: 16, textAlign: 'center', marginTop: 10 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segOn: { backgroundColor: K.primary },
  segText: { fontFamily: F.b, color: C.sub },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  raidHead: { gap: 6 },
  raidTitle: { color: C.text, fontFamily: F.b, fontSize: 17 },
  badge: { color: '#fff', fontFamily: F.xb, fontSize: 11, letterSpacing: 0.8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  label: { color: C.sub, fontFamily: F.b, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pchip: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.card, maxWidth: 160 },
  pchipOn: { backgroundColor: K.primary, borderColor: K.primary },
  pchipText: { color: C.text, fontFamily: F.sb, fontSize: 14 },
  pchipSub: { color: C.sub, fontFamily: F.r, fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  key: { width: '30%', flexGrow: 1, minHeight: 64, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', padding: 8, gap: 2 },
  keyText: { fontFamily: F.b, fontSize: 14 },
  keySub: { fontFamily: F.r, fontSize: 10, opacity: 0.9 },
  toggle: { borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, alignItems: 'center' },
  toggleOn: { backgroundColor: K.primary, borderColor: K.primary },
  toggleText: { color: C.text, fontFamily: F.b },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  logP: { width: 30, color: C.sub, fontFamily: F.b },
  logT: { color: C.text, fontFamily: F.sb },
});
