import { Pressable, Text, View } from 'react-native';
import { C, F, Field, Muted, Select } from '../../ui';
import { Icon } from './parts';
import { pickPhoto } from './PlayerForm';
import { Avatar } from './TeamDetails';

export type TeamDraft = {
  team_name: string; short_name: string; logo: string; city: string; state: string; description: string; visibility: string;
  captain_id: string; vice_captain_id: string;
};

export const emptyTeam = (): TeamDraft => ({ team_name: '', short_name: '', logo: '', city: '', state: '', description: '', visibility: 'public', captain_id: '', vice_captain_id: '' });

export const teamFrom = (t: any): TeamDraft => ({
  team_name: t?.team_name ?? '', short_name: t?.short_name ?? '', logo: t?.logo ?? '', city: t?.city ?? '', state: t?.state ?? '',
  description: t?.description ?? '', visibility: t?.visibility ?? 'public',
  captain_id: t?.captain_id != null && t.captain_id !== '' ? String(t.captain_id) : '', vice_captain_id: t?.vice_captain_id != null && t.vice_captain_id !== '' ? String(t.vice_captain_id) : '',
});

/** "Bangalore Warriors" -> "BW", "Titans" -> "TIT". */
export const suggestShort = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return (words.length === 1 ? words[0].slice(0, 3) : words.map((w) => w[0]).join('').slice(0, 4)).toUpperCase();
};

export function teamError(f: TeamDraft, teams: any[], selfId?: any) {
  if (!f.team_name.trim()) return 'Enter the team name.';
  if (f.short_name && !/^[A-Za-z0-9]{2,5}$/.test(f.short_name.trim())) return 'Short name: 2 to 5 letters or digits.';
  if (f.captain_id && f.captain_id === f.vice_captain_id) return 'Captain and vice-captain must be different players.';
  const dupe = teams.find((t) => String(t.team_id) !== String(selfId ?? '') && String(t.team_name).trim().toLowerCase() === f.team_name.trim().toLowerCase());
  if (dupe) return `A team called "${dupe.team_name}" already exists.`;
  return '';
}

export function teamPayload(f: TeamDraft) {
  return {
    team_name: f.team_name.trim(), short_name: (f.short_name.trim() || suggestShort(f.team_name)).toUpperCase(), logo: f.logo,
    city: f.city.trim(), state: f.state.trim(), description: f.description.trim(), visibility: f.visibility,
    captain_id: f.captain_id ? Number(f.captain_id) : '', vice_captain_id: f.vice_captain_id ? Number(f.vice_captain_id) : '',
  };
}

/** A 6-character join code (no look-alike letters), e.g. "K7M2QX". */
export const newJoinCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

/** Team name, short name, logo, city, state, captain, vice-captain, description and visibility. */
export default function TeamForm({ value, onChange, squad }: { value: TeamDraft; onChange: (v: TeamDraft) => void; squad?: any[] }) {
  const set = (patch: Partial<TeamDraft>) => onChange({ ...value, ...patch });
  const people = (squad ?? []).map((p) => ({ value: String(p.player_id), label: p.player_name }));
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={async () => { const uri = await pickPhoto(); if (uri) set({ logo: uri }); }} accessibilityLabel="Upload team logo">
          <Avatar name={value.team_name || 'T'} uri={value.logo} size={64} />
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.card }}>
            <Icon name="camera" size={12} color={C.onPrimary} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontFamily: F.b }}>Team logo</Text>
          <Muted>Tap to upload</Muted>
          {value.logo ? <Pressable onPress={() => set({ logo: '' })}><Text style={{ color: C.danger, fontFamily: F.sb, fontSize: 13 }}>Remove</Text></Pressable> : null}
        </View>
      </View>
      <Field label="Team name *" value={value.team_name} onChangeText={(v) => set({ team_name: v })} placeholder="Bangalore Warriors" />
      <Field label="Short name" value={value.short_name} onChangeText={(v) => set({ short_name: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() })} placeholder={suggestShort(value.team_name) || 'BW'} autoCapitalize="characters" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="City" value={value.city} onChangeText={(v) => set({ city: v })} placeholder="Bengaluru" /></View>
        <View style={{ flex: 1 }}><Field label="State" value={value.state} onChangeText={(v) => set({ state: v })} placeholder="Karnataka" /></View>
      </View>
      {squad ? (
        <>
          <Select label="Captain" value={value.captain_id} onChange={(v) => set({ captain_id: v, vice_captain_id: v === value.vice_captain_id ? '' : value.vice_captain_id })} options={people} empty="Add players first." />
          <Select label="Vice-captain" value={value.vice_captain_id} onChange={(v) => set({ vice_captain_id: v })} options={people.filter((p) => p.value !== value.captain_id)} empty="Add players first." />
        </>
      ) : (
        <Muted>Captain and vice-captain: pick them after adding players (Edit team).</Muted>
      )}
      <Field label="Team description" value={value.description} onChangeText={(v) => set({ description: v })} multiline placeholder="Weekend club side since 2015" style={{ minHeight: 70, textAlignVertical: 'top' }} />
      <Select label="Visibility" value={value.visibility} onChange={(v) => v && set({ visibility: v })} options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }]} />
      <Muted>{value.visibility === 'private' ? 'Private: only shown to you and players who join with the team code.' : 'Public: anyone can find this team.'}</Muted>
    </View>
  );
}
