import { Text, View } from 'react-native';
import { same } from '../../api';
import { Btn, Muted, Select, Sheet } from '../../ui';
import { liveStyles as x, type LiveKit } from './TeamLive';

/** Goal (and own goal) entry sheets shared by football, hockey and handball. */
export function GoalSheets({ kit, hows, assists }: { kit: LiveKit; hows: [string, string][]; assists?: boolean }) {
  const { f, setF, sheet, setSheet, record, saving, tn, onField, chips, t1, t2 } = kit;
  return (
    <>
      <Sheet visible={sheet === 'goal'} onClose={() => setSheet(null)} title={`Goal · ${tn(f.team)}`}>
        <Select label="How" value={f.how ?? ''} onChange={(v) => v && setF({ ...f, how: v })} options={hows.map(([value, label]) => ({ value, label }))} />
        <Text style={x.label}>Scorer</Text>{chips(onField(f.team), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        {assists && <><Text style={x.label}>Assist (optional)</Text>{chips(onField(f.team).filter((p) => p !== f.player), f.assist ?? '', (v) => setF({ ...f, assist: v }), true)}</>}
        <Btn title="Save goal" disabled={saving} onPress={async () => { if (await record({ kind: 'goal', team: Number(f.team), player: f.player ?? '', assist: f.assist ?? '', how: f.how ?? '' })) setSheet(null); }} />
      </Sheet>
      <Sheet visible={sheet === 'own'} onClose={() => setSheet(null)} title="Own goal">
        <Select label="Player's team" value={f.team ?? ''} onChange={(v) => v && setF({ ...f, team: v, player: '' })} options={[t1, t2].map((id) => ({ value: String(id), label: tn(id) }))} />
        {chips(onField(f.team), f.player ?? '', (v) => setF({ ...f, player: v }), true)}
        <Muted>The goal counts for {tn(same(f.team, t1) ? t2 : t1)}.</Muted>
        <Btn title="Save own goal" disabled={saving} onPress={async () => { if (await record({ kind: 'own_goal', team: Number(f.team), player: f.player ?? '' })) setSheet(null); }} />
      </Sheet>
    </>
  );
}

/** The two GOAL buttons. */
export function GoalButtons({ kit, how }: { kit: LiveKit; how: string }) {
  const { t1, t2, bigBtn, setF, setSheet } = kit;
  return <View style={{ flexDirection: 'row', gap: 10 }}>{[t1, t2].map((t) => bigBtn(t, 'GOAL', '', () => { setF({ team: String(t), player: '', assist: '', how }); setSheet('goal'); }))}</View>;
}
