import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Pressable, Text, View } from 'react-native';
import { same } from '../../api';
import { BAT_STYLES, playerCode, ROLES, roleLabel } from '../../cricketData';
import { C, DateField, F, Field, Muted, Select } from '../../ui';
import { Icon } from './parts';
import { Avatar } from './TeamDetails';

export const GENDERS = ['Male', 'Female', 'Other'] as const;
export const BOWL_TYPES = ['Fast', 'Medium', 'Off-spin', 'Leg-spin', 'Orthodox', 'Wrist-spin'] as const;
export const BOWL_ARMS = ['Right', 'Left'] as const;
const BAT_LABEL: Record<string, string> = { 'Right-hand bat': 'Right-handed', 'Left-hand bat': 'Left-handed' };

export type PlayerDraft = {
  player_name: string; phone_number: string; profile_image: string; dob: string; gender: string; city: string;
  role: string; batting_style: string; bowling_type: string; bowling_arm: string; jersey_number: string;
};

export const emptyDraft = (): PlayerDraft => ({
  player_name: '', phone_number: '', profile_image: '', dob: '', gender: '', city: '',
  role: '', batting_style: '', bowling_type: '', bowling_arm: '', jersey_number: '',
});

/** Older players stored one combined bowling_style ("Right-arm off spin"): split it into arm + type. */
function splitOldStyle(style: string) {
  const s = style.toLowerCase();
  if (!s || s.includes('does not')) return { arm: '', type: '' };
  const arm = s.startsWith('left') ? 'Left' : s.startsWith('right') ? 'Right' : '';
  const type = s.includes('fast') ? 'Fast' : s.includes('medium') ? 'Medium' : s.includes('off') ? 'Off-spin'
    : s.includes('leg') ? 'Leg-spin' : s.includes('wrist') ? 'Wrist-spin' : s.includes('spin') ? (arm === 'Left' ? 'Orthodox' : 'Off-spin') : '';
  return { arm, type };
}

export function draftFrom(p: any): PlayerDraft {
  const old = splitOldStyle(String(p?.bowling_style ?? ''));
  return {
    player_name: p?.player_name ?? '', phone_number: p?.phone_number != null ? String(p.phone_number) : '',
    profile_image: p?.profile_image ?? '', dob: p?.dob ?? '', gender: p?.gender ?? '', city: p?.city ?? '',
    role: p?.role ?? '', batting_style: p?.batting_style ?? '',
    bowling_type: p?.bowling_type || old.type, bowling_arm: p?.bowling_arm || old.arm,
    jersey_number: p?.jersey_number != null ? String(p.jersey_number) : '',
  };
}

/** Digits only, keeping a leading "+": "+91 98765-43210" -> "+919876543210". */
export const cleanPhone = (v: string) => {
  const t = String(v ?? '').trim();
  return (t.startsWith('+') ? '+' : '') + t.replace(/\D/g, '');
};

/** Error message for a mobile number, or '' when it looks valid (10-digit Indian mobile, or +country code and 8-15 digits). */
export function phoneError(v: string) {
  const p = cleanPhone(v);
  if (!p) return 'Enter the mobile number.';
  if (p.startsWith('+')) return /^\+\d{8,15}$/.test(p) ? '' : 'Use the country code and 8 to 15 digits, e.g. +44 7911 123456.';
  return /^[6-9]\d{9}$/.test(p) ? '' : 'Enter a 10-digit mobile number (starting 6-9), or add the country code.';
}

/** Same number? Compares the last 10 digits so "+91 98765 43210" matches "9876543210". */
export const samePhone = (a: any, b: any) => {
  const x = cleanPhone(String(a ?? '')).replace('+', ''), y = cleanPhone(String(b ?? '')).replace('+', '');
  return !!x && !!y && x.slice(-10) === y.slice(-10);
};

/** Fields to save on the player record (also keeps the older combined bowling_style filled in). */
export function draftToRecord(f: PlayerDraft) {
  return {
    ...f,
    player_name: f.player_name.trim(),
    phone_number: cleanPhone(f.phone_number),
    city: f.city.trim(),
    jersey_number: f.jersey_number.replace(/\D/g, ''),
    bowling_style: f.bowling_type ? [f.bowling_arm ? `${f.bowling_arm}-arm` : '', f.bowling_type].filter(Boolean).join(' ') : '',
  };
}

