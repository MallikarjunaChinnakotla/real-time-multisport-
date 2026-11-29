import { Pressable, Text, View } from 'react-native';
import { today } from '../../api';
import { TOUR_FORMATS } from '../../tournament';
import { C, DateField, F, Field, Muted, Select } from '../../ui';
import MatchRulesForm, { defaultRuleValues, FORMATS, rulesError, rulesFrom, rulesPayload, type RuleValues } from './MatchRulesForm';
import { Icon } from './parts';
import { pickPhoto } from './PlayerForm';
import { Avatar } from './TeamDetails';

export type TourDraft = {
  tournament_name: string; logo: string; organizer: string; start_date: string; end_date: string; location: string; grounds: string;
  tournament_format: string; groups: string; qualifiers: string; legs: string; team_count: string; players_per_team: string;
  reg_fee: string; reg_deadline: string; visibility: string; rules: string; rules_text: string; third_place: string; match: RuleValues;
};

export const emptyTour = (organizer = ''): TourDraft => ({
  tournament_name: '', logo: '', organizer, start_date: today(), end_date: today(), location: '', grounds: '',
  tournament_format: 'league', groups: '1', qualifiers: '', legs: '1', team_count: '', players_per_team: '15',
  reg_fee: '', reg_deadline: '', visibility: 'public', rules: 'standard', rules_text: '', third_place: '', match: defaultRuleValues(),
});

export function tourFrom(t: any): TourDraft {
  const base = emptyTour();
  const out: any = { ...base };
  for (const k of Object.keys(base)) if (k !== 'match' && t?.[k] != null && t[k] !== '') out[k] = String(t[k]);
  out.match = rulesFrom(t);
  return out;
}

export function tourError(f: TourDraft) {
  if (!f.tournament_name.trim()) return 'Enter the tournament name.';
  if (!f.start_date || !f.end_date) return 'Pick the start and end dates.';
  if (f.end_date < f.start_date) return 'The end date must be on or after the start date.';
  if (!f.location.trim()) return 'Enter the city.';
  if (f.reg_deadline && f.reg_deadline > f.end_date) return 'Registration must close before the tournament ends.';
  const teams = Number(f.team_count);
  if (f.team_count && (teams < 2 || teams > 64)) return 'Number of teams: 2 to 64.';
  const g = Number(f.groups || 1);
  if (teams && g > 1 && teams < g * 2) return `${g} groups need at least ${g * 2} teams.`;
  if (f.players_per_team && (Number(f.players_per_team) < 2 || Number(f.players_per_team) > 30)) return 'Players per team: 2 to 30.';
  if (f.reg_fee && !/^\d+(\.\d{1,2})?$/.test(f.reg_fee.trim())) return 'Registration fee: a number, e.g. 2500.';
  return rulesError(f.match);
}

/** What gets saved on the tournament (match rules too: every fixture starts from them). */
export function tourPayload(f: TourDraft) {
  const { match, ...rest } = f;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(rest)) out[k] = typeof v === 'string' ? v.trim() : v;
  for (const k of ['groups', 'qualifiers', 'legs', 'team_count', 'players_per_team']) out[k] = out[k] === '' ? '' : Number(out[k]);
  if (f.tournament_format === 'knockout') { out.groups = 1; out.qualifiers = ''; }
  return { ...out, ...rulesPayload(match) };
}

const chips = (list: [string, string][]) => list.map(([value, label]) => ({ value, label }));

