import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, dropLastPending, rememberScorerCode, same } from '../api';
import { permsFor, useAuth } from '../auth';
import { allOutFor, dismissalOf, matchXI, playingXI, tossText } from '../cricketData';
import { projectScore, winProbabilityChase, winProbabilityFirstInnings } from '../prediction';
import {
  afterBall, ballLabel, battingFirstFromToss, bowlerLimits, canBowlMore, cricketFigures, cricketState, econ, isEvent, isFieldPenalty, isFreeHit, isNoBall, isPenalty, isRetired, isWicket, isWide, penOf, powerplayScore,
  matchRules, minOversForResult, normalizeBalls, overs, partnerships, powerplayFor, rainCuts, sr,
} from '../scoring';
import { Sport } from '../sports';
import { getPref, setPref } from '../storage';
import { attempt, Btn, C, Card, Columns, F, Field, Muted, Page, SearchSelect, Select, Sheet, s, TIGHT, useLayout } from '../ui';
import { MatchCtx, useLiveScores, useMatchPicker } from './MatchPicker';
import { Icon } from './cricket/parts';
import WagonWheel, { runsByZone, shotsOf } from './cricket/WagonWheel';

type Extra = 'wide' | 'no_ball' | 'bye' | 'leg_bye';
const OBS = 'Obstructing the field', TWICE = 'Hit the ball twice';
const WICKETS = ['Bowled', 'Caught', 'LBW', 'Run Out', 'Stumped', 'Hit Wicket', TWICE, OBS];
const FIELDED = ['Caught', 'Run Out', 'Stumped']; // dismissals credited to a fielder
const EITHER_END = ['Run Out', OBS]; // either batter can be out, and runs completed before it count
type RunsKind = 'bat' | 'bye' | 'leg_bye';
/** The dismissal grid: type (stored value), label, credited to the bowler?, not a delivery? */
const DISMISSALS: { type: string; label: string; credit: boolean; event?: boolean }[] = [
  { type: 'Bowled', label: 'Bowled', credit: true }, { type: 'Caught', label: 'Caught', credit: true },
  { type: 'LBW', label: 'LBW', credit: true }, { type: 'Run Out', label: 'Run out', credit: false },
  { type: 'Stumped', label: 'Stumped', credit: true }, { type: 'Hit Wicket', label: 'Hit wicket', credit: true },
  { type: 'Timed Out', label: 'Timed out', credit: false, event: true }, { type: OBS, label: 'Obstructing field', credit: false },
  { type: TWICE, label: 'Hit ball twice', credit: false }, { type: 'Retired Out', label: 'Retired out', credit: false, event: true },
];
const K = { accent: C.primary, four: '#3B82F6', six: '#A855F7', out: '#EF4444', extra: C.warn };

type View3 = 'live' | 'card' | 'balls';

export default function CricketScoring({ sport, initialMatchId, initialView }: { sport: Sport; initialMatchId?: any; initialView?: View3 }) {
  const { ctx, picker } = useMatchPicker(sport, initialMatchId);
  return (
    <Page wide>
      {picker}
      {ctx && <Board key={ctx.match.match_id} ctx={ctx} initialView={initialView} />}
    </Page>
  );
}

