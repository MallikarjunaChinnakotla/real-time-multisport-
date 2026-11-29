import { View } from 'react-native';
import { bowlerLimits, defaultPowerplay } from '../../scoring';
import { Field, Muted, Select } from '../../ui';

/** Match-rule fields, stored with these names on a match (and as defaults on a tournament). */
export const RULE_FIELDS = [
  'match_format', 'overs_per_innings', 'ball_type', 'players_per_side', 'bowler_max_overs', 'balls_per_over', 'free_hit',
  'powerplay_overs', 'wide_runs', 'noball_runs', 'tie_breaker', 'retirement', 'retire_at', 'rain_rule',
] as const;
export type RuleValues = Record<(typeof RULE_FIELDS)[number], string>;

export const FORMATS: { value: string; label: string; overs: number }[] = [
  { value: 'T5', label: 'T5', overs: 5 }, { value: 'T10', label: 'T10', overs: 10 }, { value: 'T20', label: 'T20', overs: 20 },
  { value: 'ODI', label: '50 overs', overs: 50 }, { value: 'Custom', label: 'Custom', overs: 0 },
];
export const BALL_TYPES = ['Leather', 'Tennis', 'Other'];

export const defaultRuleValues = (overs = 20, format = 'T20'): RuleValues => ({
  match_format: format, overs_per_innings: String(overs), ball_type: 'Leather', players_per_side: '11', bowler_max_overs: '',
  balls_per_over: '6', free_hit: 'Yes', powerplay_overs: String(defaultPowerplay(overs)), wide_runs: '1', noball_runs: '1',
  tie_breaker: 'super_over', retirement: 'standard', retire_at: '', rain_rule: 'dls',
});

/** Rule values from a tournament / match row (missing ones get defaults for its overs). */
export function rulesFrom(row: any): RuleValues {
  const overs = Number(row?.overs_per_innings) || 20;
  const fmt = row?.match_format || FORMATS.find((f) => f.overs === overs)?.value || 'Custom';
  const base = defaultRuleValues(overs, fmt);
  for (const k of RULE_FIELDS) if (row?.[k] != null && row[k] !== '') base[k] = String(row[k]);
  return base;
}

/** What gets saved: numbers as numbers, blanks dropped (the app then uses its defaults). */
export function rulesPayload(v: RuleValues) {
  const out: Record<string, any> = {};
  const nums = ['overs_per_innings', 'players_per_side', 'bowler_max_overs', 'balls_per_over', 'powerplay_overs', 'wide_runs', 'noball_runs', 'retire_at'];
  for (const k of RULE_FIELDS) {
    const val = String(v[k] ?? '').trim();
    if (val === '') continue;
    out[k] = nums.includes(k) ? Number(val) : val;
  }
  if (v.retirement !== 'custom') delete out.retire_at;
  return out;
}

/** Problems with the rules, or ''. */
export function rulesError(v: RuleValues) {
  const o = Number(v.overs_per_innings);
  if (!o || o < 1 || o > 50) return 'Overs per innings: 1 to 50.';
  const bpo = Number(v.balls_per_over || 6);
  if (bpo < 4 || bpo > 10) return 'Balls per over: 4 to 10.';
  const pps = Number(v.players_per_side || 11);
  if (pps < 2 || pps > 15) return 'Players per side: 2 to 15.';
  if (v.bowler_max_overs && (Number(v.bowler_max_overs) < 1 || Number(v.bowler_max_overs) > o)) return `Max overs per bowler: 1 to ${o}.`;
  if (v.powerplay_overs && Number(v.powerplay_overs) > o) return 'Powerplay can\'t be longer than the innings.';
  if (v.retirement === 'custom' && !(Number(v.retire_at) > 0)) return 'Custom retirement: enter the score a batter retires at.';
  return '';
}

const chips = (list: [string, string][]) => list.map(([value, label]) => ({ value, label }));