/** Create / edit tournament: name, logo, organiser, dates, location & grounds, formats, teams, fee, deadline, visibility, rules. */
export default function TournamentForm({ value, onChange }: { value: TourDraft; onChange: (v: TourDraft) => void }) {
  const set = (patch: Partial<TourDraft>) => onChange({ ...value, ...patch });
  const fmt = value.tournament_format;
  const pickFormat = (f: string) => {
    const F0 = FORMATS.find((x) => x.value === f);
    if (!F0) return;
    const o = F0.overs || Number(value.match.overs_per_innings) || 20;
    set({ match: { ...defaultRuleValues(o, f), ball_type: value.match.ball_type, ...(value.rules === 'custom' ? {} : {}) } });
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={async () => { const uri = await pickPhoto(); if (uri) set({ logo: uri }); }} accessibilityLabel="Upload tournament logo">
          <Avatar name={value.tournament_name || 'T'} uri={value.logo} size={64} />
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.card }}>
            <Icon name="camera" size={12} color={C.onPrimary} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontFamily: F.b }}>Tournament logo</Text>
          <Muted>Tap to upload an image</Muted>
          {value.logo ? <Pressable onPress={() => set({ logo: '' })}><Text style={{ color: C.danger, fontFamily: F.sb, fontSize: 13 }}>Remove</Text></Pressable> : null}
        </View>
      </View>

      <Field label="Tournament name *" value={value.tournament_name} onChangeText={(v) => set({ tournament_name: v })} placeholder="Bangalore Premier League" />
      <Field label="Organizer" value={value.organizer} onChangeText={(v) => set({ organizer: v })} placeholder="Your name or club" />
      <DateField label="Start date *" value={value.start_date} onChange={(v) => set({ start_date: v, end_date: value.end_date < v ? v : value.end_date })} />
      <DateField label="End date *" value={value.end_date} onChange={(v) => set({ end_date: v })} minimumDate={value.start_date} />
      <Field label="City *" value={value.location} onChangeText={(v) => set({ location: v })} placeholder="Bengaluru" />
      <Field label="Grounds (comma separated)" value={value.grounds} onChangeText={(v) => set({ grounds: v })} placeholder="Chinnaswamy, KSCA Ground 2" />

      <Select label="Ball type" value={value.match.ball_type} onChange={(v) => v && set({ match: { ...value.match, ball_type: v } })} options={chips([['Leather', 'Leather'], ['Tennis', 'Tennis'], ['Other', 'Other']])} />
      <Select label="Match format" value={value.match.match_format} onChange={(v) => v && pickFormat(v)} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} />
      {value.match.match_format === 'Custom' && value.rules !== 'custom' && (
        <Field label="Overs per innings" value={value.match.overs_per_innings} keyboardType="number-pad" onChangeText={(v) => set({ match: { ...value.match, overs_per_innings: v.replace(/\D/g, '') } })} />
      )}
      <Select label="Tournament format" value={fmt} onChange={(v) => v && set({ tournament_format: v, groups: v === 'knockout' ? '1' : value.groups })} options={TOUR_FORMATS.map(([k, l]) => ({ value: k, label: l }))} />
      {fmt !== 'league' && <Select label="Third-place match" value={value.third_place} onChange={(v) => set({ third_place: v ?? '' })} options={[{ value: '', label: 'No' }, { value: 'Yes', label: 'Yes: the losing semi-finalists play off' }]} />}
      {fmt !== 'knockout' && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Select label="Groups" value={value.groups} onChange={(v) => v && set({ groups: v })} options={['1', '2', '3', '4'].map((g) => ({ value: g, label: g }))} /></View>
          <View style={{ flex: 1 }}><Select label="Each pair plays" value={value.legs} onChange={(v) => v && set({ legs: v })} options={chips([['1', 'Once'], ['2', 'Twice']])} /></View>
        </View>
      )}
      {fmt === 'league_knockout' && (
        <Select label="Qualify for knockouts (per group)" value={value.qualifiers || (value.groups === '1' ? '4' : '2')} onChange={(v) => v && set({ qualifiers: v })}
          options={(value.groups === '1' ? ['2', '4', '8'] : value.groups === '2' ? ['1', '2', '4'] : ['1', '2']).map((q) => ({ value: q, label: `Top ${q}` }))} />
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Number of teams" value={value.team_count} onChangeText={(v) => set({ team_count: v.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="8" /></View>
        <View style={{ flex: 1 }}><Field label="Players per team" value={value.players_per_team} onChangeText={(v) => set({ players_per_team: v.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="15" /></View>
      </View>
      <Field label="Registration fee (optional)" value={value.reg_fee} onChangeText={(v) => set({ reg_fee: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" placeholder="₹ per team" />
      <DateField label="Registration deadline" value={value.reg_deadline} onChange={(v) => set({ reg_deadline: v })} />
      <Select label="Visibility" value={value.visibility} onChange={(v) => v && set({ visibility: v })} options={chips([['public', 'Public'], ['private', 'Private']])} />
      <Muted>{value.visibility === 'private' ? 'Private: only shown on this phone and to people you share it with.' : 'Public: anyone using this SportsHub server can find it.'}</Muted>
      <Select label="Rules" value={value.rules} onChange={(v) => v && set({ rules: v })} options={chips([['standard', 'Standard'], ['custom', 'Custom']])} />
      {value.rules === 'custom' ? (
        <>
          <MatchRulesForm value={value.match} onChange={(m) => set({ match: m })} compact />
          <Field label="Other rules / notes" value={value.rules_text} onChangeText={(v) => set({ rules_text: v })} multiline placeholder="e.g. 2 bouncers an over, no LBW…" style={{ minHeight: 80, textAlignVertical: 'top' }} />
        </>
      ) : (
        <Muted>Standard ICC-style rules for {value.match.match_format === 'Custom' ? `${value.match.overs_per_innings}-over` : value.match.match_format} matches: 1-run wides and no-balls, free hit, Super Over for ties, DLS-style rain targets.</Muted>
      )}
    </View>
  );
}
