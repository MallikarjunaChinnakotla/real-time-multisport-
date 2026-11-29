import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { same } from '../../api';
import { HOCKEY_STATS, REFERRAL_DECISIONS, hockeyElapsed, hockeyTeamStat } from '../../hockey';
import { Btn, C, F, Field, Muted, Select, Sheet, mmss, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import { GoalButtons, GoalSheets } from '../team/GoalKit';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';

const HOWS: [string, string][] = [['field', 'Field goal'], ['penalty corner', 'Penalty corner'], ['penalty stroke', 'Penalty stroke'], ['deflection', 'Deflected off a defender (in the circle)']];
const SHOW: [string, string][] = [['circle', 'Circle entries'], ['shots', 'Shots'], ['on', 'On goal'], ['pcs', 'Penalty corners'], ['pcGoals', 'PC goals'], ['strokes', 'Strokes'], ['save', 'Saves']];

/** Shoot-out: alternate; 8 seconds each; the first five are different players; sudden death reverses the order; excluded: sent off / still suspended. */
function HockeyShootout({ kit }: { kit: LiveKit }) {
  const { g, f, setF, record, saving, tn, chips, t1, t2 } = kit;
  const forced = g.x.nextKicker != null ? String(g.x.nextKicker) : null;
  const team = forced ?? f.team ?? String(t1);
  const taken: string[] = g.x.kickers?.[team] ?? [];
  const elig: string[] = g.x.eligibleOf(team);
  const sd = taken.length >= 5, cycle = sd ? taken.slice(5 + Math.floor((taken.length - 5) / Math.max(1, elig.length)) * elig.length) : taken;
  const takers = elig.filter((p) => !cycle.includes(p));
  const go = (scored: boolean, how = '') => record({ kind: 'shootout', team: Number(team), player: f.player ?? '', scored: scored ? 'Yes' : 'No', how }).then(() => setF({ team: String(same(team, t1) ? t2 : t1) }));
  return (
    <Panel style={{ gap: 10 }}>
      <Text style={x.h}>Shoot-out: {g.x.so.a}-{g.x.so.b}{g.x.so.sudden ? ' · sudden death' : ''}</Text>
      <Muted>5 attempts each, alternating, 8 seconds from the 23 m line. Then sudden death, with the other team going first. Players sent off or still suspended can't take part. {g.x.so.decided ? `${tn(g.x.so.winner)} have won it: end the match.` : ''}</Muted>
      {forced ? <Text style={x.label}>Next attempt: {tn(team)}</Text>
        : <Select label="First attempt" value={team} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />}
      {chips(takers, takers.includes(f.player) ? f.player : '', (v) => setF({ ...f, team, player: v }), true)}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Scored" disabled={g.x.so.decided || saving} onPress={() => go(true)} style={{ flex: 1 }} />
        <Btn title="Missed / saved / 8 s up" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => go(false)} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Stroke scored" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => go(true, 'stroke')} style={{ flex: 1 }} />
        <Btn title="Stroke missed" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => go(false, 'stroke')} style={{ flex: 1 }} />
      </View>
      <Btn title="Retake (attempt doesn't count)" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => record({ kind: 'shootout', team: Number(team), player: f.player ?? '', retake: 'Yes' })} />
      <Muted>A foul by the defending goalkeeper gives a penalty stroke (record its result) or a retake.</Muted>
    </Panel>
  );
}

/**
 * Hockey scoring: field / penalty-corner / penalty-stroke / deflected goals, penalty corners (played out even after time),
 * strokes awarded, green / yellow (5 or 10 min) / red cards with suspensions counted in playing time, rolling substitutions,
 * circle entries / shots / saves, video referrals, playing without a goalkeeper, centre pass, breaks, and the shoot-out.
 */
