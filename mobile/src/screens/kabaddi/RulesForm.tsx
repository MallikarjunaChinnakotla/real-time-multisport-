import { View } from 'react-native';
import { Field, Muted, Select } from '../../ui';

export type KRuleValues = Record<string, string>;
export const CATEGORIES: [string, string, number][] = [['men', 'Men', 20], ['women', 'Women', 15], ['junior', 'Junior', 15], ['sub_junior', 'Sub-junior', 15]];

export const defaultKRules = (): KRuleValues => ({
  category: 'men', half_minutes: '20', players_on_mat: '7', raid_seconds: '30', bonus_min: '6', super_tackle_max: '3', all_out_points: '2',
  do_or_die: 'Yes', timeouts_per_half: '2', subs_per_half: '5', points_system: 'pkl', tie_breaker: 'tie', extra_minutes: '3',
  ruleset: 'pkl', break_minutes: '5', bonus: 'Yes', super_tackle: 'Yes', revival: 'Yes',
});
/** Rule presets: PKL-style league, federation (AKFI) style, or custom (nothing changes). */
export const RULESETS: Record<string, Partial<KRuleValues>> = {
  pkl: { half_minutes: '20', players_on_mat: '7', raid_seconds: '30', bonus_min: '6', super_tackle_max: '3', all_out_points: '2', do_or_die: 'Yes', timeouts_per_half: '2', subs_per_half: '5', points_system: 'pkl', tie_breaker: 'tie', bonus: 'Yes', super_tackle: 'Yes', revival: 'Yes', break_minutes: '5' },
  federation: { players_on_mat: '7', raid_seconds: '30', bonus_min: '6', super_tackle_max: '3', all_out_points: '2', do_or_die: 'No', timeouts_per_half: '2', subs_per_half: '5', points_system: 'simple', tie_breaker: 'extra_time', extra_minutes: '5', bonus: 'Yes', super_tackle: 'Yes', revival: 'Yes', break_minutes: '5' },
};
export const kRulesFrom = (row: any): KRuleValues => {
  const base = defaultKRules();
  for (const k of Object.keys(base)) if (row?.[k] != null && row[k] !== '') base[k] = String(row[k]);
  return base;
};
export function kRulesPayload(v: KRuleValues) {
  const nums = ['half_minutes', 'players_on_mat', 'raid_seconds', 'bonus_min', 'super_tackle_max', 'all_out_points', 'timeouts_per_half', 'subs_per_half', 'extra_minutes', 'break_minutes'];
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) if (String(val).trim() !== '') out[k] = nums.includes(k) ? Number(val) : val;
  return out;
}
export function kRulesError(v: KRuleValues) {
  const h = Number(v.half_minutes);
  if (!h || h < 5 || h > 30) return 'Half length: 5 to 30 minutes.';
  const p = Number(v.players_on_mat);
  if (!p || p < 2 || p > 7) return 'Players on the mat: 2 to 7.';
  if (Number(v.raid_seconds) < 10 || Number(v.raid_seconds) > 60) return 'Raid time: 10 to 60 seconds.';
  return '';
}
export const kRulesSummary = (row: any) => {
  const v = kRulesFrom(row);
  const cat = CATEGORIES.find((c) => c[0] === v.category)?.[1] ?? 'Men';
  return [v.ruleset === 'federation' ? 'Federation rules' : v.ruleset === 'custom' ? 'Custom rules' : 'PKL-style', cat, `2 × ${v.half_minutes} min`, `${v.players_on_mat}-a-side`, v.points_system === 'pkl' ? 'PKL points' : '2-1-0 points', v.tie_breaker === 'tie' ? 'ties shared' : v.tie_breaker === 'golden_raid' ? 'golden raid' : v.tie_breaker === 'shootout' ? '5-raid tie-breaker' : 'extra time + golden raid'].join(' · ');
};

const chips = (l: [string, string][]) => l.map(([value, label]) => ({ value, label }));