/** Problems that block saving, or '' when the form is OK. */
export function draftError(f: PlayerDraft, players: any[], selfId?: any, teamId?: any) {
  if (!f.player_name.trim()) return 'Enter the full name.';
  const pe = phoneError(f.phone_number);
  if (pe) return pe;
  if (f.jersey_number && !/^\d{1,3}$/.test(f.jersey_number.trim())) return 'Jersey number: 0 to 999.';
  const dupe = players.find((p) => !same(p.player_id, selfId) && same(p.team_id, teamId) && samePhone(p.phone_number, f.phone_number));
  if (teamId != null && dupe) return `${dupe.player_name} already uses this number in this team.`;
  if (f.jersey_number && teamId != null) {
    const shirt = players.find((p) => !same(p.player_id, selfId) && same(p.team_id, teamId) && String(p.jersey_number ?? '') === f.jersey_number.replace(/\D/g, '') && p.jersey_number !== '');
    if (shirt) return `Jersey ${f.jersey_number} is already worn by ${shirt.player_name} in this team.`;
  }
  return '';
}

/** Pick a photo, crop square, shrink to 192px JPEG and return it as a data URL (null if cancelled). */
export async function pickPhoto(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  try {
    const ref = await ImageManipulator.manipulate(res.assets[0].uri).resize({ width: 192 }).renderAsync();
    const out = await ref.saveAsync({ base64: true, compress: 0.55, format: SaveFormat.JPEG });
    return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
  } catch (e: any) {
    Alert.alert('Could not use that photo', e?.message ?? String(e));
    return null;
  }
}

/**
 * The player registration form: photo, name, mobile, date of birth, gender, city, role,
 * batting style, bowling style + arm, jersey number. Player ID is generated automatically.
 */
export default function PlayerForm({
  value, onChange, players, selfId, existingId,
}: {
  value: PlayerDraft;
  onChange: (v: PlayerDraft) => void;
  players: any[];
  selfId?: any; // editing this player (ignored by duplicate checks)
  existingId?: any; // shows the generated Player ID when editing
}) {
  const set = (patch: Partial<PlayerDraft>) => onChange({ ...value, ...patch });
  const phoneMsg = value.phone_number ? phoneError(value.phone_number) : '';
  // The same mobile already registered elsewhere = probably the same person (shown, not blocked).
  const elsewhere = !phoneMsg && value.phone_number ? players.find((p) => !same(p.player_id, selfId) && samePhone(p.phone_number, value.phone_number)) : null;
  const opt = (list: readonly string[], label = (x: string) => x) => list.map((x) => ({ value: x, label: label(x) }));

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={async () => { const uri = await pickPhoto(); if (uri) set({ profile_image: uri }); }} accessibilityLabel="Choose profile photo">
          <Avatar name={value.player_name || '?'} uri={value.profile_image} size={64} />
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.card }}>
            <Icon name="camera" size={12} color={C.onPrimary} />
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontFamily: F.b }}>Profile photo</Text>
          <Muted>{existingId != null ? `Player ID: ${playerCode(existingId)}` : 'Player ID is created automatically'}</Muted>
          {value.profile_image ? (
            <Pressable onPress={() => set({ profile_image: '' })} hitSlop={6}><Text style={{ color: C.danger, fontFamily: F.sb, fontSize: 13 }}>Remove photo</Text></Pressable>
          ) : null}
        </View>
      </View>

      <Field label="Full name *" value={value.player_name} onChangeText={(v) => set({ player_name: v })} placeholder="Arjun Reddy" />
      <View style={{ gap: 4 }}>
        <Field label="Mobile number *" value={value.phone_number} onChangeText={(v) => set({ phone_number: v })} keyboardType="phone-pad" placeholder="98765 43210" />
        {phoneMsg ? <Text style={{ color: C.danger, fontFamily: F.r, fontSize: 12 }}>{phoneMsg}</Text> : null}
        {elsewhere ? <Text style={{ color: C.warn, fontFamily: F.r, fontSize: 12 }}>Also registered as {elsewhere.player_name} ({playerCode(elsewhere.player_id)}).</Text> : null}
      </View>
      <DateField label="Date of birth" value={value.dob} onChange={(v) => set({ dob: v })} />
      <Select label="Gender" value={value.gender} onChange={(v) => set({ gender: v })} options={opt(GENDERS)} />
      <Field label="City and state" value={value.city} onChangeText={(v) => set({ city: v })} placeholder="Bengaluru, Karnataka" />
      <Select label="Playing role" value={value.role} onChange={(v) => set({ role: v })} options={opt(ROLES, roleLabel)} />
      <Select label="Batting style" value={value.batting_style} onChange={(v) => set({ batting_style: v })} options={opt(BAT_STYLES, (x) => BAT_LABEL[x] ?? x)} />
      <Select label="Bowling style" value={value.bowling_type} onChange={(v) => set({ bowling_type: v })} options={opt(BOWL_TYPES)} />
      {value.bowling_type ? <Select label="Bowling arm" value={value.bowling_arm} onChange={(v) => set({ bowling_arm: v })} options={opt(BOWL_ARMS)} /> : null}
      <Field label="Jersey number" value={value.jersey_number} onChangeText={(v) => set({ jersey_number: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" placeholder="18" />
    </View>
  );
}

export const batLabel = (v: any) => BAT_LABEL[String(v)] ?? String(v ?? '');
