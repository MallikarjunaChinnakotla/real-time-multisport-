import { Switch, Text, View } from 'react-native';
import { same } from '../../api';
import { TEAM_STATS, VAR_DECISIONS, teamStat } from '../../football';
import { Btn, C, F, Field, Muted, Select, Sheet, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import { GoalButtons, GoalSheets } from '../team/GoalKit';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';

const HOWS: [string, string][] = [['open', 'Open play'], ['header', 'Header'], ['penalty', 'Penalty'], ['free kick', 'Free kick']];
const SHOW: [string, string][] = [['shots', 'Shots'], ['shot_on', 'On target'], ['corner', 'Corners'], ['foul', 'Fouls'], ['offside', 'Offsides'], ['save', 'Saves']];

/** Penalties: kicks alternate; only players on the pitch at the end; nobody kicks twice until all their team-mates have. */
function FootballShootout({ kit }: { kit: LiveKit }) {
  const { g, f, setF, record, saving, tn, onField, chips, t1, t2 } = kit;
  const forced = g.x.nextKicker != null ? String(g.x.nextKicker) : null;
  const team = forced ?? f.team ?? String(t1);
  const kicked: string[] = g.x.kickers?.[team] ?? [];
  const pool = onField(team).slice(0, Math.min(g.x.eligible ?? 99, onField(team).length));
  const allKicked = pool.length > 0 && pool.every((p) => kicked.includes(p));
  const takers = allKicked ? pool : pool.filter((p) => !kicked.includes(p));
  const kick = (scored: boolean) => record({ kind: 'shootout', team: Number(team), player: f.player ?? '', scored: scored ? 'Yes' : 'No' }).then(() => setF({ team: String(same(team, t1) ? t2 : t1) }));
  return (
    <Panel style={{ gap: 10 }}>
      <Text style={x.h}>Penalties: {g.x.so.a}-{g.x.so.b}</Text>
      <Muted>Best of 5 each, alternating, then sudden death. Only players on the pitch at the end take part; nobody kicks twice until all their team-mates have. {g.x.so.decided ? `${tn(g.x.so.winner)} have won it: end the match.` : ''}</Muted>
      {forced ? <Text style={x.label}>Next kick: {tn(team)}</Text>
        : <Select label="First kick" value={team} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />}
      {chips(takers, takers.includes(f.player) ? f.player : '', (v) => setF({ ...f, team, player: v }), true)}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Scored" disabled={g.x.so.decided || saving} onPress={() => kick(true)} style={{ flex: 1 }} />
        <Btn title="Missed / saved" variant="secondary" disabled={g.x.so.decided || saving} onPress={() => kick(false)} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

/**
 * Football scoring: goals (scorer, assist, how), own goals, cards (second yellow = red; team officials too), substitutions
 * (windows, concussion subs, no re-entry), missed penalties, shots / corners / fouls / offsides / saves, VAR reviews,
 * added time, kick-off, and the penalty shoot-out.
 */
export function FootballPanel({ kit }: { kit: LiveKit }) {
  const { g, match, t1, t2, f, setF, sheet, setSheet, small, record, saving, tn, onField, squad, chips, sideColor } = kit;
  if (g.period === 9) return <FootballShootout kit={kit} />;
  const side = (t: any) => (same(t, t1) ? g.a : g.b);
  const T = String(f.team ?? t1);
  // who can come on: the squad less those on the pitch, sent off or already substituted (no re-entry)
  const bench = squad(T).filter((p) => !onField(T).includes(p) && !(g.x.sentOff ?? []).includes(p) && !(g.x.off?.[T] ?? []).includes(p));
  const level = g.x.agg ? g.x.agg.a === g.x.agg.b : g.a.score === g.b.score;
  const teamSel = (onChange?: (v: string) => void) => <Select label="Team" value={f.team ?? ''} onChange={(v) => v && (onChange ? onChange(v) : setF({ ...f, team: v, player: '', in_player: '', out_player: '' }))} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />;
  return (
    <>
      {g.x.kickoff != null && <Muted>Kick-off this period: {tn(g.x.kickoff)}</Muted>}
      <GoalButtons kit={kit} how="open" />
      {small([
        ['Card', () => { setF({ team: String(t1), color: 'yellow' }); setSheet('fcard'); }],
        ['Substitution', () => { setF({ team: String(t1) }); setSheet('fsub'); }],
        ['Shot / corner / foul…', () => { setF({ team: String(t1), stat: 'shot' }); setSheet('fstat'); }],
        ['VAR review', () => { setF({ team: String(t1), decision: 'no change' }); setSheet('var'); }],
        ['Own goal', () => { setF({ team: String(t1) }); setSheet('own'); }],
        ['Penalty missed', () => { setF({ team: String(t1) }); setSheet('miss'); }],
        [`Added time${g.x.added?.[g.period] ? ` (+${g.x.added[g.period]})` : ''}`, () => { setF({ minutes: String(g.x.added?.[g.period] || 3) }); setSheet('added'); }],
      ])}
      <Panel style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          <Text style={[x.label, { flex: 1, color: sideColor(t1) }]} numberOfLines={1}>{tn(t1)}</Text>
          <Text style={[x.label, { flex: 1, textAlign: 'center' }]}>Match stats</Text>
          <Text style={[x.label, { flex: 1, color: sideColor(t2), textAlign: 'right' }]} numberOfLines={1}>{tn(t2)}</Text>
        </View>
        {SHOW.map(([k, l]) => (
          <View key={k} style={{ flexDirection: 'row' }}>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b }}>{teamStat(g, t1, k)}</Text>
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.r, textAlign: 'center' }}>{l}</Text>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.b, textAlign: 'right' }}>{teamStat(g, t2, k)}</Text>
          </View>
        ))}
        <Muted>Subs left: {tn(t1)} {g.x.subsLeft[String(t1)]} ({g.x.windowsLeft[String(t1)]} windows) · {tn(t2)} {g.x.subsLeft[String(t2)]} ({g.x.windowsLeft[String(t2)]} windows)</Muted>
        {g.x.onField && <Muted>On the pitch: {tn(t1)} {g.x.onField[String(t1)].length} · {tn(t2)} {g.x.onField[String(t2)].length}</Muted>}
      </Panel>
      {g.period === 2 && level && match.extra_time === 'et_so' && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.label}>Extra time is next if it stays level: who kicks off? (new toss)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[t1, t2].map((id) => <Btn key={String(id)} title={tn(id)} variant={same(match.et_kickoff, id) ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => kit.patchMatch({ et_kickoff: Number(id) })} />)}
          </View>
        </Panel>
      )}
      <GoalSheets kit={kit} hows={HOWS} assists />

      <Sheet visible={sheet === 'fcard'} onClose={() => setSheet(null)} title="Card">
        {teamSel()}
        <Select label="Card" value={f.color ?? 'yellow'} onChange={(v) => v && setF({ ...f, color: v })} options={toOptions([['yellow', 'Yellow'], ['red', 'Red']])} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>Card for a team official (coach, staff)</Text><Switch value={!!f.isOfficial} onValueChange={(v) => setF({ ...f, isOfficial: v, player: '' })} /></View>
        {f.isOfficial ? <Field label="Official's name / role" value={f.official ?? ''} onChangeText={(v) => setF({ ...f, official: v })} />
          : <><Text style={x.label}>Player</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }))}</>}
        <Muted>A second yellow is a red. A team left with fewer than 7 players can't continue.</Muted>
        <Btn title="Save" disabled={saving || (f.isOfficial ? !(f.official ?? '').trim() : !f.player)} onPress={async () => {
          const ev = f.isOfficial ? { kind: 'card', team: Number(T), player: '', official: (f.official ?? '').trim(), color: f.color ?? 'yellow' } : { kind: 'card', team: Number(T), player: f.player, color: f.color ?? 'yellow' };
          if (await record(ev)) setSheet(null);
        }} />
      </Sheet>

      <Sheet visible={sheet === 'fsub'} onClose={() => setSheet(null)} title="Substitution">
        {teamSel()}
        <Text style={x.label}>Player off</Text>{chips(onField(T), f.out_player ?? '', (v) => setF({ ...f, out_player: v }))}
        <Text style={x.label}>Player on</Text>{chips(bench, f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>Concussion substitute (extra, not counted)</Text><Switch value={!!f.concussion} onValueChange={(v) => setF({ ...f, concussion: v })} /></View>
        <Muted>{tn(T)}: {g.x.subsLeft[T]} substitution{g.x.subsLeft[T] === 1 ? '' : 's'} left in {g.x.windowsLeft[T]} window{g.x.windowsLeft[T] === 1 ? '' : 's'} (changes at half-time or before extra time use no window; several changes at one stoppage use one). Concussion subs used: {side(T).concussion}/2. Substituted players can't come back.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player || (!f.concussion && g.x.subsLeft[T] <= 0)} onPress={async () => {
          if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player, ...(f.concussion ? { concussion: 'Yes' } : {}) })) setSheet(null);
        }} />
      </Sheet>

      <Sheet visible={sheet === 'fstat'} onClose={() => setSheet(null)} title="Match statistic">
        {teamSel()}
        <Select label="What happened" value={f.stat ?? 'shot'} onChange={(v) => v && setF({ ...f, stat: v })} options={toOptions(TEAM_STATS)} />
        <Text style={x.label}>Player (optional)</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Muted>Goals count as shots on target by themselves; record only shots that didn't go in.</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stat', team: Number(T), stat: f.stat ?? 'shot', player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'var'} onClose={() => setSheet(null)} title="VAR review">
        {teamSel((v) => setF({ ...f, team: v }))}
        <Select label="Decision" value={f.decision ?? 'no change'} onChange={(v) => v && setF({ ...f, decision: v })} options={toOptions(VAR_DECISIONS)} />
        <Field label="Note (optional)" value={f.note ?? ''} onChangeText={(v) => setF({ ...f, note: v })} />
        <Muted>"Goal disallowed" takes the last goal off the score (it stays in the timeline). For a goal awarded, a penalty or a card, also record the goal / card itself.</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'var', team: Number(T), decision: f.decision ?? 'no change', note: (f.note ?? '').trim() })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'added'} onClose={() => setSheet(null)} title={`Added time · ${g.periodLabel}`}>
        <Select label="Minutes shown by the fourth official" value={f.minutes ?? '3'} onChange={(v) => v && setF({ ...f, minutes: v })} options={Array.from({ length: 15 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} min` }))} />
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'added', minutes: Number(f.minutes ?? 3) })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function FootballLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={FootballPanel} />;
}
