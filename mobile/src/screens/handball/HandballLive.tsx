import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { same } from '../../api';
import { HB_STATS, hbElapsed, hbTeamRows } from '../../handball';
import { Btn, C, F, Field, Muted, Select, Sheet, mmss, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import { GoalButtons, GoalSheets } from '../team/GoalKit';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';

const HOWS: [string, string][] = [['field', 'Field goal'], ['7m', '7-m throw'], ['fast break', 'Fast break'], ['empty goal', 'Into an empty goal']];
const ROWS = ['Shooting', '7-m throws', 'GK saves'];

/** 7-m throws: alternate; 5 different throwers per round of five; disqualified / still-suspended players can't throw. */
function HandballShootout({ kit }: { kit: LiveKit }) {
  const { g, f, setF, record, saving, tn, chips, t1, t2 } = kit;
  const forced = g.x.nextKicker != null ? String(g.x.nextKicker) : null;
  const team = forced ?? f.team ?? String(t1);
  const thrown: string[] = g.x.kickers?.[team] ?? [];
  const block = thrown.slice(Math.floor(thrown.length / 5) * 5);
  const takers = (g.x.eligible(team) as string[]).filter((p) => !block.includes(p));
  const go = (scored: boolean) => record({ kind: 'shootout', team: Number(team), player: f.player ?? '', scored: scored ? 'Yes' : 'No' }).then(() => setF({ team: String(same(team, t1) ? t2 : t1) }));
  return (
    <Panel style={{ gap: 10 }}>
      <Text style={x.h}>7-m throws: {g.x.so.a}-{g.x.so.b}{g.x.so.sudden ? ' · sudden death' : ''}</Text>
      <Muted>5 throws each, alternating, by 5 different players; then pairs of throws until one team leads (each team may name five again). Disqualified or still-suspended players can't throw. {g.x.so.decided ? `${tn(g.x.so.winner)} have won it: end the match.` : ''}</Muted>
      {forced ? <Text style={x.label}>Next throw: {tn(team)}</Text>
        : <Select label="First throw" value={team} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />}
      {chips(takers, takers.includes(f.player) ? f.player : '', (v) => setF({ ...f, team, player: v }), true)}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Scored" disabled={g.x.so.decided || saving} onPress={() => go(true)} style={{ flex: 1 }} />
        <Btn title="Missed / saved" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => go(false)} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

/**
 * Handball scoring: goals (scorer, assist), 7-m throws awarded / missed, warnings (3 per team, 1 per player, 1 for officials),
 * 2-minute suspensions counted in playing time (team plays short), disqualifications (red / blue / last 30 s) with 2 minutes short
 * then a replacement, officials' punishments, faulty substitutions, timeouts with their limits, passive play, empty goal,
 * shots / saves / steals / technical faults, throw-off, breaks, second extra time and the 7-m shoot-out.
 */
export function HandballPanel({ kit: k0 }: { kit: LiveKit }) {
  const { g, match, t1, t2, f, setF, sheet, setSheet, small, saving, tn, pn, squad, chips, sideColor, clock, clockOn, nextPeriod } = k0;
  const [brk, setBrk] = useState<number | null>(null);
  useEffect(() => { if (brk == null || brk <= 0) return; const t = setTimeout(() => setBrk(brk - 1), 1000); return () => clearTimeout(t); }, [brk]);
  if (g.period === 9) return <HandballShootout kit={k0} />;
  const nowEl = Math.max(g.x.nowEl ?? 0, hbElapsed(g.period, clock) ?? 0);
  const running = (g.x.suspended ?? []).filter((s: any) => s.untilEl > nowEl);
  const backNow = (t: any) => (g.x.suspended ?? []).filter((s: any) => s.untilEl <= nowEl && !s.dq && !s.official && same(s.team, t)).map((s: any) => s.player as string);
  const out = (t: any) => [...(g.x.sentOff ?? []), ...running.filter((s: any) => same(s.team, t) && s.player).map((s: any) => s.player)];
  const onField = (t: any): string[] => [...new Set([...(g.x.onField ? g.x.onField[String(t)] ?? [] : squad(t)), ...backNow(t)])].filter((p: string) => !out(t).includes(p));
  const short = (t: any) => running.filter((s: any) => same(s.team, t)).length;
  const record = k0.record;
  const kit: LiveKit = { ...k0, onField };
  const T = String(f.team ?? t1);
  const bench = squad(T).filter((p) => !onField(T).includes(p) && !out(T).includes(p));
  const replaceable = (g.x.sentOff ?? []).filter((p: string) => !(g.x.replaced ?? []).includes(p) && same(k0.d.players.find((y: any) => same(y.player_id, p))?.team_id, T) && !running.some((s: any) => s.player === p && s.dq));
  const level = g.a.score === g.b.score;
  const lateTo = g.period === 2 && clock != null && clock >= 2 * g.x.H - 300;
  const toBlocked = (t: string) => g.x.timeoutsLeft[t] <= 0 || (lateTo && g.x.lateTimeouts[t] >= 1);
  const last30 = clock != null && g.period >= 2 && clock >= k0.R.periodEnd!(match, g.period) - 30;
  const teamSel = () => <Select label="Team" value={f.team ?? ''} onChange={(v) => v && setF({ ...f, team: v, player: '', in_player: '', out_player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />;
  const periodOver = !clockOn && clock != null && clock >= k0.R.periodEnd!(match, g.period);
  const breakLen = g.period === 1 ? 900 : g.period === 3 || g.period === 5 ? 60 : 300;
  return (
    <>
      {g.x.throwOff != null && <Muted>Throw-off this period: {tn(g.x.throwOff)}</Muted>}
      {g.x.passive != null && (
        <Panel style={{ gap: 6, borderColor: '#F59E0B', borderWidth: 1 }}>
          <Text style={x.h}>Passive play warning · {tn(g.x.passive)}</Text>
          <Muted>At most 4 more passes before a shot, or the ball goes to the opponent.</Muted>
          <Btn title="Warning over" variant="secondary" onPress={() => record({ kind: 'passive_over', team: Number(g.x.passive) })} />
        </Panel>
      )}
      {replaceable.length > 0 && <Text style={{ color: C.danger, fontFamily: F.sb }}>{tn(T)}: 2 minutes over, a replacement may enter for {replaceable.map(pn).join(', ')} (Substitution)</Text>}
      {periodOver && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>{g.periodLabel} over</Text>
          {brk == null ? <Btn title={`Start the break (${mmss(breakLen)})`} variant="secondary" onPress={() => setBrk(breakLen)} />
            : <Text style={[x.h, { color: brk === 0 ? C.danger : C.text }]}>Break {mmss(brk)}{brk === 0 ? ' · time to restart' : ''}</Text>}
          {match.extra_time === 'et_so' && level && (g.period === 4 || g.period === 5) && <Btn title={g.period === 4 ? 'Still level: start the second extra time' : 'Start the 2nd half of the second extra time'} onPress={() => nextPeriod(g.period + 1)} />}
          {match.extra_time === 'et_so' && level && (g.period === 2 || g.period === 4) && (
            <View style={{ gap: 4 }}>
              <Text style={x.label}>New toss for extra time: who throws off?</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>{[t1, t2].map((id) => <Btn key={String(id)} title={tn(id)} variant={same(match[g.period === 2 ? 'et_kickoff' : 'et2_kickoff'], id) ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => k0.patchMatch({ [g.period === 2 ? 'et_kickoff' : 'et2_kickoff']: Number(id) })} />)}</View>
            </View>
          )}
        </Panel>
      )}
      <GoalButtons kit={kit} how="field" />
      {small([
        ['2-min suspension', () => { setF({ team: String(t1), reason: '' }); setSheet('hsusp'); }],
        ['Card', () => { setF({ team: String(t1), color: 'yellow' }); setSheet('hcard'); }],
        ['Team timeout', () => { setF({ team: String(t1) }); setSheet('hto'); }],
        ['Substitution', () => { setF({ team: String(t1) }); setSheet('hsub'); }],
        ['7-m awarded', () => { setF({ team: String(t1) }); setSheet('hseven'); }],
        ['7-m missed', () => { setF({ team: String(t1) }); setSheet('miss'); }],
        ['Shot / save / steal…', () => { setF({ team: String(t1), stat: 'save' }); setSheet('hstat'); }],
        ['Passive play', () => { setF({ team: String(t1) }); setSheet('hpass'); }, g.x.passive != null],
        ['Empty goal (7 court players)', () => { setF({ team: String(t1) }); setSheet('hgk'); }],
      ])}
      {running.length > 0 && (
        <Panel style={{ gap: 4 }}>
          <Text style={x.h}>Playing short</Text>
          {running.map((s: any, i: number) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, color: C.text, fontFamily: F.r }}>{tn(s.team)}: {s.player ? pn(s.player) : `official (${s.official})`}{s.dq ? ' · disqualified' : ''} · {mmss(s.untilEl - nowEl)}</Text>
              {!s.dq && s.player ? <Text onPress={() => record({ kind: 'return', team: Number(s.team), player: s.player })} style={{ color: k0.K.primary, fontFamily: F.b }}>End now</Text> : null}
            </View>
          ))}
          <Muted>Counted in playing time; a suspended player can't be replaced. {tn(t1)} −{short(t1)} · {tn(t2)} −{short(t2)}</Muted>
        </Panel>
      )}
      <Panel style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          <Text style={[x.label, { flex: 1, color: sideColor(t1) }]} numberOfLines={1}>{tn(t1)}</Text>
          <Text style={[x.label, { flex: 1, textAlign: 'center' }]}>Match stats</Text>
          <Text style={[x.label, { flex: 1, color: sideColor(t2), textAlign: 'right' }]} numberOfLines={1}>{tn(t2)}</Text>
        </View>
        {ROWS.map((l, i) => (
          <View key={l} style={{ flexDirection: 'row' }}>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b }}>{hbTeamRows(g, t1)[i]}</Text>
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.r, textAlign: 'center' }}>{l}</Text>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b, textAlign: 'right' }}>{hbTeamRows(g, t2)[i]}</Text>
          </View>
        ))}
        <Muted>Timeouts left: {tn(t1)} {g.x.timeoutsLeft[String(t1)]} · {tn(t2)} {g.x.timeoutsLeft[String(t2)]} · Warnings left: {tn(t1)} {g.x.warningsLeft[String(t1)]} · {tn(t2)} {g.x.warningsLeft[String(t2)]}</Muted>
        <Muted>On court: {tn(t1)} {onField(t1).length}{g.x.noGk[String(t1)] ? ' (empty goal)' : ''} · {tn(t2)} {onField(t2).length}{g.x.noGk[String(t2)] ? ' (empty goal)' : ''}</Muted>
      </Panel>
      <GoalSheets kit={kit} hows={HOWS} assists />

      <Sheet visible={sheet === 'hsusp'} onClose={() => setSheet(null)} title="2-minute suspension">
        {teamSel()}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>For a team official</Text><Switch value={!!f.isOfficial} onValueChange={(v) => setF({ ...f, isOfficial: v, player: '' })} /></View>
        {f.isOfficial ? <Field label="Official's name / role" value={f.official ?? ''} onChangeText={(v) => setF({ ...f, official: v })} /> : (<>
          <Text style={x.label}>Player</Text>{chips(squad(T).filter((p) => !(g.x.sentOff ?? []).includes(p)), f.player ?? '', (v) => setF({ ...f, player: v }))}
          <Select label="Reason" value={f.reason ?? ''} onChange={(v) => setF({ ...f, reason: v ?? '' })} options={toOptions([['', 'Foul / unsportsmanlike'], ['faulty sub', 'Faulty substitution']])} />
        </>)}
        <Muted>The team plays one short for 2 minutes. A player's third suspension is a disqualification. Officials: the second 2-minute suspension disqualifies.</Muted>
        <Btn title="Save" disabled={saving || (f.isOfficial ? !(f.official ?? '').trim() : !f.player)} onPress={async () => { if (await record(f.isOfficial ? { kind: 'suspension', team: Number(T), player: '', official: (f.official ?? '').trim() } : { kind: 'suspension', team: Number(T), player: f.player, reason: f.reason ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hcard'} onClose={() => setSheet(null)} title="Card">
        {teamSel()}
        <Select label="Card" value={f.color ?? 'yellow'} onChange={(v) => v && setF({ ...f, color: v })} options={toOptions([['yellow', 'Yellow (warning)'], ['red', 'Red (disqualification)'], ['blue', 'Blue (disqualification + written report)']])} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>For a team official</Text><Switch value={!!f.isOfficial} onValueChange={(v) => setF({ ...f, isOfficial: v, player: '' })} /></View>
        {f.isOfficial ? <Field label="Official's name / role" value={f.official ?? ''} onChangeText={(v) => setF({ ...f, official: v })} />
          : <><Text style={x.label}>Player</Text>{chips(squad(T).filter((p) => !(g.x.sentOff ?? []).includes(p) && !(f.color === 'yellow' && g.x.yellowOf?.[p])), f.player ?? '', (v) => setF({ ...f, player: v }))}</>}
        {f.color !== 'yellow' && !f.isOfficial && last30 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>Last 30 seconds: unsportsmanlike (7-m to the opponent)</Text><Switch value={!!f.last30} onValueChange={(v) => setF({ ...f, last30: v })} /></View>}
        <Muted>Warnings: one per player, 3 per team ({tn(T)}: {g.x.warningsLeft[T]} left), 1 for all officials together. A disqualification also means 2 minutes playing short; then a replacement may come on.</Muted>
        <Btn title="Save" disabled={saving || (f.isOfficial ? !(f.official ?? '').trim() : !f.player) || (f.color === 'yellow' && !f.isOfficial && g.x.warningsLeft[T] <= 0)} onPress={async () => {
          const ev = f.isOfficial ? { kind: 'card', team: Number(T), player: '', official: (f.official ?? '').trim(), color: f.color ?? 'yellow' } : { kind: 'card', team: Number(T), player: f.player, color: f.color ?? 'yellow', ...(f.last30 ? { last30: 'Yes' } : {}) };
          if (await record(ev)) setSheet(null);
        }} />
      </Sheet>

      <Sheet visible={sheet === 'hto'} onClose={() => setSheet(null)} title="Team timeout">
        {teamSel()}
        <Muted>3 per match in regular time, at most 2 per half, only 1 in the last 5 minutes; none in extra time. {tn(T)}: {g.x.timeoutsLeft[T]} available now.</Muted>
        <Btn title="Save" disabled={saving || toBlocked(T)} onPress={async () => { if (await record({ kind: 'timeout', team: Number(T) })) { k0.setClockOn(false); setSheet(null); } }} />
      </Sheet>

      <Sheet visible={sheet === 'hsub'} onClose={() => setSheet(null)} title="Substitution">
        {teamSel()}
        <Text style={x.label}>Player off (or disqualified player to replace)</Text>{chips([...onField(T), ...replaceable], f.out_player ?? '', (v) => setF({ ...f, out_player: v }))}
        <Text style={x.label}>Player on</Text>{chips(bench, f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        <Muted>Unlimited, through the substitution zone; players may come back on. A faulty substitution is a 2-minute suspension.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player} onPress={async () => { if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hseven'} onClose={() => setSheet(null)} title="7-m throw awarded">
        {teamSel()}
        <Muted>Then record the result: a goal (how: 7-m throw), "7-m missed", or a goalkeeper save (7-m).</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'seven', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hstat'} onClose={() => setSheet(null)} title="Statistic">
        {teamSel()}
        <Select label="What happened" value={f.stat ?? 'save'} onChange={(v) => v && setF({ ...f, stat: v })} options={toOptions(HB_STATS)} />
        <Text style={x.label}>Player (optional)</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Muted>Saves are credited to the goalkeeper's team; goals count as shots by themselves.</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stat', team: Number(T), stat: f.stat ?? 'save', player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hpass'} onClose={() => setSheet(null)} title="Passive play warning">
        {teamSel()}
        <Btn title="Warning signal shown" disabled={saving} onPress={async () => { if (await record({ kind: 'passive', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'hgk'} onClose={() => setSheet(null)} title="Empty goal">
        {teamSel()}
        <Muted>A team may replace its goalkeeper with a 7th court player.</Muted>
        <Btn title={g.x.noGk[T] ? 'Goalkeeper back in goal' : 'Playing with 7 court players'} disabled={saving} onPress={async () => { if (await record({ kind: 'no_gk', team: Number(T), on: g.x.noGk[T] ? 'No' : 'Yes' })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function HandballLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={HandballPanel} />;
}