/** Format, overs, ball type, players, bowler limit, balls per over, free hit, powerplay, extras, tie-breaker, retirement, rain. */
export default function MatchRulesForm({ value, onChange, compact }: { value: RuleValues; onChange: (v: RuleValues) => void; compact?: boolean }) {
  const set = (patch: Partial<RuleValues>) => onChange({ ...value, ...patch });
  const overs = Number(value.overs_per_innings) || 0;
  const pickFormat = (f: string) => {
    const F0 = FORMATS.find((x) => x.value === f);
    if (!F0) return;
    const o = F0.overs || overs || 20;
    set({ match_format: f, overs_per_innings: String(o), powerplay_overs: String(defaultPowerplay(o)) });
  };
  const lim = bowlerLimits(overs || 20);
  const autoBowler = lim.base;
  const limitText = lim.extra ? `${lim.base} overs each (${lim.extra} bowler${lim.extra === 1 ? '' : 's'} may bowl ${lim.base + 1})` : `${lim.base} overs each`;
  return (
    <View style={{ gap: 12 }}>
      <Select label="Match format" value={value.match_format} onChange={(v) => v && pickFormat(v)} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} />
      {value.match_format === 'Custom' && (
        <Field label="Overs per innings" value={value.overs_per_innings} keyboardType="number-pad"
          onChangeText={(v) => { const o = Number(v) || 0; set({ overs_per_innings: v.replace(/\D/g, ''), powerplay_overs: o ? String(defaultPowerplay(o)) : value.powerplay_overs }); }} />
      )}
      <Select label="Ball type" value={value.ball_type} onChange={(v) => v && set({ ball_type: v })} options={BALL_TYPES.map((b) => ({ value: b, label: b }))} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Players per side" value={value.players_per_side} keyboardType="number-pad" onChangeText={(v) => set({ players_per_side: v.replace(/\D/g, '') })} /></View>
        <View style={{ flex: 1 }}><Field label="Balls per over" value={value.balls_per_over} keyboardType="number-pad" onChangeText={(v) => set({ balls_per_over: v.replace(/\D/g, '') })} /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Max overs per bowler" value={value.bowler_max_overs} placeholder={`Auto (${autoBowler})`} keyboardType="number-pad" onChangeText={(v) => set({ bowler_max_overs: v.replace(/\D/g, '') })} /></View>
        <View style={{ flex: 1 }}><Field label="Powerplay (first N overs)" value={value.powerplay_overs} keyboardType="number-pad" onChangeText={(v) => set({ powerplay_overs: v.replace(/\D/g, '') })} /></View>
      </View>
      <Select label="Free hit after a no-ball" value={value.free_hit} onChange={(v) => v && set({ free_hit: v })} options={chips([['Yes', 'Enabled'], ['No', 'Disabled']])} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Select label="Wide penalty" value={value.wide_runs} onChange={(v) => v && set({ wide_runs: v })} options={chips([['0', '0'], ['1', '1 run'], ['2', '2']])} /></View>
        <View style={{ flex: 1 }}><Select label="No-ball penalty" value={value.noball_runs} onChange={(v) => v && set({ noball_runs: v })} options={chips([['1', '1 run'], ['2', '2']])} /></View>
      </View>
      <Select label="Tie-breaker" value={value.tie_breaker} onChange={(v) => v && set({ tie_breaker: v })} options={chips([['super_over', 'Super Over'], ['tie', 'Shared (tie)']])} />
      <Select label="Retirement rules" value={value.retirement} onChange={(v) => v && set({ retirement: v })} options={chips([['standard', 'Standard'], ['custom', 'Custom']])} />
      {value.retirement === 'custom' && (
        <Field label="Batter retires (not out) on reaching" value={value.retire_at} placeholder="e.g. 30" keyboardType="number-pad" onChangeText={(v) => set({ retire_at: v.replace(/\D/g, '') })} />
      )}
      <Select label="Rain interruption" value={value.rain_rule} onChange={(v) => v && set({ rain_rule: v })} options={chips([['dls', 'DLS (est.)'], ['arr', 'Average run rate'], ['none', 'No adjustment']])} />
      {!compact && (
        <Muted>
          Standard: wides and no-balls cost {value.wide_runs || 1} / {value.noball_runs || 1} run, {value.free_hit === 'No' ? 'no free hit' : 'free hit after a no-ball'}, {value.bowler_max_overs ? `each bowler up to ${value.bowler_max_overs} overs` : `bowlers: ${limitText}`}.
          {value.retirement === 'custom' ? ` Batters retire at ${value.retire_at || '?'} and can return when the others are out.` : ''}
        </Muted>
      )}
    </View>
  );
}

/** One-line summary: "T20 · Leather · 11-a-side · Super Over". */
export const rulesSummary = (v: any) => {
  const r = rulesFrom(v);
  return [
    FORMATS.find((f) => f.value === r.match_format && f.value !== 'Custom')?.label ?? `${r.overs_per_innings} overs`,
    r.ball_type, `${r.players_per_side || 11}-a-side`, r.balls_per_over !== '6' ? `${r.balls_per_over}-ball overs` : '',
    r.tie_breaker === 'tie' ? 'Ties shared' : 'Super Over',
  ].filter(Boolean).join(' · ');
};

