import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, same } from '../../api';
import { DEF_SPOTS, kid, POSITIONS, RAID_SIDES } from '../../kabaddi';
import { Btn, C, DateField, F, Field, Muted, RED as K, Select } from '../../ui';
import { cleanPhone, phoneError, pickPhoto, samePhone } from '../cricket/PlayerForm';
import { Avatar } from '../cricket/TeamDetails';

const KEYS = ['player_name', 'phone_number', 'profile_image', 'dob', 'gender', 'height', 'weight', 'city', 'country', 'phone_verified', 'position', 'raid_side', 'spot', 'jersey_number'] as const;
export type KPlayerDraft = Record<(typeof KEYS)[number], string>;
export const emptyKPlayer = (): KPlayerDraft => Object.fromEntries(KEYS.map((k) => [k, ''])) as KPlayerDraft;
export const kPlayerFrom = (p: any): KPlayerDraft => {
  const d = emptyKPlayer();
  KEYS.forEach((k) => { if (p?.[k] != null) d[k] = String(p[k]); });
  return d;
};
const raids = (role: string) => role === 'Raider' || role === 'All-rounder';
const defends = (role: string) => role === 'Defender' || role === 'All-rounder';
export const kPlayerRecord = (f: KPlayerDraft) => ({
  ...f,
  player_name: f.player_name.trim(),
  phone_number: cleanPhone(f.phone_number),
  jersey_number: f.jersey_number.replace(/\D/g, ''),
  weight: f.weight.replace(/[^\d.]/g, ''),
  height: f.height.replace(/[^\d.]/g, ''),
  role: f.position,
  // only keep the side / spot that fits the role
  raid_side: !f.position || raids(f.position) ? f.raid_side : '',
  spot: !f.position || defends(f.position) ? f.spot : '',
});
export function kPlayerError(f: KPlayerDraft, players: any[], selfId?: any, teamId?: any) {
  if (!f.player_name.trim()) return 'Enter the full name.';
  const pe = phoneError(f.phone_number);
  if (pe) return pe;
  if (teamId != null && players.some((p) => !same(p.player_id, selfId) && same(p.team_id, teamId) && samePhone(p.phone_number, f.phone_number))) return 'Someone in this team already uses this number.';
  if (f.height && (Number(f.height) < 100 || Number(f.height) > 230)) return 'Height: 100 to 230 cm.';
  if (f.weight && (Number(f.weight) < 25 || Number(f.weight) > 150)) return 'Weight: 25 to 150 kg.';
  return '';
}

/**
 * Kabaddi player registration: Player ID (automatic), name, mobile, photo, DOB, gender, height, weight,
 * city & state, role, raider preference, defensive position, jersey number.
 */
export default function KabaddiPlayerForm({ value, onChange, playerId }: { value: KPlayerDraft; onChange: (v: KPlayerDraft) => void; players?: any[]; playerId?: any }) {
  const set = (p: Partial<KPlayerDraft>) => onChange({ ...value, ...p } as KPlayerDraft);
  // Mobile verification: one-time code by SMS (the server records the number as verified).
  const [otp, setOtp] = useState<{ phone: string; code: string; busy: boolean; note: string } | null>(null);
  const [okPhone, setOkPhone] = useState(value.phone_verified === 'Yes' ? cleanPhone(value.phone_number) : '');
  const verified = !!value.phone_number && okPhone === cleanPhone(value.phone_number);
  const askCode = async () => {
    const pe = phoneError(value.phone_number);
    if (pe) return setOtp({ phone: '', code: '', busy: false, note: pe });
    setOtp({ phone: value.phone_number, code: '', busy: true, note: '' });
    try {
      const r = await api.otpRequest(value.phone_number);
      setOtp({ phone: value.phone_number, code: r.dev_code ?? '', busy: false, note: r.sent ? 'Code sent by SMS.' : 'No SMS service is set up on the server yet: the code is shown in the backend window.' });
    } catch (e: any) { setOtp({ phone: value.phone_number, code: '', busy: false, note: e?.message ?? String(e) }); }
  };
  const checkCode = async () => {
    if (!otp) return;
    setOtp({ ...otp, busy: true });
    try { await api.otpVerify(otp.phone, otp.code); setOkPhone(cleanPhone(otp.phone)); setOtp(null); }
    catch (e: any) { setOtp({ ...otp, busy: false, note: e?.message ?? String(e) }); }
  };
  const opts = (xs: readonly string[]) => xs.map((v) => ({ value: v, label: v }));
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ profile_image: u }); }} accessibilityLabel="Profile photo">
          <Avatar name={value.player_name || '?'} uri={value.profile_image} size={64} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontFamily: F.b }}>Profile photo</Text>
          <Text style={{ color: K.primary, fontFamily: F.sb, fontSize: 13 }}>Player ID: {playerId != null ? kid(playerId) : 'generated when saved'}</Text>
        </View>
      </View>
      <Field label="Full name *" value={value.player_name} onChangeText={(v) => set({ player_name: v })} />
      <Field label="Mobile number *" value={value.phone_number} onChangeText={(v) => set({ phone_number: v })} keyboardType="phone-pad" />
      {verified ? <Text style={{ color: C.success, fontFamily: F.sb }}>✓ Verified number</Text> : !otp ? (
        <Text onPress={askCode} style={{ color: K.primary, fontFamily: F.sb }}>Verify this number (SMS code)</Text>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="6-digit code" value={otp.code} onChangeText={(v) => setOtp({ ...otp, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" /></View>
            <Btn title={otp.busy ? '…' : 'Verify'} disabled={otp.busy || otp.code.length !== 6} onPress={checkCode} />
          </View>
          {!!otp.note && <Muted>{otp.note}</Muted>}
          <Text onPress={askCode} style={{ color: K.primary, fontFamily: F.sb }}>Send a new code</Text>
        </View>
      )}
      <DateField label="Date of birth" value={value.dob} onChange={(v) => set({ dob: v })} />
      <Select label="Gender" value={value.gender} onChange={(v) => set({ gender: v })} options={opts(['Male', 'Female', 'Other'])} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Height (cm)" value={value.height} onChangeText={(v) => set({ height: v.replace(/[^\d.]/g, '').slice(0, 5) })} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Weight (kg)" value={value.weight} onChangeText={(v) => set({ weight: v.replace(/[^\d.]/g, '').slice(0, 5) })} keyboardType="decimal-pad" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.6 }}><Field label="City and state" value={value.city} onChangeText={(v) => set({ city: v })} placeholder="Bengaluru, Karnataka" /></View>
        <View style={{ flex: 1 }}><Field label="Country" value={value.country} onChangeText={(v) => set({ country: v })} placeholder="India" /></View>
      </View>
      <Select label="Player role" value={value.position} onChange={(v) => set({ position: v })} options={opts(POSITIONS)} />
      {(!value.position || raids(value.position)) && <Select label="Raider preference" value={value.raid_side} onChange={(v) => set({ raid_side: v })} options={opts(RAID_SIDES)} />}
      {(!value.position || defends(value.position)) && <Select label="Defensive position" value={value.spot} onChange={(v) => set({ spot: v })} options={opts(DEF_SPOTS)} />}
      <Field label="Jersey number" value={value.jersey_number} onChangeText={(v) => set({ jersey_number: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" />
      <Muted>Weight matters for age-group / amateur categories (e.g. senior men up to 85 kg in AKFI events).</Muted>
    </View>
  );
}
