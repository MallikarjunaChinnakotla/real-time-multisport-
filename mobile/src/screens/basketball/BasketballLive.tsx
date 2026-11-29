import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { same } from '../../api';
import { BB_STATS, FOUL_TYPES, NBA_FOUL_TYPES } from '../../basketball';
import { Btn, C, F, Field, Muted, Select, Sheet, mmss, toOptions } from '../../ui';
import { Panel } from '../cricket/parts';
import TeamLive, { liveStyles as x, type LiveKit } from '../team/TeamLive';
import type { Ctx } from '../team/TeamHub';


/**
 * Basketball scoring: +1 / +2 / +3 (scorer, assist), free throws owed after fouls, fouls of every type (foul-out,
 * disqualification, coach), team-foul penalty, misses, rebounds / assists / steals / blocks / turnovers, timeouts (with the
 * late-game limits), substitutions on court, possession arrow, coach's challenge, shot clock and breaks.
 */
export function BasketballPanel({ kit }: { kit: LiveKit }) {
  const { g, t1, t2, tn, pn, saving, f, setF, sheet, setSheet, small, sideColor, record, onField, squad, chips, clock, clockOn } = kit;
  const nba = !!g.x.nba;
  const [shot, setShot] = useState(24);
  const [brk, setBrk] = useState<number | null>(null);
  useEffect(() => { if (!clockOn || shot <= 0) return; const t = setTimeout(() => setShot((s) => s - 1), 1000); return () => clearTimeout(t); }, [clockOn, shot]);
  useEffect(() => { if (shot === 0 && clockOn) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); }, [shot, clockOn]);
  useEffect(() => { if (brk == null || brk <= 0) return; const t = setTimeout(() => setBrk(brk - 1), 1000); return () => clearTimeout(t); }, [brk]);
  const T = String(f.team ?? t1), O = String(same(T, t1) ? t2 : t1);
  const bench = (t: string) => squad(t).filter((p) => !onField(t).includes(p) && !(g.x.fouledOut ?? []).includes(p));
  const offCourt = (t: string) => [...onField(t), ...(g.x.mustReplace?.[t] ?? [])];
  const ft = g.x.ftPending;
  const late = g.period === 4 && clock != null && clock <= (nba ? 180 : 120);
  const toBlocked = (t: string) => g.x.timeoutsLeft[t] <= 0 || (late && g.x.lateTimeouts[t] >= 2);
  // free throws a foul gives by default
  const shotsFor = (type: string, foulTeam: string) => (type === 'shooting' ? Number(f.shotsShooting ?? 2) : type === 'technical' || type === 'coach' || type === 'bench' ? 1 : ['unsportsmanlike', 'disqualifying', 'flagrant1', 'flagrant2'].includes(type) ? 2 : g.x.bonus[same(foulTeam, t1) ? String(t2) : String(t1)] ? 2 : 0);
  const breakLen = g.period === 2 ? 900 : nba ? 135 : 120;
  return (
    <>
      {g.x.periodBall != null && g.period > 1 && <Muted>{g.periodLabel} started with possession: {tn(g.x.periodBall)}</Muted>}
      {!nba && g.x.arrow != null && <Muted>Possession arrow → {tn(g.x.arrow)} (next held ball / next period)</Muted>}
      {Object.entries(g.x.mustReplace ?? {}).flatMap(([t, l]: any) => l.map((p: string) => <Text key={p} style={{ color: C.danger, fontFamily: F.sb }}>{tn(t)}: replace {pn(p)} ({g.x.why[p]})</Text>))}
      {ft && (
        <Panel style={{ gap: 6, borderColor: '#F59E0B', borderWidth: 1 }}>
          <Text style={x.h}>{tn(ft.team)}: {ft.n} free throw{ft.n === 1 ? '' : 's'} to take</Text>
          {chips(onField(String(ft.team)), f.ftShooter ?? ft.shooter ?? '', (v) => setF({ ...f, ftShooter: v }), true)}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn title="Made" disabled={saving} style={{ flex: 1 }} onPress={() => record({ kind: 'score', team: Number(ft.team), points: 1, player: f.ftShooter ?? ft.shooter ?? '' })} />
            <Btn title="Missed" variant="secondary" disabled={saving} style={{ flex: 1 }} onPress={() => record({ kind: 'miss', team: Number(ft.team), points: 1, player: f.ftShooter ?? ft.shooter ?? '' })} />
          </View>
        </Panel>
      )}
      {[t1, t2].map((t) => (
        <View key={String(t)} style={{ gap: 6 }}>
          <Text style={[x.label, { color: sideColor(t) }]}>{tn(t)}{g.x.bonus[String(t)] ? ' · opponent in the penalty (2 FTs)' : ''}{g.x.coachOut?.[String(t)] ? ' · coach disqualified' : ''}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 2, 3].map((p) => (
              <Pressable key={p} disabled={saving} onPress={() => { setF({ team: String(t), points: p, player: '', assist: '' }); setSheet('kscore'); }} style={({ pressed }) => [x.pt, { backgroundColor: sideColor(t) }, pressed && { opacity: 0.8 }]}><Text style={x.ptText}>+{p}</Text></Pressable>
            ))}
            <Pressable onPress={() => { setF({ team: String(t), type: 'personal', player: '', shotsShooting: '2' }); setSheet('kfoul'); }} style={[x.pt, { backgroundColor: C.card, borderWidth: 1, borderColor: C.line }]}><Text style={[x.ptText, { color: C.danger, fontSize: 15 }]}>Foul</Text></Pressable>
          </View>
        </View>
      ))}
      {small([
        ['Missed shot', () => { setF({ team: String(t1), points: 2, player: '' }); setSheet('kmiss'); }],
        ['Rebound / assist…', () => { setF({ team: String(t1), stat: 'reb', player: '' }); setSheet('kstat'); }],
        ['Timeout', () => { setF({ team: String(t1) }); setSheet('kto'); }],
        ['Substitution', () => { setF({ team: String(t1) }); setSheet('ksub'); }],
        [nba ? 'Held ball (jump ball)' : 'Held ball (arrow)', () => record({ kind: 'held', team: Number(g.x.arrow ?? t1) })],
        ["Coach's challenge", () => { setF({ team: String(t1), success: 'No' }); setSheet('kchal'); }],
      ])}

      <Panel style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={[x.h, { color: shot <= 5 ? C.danger : C.text, minWidth: 70 }]}>⏱ {shot}</Text>
          <Btn title="24" variant="secondary" style={{ flex: 1 }} onPress={() => setShot(24)} />
          <Btn title="14" variant="secondary" style={{ flex: 1 }} onPress={() => setShot(14)} />
        </View>
        {shot === 0 && <Btn title="Shot-clock violation (turnover)" variant="danger" onPress={() => { setF({ team: String(t1), stat: 'tov', note: 'shot clock', player: '' }); setSheet('kstat'); setShot(24); }} />}
        <Muted>Shot clock runs with the game clock: 24 on a new possession, 14 after an offensive rebound or a foul in the front court.</Muted>
      </Panel>

      {clock === 0 && !clockOn && (
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>{g.periodLabel} over</Text>
          {brk == null ? <Btn title={`Start the break (${mmss(breakLen)})`} variant="secondary" onPress={() => setBrk(breakLen)} />
            : <Text style={[x.h, { color: brk === 0 ? C.danger : C.text }]}>Break {mmss(brk)}{brk === 0 ? ' · time to restart' : ''}</Text>}
          <Muted>{g.period >= 4 && g.a.score === g.b.score ? 'Level: play overtime (Match control).' : 'Next period from Match control.'}</Muted>
        </Panel>
      )}

      <Panel style={{ gap: 4 }}>
        <Muted>Timeouts left: {tn(t1)} {g.x.timeoutsLeft[String(t1)]} · {tn(t2)} {g.x.timeoutsLeft[String(t2)]}{late ? ` (max 2 in the last ${nba ? 3 : 2} min)` : ''}</Muted>
        <Muted>Coach's challenges: {tn(t1)} {g.x.challengesLeft[String(t1)]} · {tn(t2)} {g.x.challengesLeft[String(t2)]}</Muted>
        {(g.x.fouledOut ?? []).length > 0 && <Text style={{ color: C.danger, fontFamily: F.sb }}>Out of the game: {g.x.fouledOut.map((p: string) => `${pn(p)} (${g.x.why[p]})`).join(', ')}</Text>}
      </Panel>

      <Sheet visible={sheet === 'kscore'} onClose={() => setSheet(null)} title={`+${f.points} · ${tn(T)}`}>
        <Text style={x.label}>Scorer</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        {Number(f.points) > 1 && <><Text style={x.label}>Assist (optional)</Text>{chips(onField(T).filter((p) => p !== f.player), f.assist ?? '', (v) => setF({ ...f, assist: v }), true)}</>}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'score', team: Number(T), points: Number(f.points), player: f.player ?? '', assist: f.assist ?? '' })) { setSheet(null); if (Number(f.points) > 1) setShot(24); } }} />
        {Number(f.points) > 1 && <Btn title="Save + foul on the shot (and-one)" variant="secondary" disabled={saving} onPress={async () => { if (await record({ kind: 'score', team: Number(T), points: Number(f.points), player: f.player ?? '', assist: f.assist ?? '' })) { setF({ team: O, type: 'shooting', shotsShooting: '1', player: '', shooter: f.player ?? '' }); setSheet('kfoul'); } }} />}
      </Sheet>

      <Sheet visible={sheet === 'kfoul'} onClose={() => setSheet(null)} title={`Foul · ${tn(T)}`}>
        <Select label="Type" value={f.type ?? 'personal'} onChange={(v) => v && setF({ ...f, type: v })} options={toOptions(nba ? NBA_FOUL_TYPES : FOUL_TYPES)} />
        {!['coach', 'bench'].includes(f.type) && <><Text style={x.label}>Player</Text>{chips(['technical', 'unsportsmanlike', 'disqualifying', 'flagrant2'].includes(f.type) ? squad(T).filter((p) => !(g.x.fouledOut ?? []).includes(p)) : onField(T), f.player ?? '', (v) => setF({ ...f, player: v }))}</>}
        {f.type === 'shooting' && <Select label="Free throws" value={f.shotsShooting ?? '2'} onChange={(v) => v && setF({ ...f, shotsShooting: v })} options={toOptions([['1', '1 (basket counted: and-one)'], ['2', '2 (missed 2-point try)'], ['3', '3 (missed 3-point try)']])} />}
        <Muted>{(() => { const n = shotsFor(f.type ?? 'personal', T); return n ? `${tn(O)} get ${n} free throw${n === 1 ? '' : 's'}${f.type === 'personal' ? ' (team-foul penalty)' : ''}.` : 'No free throws: throw-in.'; })()} {nba ? 'NBA: 6 fouls; technicals don\'t count; 2 technicals or 2 flagrant-1s = ejection.' : 'FIBA: 5 fouls; 2 technicals, 2 unsportsmanlike or one of each = disqualified.'}</Muted>
        <Btn title="Save" disabled={saving || (!['coach', 'bench'].includes(f.type) && !f.player)} onPress={async () => {
          const n = shotsFor(f.type ?? 'personal', T);
          if (await record({ kind: 'foul', team: Number(T), player: ['coach', 'bench'].includes(f.type) ? '' : f.player ?? '', type: f.type ?? 'personal', shots: n, shooter: f.shooter ?? '' })) { setSheet(null); setF({ ftShooter: f.shooter ?? '' }); }
        }} />
      </Sheet>

      <Sheet visible={sheet === 'kmiss'} onClose={() => setSheet(null)} title="Missed shot">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Shot" value={String(f.points ?? 2)} onChange={(v) => v && setF({ ...f, points: Number(v) })} options={toOptions([['2', '2-point'], ['3', '3-point'], ['1', 'Free throw']])} />
        <Text style={x.label}>Player</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'miss', team: Number(T), player: f.player ?? '', points: f.points ?? 2 })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'kstat'} onClose={() => setSheet(null)} title="Statistic">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Statistic" value={f.stat ?? 'reb'} onChange={(v) => v && setF({ ...f, stat: v })} options={toOptions(BB_STATS)} />
        <Text style={x.label}>Player (optional: team stat)</Text>{chips(onField(T), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        {f.stat === 'tov' && <Field label="Note (e.g. shot clock, travelling)" value={f.note ?? ''} onChangeText={(v) => setF({ ...f, note: v })} />}
        <Btn title="Save" disabled={saving} onPress={async () => { if (await record({ kind: 'stat', team: Number(T), player: f.player ?? '', stat: f.stat ?? 'reb', note: f.note ?? '' })) { setSheet(null); if (f.stat === 'oreb') setShot(14); else if (f.stat === 'reb' || f.stat === 'stl' || f.stat === 'tov') setShot(24); } }} />
      </Sheet>

      <Sheet visible={sheet === 'kto'} onClose={() => setSheet(null)} title="Timeout">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Muted>{nba ? '7 per game (max 4 in the 4th quarter, max 2 in its last 3 minutes); 2 per overtime.' : '2 in the first half, 3 in the second (max 2 in the last 2 minutes of Q4), 1 per overtime. Unused timeouts don\'t carry over.'} {tn(T)}: {g.x.timeoutsLeft[T]} left.</Muted>
        <Btn title="Save" disabled={saving || toBlocked(T)} onPress={async () => { if (await record({ kind: 'timeout', team: Number(T) })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'ksub'} onClose={() => setSheet(null)} title="Substitution">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v, in_player: '', out_player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Text style={x.label}>Player off</Text>{chips(offCourt(T), f.out_player ?? '', (v) => setF({ ...f, out_player: v }))}
        <Text style={x.label}>Player on</Text>{chips(bench(T), f.in_player ?? '', (v) => setF({ ...f, in_player: v }))}
        <Muted>Unlimited substitutions. A fouled-out or disqualified player must be replaced and can't return.</Muted>
        <Btn title="Save" disabled={saving || !f.out_player || !f.in_player} onPress={async () => { if (await record({ kind: 'sub', team: Number(T), out_player: f.out_player, in_player: f.in_player })) setSheet(null); }} />
      </Sheet>

      <Sheet visible={sheet === 'kchal'} onClose={() => setSheet(null)} title="Coach's challenge">
        <Select label="Team" value={T} onChange={(v) => v && setF({ ...f, team: v })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Outcome" value={f.success ?? 'No'} onChange={(v) => v && setF({ ...f, success: v })} options={toOptions([['Yes', 'Successful: call overturned'], ['No', 'Unsuccessful: call stands']])} />
        <Field label="What was challenged (optional)" value={f.note ?? ''} onChangeText={(v) => setF({ ...f, note: v })} />
        <Muted>One per game{nba ? '; a successful challenge earns a second' : ''}. {tn(T)}: {g.x.challengesLeft[T]} left. Correct the score / foul itself if the call changes.</Muted>
        <Btn title="Save" disabled={saving || g.x.challengesLeft[T] <= 0} onPress={async () => { if (await record({ kind: 'challenge', team: Number(T), success: f.success ?? 'No', note: (f.note ?? '').trim() })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

export default function BasketballLive({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  return <TeamLive ctx={ctx} matchId={matchId} Panel={BasketballPanel} />;
}