function Board({ ctx, initialView }: { ctx: MatchCtx; initialView?: View3 }) {
  const { team1, team2, players, teamName, playerName } = ctx;
  const live = useLiveScores('cricket', ctx.match.match_id);
  const { loaded, refresh } = live;
  const match = live.matchRow ?? ctx.match; // fresh copy: toss / End innings / Abandon from any phone
  const scores = useMemo(() => normalizeBalls(live.scores, [match], ctx.teams), [live.scores, match, ctx.teams]);

  const [view, setView] = useState<View3>(initialView ?? 'live');
  const [tossWinner, setTossWinner] = useState('');
  const [tossChoice, setTossChoice] = useState('');
  const [striker, setStriker] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [bowler, setBowler] = useState('');
  const [extraSheet, setExtraSheet] = useState<Extra | null>(null);
  const [outSheet, setOutSheet] = useState(false);
  const [moreSheet, setMoreSheet] = useState(false);
  const [wType, setWType] = useState('');
  const [outWho, setOutWho] = useState('');
  const [outRuns, setOutRuns] = useState('0');
  const [fielder, setFielder] = useState(''); // who caught / ran out / stumped (for the leaderboard)
  const [wDelivery, setWDelivery] = useState<'legal' | 'wide' | 'no_ball' | 'before'>('legal'); // wicket off a wide / no-ball / before the ball
  const [nbRuns, setNbRuns] = useState<RunsKind>('bat'); // no-ball runs off the bat or byes
  const [outKind, setOutKind] = useState<RunsKind>('bat'); // runs completed before a run out: off the bat, byes or leg byes
  const [shotFor, setShotFor] = useState<{ runs: number; extra: Extra | null; allRun: boolean } | null>(null); // waiting for a shot direction
  const [trackShots, setTrackShots] = useState(true);
  const { width: winW } = useWindowDimensions();
  const [roEnd, setRoEnd] = useState<'striker' | 'non_striker'>('non_striker'); // end where the run-out wicket was broken
  const [rainSheet, setRainSheet] = useState(false);
  // concussion / like-for-like / impact-player replacement: swaps a player in the match XI
  const [repl, setRepl] = useState<null | { team: string; out: string; in: string; type: string }>(null);
  const [rainOvers, setRainOvers] = useState('');
  const [saving, setSaving] = useState(false);
  const { wide } = useLayout();

  // Who bats first: the first main-innings ball, else the saved toss. Null = toss not done yet.
  const mainFirst = scores.find((b) => (Number(b.innings) < 3 || b.innings == null) && !isFieldPenalty(b))?.batting_team;
  const firstBat = mainFirst ?? battingFirstFromToss(match) ?? null;
  const allOut = useMemo(() => allOutFor(ctx.teams, players, match), [ctx.teams, players, match]);
  const g = cricketState(scores, match, firstBat, allOut);
  const R = g.rules, bpo = g.bpo; // match configuration: balls per over, extras, free hit, powerplay…
  const figs = cricketFigures(g.current);
  const balls = g.cur.balls;
  const name = (id: any) => playerName(id) || String(id ?? '');

  // Resume on this device: work out who should be at the crease after the last ball.
  useEffect(() => {
    const last = [...g.current].reverse().find((b) => !isFieldPenalty(b));
    if (loaded && last) {
      const n = afterBall(last, balls);
      setStriker(n.on);
      setNonStriker(n.off);
      setBowler(n.bowler);
    } else if (loaded && !last && g.phase === 'inn1') {
      // Openers picked when the match was set up.
      if (match.open_striker) setStriker(String(match.open_striker));
      if (match.open_non_striker) setNonStriker(String(match.open_non_striker));
      if (match.open_bowler) setBowler(String(match.open_bowler));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Custom retirement rule: a batter retires (not out) on reaching the set score.
  const retirePrompted = useRef<Set<string>>(new Set());
  const retireRef = useRef<((id: string) => void) | null>(null);
  useEffect(() => {
    if (!loaded || R.retirement !== 'custom' || !R.retireAt) return;
    for (const id of [striker, nonStriker]) {
      const f = id ? figs.bat[id] : undefined;
      const key = `${g.inningsNo}|${id}`;
      if (f && !f.out && f.runs >= R.retireAt && !retirePrompted.current.has(key)) {
        retirePrompted.current.add(key);
        Alert.alert(`${name(id)} has ${f.runs}`, `Retirement rule: batters retire (not out) at ${R.retireAt}. They can come back once the others are out.`, [
          { text: 'Not now', style: 'cancel' },
          { text: 'Retire now', onPress: () => retireRef.current?.(id) },
        ]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores.length, striker, nonStriker, loaded]);

  // Who may score: the organiser / match creator or the assigned scorer (signed in), or any phone with the match's
  // scorer code (checked by the server — the code itself is never sent to phones).
  const auth = useAuth();
  const perms = permsFor(auth, { tournaments: ctx.tournaments, teams: ctx.teams, players, matches: [match], scores: [] });
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [codeTry, setCodeTry] = useState('');
  useEffect(() => { getPref(`scorer.${ctx.match.match_id}`).then((v) => setSavedCode(v ?? '')); }, [ctx.match.match_id]);
  useEffect(() => { getPref('cricket.trackShots').then((v) => setTrackShots(v !== 'No')); }, []);
  const codeSet = !!match.scorer_code_set;
  const locked = savedCode !== null && !perms.canScore(match) && !(codeSet && !!savedCode);
  const unlock = async () => {
    try {
      const r = await api.scorerCheck('cricket', Number(ctx.match.match_id), codeTry.trim());
      if (!r.ok) return Alert.alert('Wrong code', "Ask the organiser for this match's scorer code.");
      await rememberScorerCode(ctx.match.match_id, codeTry.trim());
      setSavedCode(codeTry.trim());
      if (!perms.signedIn) Alert.alert('Sign in too', 'Scoring also needs you signed in (Profile → Account).');
    } catch (e: any) {
      Alert.alert('Could not check the code', e?.message ?? String(e));
    }
  };
  const lockCard = (
    <Card title={match.umpire_approved === 'Yes' ? 'Result approved' : 'Scorer only'}>
      <Muted>
        {match.umpire_approved === 'Yes' ? `The umpire${match.approved_by ? ` (${match.approved_by})` : ''} approved this result, so it's locked. The organiser can still correct it.`
          : `${match.scorer ? `${match.scorer} is the assigned scorer. ` : ''}${!perms.signedIn ? 'Sign in (Profile → Account) as the scorer or organiser to score. ' : 'Only the assigned scorer or the organiser can score this match. '}Everyone else can follow the live score.`}
      </Muted>
      {codeSet && match.umpire_approved !== 'Yes' && (
        <>
          <Field label="Scorer code" value={codeTry} onChangeText={setCodeTry} keyboardType="number-pad" secureTextEntry />
          <Btn title="Unlock scoring" disabled={!codeTry.trim()} onPress={unlock} />
        </>
      )}
    </Card>
  );

  // New innings / Super Over: clear the crease and announce what's needed.
  const prevPhase = useRef<string | null>(null); // null until the first load, so resuming doesn't trigger it
  useEffect(() => {
    if (!loaded) return;
    const order = ['inn1', 'inn2', 'so1', 'so2', 'done'];
    // Only when the match moves FORWARD. Undoing the ball that ended an innings goes back a phase
    // and must keep the batters/bowler that Undo just restored.
    if (prevPhase.current !== null && order.indexOf(g.phase) > order.indexOf(prevPhase.current)) {
      setStriker(''); setNonStriker(''); setBowler('');
      if (g.phase === 'inn2') Alert.alert('Innings break', `${teamName(g.secondBatId)} need ${g.target} to win.`);
      if (g.phase === 'so1') Alert.alert('Super Over!', `${teamName(g.battingId)} bat first: ${bpo} balls, 2 wickets.`);
      if (g.phase === 'so2') Alert.alert('Super Over', `${teamName(g.battingId)} need ${g.curTarget} to win.`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    prevPhase.current = g.phase;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.phase, loaded]);

  if (!loaded) return <Muted>Loading match…</Muted>;

  /** Save match fields (toss, innings closed, abandoned, super over) and show them straight away. */
  const patchMatch = async (data: Record<string, any>) => {
    setSaving(true);
    try {
      const row = await api.update('cricket', 'matches', Number(match.match_id), data);
      live.setMatchRow(row);
      Haptics.selectionAsync();
      return true;
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? String(e));
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ---------- Toss ----------
  if (!firstBat && !g.abandoned) {
    if (locked) return lockCard;
    const flip = () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const w = Math.random() < 0.5 ? team1 : team2;
      setTossWinner(String(w.id));
      Alert.alert(Math.random() < 0.5 ? 'Heads!' : 'Tails!', `${w.name} won the toss.`);
    };
    return (
      <Card title="Toss">
        <Pressable onPress={flip} style={st.coin}><Text style={st.coinText}>FLIP</Text></Pressable>
        <Select label="Toss won by" value={tossWinner} onChange={setTossWinner} options={[team1, team2].map((t) => ({ value: String(t.id), label: t.name }))} />
        {tossWinner ? (
          <Select label="Chose to" value={tossChoice} onChange={setTossChoice} options={[{ value: 'bat', label: 'Bat first' }, { value: 'bowl', label: 'Bowl first' }]} />
        ) : null}
        <Btn
          title={saving ? 'Saving…' : 'Start match'}
          disabled={!tossWinner || !tossChoice || saving}
          onPress={() => patchMatch({
            toss_winner: Number(tossWinner), toss_decision: tossChoice,
            // Snapshot each Playing XI on the match: later squad changes don't rewrite who played.
            team1_xi: match.team1_xi || playingXI(ctx.teams.find((t) => same(t.team_id, match.team1_id))).join(','),
            team2_xi: match.team2_xi || playingXI(ctx.teams.find((t) => same(t.team_id, match.team2_id))).join(','),
          })}
        />
      </Card>
    );
  }

  // ---------- Recording ----------
  const base = () => ({
    match_id: Number(match.match_id),
    innings: g.inningsNo,
    over: Math.floor(balls / bpo),
    ...(bpo !== 6 ? { bpo } : {}), // over length, so strike / maidens work for 5- or 8-ball overs
    striker, non_striker: nonStriker, bowler,
    batting_team: g.battingId,
    timestamp: new Date().toISOString(),
  });

  const record = async (ball: Record<string, any>, legalAfter: number) => {
    setSaving(true);
    let queued = false;
    const ok = await attempt(async () => { queued = !!(await api.addScore('cricket', ball))?.queued; });
    setSaving(false);
    if (!ok) return false;
    if (!isFieldPenalty(ball)) {
      const n = afterBall(ball, legalAfter);
      setStriker(n.on);
      setNonStriker(n.off);
      setBowler(n.bowler);
    }
    setExtraSheet(null);
    setOutSheet(false);
    setMoreSheet(false);
    if (queued) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    await refresh();
    return true;
  };

  const save = async (runs: number, extra: Extra | null = null, wicket = '', outPlayer = '', allRun = false, kind: RunsKind = 'bat', shot?: { x: number; y: number; zone: string }) => {
    if (!striker || !nonStriker || !bowler) return;
    const isWd = extra === 'wide', nb = extra === 'no_ball';
    // Runs not off the bat: byes / leg byes (on a legal ball or a no-ball). Everything run off a wide is wides.
    const byeKind: 'bye' | 'leg_bye' | null = isWd ? null : extra === 'bye' || extra === 'leg_bye' ? extra : kind !== 'bat' && runs > 0 ? kind : null;
    const bye = !!byeKind && !nb;
    const counts = !isWd && !nb;
    const batRuns = isWd || byeKind ? 0 : runs;
    const ok = await record({
      ...base(),
      ball: counts ? (balls % bpo) + 1 : balls % bpo,
      runs_bat: batRuns,
      // Wide / no-ball penalty from the match rules (usually 1 run), stored on the ball as `pen`.
      extra_runs: isWd ? R.wideRuns + runs : nb ? R.noBallRuns + (byeKind ? runs : 0) : bye ? runs : 0,
      ...(isWd ? { pen: R.wideRuns } : nb ? { pen: R.noBallRuns } : {}),
      extra_type: nb && byeKind ? `no_ball_${byeKind}` : extra === 'no_ball' || extra === 'wide' ? extra : byeKind ?? '',
      is_wide: isWd ? 'Yes' : 'No',
      is_no_ball: nb ? 'Yes' : 'No',
      counts_as_ball: counts ? 'Yes' : 'No',
      wicket: wicket ? 'Yes' : 'No',
      wicket_type: wicket || 'none',
      player_out: wicket ? outPlayer || striker : '',
      fielder: wicket === 'Stumped' ? keeper : wicket && FIELDED.includes(wicket) ? fielder : '', // only the keeper can stump (Law 39)
      runout_end: wicket === 'Run Out' ? roEnd : '',
      // 4s/6s hit to the rope are boundaries; an all-run 4 is just runs.
      boundary: batRuns === 4 || batRuns === 6 ? (allRun || wicket ? 'No' : 'Yes') : '', // runs completed before a run out were run, not a boundary
      ...(shot ? { shot_x: shot.x, shot_y: shot.y, shot_zone: shot.zone } : {}), // wagon wheel
    }, balls + (counts ? 1 : 0));
    if (!ok) return;
    if (wicket) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    else Haptics.impactAsync(runs >= 4 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light);
  };

  /** Runs off the bat: ask where the shot went first (wagon wheel), unless direction tracking is off. */
  const scoreBat = (runs: number, extra: Extra | null = null, allRun = false) => {
    if (trackShots && runs > 0) setShotFor({ runs, extra, allRun });
    else save(runs, extra, '', '', allRun);
  };
  const leftHanded = (id: any) => players.find((p) => String(p.player_id) === String(id))?.batting_style === 'Left-hand bat';

  /** Penalty runs (+5 to the batting side) or retired hurt: recorded, but not a delivery. */
  const saveEvent = (kind: 'penalty' | 'retired', who = '') =>
    record({
      ...base(),
      ball: balls % bpo,
      runs_bat: 0,
      extra_runs: kind === 'penalty' ? 5 : 0,
      extra_type: kind,
      is_wide: 'No', is_no_ball: 'No', counts_as_ball: 'No', wicket: 'No', wicket_type: 'none',
      player_out: who,
    }, balls);

  /** 5 penalty runs to the FIELDING side (Law 41): added to their innings — even one already completed. */
  const saveFieldPenalty = () =>
    record({
      ...base(),
      batting_team: g.bowlingId,
      // The fielding side's own innings: main match 1 <-> 2; in a Super Over round, its other half (2r+1 <-> 2r+2).
      innings: g.phase === 'inn2' ? 1 : g.phase === 'inn1' ? 2 : g.phase === 'so1' ? g.inningsNo + 1 : g.inningsNo - 1,
      striker: '', non_striker: '', bowler: '',
      ball: balls % bpo, runs_bat: 0, extra_runs: 5, extra_type: 'penalty_field',
      is_wide: 'No', is_no_ball: 'No', counts_as_ball: 'No', wicket: 'No', wicket_type: 'none', player_out: '',
    }, balls);

  retireRef.current = (id: string) => { saveEvent('retired', id); };

  /** No-ball where the runs were byes / leg byes: 1 no-ball (charged to the bowler) + byes (not charged). */
  const saveNoBallByes = (byes: number, kind: 'bye' | 'leg_bye') => save(byes, 'no_ball', '', '', false, kind);

  /** A wicket that isn't a delivery: retired out, timed out, or the non-striker run out backing up. */
  const saveOutEvent = (kind: 'retired_out' | 'timed_out' | 'backing_up', who: string) =>
    record({
      ...base(),
      ball: balls % bpo, runs_bat: 0, extra_runs: 0, extra_type: kind,
      is_wide: 'No', is_no_ball: 'No', counts_as_ball: 'No', wicket: 'Yes',
      wicket_type: kind === 'retired_out' ? 'Retired Out' : kind === 'timed_out' ? 'Timed Out' : 'Run Out',
      player_out: who,
      fielder: kind === 'backing_up' ? bowler : '',
      runout_end: kind === 'backing_up' ? 'non_striker' : '',
    }, balls).then((ok) => { if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); });

  const undo = () => {
    if (!scores.length) return;
    Alert.alert('Undo last ball?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Undo',
        style: 'destructive',
        onPress: async () => {
          try {
            // A ball still waiting on this phone is undone locally; otherwise on the backend.
            const b = (live.pending ? await dropLastPending('cricket', match.match_id) : null) ?? (await api.undo('cricket', Number(match.match_id)));
            Haptics.selectionAsync();
            // A fielding-side penalty row carries no batters: keep who's at the crease.
            if (!isFieldPenalty(b)) {
              setStriker(String(b.striker ?? ''));
              setNonStriker(String(b.non_striker ?? ''));
              setBowler(String(b.bowler ?? ''));
            }
            await refresh();
          } catch (e: any) {
            Alert.alert('Could not undo', e?.message ?? String(e));
          }
        },
      },
    ]);
  };

  const openOut = () => {
    setWType(''); setOutWho(striker); setOutRuns('0'); setOutKind('bat'); setFielder(''); setWDelivery('legal'); setRoEnd(guessEnd(striker, 0)); setOutSheet(true);
  };

  /** Likely end of a run out: the striker runs toward the non-striker's end first, the non-striker the other way. */
  const guessEnd = (who: string, completed: number): 'striker' | 'non_striker' =>
    (who === striker) === (completed % 2 === 0) ? 'non_striker' : 'striker';

  const closeKey = (): string =>
    g.phase === 'inn1' ? 'innings1_closed' : g.phase === 'inn2' ? 'innings2_closed' : `so_closed_${g.inningsNo}`;
  const endInnings = () => {
    if (g.phase === 'done') return;
    setMoreSheet(false);
    Alert.alert('End this innings now?', `${teamName(g.battingId)} finish on ${g.cur.runs}/${g.cur.wickets}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End innings', style: 'destructive', onPress: () => patchMatch({ [closeKey()]: 'Yes' }) },
    ]);
  };
  /** Rain: shorten the current innings. Innings 1 cut -> both sides get the new overs; the chase gets a DLS-style target. */
  const applyRain = () => {
    const M = Math.floor(Number(rainOvers));
    const curOvers = g.curMax / bpo;
    const lowest = Math.max(1, Math.ceil(balls / bpo), minOversForResult(g.maxBalls / bpo));
    if (lowest > curOvers - 1) {
      Alert.alert('Can\'t reduce further', `A result needs at least ${minOversForResult(g.maxBalls / bpo)} overs a side. If no more play is possible, use Abandon.`);
      return;
    }
    if (!M || M < lowest || M >= curOvers) {
      Alert.alert('Check the overs', `Enter a number from ${lowest} to ${curOvers - 1}.`);
      return;
    }
    // Every interruption is kept (a second rain break adds to the first) so the DLS-style target accounts for all of them.
    const inn = g.phase === 'inn1' ? 1 : 2;
    const cuts = [...rainCuts(match, inn), { from: curOvers, to: M, b: balls, w: g.cur.wickets }];
    const fullPP = powerplayFor(match, inn), fullOvers = g.maxBalls / bpo;
    // the powerplay shrinks with the overs if it isn't over yet (e.g. 6 of 20 → 3 of 10)
    const ppNow = balls < fullPP * bpo ? Math.max(1, Math.round((matchRules(match).powerplay * M) / fullOvers)) : fullPP;
    const patch = { [`inn${inn}_overs`]: M, [`inn${inn}_cuts`]: JSON.stringify(cuts), ...(ppNow !== fullPP ? { [`inn${inn}_powerplay`]: ppNow } : {}) };
    setRainSheet(false);
    setMoreSheet(false);
    patchMatch(patch);
  };

  const abandon = () => {
    setMoreSheet(false);
    const byPar = g.phase === 'inn2' && g.cur.balls >= g.minBalls && g.dlsPar != null;
    Alert.alert('Abandon this match?', byPar
      ? `${g.minBalls / bpo}+ overs of the chase are done, so the ${R.rain === 'arr' ? 'run-rate' : 'DLS'} par decides it: par ${g.dlsPar}, ${teamName(g.battingId)} have ${g.cur.runs}.`
      : g.phase === 'inn2' ? `Fewer than ${g.minBalls / bpo} overs of the chase bowled: no result (1 point each).` : 'It will count as a no result (1 point each).', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Abandon', style: 'destructive', onPress: () => patchMatch({ abandoned: 'Yes' }) },
    ]);
  };

  // ---------- Derived display values ----------
  const crr = balls ? (g.cur.runs / balls) * bpo : 0;
  const ballsLeft = g.curMax - balls;
  const need = g.curTarget != null ? g.curTarget - g.cur.runs : 0;
  // The model thinks in 10-wicket innings; scale so a 7-a-side team 4 down counts like 6.7 down.
  const now = { runs: g.cur.runs, wickets: (g.cur.wickets * 10) / Math.max(1, g.curWkts), balls, totalOvers: g.curMax / 6 };
  const projection = projectScore(now);
  // Chance that the side batting right now wins the match (main innings only).
  const battingWin = g.phase === 'inn1' ? winProbabilityFirstInnings(now) : g.phase === 'inn2' ? winProbabilityChase(now, g.target ?? 0, g.s1.runs) : 0;
  const thisOver = g.current.filter((b) => Number(b.over) === Math.floor(balls / bpo));
  // Laws 17.6 / 17.8: no one who bowled any part of the previous over may bowl this one (also when changing bowler mid-over).
  const prevOverBowlers = new Set<string>();
  {
    let legal = 0;
    const curOver = Math.floor(balls / bpo);
    for (const b of g.current) {
      if (isPenalty(b) || isRetired(b)) continue;
      if (Math.floor(legal / bpo) === curOver - 1 && b.bowler) prevOverBowlers.add(String(b.bowler));
      if (String(b.counts_as_ball) === 'Yes') legal++;
    }
  }

  // Only the Playing XI can bat / bowl when one is set (the one saved at the toss, else the team's); players out can't bat again.
  const squadOf = (teamId: any) => {
    const saved = matchXI(match, teamId);
    const xi = saved.length >= 2 ? saved : playingXI(ctx.teams.find((t) => same(t.team_id, teamId)));
    return players.filter((p) => same(p.team_id, teamId) && (xi.length < 2 || xi.includes(String(p.player_id))));
  };
  // ICC Super Over rule: in a 2nd+ Super Over, batters dismissed and the bowler used in the previous one can't take part.
  // The half of a round in which `teamId` batted (its opponents bowled it).
  const halfBattedBy = (R: (typeof g.soRounds)[number], teamId: any) => (same(R.batFirst, teamId) ? R.a : R.b);
  const earlierSo = g.soRound > 1 ? g.soRounds.slice(0, g.soRound - 1) : [];
  const barredBat = new Set(earlierSo.flatMap((R) => Object.entries(cricketFigures(halfBattedBy(R, g.battingId)).bat).filter(([, v]) => v.out).map(([k]) => k)));
  // The bowling side bowled in the half where today's batting side batted.
  const prevSo = earlierSo[earlierSo.length - 1];
  const barredBowl = new Set(prevSo ? Object.keys(cricketFigures(halfBattedBy(prevSo, g.battingId)).bowl) : []);
  // Batting order: the one picked for this match (team1_order / team2_order), else the team's saved order.
  const orderOf = (teamId: any) =>
    String(match[same(teamId, match.team1_id) ? 'team1_order' : 'team2_order'] || ctx.teams.find((t) => same(t.team_id, teamId))?.batting_order || '')
      .split(',').map((x) => x.trim()).filter(Boolean);
  const rank = (teamId: any) => { const o = orderOf(teamId); return (id: string) => { const i = o.indexOf(id); return i < 0 ? 999 : i; }; };
  const optsRaw = (teamId: any, exclude: string[]) =>
    squadOf(teamId)
      .filter((p) => !exclude.includes(String(p.player_id)) && !figs.bat[String(p.player_id)]?.out && !barredBat.has(String(p.player_id)))
      .sort((a, b) => rank(teamId)(String(a.player_id)) - rank(teamId)(String(b.player_id)))
      .map((p) => {
        const r = rank(teamId)(String(p.player_id));
        return { value: String(p.player_id), label: p.player_name, retired: figs.bat[String(p.player_id)]?.how === 'retired hurt', sub: [r < 999 ? `#${r + 1}` : '', p.role, figs.bat[String(p.player_id)]?.how === 'retired hurt' ? 'retired' : ''].filter(Boolean).join(' · ') || undefined };
      });
  // Custom retirement: retired batters come back only when nobody else is left.
  const opts = (teamId: any, exclude: string[]) => {
    const all = optsRaw(teamId, exclude);
    const fresh = all.filter((o) => !o.retired);
    return R.retirement === 'custom' && fresh.length ? fresh : all;
  };
  // Playing XI ids for "Did not bat" (empty when no XI was ever picked, so we don't list a whole squad).
  const xiIds = (teamId: any) => {
    const saved = matchXI(match, teamId);
    return saved.length >= 2 ? saved : playingXI(ctx.teams.find((t) => same(t.team_id, teamId)));
  };
  // Wicket-keeper of the fielding side, saved on the match per team (wk_<teamId>). Only they can stump; they can't bowl while keeping.
  const keeperKey = `wk_${Number(g.bowlingId)}`;
  const keeper = squadOf(g.bowlingId).some((p) => String(p.player_id) === String(match?.[keeperKey] ?? '')) ? String(match[keeperKey]) : '';
  const needPlayers = !striker || !nonStriker || !bowler || !keeper;
  const fresh = !g.current.some((b) => !isFieldPenalty(b));
  const inSuperOver = g.phase === 'so1' || g.phase === 'so2';
  const freeHit = g.phase !== 'done' && isFreeHit(g.current, R.freeHit);
  // Bowling limits (ICC): overs/5 each; when that doesn't divide, (overs mod 5) bowlers get one more. 1 over in a Super Over.
  // A fixed limit from the match rules, unless rain cut the overs (then the ICC rule for the new length).
  const lim = inSuperOver ? { base: 1, extra: 0, max: 1 }
    : R.bowlerMax && !g.rain ? { base: R.bowlerMax, extra: 0, max: R.bowlerMax }
    : bowlerLimits(g.curMax / bpo); // follows the (possibly rain-reduced) innings
  const extended = Object.values(figs.bowl).filter((b) => b.balls > lim.base * bpo).length;
  const eligible = squadOf(g.bowlingId).filter((p) => String(p.player_id) !== keeper && !prevOverBowlers.has(String(p.player_id)) && !barredBowl.has(String(p.player_id)));
  const withinLimit = eligible.filter((p) => canBowlMore(figs.bowl[String(p.player_id)]?.balls ?? 0, lim, extended, bpo));
  // Tiny squads (e.g. 5-a-side over 10 overs) can't cover the overs within the limit: then the limit is relaxed.
  const relaxed = withinLimit.length === 0 && eligible.length > 0;
  const bowlerOpts = (relaxed ? eligible : withinLimit).map((p) => {
    const bf = figs.bowl[String(p.player_id)];
    return { value: String(p.player_id), label: p.player_name, sub: [p.role, `${overs(bf?.balls ?? 0, bpo)} ov bowled`].filter(Boolean).join(' · ') };
  });
  const keeperOpts = squadOf(g.bowlingId)
    .filter((p) => String(p.player_id) !== bowler)
    .sort((a, b) => Number(b.role === 'Wicket-keeper') - Number(a.role === 'Wicket-keeper'))
    .map((p) => ({ value: String(p.player_id), label: p.player_name, sub: p.role || undefined }));
  // Dismissals allowed for this delivery (Laws of Cricket + the free-hit playing condition).
  const allowedWickets =
    wDelivery === 'before' ? ['Run Out']
      : wDelivery === 'no_ball' || freeHit ? ['Run Out', TWICE, OBS]
      : wDelivery === 'wide' ? ['Stumped', 'Run Out', 'Hit Wicket', OBS]
      : WICKETS;
  const ov = (n: number) => `${n} over${n === 1 ? '' : 's'}`;
  const quotaLabel = relaxed
    ? 'Bowler (limit relaxed: not enough bowlers left)'
    : `Bowler (max ${lim.extra && lim.base ? `${ov(lim.base)}; ${lim.extra} may bowl ${lim.base + 1}` : ov(lim.max)}, not last over's bowler)`;

  const resultLine = g.noResult
    ? 'Match abandoned · no result'
    : g.winnerId != null
      ? `${teamName(g.winnerId)} won by ${g.margin}`
      : g.superOver ? 'Super Over tied too · match tied' : 'Match tied';

  const shown = g.phase === 'done' ? (g.superOver ? g.ss2 : g.s2) : g.cur;
  const toss = tossText({ teams: ctx.teams } as any, match);

  // Left column: score, tabs, tables. Right column: keypad / player pickers.
  const left = (
    <>
      {!!live.problem && <Text style={{ color: '#DC2626', fontFamily: 'Inter_700Bold' }}>Scores not sent yet: {live.problem} (they stay on this phone)</Text>}
      {(live.pending > 0 || !live.online) && (
        <View style={st.offline}>
          <Text style={st.offlineText}>
            {live.online ? `Syncing ${live.pending} ball${live.pending === 1 ? '' : 's'}…` : `Offline · ${live.pending} ball${live.pending === 1 ? '' : 's'} saved on this phone`}
          </Text>
          <Text style={st.offlineSub}>Keep scoring. They're sent automatically when the backend is back.</Text>
        </View>
      )}

      {/* ---------- Score header ---------- */}
      <View style={st.head}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {inSuperOver && <Text style={st.soBadge}>SUPER OVER{g.soRound > 1 ? ` ${g.soRound}` : ''}</Text>}
          {g.rain && <Text style={st.rainBadge}>RAIN · {g.phase === 'inn1' ? `${g.maxBalls1 / bpo} overs` : `${g.maxBalls2 / bpo}-over chase`}</Text>}
          {(g.phase === 'inn1' || g.phase === 'inn2') && powerplayFor(match, g.phase === 'inn1' ? 1 : 2) > 0 && balls < powerplayFor(match, g.phase === 'inn1' ? 1 : 2) * bpo && <Text style={st.ppBadge}>POWERPLAY · 1–{powerplayFor(match, g.phase === 'inn1' ? 1 : 2)}</Text>}
          {freeHit && <Text style={st.freeHit}>FREE HIT</Text>}
        </View>
        <Text style={st.headTeam}>{g.phase === 'done' ? 'Final' : `${teamName(g.battingId)} batting`}</Text>
        {!g.abandoned || g.inn1.length ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Text maxFontSizeMultiplier={TIGHT} style={st.headScore}>{shown.runs}/{shown.wickets}</Text>
            <Text maxFontSizeMultiplier={TIGHT} style={st.headOvers}>({overs(shown.balls, bpo)}{g.phase !== 'done' ? `/${g.curMax / bpo}` : ''} ov)</Text>
          </View>
        ) : null}
        {g.phase === 'inn1' && (
          <View style={st.headRow}>
            <Text style={st.headSmall}>CRR: {crr.toFixed(2)}</Text>
            <Text style={st.headSmall}>Projected: {projection.projected}</Text>
          </View>
        )}
        {(g.phase === 'inn2' || g.phase === 'so2') && (
          <View style={st.headRow}>
            <Text style={st.headSmall}>{g.rain && g.phase === 'inn2' ? (R.rain === 'arr' ? 'Run-rate target' : 'DLS (est.) target') : 'Target'}: {g.curTarget}</Text>
            <Text style={st.headSmall}>CRR: {crr.toFixed(2)}  ·  RRR: {ballsLeft ? ((need / ballsLeft) * bpo).toFixed(2) : '-'}</Text>
          </View>
        )}
        {(g.phase === 'inn2' || g.phase === 'so2') && <Text style={st.need}>Need {need} run{need === 1 ? '' : 's'} from {ballsLeft} ball{ballsLeft === 1 ? '' : 's'}</Text>}
        {g.phase === 'inn2' && g.dlsPar != null && balls >= g.minBalls && (
          <Text style={st.headSub}>{R.rain === 'arr' ? 'Run-rate par now' : 'DLS par now (est.)'}: {g.dlsPar}  ·  {g.cur.runs > g.dlsPar ? `${teamName(g.battingId)} ahead by ${g.cur.runs - g.dlsPar}` : g.cur.runs < g.dlsPar ? `${teamName(g.battingId)} behind by ${g.dlsPar - g.cur.runs}` : 'level'}</Text>
        )}
        {g.phase !== 'inn1' && g.inn1.length > 0 && (
          <Text style={st.headSub}>
            {teamName(g.firstBatId)} {g.s1.runs}/{g.s1.wickets} ({overs(g.s1.balls, bpo)})
            {g.phase !== 'inn2' && g.inn2.length > 0 ? `  ·  ${teamName(g.secondBatId)} ${g.s2.runs}/${g.s2.wickets} (${overs(g.s2.balls, bpo)})` : ''}
          </Text>
        )}
        {g.soRounds.map((R) => (R.a.length || R.aDone) && !(g.phase === 'so1' && R.round === g.soRound) ? (
          <Text key={R.round} style={st.headSub}>Super Over{g.soRounds.length > 1 ? ` ${R.round}` : ''}: {teamName(R.batFirst)} {R.sa.runs}/{R.sa.wickets}{R.b.length ? `  ·  ${teamName(R.batSecond)} ${R.sb.runs}/${R.sb.wickets}` : ''}</Text>
        ) : null)}
        {toss ? <Text style={[st.headSub, { fontSize: 12 }]}>{toss}</Text> : null}
        {match.umpire1 || match.umpire2 || match.scorer ? (
          <Text style={[st.headSub, { fontSize: 12 }]}>{[match.umpire1 || match.umpire2 ? `Umpires: ${[match.umpire1, match.umpire2].filter(Boolean).join(', ')}` : '', match.scorer ? `Scorer: ${match.scorer}` : ''].filter(Boolean).join('  ·  ')}</Text>
        ) : null}
        {g.phase === 'done' && <Text style={[st.need, { fontSize: 17 }]}>{resultLine}</Text>}
        {(g.phase === 'inn1' || g.phase === 'inn2') && <WinBar battingName={teamName(g.battingId)} bowlingName={teamName(g.bowlingId)} battingWin={battingWin} />}
      </View>

      {/* ---------- View switch ---------- */}
      <View style={st.seg}>
        {([['live', 'Live'], ['card', 'Scorecard'], ['balls', 'Commentary']] as const).map(([v, l]) => (
          <Pressable key={v} onPress={() => setView(v)} style={[st.segBtn, view === v && st.segOn]}>
            <Text style={[st.segText, view === v && { color: C.onPrimary }]}>{l}</Text>
          </Pressable>
        ))}
      </View>

      {view === 'card' && (
        <>
          <InningsCard title={`${teamName(g.firstBatId)} innings`} balls={g.inn1} name={name} bpo={bpo} pp={powerplayFor(match, 1)} lefty={leftHanded} xi={xiIds(g.firstBatId)} keeper={String(match?.[`wk_${Number(g.secondBatId)}`] ?? '')} />
          {g.inn2.length > 0 && <InningsCard title={`${teamName(g.secondBatId)} innings`} balls={g.inn2} name={name} bpo={bpo} pp={powerplayFor(match, 2)} lefty={leftHanded} xi={xiIds(g.secondBatId)} keeper={String(match?.[`wk_${Number(g.firstBatId)}`] ?? '')} />}
          {g.soRounds.map((R) => (
            <React.Fragment key={R.round}>
              {R.a.length > 0 && <InningsCard title={`Super Over${g.soRounds.length > 1 ? ` ${R.round}` : ''} · ${teamName(R.batFirst)}`} balls={R.a} name={name} />}
              {R.b.length > 0 && <InningsCard title={`Super Over${g.soRounds.length > 1 ? ` ${R.round}` : ''} · ${teamName(R.batSecond)}`} balls={R.b} name={name} />}
            </React.Fragment>
          ))}
        </>
      )}

      {view === 'balls' && <Commentary balls={scores} name={name} />}

      {view === 'live' && g.phase !== 'done' && (
        <>
          <View style={st.table}>
            <TRow head cells={['Batter', 'R', 'B', '4s', '6s', 'SR']} />
            {[striker, nonStriker].map((id, i) => {
              const f = figs.bat[id];
              return (
                <TRow
                  key={i}
                  onPress={id && i === 1 ? () => { setStriker(nonStriker); setNonStriker(striker); Haptics.selectionAsync(); } : undefined}
                  nameColor={i === 0 && id ? C.primary : undefined}
                  cells={[id ? `${name(id)}${i === 0 ? '*' : ''}` : '—', f?.runs ?? 0, f?.balls ?? 0, f?.fours ?? 0, f?.sixes ?? 0, f?.balls ? Math.round((f.runs / f.balls) * 100) : 0]}
                />
              );
            })}
            <View style={st.divider} />
            <TRow head cells={['Bowler', 'O', 'M', 'R', 'W']} />
            {(() => {
              const f = figs.bowl[bowler];
              return (
                <TRow
                  onPress={bowler ? () => setBowler('') : undefined}
                  cells={[bowler ? name(bowler) : '—', overs(f?.balls ?? 0, bpo), f?.maidens ?? 0, f?.runs ?? 0, f?.wickets ?? 0]}
                />
              );
            })()}
            <Text style={st.hint}>
              {keeper ? <Text onPress={() => patchMatch({ [keeperKey]: '' })}>Keeper: {name(keeper)} (tap to change) · </Text> : null}
              Tap the bowler to change · all out at {g.curWkts}
            </Text>
          </View>

          <View style={st.overCard}>
            <Text style={st.overLabel}>THIS OVER</Text>
            <View style={st.dots}>
              {thisOver.map((b, i) => <BallDot key={i} b={b} />)}
              {Array.from({ length: Math.max(0, bpo - thisOver.filter((b) => String(b.counts_as_ball) === 'Yes').length) }, (_, i) => (
                <View key={`e${i}`} style={[st.dot, st.dotEmpty]}><Text style={st.dotEmptyText}>·</Text></View>
              ))}
            </View>
          </View>
        </>
      )}

      {view === 'live' && g.phase === 'done' && (
        <Card title={g.abandoned ? 'Match abandoned' : 'Match finished'}>
          <Text style={[s.cardTitle, { color: K.accent }]}>{resultLine}</Text>
          {g.tiedMain && !g.superOver && !g.abandoned && R.tieBreaker === 'super_over' && (
            <>
              <Muted>Scores are level. Decide it with a Super Over: the side that batted second bats first, {bpo} balls and 2 wickets each.</Muted>
              <Btn title={saving ? 'Starting…' : 'Play Super Over'} disabled={saving} onPress={() => patchMatch({ super_over: 'Yes', super_overs: 1 })} />
              {match.stage !== 'KO' && <Btn title="No Super Over: end as a tie" variant="secondary" disabled={saving} onPress={() => patchMatch({ finished: 'Yes' })} />}
            </>
          )}
          {g.soTied && !g.abandoned && (
            <>
              <Muted>The Super Over is tied too. Play another: batting order switches, and batters out / the bowler used last time can't take part.</Muted>
              <Btn title={saving ? 'Starting…' : `Play Super Over ${g.soRounds.length + 1}`} disabled={saving} onPress={() => patchMatch({ super_over: 'Yes', super_overs: g.soRounds.length + 1 })} />
            </>
          )}
          <Muted>Open the Scorecard tab for full figures, fall of wickets and partnerships.</Muted>
          {!g.abandoned && <Btn title="Undo last ball" variant="secondary" onPress={undo} />}
        </Card>
      )}
    </>
  );

  const right =
    view === 'live' && g.phase !== 'done' && locked ? lockCard
    : view === 'live' && g.phase !== 'done' ? (
      <>
        {needPlayers ? (
          <Card title={fresh ? (inSuperOver ? 'Super Over: pick players' : 'Opening players') : !keeper && striker && nonStriker && bowler ? 'Select wicket-keeper' : !bowler && striker && nonStriker ? 'Select next bowler' : 'Select new batter'}>
            {!keeper && <SearchSelect placeholder="Search keeper" label={`Wicket-keeper (${teamName(g.bowlingId)})`} value="" onChange={(v) => v && patchMatch({ [keeperKey]: v })} options={keeperOpts} empty="No players in the fielding team." />}
            {!striker && <SearchSelect placeholder="Search batter" label="Striker" value={striker} onChange={setStriker} options={opts(g.battingId, [nonStriker])} empty="No batters left. Use More → End innings." />}
            {!nonStriker && <SearchSelect placeholder="Search batter" label="Non-striker" value={nonStriker} onChange={setNonStriker} options={opts(g.battingId, [striker])} empty="No batters left. Use More → End innings." />}
            {!bowler && <SearchSelect placeholder="Search bowler" label={quotaLabel} value={bowler} onChange={setBowler} options={bowlerOpts} empty="No bowler available: everyone has bowled their limit or bowled the last over (the keeper can't bowl: change keeper first)." />}
          </Card>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={st.pad}>
              {[0, 1, 2, 3].map((r) => <Key key={r} label={String(r)} disabled={saving} onPress={() => (r ? scoreBat(r) : save(0))} />)}
            </View>
            <View style={st.pad}>
              <Key label="4" kind="boundary" disabled={saving} onPress={() => scoreBat(4)} />
              <Key label="5" disabled={saving} onPress={() => scoreBat(5)} />
              <Key label="6" kind="boundary" disabled={saving} onPress={() => scoreBat(6)} />
              <Key label="WICKET" kind="wicket" disabled={saving} onPress={openOut} />
            </View>
            <View style={st.pad}>
              <Key label="Wide" kind="extra" disabled={saving} onPress={() => setExtraSheet('wide')} />
              <Key label="No ball" kind="extra" disabled={saving} onPress={() => setExtraSheet('no_ball')} />
              <Key label="Bye" kind="extra" disabled={saving} onPress={() => setExtraSheet('bye')} />
              <Key label="Leg bye" kind="extra" disabled={saving} onPress={() => setExtraSheet('leg_bye')} />
            </View>
            <View style={st.pad}>
              <Key label="Undo" icon="rotate-ccw" kind="action" disabled={saving || !scores.length} onPress={undo} />
              <Key label="Swap strike" icon="repeat" kind="action" disabled={saving} onPress={() => { setStriker(nonStriker); setNonStriker(striker); Haptics.selectionAsync(); }} />
              <Key label="More" icon="more-horizontal" kind="action" disabled={saving} onPress={() => setMoreSheet(true)} />
            </View>
          </View>
        )}
        {needPlayers && <Btn title="More: penalty · rain · end innings" variant="secondary" onPress={() => setMoreSheet(true)} />}
      </>
    ) : null;

  return (
    <>
      <Columns wide={wide} left={left} right={right} />

      {/* ---------- Extras sheet ---------- */}
      <Sheet
        visible={!!extraSheet}
        onClose={() => setExtraSheet(null)}
        title={extraSheet === 'wide' ? 'Wide + extra runs' : extraSheet === 'no_ball' ? 'No ball + runs off bat' : extraSheet === 'bye' ? 'Byes' : 'Leg byes'}
      >
        {extraSheet === 'no_ball' && (
          <Select
            label="The runs were"
            value={nbRuns}
            onChange={(v) => setNbRuns((v || 'bat') as 'bat' | 'bye' | 'leg_bye')}
            options={[{ value: 'bat', label: 'Off the bat' }, { value: 'bye', label: 'Byes' }, { value: 'leg_bye', label: 'Leg byes' }]}
          />
        )}
        <View style={st.pad}>
          {/* Overthrows can add to anything: wides up to WD+6, no-ball up to NB+7, byes up to 7. */}
          {(extraSheet === 'wide' ? [0, 1, 2, 3, 4, 5, 6] : extraSheet === 'no_ball' ? (nbRuns === 'bat' ? [0, 1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6, 7]) : [1, 2, 3, 4, 5, 6, 7]).map((r) => (
            <Key
              key={r}
              kind="extra"
              label={extraSheet === 'wide' ? (r ? `WD+${r}` : 'WD') : extraSheet === 'no_ball' ? (r ? `NB+${r}` : 'NB') : String(r)}
              disabled={saving}
              onPress={() => (extraSheet === 'no_ball' && nbRuns !== 'bat' ? saveNoBallByes(r, nbRuns) : extraSheet === 'no_ball' && r > 0 ? (setExtraSheet(null), setTimeout(() => scoreBat(r, 'no_ball'), 350)) : save(r, extraSheet))}
            />
          ))}
        </View>
        {extraSheet === 'no_ball' && R.freeHit && <Muted>The next delivery is a free hit: the batter can only be run out.</Muted>}
        {(extraSheet === 'wide' || extraSheet === 'no_ball') && <Muted>{extraSheet === 'wide' ? `Wide = ${R.wideRuns}` : `No-ball = ${R.noBallRuns}`} run{(extraSheet === 'wide' ? R.wideRuns : R.noBallRuns) === 1 ? '' : 's'} (match rules) + the runs you tap.</Muted>}
      </Sheet>

      {/* ---------- Wicket sheet: pick the dismissal, then the details ---------- */}
      <Sheet visible={outSheet} onClose={() => setOutSheet(false)} title={wType ? (DISMISSALS.find((d) => d.type === wType)?.label ?? wType) : 'Select dismissal type'}>
        {!wType ? (
          <>
            <Select
              label="Delivery"
              value={wDelivery}
              onChange={(v) => {
                const dv = (v || 'legal') as 'legal' | 'wide' | 'no_ball' | 'before';
                setWDelivery(dv);
                if (dv === 'before') { setOutWho(nonStriker); setRoEnd('non_striker'); setOutRuns('0'); setWType('Run Out'); }
              }}
              options={[{ value: 'legal', label: 'Legal ball' }, { value: 'wide', label: 'Wide' }, { value: 'no_ball', label: 'No ball' }, { value: 'before', label: 'Before the ball (backing up)' }]}
            />
            {freeHit && wDelivery === 'legal' && <Muted>Free hit: only run out, obstructing the field or hit the ball twice.</Muted>}
            <View style={st.grid}>
              {DISMISSALS.map((d) => {
                const ok = d.event ? wDelivery === 'legal' : allowedWickets.includes(d.type);
                return (
                  <Pressable key={d.type} disabled={!ok} onPress={() => { setWType(d.type); setOutWho(striker); }} style={({ pressed }) => [st.gridBtn, !ok && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
                    <Text style={st.gridText}>{d.label}</Text>
                    <Text style={st.gridSub}>{d.credit ? 'Bowler’s wicket' : d.event ? 'Not a delivery' : 'Not the bowler’s'}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={st.gridHead}>Other batting events</Text>
            <Pressable onPress={() => { setWType('Retired hurt'); setOutWho(striker); }} disabled={wDelivery !== 'legal'} style={({ pressed }) => [st.gridWide, wDelivery !== 'legal' && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
              <Text style={st.gridText}>Retired hurt / Retired not out</Text>
              <Text style={st.gridSub}>Not out · can bat again later</Text>
            </Pressable>
          </>
        ) : (
          <>
            {wDelivery !== 'before' && <Pressable onPress={() => setWType('')} hitSlop={8}><Text style={{ color: C.primary, fontFamily: F.b }}>‹ Change dismissal</Text></Pressable>}
            {wDelivery === 'before' && <Muted>The bowler ran out the non-striker for leaving the crease early. Not a ball, not the bowler's wicket.</Muted>}
            {wDelivery !== 'legal' && wDelivery !== 'before' && <Muted>Off a {wDelivery === 'wide' ? 'wide' : 'no-ball'}: the {wDelivery === 'wide' ? `wide (${R.wideRuns})` : `no-ball (${R.noBallRuns})`} is added.</Muted>}

            {/* Events that aren't deliveries: timed out, retired out, retired hurt */}
            {(wType === 'Timed Out' || wType === 'Retired Out' || wType === 'Retired hurt') && (
              <>
                <Select label={wType === 'Timed Out' ? 'Incoming batter who was timed out' : 'Which batter?'} value={outWho} onChange={(v) => v && setOutWho(v)} options={[striker, nonStriker].filter(Boolean).map((id) => ({ value: id, label: name(id) }))} />
                <Muted>{wType === 'Timed Out' ? 'Law 40: not ready to face within the time allowed. A wicket, not the bowler’s.' : wType === 'Retired Out' ? 'Counts as a wicket; they can’t bat again.' : 'Not out: they can come back when a wicket falls or someone retires.'}</Muted>
                <Btn
                  title={saving ? 'Saving…' : `Confirm: ${name(outWho)} ${wType === 'Retired hurt' ? 'retired hurt' : wType.toLowerCase()}`}
                  disabled={saving || !outWho}
                  variant={wType === 'Retired hurt' ? 'primary' : 'danger'}
                  onPress={() => (wType === 'Retired hurt' ? saveEvent('retired', outWho) : saveOutEvent(wType === 'Timed Out' ? 'timed_out' : 'retired_out', outWho))}
                />
              </>
            )}

            {DISMISSALS.some((d) => d.type === wType && !d.event) && (
              <>
                {EITHER_END.includes(wType) && wDelivery !== 'before' && (
                  <>
                    <Select label="Who is out?" value={outWho} onChange={(v) => { setOutWho(v); if (v) setRoEnd(guessEnd(v, Number(outRuns))); }} options={[striker, nonStriker].map((id) => ({ value: id, label: name(id) }))} />
                    <Select label="Runs completed" value={outRuns} onChange={(v) => { setOutRuns(v || '0'); setRoEnd(guessEnd(outWho, Number(v || 0))); }} options={['0', '1', '2', '3', '4'].map((v) => ({ value: v, label: v }))} />
                    {Number(outRuns) > 0 && wDelivery !== 'wide' && (
                      <Select label="Those runs were" value={outKind} onChange={(v) => setOutKind((v || 'bat') as RunsKind)} options={[{ value: 'bat', label: 'Off the bat' }, { value: 'bye', label: 'Byes' }, { value: 'leg_bye', label: 'Leg byes' }]} />
                    )}
                  </>
                )}
                {wType === 'Run Out' && wDelivery !== 'before' && (
                  <>
                    <Select
                      label="Wicket broken at"
                      value={roEnd}
                      onChange={(v) => v && setRoEnd(v as 'striker' | 'non_striker')}
                      options={[{ value: 'striker', label: "Striker's end" }, { value: 'non_striker', label: "Non-striker's end" }]}
                    />
                    <Muted>The new batter comes in at that end; the not-out batter stays where they are.</Muted>
                  </>
                )}
                {wType === 'Stumped' && <Muted>Stumped by the keeper: {keeper ? name(keeper) : '—'}</Muted>}
                {wType !== 'Stumped' && wDelivery !== 'before' && FIELDED.includes(wType) && (
                  <SearchSelect
                    label={wType === 'Caught' ? 'Caught by' : 'Run out by (fielder involved)'}
                    placeholder="Search fielder"
                    value={fielder}
                    onChange={setFielder}
                    options={squadOf(g.bowlingId).map((p) => ({ value: String(p.player_id), label: p.player_name, sub: p.role || undefined }))}
                    empty="No players in the fielding team."
                  />
                )}
                <Btn
                  title={saving ? 'Saving…' : `Confirm: ${name(EITHER_END.includes(wType) ? outWho : striker)} ${wType.toLowerCase()}`}
                  disabled={saving || (EITHER_END.includes(wType) && !outWho)}
                  onPress={() => wDelivery === 'before'
                    ? saveOutEvent('backing_up', nonStriker)
                    : save(EITHER_END.includes(wType) ? Number(outRuns) : 0, wDelivery === 'legal' ? null : wDelivery, wType, EITHER_END.includes(wType) ? outWho : striker, false, EITHER_END.includes(wType) ? outKind : 'bat')}
                  variant="danger"
                />
              </>
            )}
          </>
        )}
      </Sheet>

      {/* ---------- Shot direction (wagon wheel) ---------- */}
      <Sheet visible={!!shotFor} onClose={() => setShotFor(null)} title={shotFor ? `Where did the ${shotFor.runs} go?` : ''}>
        {shotFor && (
          <>
            <WagonWheel
              size={Math.min(340, winW - 48)}
              leftHanded={leftHanded(striker)}
              pickRuns={shotFor.runs}
              onPick={(pt) => { const s = shotFor; setShotFor(null); save(s.runs, s.extra, '', '', s.allRun, 'bat', pt); }}
            />
            <Muted>Tap the field where {name(striker)} hit it ({leftHanded(striker) ? 'left' : 'right'}-handed: off side on the {leftHanded(striker) ? 'left' : 'right'}).</Muted>
            <Btn title="Skip direction" variant="secondary" onPress={() => { const s = shotFor; setShotFor(null); save(s.runs, s.extra, '', '', s.allRun); }} />
          </>
        )}
      </Sheet>

      {/* ---------- More sheet ---------- */}
      <Sheet visible={!!repl} onClose={() => setRepl(null)} title="Replacement player">
        {repl && (() => {
          const key = same(repl.team, match.team1_id) ? 'team1' : 'team2';
          const xi = xiIds(repl.team);
          const used = String(match[`${key}_repl`] ?? '').split(',').filter(Boolean).map((x) => x.split('>')[0]); // replaced players can't return
          const bench = players.filter((p) => same(p.team_id, repl.team) && !xi.includes(String(p.player_id)) && !used.includes(String(p.player_id)));
          return (<>
            <Select label="Team" value={repl.team} onChange={(v) => v && setRepl({ ...repl, team: v, out: '', in: '' })} options={[match.team1_id, match.team2_id].map((id: any) => ({ value: String(id), label: teamName(id) }))} />
            <Select label="Type" value={repl.type} onChange={(v) => v && setRepl({ ...repl, type: v })} options={[{ value: 'concussion', label: 'Concussion replacement (like-for-like)' }, { value: 'injury', label: 'Serious injury / illness replacement' }, { value: 'impact', label: 'Impact player (tournament rule)' }]} />
            <Select label="Player leaving" value={repl.out} onChange={(v) => setRepl({ ...repl, out: v ?? '' })} options={xi.map((id) => ({ value: id, label: name(id) }))} empty="Pick the Playing XI first (at the toss)." />
            <Select label="Replacement" value={repl.in} onChange={(v) => setRepl({ ...repl, in: v ?? '' })} options={bench.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: p.role || undefined }))} empty="No other squad players." />
            <Muted>The replacement takes the player's place for the rest of the match (batting if the player hadn't been dismissed, bowling the remaining overs). The player who leaves can't come back.</Muted>
            <Btn title="Make the replacement" disabled={saving || !repl.out || !repl.in || xi.length < 2} onPress={async () => {
              const next = xi.map((id) => (id === repl.out ? repl.in : id));
              const log = [...String(match[`${key}_repl`] ?? '').split(',').filter(Boolean), `${repl.out}>${repl.in}:${repl.type}`];
              const order = String(match[`${key}_order`] ?? '').split(',').filter(Boolean).map((id) => (id === repl.out ? repl.in : id));
              await patchMatch({ [`${key}_xi`]: next.join(','), [`${key}_repl`]: log.join(','), ...(order.length ? { [`${key}_order`]: order.join(',') } : {}) });
              setRepl(null);
            }} />
          </>);
        })()}
      </Sheet>

      <Sheet visible={moreSheet} onClose={() => setMoreSheet(false)} title="More">
        <Text style={s.label}>Runs off the bat (all-run or overthrows)</Text>
        <View style={st.pad}>
          <Key label="4 all run" disabled={saving || needPlayers} onPress={() => { setMoreSheet(false); setTimeout(() => scoreBat(4, null, true), 350); }} />
          <Key label="7" disabled={saving || needPlayers} onPress={() => { setMoreSheet(false); setTimeout(() => scoreBat(7), 350); }} />
        </View>
        <Text style={s.label}>Penalty runs (Law 41)</Text>
        <View style={s.row}>
          <Btn title="+5 batting side" variant="secondary" disabled={saving || needPlayers} onPress={() => saveEvent('penalty')} style={{ flex: 1 }} />
          <Btn title="+5 fielding side" variant="secondary" disabled={saving || needPlayers} onPress={saveFieldPenalty} style={{ flex: 1 }} />
        </View>
        {!inSuperOver && <Btn title="Rain: reduce overs" variant="secondary" disabled={saving} onPress={() => { setRainOvers(''); setRainSheet(true); }} />}
        {!inSuperOver && <Btn title="Replacement (concussion / impact player)" variant="secondary" disabled={saving} onPress={() => { setMoreSheet(false); setRepl({ team: String(g.battingId), out: '', in: '', type: 'concussion' }); }} />}
        <Btn
          title={`Shot direction (wagon wheel): ${trackShots ? 'On' : 'Off'}`}
          variant="secondary"
          onPress={() => { const v = !trackShots; setTrackShots(v); setPref('cricket.trackShots', v ? 'Yes' : 'No'); }}
        />
        <Muted>Retired hurt, retired out and timed out are under WICKET.</Muted>
        <Btn title={`End ${inSuperOver ? 'Super Over innings' : 'innings'} now`} variant="danger" disabled={saving} onPress={endInnings} />
        <Btn title="Abandon match (no result)" variant="danger" disabled={saving} onPress={abandon} />
      </Sheet>

      {/* ---------- Rain sheet ---------- */}
      <Sheet visible={rainSheet} onClose={() => setRainSheet(false)} title="Rain: reduce overs">
        <Muted>
          {g.phase === 'inn1'
            ? `${teamName(g.battingId)}'s innings will end at the new overs. ${teamName(g.bowlingId)} then chase a DLS-style target over the same overs.`
            : `${teamName(g.battingId)}'s chase gets a revised DLS-style target for the new overs.`}
          {' '}Now {overs(balls, bpo)} of {g.curMax / bpo} overs bowled.
        </Muted>
        <Field label="New overs for this innings" value={rainOvers} onChangeText={setRainOvers} keyboardType="number-pad" placeholder={`e.g. ${Math.max(1, Math.ceil(balls / bpo) + 1)}`} />
        <Muted>{R.rain === 'arr' ? 'Rain rule: average run rate (target scaled by overs).' : R.rain === 'none' ? 'Rain rule: no adjustment — the target stays the same.' : 'Estimate from SportsHub\'s own resource model (overs left + wickets in hand), not the official ICC DLS tables.'}</Muted>
        <Btn title={saving ? 'Saving…' : 'Apply'} disabled={saving || !rainOvers} onPress={applyRain} />
      </Sheet>
    </>
  );
}

// ---------- Small pieces ----------

function WinBar({ battingName, bowlingName, battingWin }: { battingName: string; bowlingName: string; battingWin: number }) {
  // While the match is still live, never show a flat 0% or 100%.
  const bat = Math.min(99, Math.max(1, Math.round(battingWin * 100)));
  return (
    <View style={{ marginTop: 10, gap: 6 }}>
      <Text style={[st.headSub, { fontSize: 11, fontFamily: F.b, letterSpacing: 0.8 }]}>WIN PROBABILITY</Text>
      <View style={st.winTrack}>
        <View style={{ flex: bat, backgroundColor: C.lime }} />
        <View style={{ flex: 100 - bat, backgroundColor: 'rgba(255,255,255,0.22)' }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={st.winText} numberOfLines={1}>{battingName} {bat}%</Text>
        <Text style={st.winText} numberOfLines={1}>{100 - bat}% {bowlingName}</Text>
      </View>
    </View>
  );
}

type KeyKind = 'run' | 'boundary' | 'wicket' | 'extra' | 'action';
function Key({ label, kind = 'run', icon, disabled, onPress }: { label: string; kind?: KeyKind; icon?: string; disabled?: boolean; onPress: () => void }) {
  const { small, wide, height } = useLayout();
  // Big targets on tablets, compact on small phones and short landscape screens.
  const runH = height < 500 ? 50 : small ? 56 : wide ? 76 : 64;
  const h = kind === 'extra' ? Math.round(runH * 0.66) : kind === 'action' ? Math.round(runH * 0.9) : runH;
  const look = {
    run: { bg: C.card, border: C.line, fg: C.text },
    boundary: { bg: C.primary, border: C.primary, fg: '#fff' },
    wicket: { bg: '#FDE2E2', border: '#F5B5B5', fg: '#B91C1C' },
    extra: { bg: C.primarySoft, border: C.primarySoft, fg: C.primary },
    action: { bg: C.card, border: C.line, fg: C.text },
  }[kind];
  const big = kind === 'run' || kind === 'boundary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [st.key, { height: h, backgroundColor: look.bg, borderColor: look.border }, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
    >
      {icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
      <Text maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={[big ? st.keyText : st.keySmall, big && small && { fontSize: 22 }, kind === 'wicket' && { fontSize: 16, letterSpacing: 0.5 }, { color: look.fg }]}>{label}</Text>
    </Pressable>
  );
}

function BallDot({ b }: { b: any }) {
  const label = ballLabel(b);
  const shown = label === '0' ? '·' : label;
  const strong = isWicket(b) || label === '4' || label === '6';
  const bg = isWicket(b) ? K.out : label === '6' ? '#0F5132' : label === '4' ? C.primary : isWide(b) || isNoBall(b) || isPenalty(b) ? 'rgba(251,191,36,0.25)' : C.primarySoft;
  return (
    <View style={[st.dot, { backgroundColor: bg }]}>
      <Text style={{ fontSize: shown.length > 2 ? 10 : 14, fontFamily: F.xb, color: strong ? '#fff' : C.primary }}>{shown}</Text>
    </View>
  );
}

function TRow({ cells, head, bold, nameColor, onPress }: { cells: (string | number)[]; head?: boolean; bold?: boolean; nameColor?: string; onPress?: () => void }) {
  const { small } = useLayout();
  const style = head ? st.th : [st.td, bold && { fontFamily: F.xb }, small && { fontSize: 14 }];
  // Narrower number columns on small phones so the name column keeps room.
  const col = small ? 29 : 34, last = small ? 44 : 50;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={st.tr}>
      <Text maxFontSizeMultiplier={TIGHT} style={[style, { flex: 1, textAlign: 'left' }, nameColor ? { color: nameColor, fontFamily: F.b } : null]} numberOfLines={1}>{cells[0]}</Text>
      {cells.slice(1).map((c, i) => (
        <Text key={i} maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={[style, { width: i === cells.length - 2 ? last : col }]}>{c}</Text>
      ))}
    </Pressable>
  );
}

export function InningsCard({ title, balls, name, xi, keeper, bpo = 6, pp = 0, lefty }: { title: string; balls: any[]; name: (id: any) => string; xi?: string[]; keeper?: string; bpo?: number; pp?: number; lefty?: (id: any) => boolean }) {
  const f = cricketFigures(balls);
  const [wheelFor, setWheelFor] = useState(''); // '' = all batters
  const { width: ww } = useWindowDimensions();
  const withShots = f.batOrder.filter((id) => shotsOf(balls, id).length > 0);
  const ppS = pp > 0 ? powerplayScore(balls, pp, bpo) : null;
  const dnb = (xi ?? []).filter((id) => !f.bat[id]);
  const { fow, parts } = partnerships(balls, bpo);
  let runs = 0, wkts = 0, legal = 0;
  balls.forEach((b) => {
    runs += (Number(b.runs_bat) || 0) + (Number(b.extra_runs) || 0);
    if (isWicket(b)) wkts++;
    if (String(b.counts_as_ball) === 'Yes') legal++;
  });
  return (
    <View style={st.table}>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
        <Text style={[s.cardTitle, { flexShrink: 1 }]} numberOfLines={1}>{title}</Text>
        <Text style={s.cardTitle}>{runs}/{wkts} <Text style={s.muted}>({overs(legal, bpo)})</Text></Text>
      </View>
      <TRow head cells={['Batter', 'R', 'B', '4s', '6s', 'SR']} />
      {f.batOrder.map((id) => {
        const b = f.bat[id];
        return (
          <View key={id}>
            <TRow cells={[name(id), b.runs, b.balls, b.fours, b.sixes, sr(b.runs, b.balls)]} bold={!b.out} />
            <Text style={st.how}>{dismissalOf(balls, id, name)}</Text>
          </View>
        );
      })}
      <Text style={[s.muted, { marginTop: 6 }]}>
        Extras: {f.extras}
        {f.extras ? ` (${(['b', 'lb', 'w', 'nb', 'p'] as const).filter((k) => f.extrasBy[k]).map((k) => `${k} ${f.extrasBy[k]}`).join(', ')})` : ''}
      </Text>
      {ppS && ppS.balls > 0 ? <Text style={[s.muted, { marginTop: 4 }]}>Powerplay (overs 1–{pp}): {ppS.runs}/{ppS.wkts}</Text> : null}
      {dnb.length > 0 && balls.length > 0 && <Text style={[s.muted, { marginTop: 4 }]}>Did not bat: {dnb.map(name).join(', ')}</Text>}

      {fow.length > 0 && (
        <>
          <View style={st.divider} />
          <Text style={st.subHead}>Fall of wickets</Text>
          <Text style={s.muted}>{fow.map((w) => `${w.wicket}-${w.score} (${name(w.out)}, ${w.over})`).join(',  ')}</Text>
        </>
      )}

      {parts.length > 0 && (
        <>
          <View style={st.divider} />
          <Text style={st.subHead}>Partnerships</Text>
          {parts.map((p, i) => (
            <View key={i} style={[s.row, { justifyContent: 'space-between', paddingVertical: 3 }]}>
              <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{i + 1}. {name(p.a)} & {name(p.b)}</Text>
              <Text style={{ color: C.text, fontFamily: F.b }}>{p.runs} <Text style={s.muted}>({p.balls})</Text></Text>
            </View>
          ))}
        </>
      )}

      <View style={st.divider} />
      <TRow head cells={['Bowler', 'O', 'M', 'R', 'W', 'Eco']} />
      {f.bowlOrder.map((id) => {
        const b = f.bowl[id];
        return <TRow key={id} cells={[name(id), overs(b.balls, bpo), b.maidens, b.runs, b.wickets, econ(b.runs, b.balls, bpo)]} />;
      })}
      {Object.keys(f.field).length > 0 && (
        <>
          <View style={st.divider} />
          <TRow head cells={['Fielding', 'Ct', 'St', 'RO']} />
          {Object.entries(f.field).sort((a, b) => (b[1].catches + b[1].stumpings + b[1].runOuts) - (a[1].catches + a[1].stumpings + a[1].runOuts)).map(([id, fl]) => (
            <TRow key={id} cells={[name(id), fl.catches, fl.stumpings, fl.runOuts]} />
          ))}
        </>
      )}
      {keeper && f.bowlOrder.length > 0 ? <Text style={st.hint}>Wicket-keeper: {name(keeper)}</Text> : null}

      {withShots.length > 0 && (
        <>
          <View style={st.divider} />
          <Text style={st.subHead}>Batting wagon wheel</Text>
          <Select label="" value={wheelFor} onChange={setWheelFor} options={withShots.map((id) => ({ value: id, label: name(id) }))} />
          <WagonWheel size={Math.min(320, ww - 72)} shots={shotsOf(balls, wheelFor || undefined)} leftHanded={!!wheelFor && !!lefty?.(wheelFor)} />
          <Text style={s.muted}>
            {Object.entries(runsByZone(balls, wheelFor || undefined, !!wheelFor && !!lefty?.(wheelFor))).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([z, r]) => `${z} ${r}`).join('  ·  ')}
          </Text>
          <Text style={st.hint}>Green = four · orange = six · grey = 1-3 runs{wheelFor ? '' : ' · all batters'}</Text>
        </>
      )}
    </View>
  );
}

export function Commentary({ balls, name }: { balls: any[]; name: (id: any) => string }) {
  const say = (b: any) => {
    const rb = Number(b.runs_bat) || 0, ex = Number(b.extra_runs) || 0;
    if (isFieldPenalty(b)) return `${ex} penalty runs to the fielding side`;
    if (isPenalty(b)) return `${ex} penalty runs`;
    if (Number(b.runs_bat) === 4 && b.boundary === 'No' && !isWicket(b)) return '4 runs (all run)';
    if (isRetired(b)) return `${name(b.player_out)} retired hurt`;
    if (b.extra_type === 'backing_up') return `OUT! ${name(b.player_out)} run out backing up by ${name(b.fielder)}`;
    if (isEvent(b)) return `OUT! ${name(b.player_out)} ${String(b.wicket_type).toLowerCase()}`;
    if (isWicket(b)) return `OUT! ${name(b.player_out || b.striker)} ${String(b.wicket_type).toLowerCase()}`;
    const pn = penOf(b);
    if (isWide(b)) return ex > pn ? `wide, ${ex - pn} more run${ex - pn > 1 ? 's' : ''}` : 'wide';
    if (isNoBall(b) && String(b.extra_type).includes('bye')) return `no ball + ${ex - pn} ${String(b.extra_type).includes('leg') ? 'leg ' : ''}bye${ex - pn > 1 ? 's' : ''}`;
    if (isNoBall(b)) return rb ? `no ball, ${rb} off the bat` : 'no ball';
    if (String(b.extra_type).includes('bye')) return `${ex} ${String(b.extra_type).startsWith('leg') ? 'leg bye' : 'bye'}${ex > 1 ? 's' : ''}`;
    return rb === 4 ? 'FOUR!' : rb === 6 ? 'SIX!' : rb === 0 ? 'no run' : `${rb} run${rb > 1 ? 's' : ''}`;
  };
  if (!balls.length) return <Card><Muted>No balls bowled yet.</Muted></Card>;
  return (
    <View style={st.table}>
      {[...balls].reverse().map((b, i) => (
        <View key={i} style={[s.row, { paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, alignItems: 'center' }]}>
          <Text style={{ width: 40, fontFamily: F.b, color: C.sub }}>{Number(b.innings) >= 3 ? 'SO' : `${b.over}.${b.ball}`}</Text>
          <BallDot b={b} />
          <Text style={{ flex: 1, color: C.text, fontFamily: F.r }}>
            {isPenalty(b) || isRetired(b) || isEvent(b) ? '' : `${name(b.bowler)} to ${name(b.striker)}, `}<Text style={{ fontFamily: F.xb }}>{say(b)}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  offline: { backgroundColor: 'rgba(251,191,36,0.14)', borderColor: 'rgba(251,191,36,0.4)', borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  offlineText: { color: C.warn, fontFamily: F.b, fontSize: 14 },
  offlineSub: { color: C.sub, fontFamily: F.r, fontSize: 12 },
  head: { backgroundColor: '#123D2C', borderRadius: 18, padding: 18, gap: 4 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  headSmall: { color: '#C9DDD1', fontSize: 13, fontFamily: F.m },
  need: { color: C.lime, fontSize: 15, fontFamily: F.b, marginTop: 2 },
  soBadge: { alignSelf: 'flex-start', backgroundColor: C.warn, color: C.onPrimary, fontFamily: F.xb, fontSize: 11, letterSpacing: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', marginBottom: 4 },
  headTeam: { color: '#B6CFC2', fontSize: 13, fontFamily: F.b, textTransform: 'uppercase', letterSpacing: 0.6 },
  headScore: { color: '#fff', fontSize: 52, fontFamily: F.k, fontVariant: ['tabular-nums'] },
  headOvers: { color: '#C9DDD1', fontSize: 18, fontFamily: F.m, marginBottom: 10 },
  headSub: { color: '#C9DDD1', fontSize: 13, fontFamily: F.r },
  winTrack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' },
  winText: { color: '#fff', fontFamily: F.b, fontSize: 13, maxWidth: '48%' },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segOn: { backgroundColor: C.primary },
  segText: { fontFamily: F.b, color: C.sub },
  table: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  th: { fontSize: 12, fontFamily: F.b, color: C.sub, textAlign: 'center' },
  td: { fontSize: 15, fontFamily: F.m, color: C.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
  how: { fontSize: 12, fontFamily: F.r, color: C.sub, marginTop: -4, marginBottom: 2 },
  subHead: { color: C.text, fontFamily: F.b, fontSize: 13, marginBottom: 4 },
  divider: { height: 1, backgroundColor: C.line, marginVertical: 8 },
  hint: { fontSize: 12, color: C.faint, marginTop: 4, fontFamily: F.r },
  overRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, backgroundColor: C.card, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.line },
  overLabel: { fontFamily: F.m, color: C.sub, fontSize: 12, letterSpacing: 0.8 },
  overCard: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line, gap: 10 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dotEmpty: { backgroundColor: C.primarySoft, opacity: 0.55 },
  dotEmptyText: { color: C.primary, fontFamily: F.xb, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridBtn: { width: '47%', flexGrow: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14, gap: 2 },
  gridWide: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14, gap: 2 },
  gridText: { color: C.text, fontFamily: F.b, fontSize: 15 },
  gridSub: { color: C.sub, fontFamily: F.r, fontSize: 11 },
  gridHead: { color: C.sub, fontFamily: F.m, fontSize: 13, marginTop: 4 },
  rainBadge: { alignSelf: 'flex-start', backgroundColor: '#0284C7', color: '#fff', fontFamily: F.xb, fontSize: 11, letterSpacing: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', marginBottom: 4 },
  ppBadge: { alignSelf: 'flex-start', backgroundColor: '#7C3AED', color: '#fff', fontFamily: F.xb, fontSize: 11, letterSpacing: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', marginBottom: 4 },
  freeHit: { backgroundColor: C.warn, color: '#fff', fontFamily: F.xb, fontSize: 11, letterSpacing: 0.8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  key: {
    width: '22%', flexGrow: 1, flexBasis: 0, borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 4,
  },
  keyText: { fontSize: 26, fontFamily: F.b },
  keySmall: { fontSize: 13, fontFamily: F.b },
  coin: {
    alignSelf: 'center', width: 110, height: 110, borderRadius: 55, backgroundColor: '#FACC15', borderWidth: 6, borderColor: '#CA8A04',
    alignItems: 'center', justifyContent: 'center',
  },
  coinText: { fontSize: 22, fontFamily: F.k, color: '#713F12' },
});
