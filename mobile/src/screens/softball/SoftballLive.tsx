import { Pressable, Switch, Text, View } from 'react-native';
import { same } from '../../api';
import { PA_RESULTS, PITCHES, RUNNER_ACTIONS, pitchingLine } from '../../softball';
import { Btn, C, F, Muted, Select, Sheet, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';

const BASE_NAME = ['1st', '2nd', '3rd'];

/**
 * Softball scoring: count (balls / strikes / outs) and pitch count, plate-appearance outcomes, each runner moved on its own
 * (steal, caught stealing, wild pitch, passed ball, error, scored / out on the play), illegal pitch, substitutions
 * (re-entry, pinch hitter / runner, DP/FLEX), pitching changes, charged conferences, ejections and errors.
 */
export function SoftballPanel({ kit }: { kit: LiveKit }) {
  const { g, K, tn, pn, f, setF, record, saving, chips, small, sheet, setSheet, squad } = kit;
  const B = String(g.x.batTeam), Fd = String(g.x.fieldTeam);
  const batter = f.batter || g.x.batter;
  const pitcher = g.x.pitcher?.[Fd] ?? '';
  const pl = pitchingLine(g.stats[pitcher] ?? {});
  const T = String(f.team ?? B);
  const inGame = (t: string) => [...(g.x.order?.[t] ?? []), ...(g.x.flex?.[t] ? [g.x.flex[t]] : [])];
  // who may come on: unused players, or a starter re-entering (once, into their own spot)
  const canIn = (t: string, out: string) => squad(t).filter((p) => !inGame(t).includes(p) && !(g.x.removed ?? []).includes(p) && (
    (g.x.starters?.[t] ?? []).includes(p) ? (g.x.left ?? []).includes(p) && !(g.x.reentered ?? []).includes(p) && (g.x.order?.[t] ?? [])[(g.x.starters[t] as string[]).indexOf(p)] === out : !(g.x.played ?? []).includes(p)));
  const pa = async (r: string) => { if (await record({ kind: 'pa', team: Number(B), batter, result: r })) setF({}); };
  return (
    <>
      <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={x.diamond}>
          {([[1, 'right'], [2, 'top'], [3, 'left']] as const).map(([b, pos]) => <View key={b} style={[x.base, pos === 'right' ? { right: 0, top: 26 } : pos === 'top' ? { left: 26, top: 0 } : { left: 0, top: 26 }, g.x.bases[b - 1] && { backgroundColor: '#FACC15', borderColor: '#CA8A04' }]} />)}
          <View style={[x.base, { left: 26, top: 52, borderRadius: 2 }]} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={x.h}>{g.periodLabel} · B {g.x.balls} · S {g.x.strikes} · O {g.x.outs}</Text>
          <Muted>{tn(B)} batting{g.x.tiebreakRunner ? ' · tie-breaker runner on 2nd' : ''} · {tn(g.x.home)} is home</Muted>
          <Text style={{ color: C.text, fontFamily: F.sb }}>Batter: {pn(batter) || 'pick below'}</Text>
          <Muted>Pitching: {pitcher ? `${pn(pitcher)} · ${pl.ip} IP · ${pl.pitches} pitches` : 'not set (Pitching change)'}</Muted>
        </View>
      </Panel>
      {(g.x.must?.[B] ?? []).concat(g.x.must?.[Fd] ?? []).length > 0 && <Text style={{ color: C.danger, fontFamily: F.sb }}>Replace ejected: {[...(g.x.must[B] ?? []), ...(g.x.must[Fd] ?? [])].map(pn).join(', ')}</Text>}
      {g.x.conferencesLeft?.[Fd] === 0 && <Muted>{tn(Fd)} have used all charged conferences: the next one removes the pitcher.</Muted>}

      <Text style={x.label}>Batter (batting order followed automatically; tap to change)</Text>
      {chips(g.x.order?.[B] ?? [], batter, (v) => setF({ ...f, batter: v }))}

      <Text style={x.label}>Pitch</Text>
      <View style={x.special}>
        {PITCHES.map(([k2, l]) => (
          <Pressable key={k2} disabled={saving} onPress={() => record({ kind: 'pitch', type: k2, batter })} style={({ pressed }) => [x.spBtn, { width: '23.5%' }, pressed && { opacity: 0.7 }]}><Text style={[x.spText, { color: K.primary, fontSize: 12 }]}>{l}</Text></Pressable>
        ))}
      </View>
      {g.x.strikes === 2 && <Btn title="Dropped 3rd strike: batter reaches 1st" variant="secondary" disabled={saving || (!!g.x.bases[0] && g.x.outs < 2)} onPress={() => record({ kind: 'pitch', type: 'dropped', batter })} />}

      <Text style={x.label}>Result of the plate appearance</Text>
      <View style={x.special}>
        {PA_RESULTS.filter(([k2]) => k2 !== 'KD').map(([k2, l]) => (
          <Pressable key={k2} disabled={saving} onPress={() => pa(k2)} style={({ pressed }) => [x.spBtn, { width: '31.8%' }, pressed && { opacity: 0.7 }, ['1B', '2B', '3B', 'HR'].includes(k2) && { backgroundColor: K.soft }]}>
            <Text style={[x.spText, { color: ['K', 'OUT', 'DP', 'TP'].includes(k2) ? C.danger : K.primary, fontSize: 13 }]}>{l}</Text>
          </Pressable>
        ))}
      </View>

      {g.x.bases.some(Boolean) && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>Runners</Text>
          {[2, 1, 0].filter((i) => g.x.bases[i]).map((i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: C.text, fontFamily: F.m }}>{BASE_NAME[i]}: {pn(g.x.bases[i]) || 'runner'}</Text>
              <Btn title="Move / out" variant="secondary" onPress={() => { setF({ ...f, from: i + 1, action: i === 2 ? 'score' : 'sb' }); setSheet('srun'); }} />
            </View>
          ))}
          <Muted>Runners move automatically on hits, walks and errors; adjust each one here (e.g. a runner who scored from 2nd on a single).</Muted>
        </Panel>
      )}

      {small([
        ['Illegal pitch', () => record({ kind: 'illegal', batter })],
        ['Fielding error', () => { setF({ ...f, team: Fd }); setSheet('serr'); }],
        ['Substitution', () => { setF({ ...f, team: B, out_player: '', in_player: '' }); setSheet('ssub'); }],
        ['Pitching change', () => { setF({ ...f, team: Fd }); setSheet('spit'); }],
        ['Charged conference', () => record({ kind: 'conference', team: Number(Fd) })],
        ['Ejection', () => { setF({ ...f, team: Fd }); setSheet('seject'); }],
      ])}
      <Muted>Conferences left: {tn(g.x.vis)} {g.x.conferencesLeft?.[String(g.x.vis)]} · {tn(g.x.home)} {g.x.conferencesLeft?.[String(g.x.home)]} · LOB {tn(g.x.vis)} {g.x.team?.[String(g.x.vis)]?.lob ?? 0} · {tn(g.x.home)} {g.x.team?.[String(g.x.home)]?.lob ?? 0}</Muted>

      <Sheet visible={sheet === 'srun'} onClose={() => setSheet(null)} title={`Runner on ${BASE_NAME[(f.from ?? 1) - 1]}`}>
        <Select label="What happened" value={f.action ?? 'sb'} onChange={(v) => v && setF({ ...f, action: v })} options={toOptions(RUNNER_ACTIONS)} />
        <Muted>Stolen base / wild pitch / passed ball / error / advanced: one base (from 3rd = scores). "Scored on the play" credits the RBI to the last batter. Runs on a passed ball or error are unearned.</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'runner', from: f.from ?? 1, action: f.action ?? 'sb' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'serr'} onClose={() => setSheet(null)} title="Fielding error">
        <Text style={x.label}>Fielder (optional)</Text>{chips(inGame(Fd), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'error', team: Number(Fd), player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'ssub'} onClose={() => setSheet(null)} title="Substitution">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, out_player: '', in_player: '' })} options={[g.a.id, g.b.id].map((id: any) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Type" value={f.role ?? 'def'} onChange={(v) => v && setF({ ...f, role: v })} options={toOptions([['def', 'Defensive substitution'], ['ph', 'Pinch hitter'], ['pr', 'Pinch runner']])} />
        <Text style={x.label}>Player out</Text>{chips(f.role === 'pr' ? (g.x.bases.filter(Boolean) as string[]) : inGame(T), f.out_player ?? '', (v) => setF({ ...f, out_player: v, in_player: '' }))}
        <Text style={x.label}>Player in</Text>{chips(f.out_player ? canIn(T, f.out_player) : [], f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        {same(g.x.pitcher?.[T], f.out_player) && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>New player also pitches</Text><Switch value={!!f.newPitches} onValueChange={(v) => setF({ ...f, newPitches: v })} /></View>}
        <Muted>A starter may leave and re-enter once, in the same batting spot. A substitute who leaves can't come back. The FLEX may bat only in the DP's spot.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player} onPress={async () => { if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player, role: f.role ?? 'def', ...(f.newPitches ? { pitcher: 'Yes' } : {}) })) { setSheet(null); if (f.role === 'ph') setF({ batter: f.in_player }); } }} />
      </Sheet>

      <Sheet visible={sheet === 'spit'} onClose={() => setSheet(null)} title="Pitching change">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[g.a.id, g.b.id].map((id: any) => ({ value: String(id), label: tn(id) }))} />
        <Text style={x.label}>New pitcher (from the players in the game)</Text>{chips(inGame(T), f.player ?? '', (v) => setF({ ...f, player: v }))}
        <Btn title="Save" disabled={saving || !f.player} onPress={async () => { if (await record({ kind: 'pitcher', team: Number(T), player: f.player })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'seject'} onClose={() => setSheet(null)} title="Ejection">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[g.a.id, g.b.id].map((id: any) => ({ value: String(id), label: tn(id) }))} />
        <Text style={x.label}>Player</Text>{chips(squad(T).filter((p) => !(g.x.ejected ?? []).includes(p)), f.player ?? '', (v) => setF({ ...f, player: v }))}
        <Muted>An ejected player leaves the game for good (and, by default, misses the team's next game). Replace them with a substitution.</Muted>
        <Btn title="Save" variant="danger" disabled={saving || !f.player} onPress={async () => { if (await record({ kind: 'eject', team: Number(T), player: f.player })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function SoftballLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={SoftballPanel} />;
}