export function HockeyPanel({ kit: k0 }: { kit: LiveKit }) {
  const { g, match, t1, t2, f, setF, sheet, setSheet, small, saving, tn, pn, squad, chips, sideColor, clock, clockOn, setClockOn } = k0;
  const [brk, setBrk] = useState<number | null>(null);
  useEffect(() => { if (brk == null || brk <= 0) return; const t = setTimeout(() => setBrk(brk - 1), 1000); return () => clearTimeout(t); }, [brk]);
  if (g.period === 9) return <HockeyShootout kit={k0} />;
  // playing time now (live clock) → which suspensions are still running
  const nowEl = Math.max(g.x.lastEl ?? 0, hockeyElapsed(match, g.period, clock) ?? 0);
  const susp = (g.x.suspended ?? []).filter((s: any) => s.untilEl > nowEl);
  const out = (t: any) => [...(g.x.sentOff ?? []), ...susp.filter((s: any) => same(s.team, t)).map((s: any) => s.player)];
  // suspensions that have run out on the live clock: back on the pitch now (the engine catches up at the next event)
  const backNow = (t: any) => (g.x.suspended ?? []).filter((s: any) => s.untilEl <= nowEl && same(s.team, t) && !(g.x.sentOff ?? []).includes(s.player)).map((s: any) => s.player as string);
  const onField = (t: any): string[] => [...new Set([...(g.x.onField ? g.x.onField[String(t)] ?? [] : squad(t)), ...backNow(t)])].filter((p: string) => !out(t).includes(p));
  // clock stops after a goal and when a penalty corner is awarded
  const record = async (ev: Record<string, any>) => { const ok = await k0.record(ev); if (ok && ['goal', 'pc', 'stroke'].includes(ev.kind)) setClockOn(false); return ok; };
  const kit: LiveKit = { ...k0, onField, record };
  const T = String(f.team ?? t1);
  const bench = squad(T).filter((p) => !onField(T).includes(p) && !out(T).includes(p));
  const level = g.a.score === g.b.score;
  const teamSel = () => <Select label="Team" value={f.team ?? ''} onChange={(v) => v && setF({ ...f, team: v, player: '', in_player: '', out_player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />;
  const quarterOver = clock === 0 && !clockOn;
  return (
    <>
      {g.x.centre != null && <Muted>Centre pass this quarter: {tn(g.x.centre)}{g.x.endsChanged ? ' · ends changed at half-time' : ''}</Muted>}
      {g.x.pcOpen != null && (
        <Panel style={{ gap: 6, borderColor: '#F59E0B', borderWidth: 1 }}>
          <Text style={x.h}>Penalty corner · {tn(g.x.pcOpen)}</Text>
          <Muted>Clock stopped while it is set. It is played to the end even if time runs out. No substitutions until it's over (except an injured goalkeeper).</Muted>
          <Btn title="Corner over (no goal)" variant="secondary" disabled={saving} onPress={() => record({ kind: 'pc_over', team: Number(g.x.pcOpen) })} />
        </Panel>
      )}
      {quarterOver && g.x.pcOpen == null && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>{g.periodLabel} over</Text>
          {brk == null ? <Btn title={`Start the break (${g.period === 2 ? '10 min half-time' : '2 min'})`} variant="secondary" onPress={() => setBrk(g.period === 2 ? 600 : 120)} />
            : <Text style={[x.h, { color: brk === 0 ? C.danger : C.text }]}>Break {mmss(brk)}{brk === 0 ? ' · time to restart' : ''}</Text>}
          {g.period < 4 ? <Muted>Start {`Q${g.period + 1}`} from Match control.</Muted> : level && match.points_system === 'shootout' ? (
            <Btn title="Level: start the shoot-out (league rule)" onPress={() => record({ kind: 'period', period: 9, clock: 0 })} />
          ) : null}
        </Panel>
      )}
      <GoalButtons kit={kit} how="field" />
      {small([
        ['Penalty corner', () => { setF({ team: String(t1) }); setSheet('hpc'); }, g.x.pcOpen != null],
        ['Penalty stroke awarded', () => { setF({ team: String(t1) }); setSheet('hstroke'); }],
        ['Card', () => { setF({ team: String(t1), color: 'green', minutes: '5' }); setSheet('hcard'); }],
        ['Substitution', () => { setF({ team: String(t1) }); setSheet('hsub'); }],
        ['Circle entry / shot / save', () => { setF({ team: String(t1), stat: 'circle' }); setSheet('hstat'); }],
        ['Stroke missed', () => { setF({ team: String(t1) }); setSheet('miss'); }],
        ['Video referral', () => { setF({ team: String(t1), upheld: 'No', decision: '' }); setSheet('href'); }],
        ['Goalkeeper on / off', () => { setF({ team: String(t1) }); setSheet('hgk'); }],
      ])}
      {susp.length > 0 && (
        <Panel style={{ gap: 4 }}>
          <Text style={x.h}>Suspended (playing time)</Text>
          {susp.map((s: any) => <View key={s.player} style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: C.text, fontFamily: F.r }}>{pn(s.player)} ({tn(s.team)}) · {s.color} · back in {mmss(s.untilEl - nowEl)}</Text><Text onPress={() => record({ kind: 'return', team: Number(s.team), player: s.player })} style={{ color: k0.K.primary, fontFamily: F.b }}>Return now</Text></View>)}
          <Muted>The team plays short; a suspended player can't be replaced.</Muted>
        </Panel>
      )}
      <Panel style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          <Text style={[x.label, { flex: 1, color: sideColor(t1) }]} numberOfLines={1}>{tn(t1)}</Text>
          <Text style={[x.label, { flex: 1, textAlign: 'center' }]}>Match stats</Text>
          <Text style={[x.label, { flex: 1, color: sideColor(t2), textAlign: 'right' }]} numberOfLines={1}>{tn(t2)}</Text>
        </View>
        {SHOW.map(([kk, l]) => (
          <View key={kk} style={{ flexDirection: 'row' }}>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b }}>{hockeyTeamStat(g, t1, kk)}</Text>
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.r, textAlign: 'center' }}>{l}</Text>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b, textAlign: 'right' }}>{hockeyTeamStat(g, t2, kk)}</Text>
          </View>
        ))}
        <Muted>Video referrals left: {tn(t1)} {g.x.referralsLeft[String(t1)]} · {tn(t2)} {g.x.referralsLeft[String(t2)]}</Muted>
        <Muted>On the pitch: {tn(t1)} {onField(t1).length}{g.x.noGk[String(t1)] ? ' (no GK)' : ''} · {tn(t2)} {onField(t2).length}{g.x.noGk[String(t2)] ? ' (no GK)' : ''}</Muted>
        <Muted>Stop the clock for goals, penalty corners and injuries (it pauses itself after a goal or corner).</Muted>
      </Panel>
      <GoalSheets kit={kit} hows={HOWS} />

      <Sheet visible={sheet === 'hpc'} onClose={() => setSheet(null)} title="Penalty corner">
        {teamSel()}
        <Btn title="Penalty corner awarded" disabled={saving} onPress={async () => { if (await record({ kind: 'pc', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hstroke'} onClose={() => setSheet(null)} title="Penalty stroke awarded">
        {teamSel()}
        <Muted>Then record the result: a goal (how: penalty stroke) or "Stroke missed".</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stroke', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hcard'} onClose={() => setSheet(null)} title="Card">
        {teamSel()}
        <Select label="Card" value={f.color ?? 'green'} onChange={(v) => v && setF({ ...f, color: v })} options={toOptions([['green', 'Green (2 min)'], ['yellow', 'Yellow (5 or 10 min)'], ['red', 'Red (rest of the match)']])} />
        {f.color === 'yellow' && <Select label="Suspension" value={f.minutes ?? '5'} onChange={(v) => v && setF({ ...f, minutes: v })} options={toOptions([['5', '5 minutes'], ['10', '10 minutes']])} />}
        <Text style={x.label}>Player</Text>{chips(squad(T).filter((p) => !(g.x.sentOff ?? []).includes(p)), f.player ?? '', (v) => setF({ ...f, player: v }))}
        <Muted>A second green to the same player becomes a yellow; a second yellow is at least 10 minutes. Suspension time counts only while the clock runs.</Muted>
        <Btn title="Save" disabled={saving || !f.player} onPress={async () => { if (await record({ kind: 'card', team: Number(T), player: f.player, color: f.color ?? 'green', ...(f.color === 'yellow' ? { minutes: Number(f.minutes ?? 5) } : {}) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hsub'} onClose={() => setSheet(null)} title="Substitution">
        {teamSel()}
        <Text style={x.label}>Player off</Text>{chips(onField(T), f.out_player ?? '', (v) => setF({ ...f, out_player: v }))}
        <Text style={x.label}>Player on</Text>{chips(bench, f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        {g.x.pcOpen != null && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>Injured goalkeeper (allowed during a corner)</Text><Switch value={!!f.gk} onValueChange={(v) => setF({ ...f, gk: v })} /></View>}
        <Muted>Rolling substitutions: unlimited, and players may come back on. Sent-off or suspended players can't be replaced.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player || (g.x.pcOpen != null && !f.gk)} onPress={async () => { if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player, ...(f.gk ? { gk_injury: 'Yes' } : {}) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hstat'} onClose={() => setSheet(null)} title="Match statistic">
        {teamSel()}
        <Select label="What happened" value={f.stat ?? 'circle'} onChange={(v) => v && setF({ ...f, stat: v })} options={toOptions(HOCKEY_STATS)} />
        <Text style={x.label}>Player (optional)</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Muted>Goals count as shots on goal by themselves.</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stat', team: Number(T), stat: f.stat ?? 'circle', player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'href'} onClose={() => setSheet(null)} title="Video referral">
        {teamSel()}
        <Muted>{tn(T)} have {g.x.referralsLeft[T]} referral{g.x.referralsLeft[T] === 1 ? '' : 's'} left (kept when successful).</Muted>
        <Select label="Outcome" value={f.upheld ?? 'No'} onChange={(v) => v && setF({ ...f, upheld: v })} options={toOptions([['Yes', 'Successful: decision changed'], ['No', 'Unsuccessful: decision stands']])} />
        {f.upheld === 'Yes' && <Select label="New decision" value={f.decision ?? ''} onChange={(v) => v && setF({ ...f, decision: v })} options={toOptions(REFERRAL_DECISIONS)} />}
        <Field label="Note (optional)" value={f.note ?? ''} onChangeText={(v) => setF({ ...f, note: v })} />
        <Muted>"Goal disallowed" takes the last goal off the score. For a goal, corner or stroke awarded, also record it.</Muted>
        <Btn title="Save" disabled={saving || g.x.referralsLeft[T] <= 0} onPress={async () => { if (await record({ kind: 'referral', team: Number(T), upheld: f.upheld ?? 'No', decision: f.upheld === 'Yes' ? f.decision ?? '' : '', note: (f.note ?? '').trim() })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hgk'} onClose={() => setSheet(null)} title="Goalkeeper">
        {teamSel()}
        <Muted>A team may play with 11 field players and no goalkeeper (no one may then use goalkeeping privileges).</Muted>
        <Btn title={g.x.noGk[T] ? 'Goalkeeper back on' : 'Playing without a goalkeeper'} disabled={saving} onPress={async () => { if (await record({ kind: 'no_gk', team: Number(T), on: g.x.noGk[T] ? 'No' : 'Yes' })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function HockeyLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={HockeyPanel} />;
}
