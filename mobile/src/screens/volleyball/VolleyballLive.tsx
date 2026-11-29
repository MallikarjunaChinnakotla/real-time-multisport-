import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { same } from '../../api';
import { ERROR_TYPES, RALLY_HOW, SANCTIONS, VB_STATS, vbTeamRows } from '../../volleyball';
import { Btn, C, F, Field, Muted, Select, Sheet, mmss, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';

// court drawing order: front row IV III II, back row V VI I (indexes into the rotation array)
const FRONT = [3, 2, 1], BACK = [4, 5, 0];

/**
 * Volleyball scoring: rally points (attack / block / ace / opponent error by type), server and court positions, set line-ups,
 * deciding-set toss, legal substitutions (pairs, 6 per set, exceptional), libero replacements, sanctions (warning / penalty /
 * expulsion / disqualification), delays, timeouts, video challenges, digs / receptions, incomplete team, breaks.
 */
export function VolleyballPanel({ kit }: { kit: LiveKit }) {
  const { g, K, match, t1, t2, tn, pn, record, details, setDetails, f, setF, sheet, setSheet, small, bigBtn, saving, chips, squad, sideColor, patchMatch } = kit;
  const [brk, setBrk] = useState<number | null>(null);
  useEffect(() => { if (brk == null || brk <= 0) return; const t = setTimeout(() => setBrk(brk - 1), 1000); return () => clearTimeout(t); }, [brk]);
  const T = String(f.team ?? t1);
  const court = g.x.court as Record<string, string[]> | null;
  const libs = (t: string): string[] => g.x.liberos?.[t] ?? [];
  const onCourt = (t: string) => court?.[t] ?? squad(t);
  const needToss = g.x.deciding && !g.x.setStarted && g.period > 1;
  const tossKey = g.x.golden ? 'golden_server' : 'deciding_server';
  const legal = (t: string, out: string): string[] => (court ? g.x.legalIn(t, out) : squad(t).filter((p) => p !== out));
  const replaceable = (t: string) => (g.x.must?.[t] ?? []) as string[];
  const lineupPick: string[] = f.lineup ?? [];
  const rally = (t: any) => (details ? (setF({ team: String(t), how: 'attack', player: '', err: 'serve' }), setSheet('vpt')) : record({ kind: 'rally', winner: Number(t) }));
  const courtView = (t: string) => (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[x.label, { color: sideColor(t), textAlign: 'center' }]} numberOfLines={1}>{tn(t)}</Text>
      {[FRONT, BACK].map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row', gap: 4 }}>
          {row.map((i) => {
            const p = court?.[t]?.[i] ?? '', lib = libs(t).includes(p), serving = i === 0 && same(g.x.server, t);
            return <View key={i} style={{ flex: 1, borderWidth: 1, borderColor: serving ? K.primary : C.line, backgroundColor: lib ? '#FEF3C7' : C.card, borderRadius: 8, padding: 4, minHeight: 38, justifyContent: 'center' }}>
              <Text style={{ color: C.sub, fontFamily: F.sb, fontSize: 10 }}>{['I', 'II', 'III', 'IV', 'V', 'VI'][i]}{serving ? ' ●' : ''}{lib ? ' L' : ''}</Text>
              <Text style={{ color: C.text, fontFamily: F.m, fontSize: 11 }} numberOfLines={1}>{p ? pn(p) : '–'}</Text>
            </View>;
          })}
        </View>
      ))}
    </View>
  );
  return (
    <>
      <Muted>{tn(g.x.server)} serving{g.x.serverPlayer ? ` · ${pn(g.x.serverPlayer)}` : ''}{g.x.golden ? ' · golden set to 15' : g.x.deciding ? ' · deciding set (courts change at 8)' : ''}</Muted>
      {needToss && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>{g.x.golden ? 'Golden set' : 'Deciding set'}: new toss · who serves first?</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>{[t1, t2].map((id) => <Btn key={String(id)} title={tn(id)} variant={same(match[tossKey], id) ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => patchMatch({ [tossKey]: Number(id) })} />)}</View>
        </Panel>
      )}
      {!g.x.setStarted && g.period > 1 && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>Before {g.periodLabel}</Text>
          {brk == null ? <Btn title="Start the 3-minute break" variant="secondary" onPress={() => setBrk(180)} /> : <Text style={[x.h, { color: brk === 0 ? C.danger : C.text }]}>Break {mmss(brk)}{brk === 0 ? ' · time to play' : ''}</Text>}
          <Btn title="Enter a new line-up for this set" variant="secondary" onPress={() => { setF({ team: String(t1), lineup: [] }); setSheet('vlineup'); }} />
          <Muted>Teams change courts. Without a new line-up sheet, each team starts from its line-up in position order.</Muted>
        </Panel>
      )}
      {[t1, t2].flatMap((t) => replaceable(String(t)).map((p) => (
        <Panel key={p} style={{ gap: 6, borderColor: C.danger, borderWidth: 1 }}>
          <Text style={{ color: C.danger, fontFamily: F.sb }}>{tn(t)}: {pn(p)} must be replaced (sanction)</Text>
          {legal(String(t), p).length === 0 && <Btn title={`No legal substitute: ${tn(t)} incomplete (loses the set)`} variant="danger" onPress={() => record({ kind: 'incomplete', team: Number(t), scope: 'set' })} />}
        </Panel>
      )))}
      {court && <View style={{ flexDirection: 'row', gap: 10 }}>{courtView(String(t1))}{courtView(String(t2))}</View>}
      <View style={{ flexDirection: 'row', gap: 10 }}>{[t1, t2].map((t) => bigBtn(t, '+1', String(t) === String(g.x.server) ? 'serving' : 'receiving', () => rally(t)))}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={details} onValueChange={setDetails} trackColor={{ true: K.primary, false: C.line }} thumbColor="#fff" /><Text style={{ color: C.text, fontFamily: F.m, flex: 1 }}>Record how each point was won (attack / block / ace / error type)</Text></View>
      {small([
        ['Timeout', () => { setF({ team: String(t1) }); setSheet('vto'); }],
        ['Substitution', () => { setF({ team: String(t1) }); setSheet('vsub'); }],
        ['Libero', () => { setF({ team: String(t1), dir: 'in' }); setSheet('vlib'); }],
        ['Sanction / card', () => { setF({ team: String(t1), color: 'yellow' }); setSheet('vcard'); }],
        ['Delay', () => { setF({ team: String(t1) }); setSheet('vdelay'); }],
        ['Video challenge', () => { setF({ team: String(t1), success: 'No' }); setSheet('vchal'); }],
        ['Dig / reception', () => { setF({ team: String(t1), stat: 'dig' }); setSheet('vstat'); }],
        ['Team incomplete', () => { setF({ team: String(t1), scope: 'set' }); setSheet('vinc'); }],
      ])}
      <Panel style={{ gap: 4 }}>
        <Muted>Timeouts left: {tn(t1)} {g.x.timeoutsLeft[String(t1)]} · {tn(t2)} {g.x.timeoutsLeft[String(t2)]} · substitutions left {g.x.subsLeft[String(t1)]}/{g.x.subsLeft[String(t2)]} · challenges {g.x.challengesLeft[String(t1)]}/{g.x.challengesLeft[String(t2)]}</Muted>
        <Muted>Points {vbTeamRows(g, t1)[0]}-{vbTeamRows(g, t2)[0]} · aces {vbTeamRows(g, t1)[3]}-{vbTeamRows(g, t2)[3]} · blocks {vbTeamRows(g, t1)[2]}-{vbTeamRows(g, t2)[2]} · serve errors {vbTeamRows(g, t1)[4]}-{vbTeamRows(g, t2)[4]}</Muted>
      </Panel>

      <Sheet visible={sheet === 'vpt'} onClose={() => setSheet(null)} title={`Point · ${tn(T)}`}>
        <Select label="How" value={f.how ?? 'attack'} onChange={(v) => v && setF({ ...f, how: v, player: '' })} options={toOptions(RALLY_HOW)} />
        {f.how === 'error' && <Select label="Error" value={f.err ?? 'serve'} onChange={(v) => v && setF({ ...f, err: v })} options={toOptions(ERROR_TYPES)} />}
        <Text style={x.label}>{f.how === 'error' ? `Player who erred (${tn(same(T, t1) ? t2 : t1)}, optional)` : 'Player (optional)'}</Text>
        {chips(onCourt(f.how === 'error' ? String(same(T, t1) ? t2 : t1) : T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'rally', winner: Number(T), how: f.how ?? '', player: f.player ?? '', ...(f.how === 'error' ? { err: f.err ?? 'serve' } : {}) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vlineup'} onClose={() => setSheet(null)} title="Set line-up">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, lineup: [] })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Muted>Tap six players in position order: I (server), II, III, IV, V, VI. Liberos are not in the line-up.</Muted>
        <View style={x.chips}>
          {squad(T).filter((p) => !libs(T).includes(p) && !(g.x.dq ?? []).includes(p) && !(g.x.excluded ?? []).includes(p)).map((p) => {
            const at = lineupPick.indexOf(p);
            return <Pressable key={p} onPress={() => setF({ ...f, lineup: at >= 0 ? lineupPick.filter((y) => y !== p) : lineupPick.length >= 6 ? lineupPick : [...lineupPick, p] })} style={[x.chip, at >= 0 && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={[x.chipText, at >= 0 && { color: '#fff' }]}>{at >= 0 ? `${['I', 'II', 'III', 'IV', 'V', 'VI'][at]} · ` : ''}{pn(p)}</Text></Pressable>;
          })}
        </View>
        <Btn title="Save line-up" disabled={saving || lineupPick.length !== 6} onPress={async () => { if (await record({ kind: 'lineup', team: Number(T), players: lineupPick.join(',') })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vsub'} onClose={() => setSheet(null)} title="Substitution">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, in_player: '', out_player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={x.label}>Exceptional (injury: not counted, can't return)</Text><Switch value={!!f.exceptional} onValueChange={(v) => setF({ ...f, exceptional: v, in_player: '' })} /></View>
        <Text style={x.label}>Player off</Text>{chips(onCourt(T).filter((p) => !libs(T).includes(p)), f.out_player ?? '', (v) => setF({ ...f, out_player: v, in_player: '' }))}
        <Text style={x.label}>Player on</Text>
        {chips(f.exceptional ? squad(T).filter((p) => !onCourt(T).includes(p) && !libs(T).includes(p) && !(g.x.dq ?? []).includes(p) && !(g.x.excluded ?? []).includes(p) && !(g.x.expelled?.[T] ?? []).includes(p)) : f.out_player ? legal(T, f.out_player) : [], f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        <Muted>{tn(T)}: {g.x.subsLeft[T]} left this set. A starter can leave once and return only for the player who replaced them; a substitute enters once and leaves only for that starter.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player} onPress={async () => { if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player, ...(f.exceptional ? { exceptional: 'Yes' } : {}) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vlib'} onClose={() => setSheet(null)} title="Libero replacement">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, libero: '', player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        {libs(T).length === 0 ? <Muted>No libero registered: set a player's position to Libero in the squad.</Muted> : (<>
          <Select label="Libero" value={f.libero ?? ''} onChange={(v) => v && setF({ ...f, libero: v })} options={libs(T).map((p) => ({ value: p, label: pn(p) }))} />
          {g.x.libOn?.[T] && g.x.libOn[T].libero === f.libero ? <Muted>{pn(f.libero)} is on court for {pn(g.x.libOn[T].replaced)}.</Muted>
            : <><Text style={x.label}>Back-row player to replace</Text>{chips((court?.[T] ?? []).filter((p, i) => [0, 4, 5].includes(i) && !libs(T).includes(p) && !(i === 0 && same(g.x.server, T))), f.player ?? '', (v) => setF({ ...f, player: v }))}</>}
        </>)}
        <Muted>Unlimited, not counted as substitutions; back row only; the libero can't serve and leaves automatically on reaching the front row. A rally must be played between two replacements.</Muted>
        {g.x.libOn?.[T] && g.x.libOn[T].libero === f.libero
          ? <Btn title={`${pn(g.x.libOn[T].replaced)} back in`} disabled={saving || !g.x.libLastOk[T]} onPress={async () => { if (await record({ kind: 'libero', team: Number(T), libero: f.libero, dir: 'out' })) setSheet(null); }} />
          : <Btn title="Libero in" disabled={saving || !f.libero || (!g.x.libOn?.[T] && !f.player) || !g.x.libLastOk[T]} onPress={async () => { if (await record({ kind: 'libero', team: Number(T), libero: f.libero, player: f.player ?? g.x.libOn?.[T]?.libero ?? '', dir: 'in' })) setSheet(null); }} />}
      </Sheet>

      <Sheet visible={sheet === 'vcard'} onClose={() => setSheet(null)} title="Sanction">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Sanction" value={f.color ?? 'yellow'} onChange={(v) => v && setF({ ...f, color: v })} options={toOptions(SANCTIONS)} />
        <Text style={x.label}>Player (none = team / bench)</Text>{chips(squad(T).filter((p) => !(g.x.dq ?? []).includes(p)), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Muted>An expelled or disqualified player on court must be replaced by a legal substitution; if that's impossible the team is incomplete.</Muted>
        <Btn title="Save" disabled={saving || (['expulsion', 'disqualification'].includes(f.color) && !f.player)} onPress={async () => { if (await record({ kind: 'card', team: Number(T), player: f.player ?? '', color: f.color ?? 'yellow' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vdelay'} onClose={() => setSheet(null)} title="Delay sanction">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Muted>{(g.x.delays?.[T] ?? 0) === 0 ? 'First delay this match: warning.' : 'Already warned: delay penalty (point + serve to the opponent).'}</Muted>
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'delay', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vto'} onClose={() => setSheet(null)} title="Timeout">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Muted>2 per set (30 seconds). {tn(T)}: {g.x.timeoutsLeft[T]} left.</Muted>
        <Btn title="Save" disabled={saving || g.x.timeoutsLeft[T] <= 0} onPress={async () => { if (await record({ kind: 'timeout', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vchal'} onClose={() => setSheet(null)} title="Video challenge">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Outcome" value={f.success ?? 'No'} onChange={(v) => v && setF({ ...f, success: v })} options={toOptions([['Yes', 'Successful'], ['No', 'Unsuccessful']])} />
        <Field label="What was challenged (optional)" value={f.note ?? ''} onChangeText={(v) => setF({ ...f, note: v })} />
        <Muted>2 unsuccessful challenges per set ({tn(T)}: {g.x.challengesLeft[T]} left). If successful, delete the rally in the Timeline and record the right one.</Muted>
        <Btn title="Save" disabled={saving || g.x.challengesLeft[T] <= 0} onPress={async () => { if (await record({ kind: 'challenge', team: Number(T), success: f.success ?? 'No', note: (f.note ?? '').trim() })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vstat'} onClose={() => setSheet(null)} title="Statistic">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="What" value={f.stat ?? 'dig'} onChange={(v) => v && setF({ ...f, stat: v })} options={toOptions(VB_STATS)} />
        <Text style={x.label}>Player</Text>{chips(onCourt(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stat', team: Number(T), stat: f.stat ?? 'dig', player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'vinc'} onClose={() => setSheet(null)} title="Team incomplete">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Scope" value={f.scope ?? 'set'} onChange={(v) => v && setF({ ...f, scope: v })} options={toOptions([['set', 'Loses this set (can\'t field six)'], ['match', 'Loses the match']])} />
        <Muted>The opponent is given the points (and sets) it needs; the incomplete team keeps what it has won.</Muted>
        <Btn title="Save" variant="danger" disabled={saving} onPress={async () => { if (await record({ kind: 'incomplete', team: Number(T), scope: f.scope ?? 'set' })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function VolleyballLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={VolleyballPanel} />;
}