/** Category, half length, players on the mat, raid clock, bonus line, super tackle, lona, do-or-die, timeouts, subs, points, ties. */
export default function KabaddiRulesForm({ value, onChange }: { value: KRuleValues; onChange: (v: KRuleValues) => void }) {
  const set = (p: Partial<KRuleValues>) => onChange({ ...value, ...p } as KRuleValues);
  const n = (k: string) => (v: string) => set({ [k]: v.replace(/\D/g, ''), ...(k === 'break_minutes' ? {} : { ruleset: 'custom' }) });
  return (
    <View style={{ gap: 12 }}>
      <Select label="Ruleset" value={value.ruleset} onChange={(r) => r && set({ ruleset: r, ...(RULESETS[r] ?? {}) })} options={chips([['pkl', 'PKL-style'], ['federation', 'Federation'], ['custom', 'Custom']])} />
      <Select label="Category" value={value.category} onChange={(c) => { const cat = CATEGORIES.find((x) => x[0] === c); if (cat) set({ category: c, half_minutes: String(cat[2]) }); }} options={CATEGORIES.map(([v, l]) => ({ value: v, label: l }))} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Minutes per half" value={value.half_minutes} onChangeText={n('half_minutes')} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Players on the mat" value={value.players_on_mat} onChangeText={(v) => { const p = Number(v.replace(/\D/g, '')); set({ players_on_mat: v.replace(/\D/g, ''), ruleset: 'custom', ...(p >= 2 && p <= 7 ? { bonus_min: String(Math.min(Number(value.bonus_min) || 6, p - 1)), super_tackle_max: String(Math.min(Number(value.super_tackle_max) || 3, p - 1)) } : {}) }); }} keyboardType="number-pad" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Raid time (seconds)" value={value.raid_seconds} onChangeText={n('raid_seconds')} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Bonus line: min defenders" value={value.bonus_min} onChangeText={n('bonus_min')} keyboardType="number-pad" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Super tackle: defenders ≤" value={value.super_tackle_max} onChangeText={n('super_tackle_max')} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="All out (lona) points" value={value.all_out_points} onChangeText={n('all_out_points')} keyboardType="number-pad" /></View>
      </View>
      <Field label="Half-time break (minutes)" value={value.break_minutes} onChangeText={n('break_minutes')} keyboardType="number-pad" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Select label="Bonus point" value={value.bonus} onChange={(v) => v && set({ bonus: v, ruleset: 'custom' })} options={chips([['Yes', 'On'], ['No', 'Off']])} /></View>
        <View style={{ flex: 1 }}><Select label="Super tackle" value={value.super_tackle} onChange={(v) => v && set({ super_tackle: v, ruleset: 'custom' })} options={chips([['Yes', 'On'], ['No', 'Off']])} /></View>
      </View>
      <Select label="Revival (one back per opponent out)" value={value.revival} onChange={(v) => v && set({ revival: v, ruleset: 'custom' })} options={chips([['Yes', 'On'], ['No', 'Off']])} />
      <Select label="Do-or-die raid (after 2 empty raids)" value={value.do_or_die} onChange={(v) => v && set({ do_or_die: v })} options={chips([['Yes', 'On'], ['No', 'Off']])} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Timeouts per half" value={value.timeouts_per_half} onChangeText={n('timeouts_per_half')} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Substitutions per half" value={value.subs_per_half} onChangeText={n('subs_per_half')} keyboardType="number-pad" /></View>
      </View>
      <Select label="Points table" value={value.points_system} onChange={(v) => v && set({ points_system: v })} options={chips([['pkl', 'PKL (5/3/1/0)'], ['simple', 'Win 2 · tie 1 · loss 0']])} />
      <Select label="If scores are level" value={value.tie_breaker} onChange={(v) => v && set({ tie_breaker: v })} options={chips([['tie', 'Tie (shared)'], ['golden_raid', 'Golden raid'], ['extra_time', 'Extra time, then golden raid'], ['shootout', '5 raids each, then golden raid']])} />
      {value.tie_breaker === 'extra_time' && <Field label="Extra time: minutes per half" value={value.extra_minutes} onChangeText={n('extra_minutes')} keyboardType="number-pad" />}
      <Muted>PKL points: win 5, tie 3, loss by 7 or fewer 1, bigger loss 0. Bonus line counts with {value.bonus_min}+ defenders on the mat; a tackle with {value.super_tackle_max} or fewer defenders is a super tackle (2 points).</Muted>
    </View>
  );
}
