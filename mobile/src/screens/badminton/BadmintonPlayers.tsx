import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { badmintonState, bid, bPlayerStats, bResultText, bSummary, winPct } from '../../badminton';
import { bPlayerReport, loadBadminton, shareCsv } from '../../badmintonData';
import { attempt, Btn, C, DateField, F, Field, matches, Muted, SearchBar, Select, Sheet, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import { Donut } from '../cricket/charts';
import { Panel } from '../cricket/parts';
import { cleanPhone, phoneError, pickPhoto, samePhone } from '../cricket/PlayerForm';
import { Avatar } from '../cricket/TeamDetails';
import { GroupedBars } from '../kabaddi/KCharts';
import type { BRoute } from './BadmintonHub';

const KEYS = ['player_name', 'phone_number', 'phone_verified', 'profile_image', 'dob', 'gender', 'handedness', 'category', 'position', 'city', 'country', 'club', 'height'] as const;
export type BPlayerDraft = Record<(typeof KEYS)[number], string>;
export const emptyBPlayer = (): BPlayerDraft => Object.fromEntries(KEYS.map((k) => [k, ''])) as BPlayerDraft;
export const bPlayerFrom = (p: any): BPlayerDraft => { const d = emptyBPlayer(); KEYS.forEach((k) => { if (p?.[k] != null) d[k] = String(p[k]); }); return d; };
export const bPlayerRecord = (f: BPlayerDraft) => ({ ...f, player_name: f.player_name.trim(), phone_number: cleanPhone(f.phone_number), height: f.height.replace(/[^\d.]/g, '') });
export function bPlayerError(f: BPlayerDraft, players: any[], selfId?: any) {
  if (!f.player_name.trim()) return 'Enter the full name.';
  const pe = phoneError(f.phone_number);
  if (pe) return pe;
  if (players.some((p) => !same(p.player_id, selfId) && samePhone(p.phone_number, f.phone_number))) return 'Another badminton player already uses this number.';
  if (f.height && (Number(f.height) < 100 || Number(f.height) > 230)) return 'Height: 100 to 230 cm.';
  return '';
}
const opts = (xs: string[]) => xs.map((v) => ({ value: v, label: v }));

/** Badminton player registration: ID (automatic), name, verified mobile, photo, DOB, gender, hand, category, court position, place, club. */
export function BadmintonPlayerForm({ value, onChange, playerId }: { value: BPlayerDraft; onChange: (v: BPlayerDraft) => void; playerId?: any }) {
  const set = (p: Partial<BPlayerDraft>) => onChange({ ...value, ...p } as BPlayerDraft);
  const [otp, setOtp] = useState<{ phone: string; code: string; busy: boolean; note: string } | null>(null);
  const [okPhone, setOkPhone] = useState(value.phone_verified === 'Yes' ? cleanPhone(value.phone_number) : '');
  const verified = !!value.phone_number && okPhone === cleanPhone(value.phone_number);
  const askCode = async () => {
    const pe = phoneError(value.phone_number);
    if (pe) return setOtp({ phone: '', code: '', busy: false, note: pe });
    setOtp({ phone: value.phone_number, code: '', busy: true, note: '' });
    try { const r = await api.otpRequest(value.phone_number); setOtp({ phone: value.phone_number, code: r.dev_code ?? '', busy: false, note: r.sent ? 'Code sent by SMS.' : 'No SMS service is set up yet: the code is shown in the backend window.' }); }
    catch (e: any) { setOtp({ phone: value.phone_number, code: '', busy: false, note: e?.message ?? String(e) }); }
  };
  const checkCode = async () => {
    if (!otp) return;
    setOtp({ ...otp, busy: true });
    try { await api.otpVerify(otp.phone, otp.code); setOkPhone(cleanPhone(otp.phone)); setOtp(null); } catch (e: any) { setOtp({ ...otp, busy: false, note: e?.message ?? String(e) }); }
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ profile_image: u }); }} accessibilityLabel="Profile photo"><Avatar name={value.player_name || '?'} uri={value.profile_image} size={64} /></Pressable>
        <View style={{ flex: 1 }}><Text style={{ color: C.text, fontFamily: F.b }}>Profile photo</Text><Text style={{ color: K.primary, fontFamily: F.sb, fontSize: 13 }}>Player ID: {playerId != null ? bid(playerId) : 'generated when saved'}</Text></View>
      </View>
      <Field label="Full name *" value={value.player_name} onChangeText={(v) => set({ player_name: v })} />
      <Field label="Mobile number *" value={value.phone_number} onChangeText={(v) => set({ phone_number: v })} keyboardType="phone-pad" />
      {verified ? <Text style={{ color: C.success, fontFamily: F.sb }}>✓ Verified number</Text> : !otp ? <Text onPress={askCode} style={{ color: K.primary, fontFamily: F.sb }}>Verify this number (SMS code)</Text> : (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="6-digit code" value={otp.code} onChangeText={(v) => setOtp({ ...otp, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" /></View>
            <Btn title={otp.busy ? '…' : 'Verify'} disabled={otp.busy || otp.code.length !== 6} onPress={checkCode} />
          </View>
          {!!otp.note && <Muted>{otp.note}</Muted>}
        </View>
      )}
      <DateField label="Date of birth" value={value.dob} onChange={(v) => set({ dob: v })} />
      <Select label="Gender" value={value.gender} onChange={(v) => set({ gender: v })} options={opts(['Male', 'Female', 'Other'])} />
      <Select label="Playing hand" value={value.handedness} onChange={(v) => set({ handedness: v })} options={opts(['Right', 'Left'])} />
      <Select label="Plays" value={value.category} onChange={(v) => set({ category: v })} options={opts(['Singles', 'Doubles', 'Both'])} />
      {value.category !== 'Singles' && <Select label="Doubles position" value={value.position} onChange={(v) => set({ position: v })} options={opts(['Front court', 'Back court', 'Either'])} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.6 }}><Field label="City and state" value={value.city} onChangeText={(v) => set({ city: v })} placeholder="Hyderabad, Telangana" /></View>
        <View style={{ flex: 1 }}><Field label="Country" value={value.country} onChangeText={(v) => set({ country: v })} placeholder="India" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.6 }}><Field label="Club / academy" value={value.club} onChangeText={(v) => set({ club: v })} /></View>
        <View style={{ flex: 1 }}><Field label="Height (cm)" value={value.height} onChangeText={(v) => set({ height: v.replace(/[^\d.]/g, '').slice(0, 5) })} keyboardType="decimal-pad" /></View>
      </View>
    </View>
  );
}

/** All players: search by name, Player ID, mobile or club; add a player. */
export function BadmintonPlayers({ create, go }: { create?: boolean; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(!!create);
  const [pd, setPd] = useState<BPlayerDraft>(emptyBPlayer());
  const st = useMemo(() => (data ? bPlayerStats(data) : {}), [data]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const list = data.players.filter((p) => matches(q, p.player_name, bid(p.player_id), p.phone_number, p.club, p.city)).sort((a, b) => String(a.player_name).localeCompare(String(b.player_name)));
  const save = async () => {
    const err = bPlayerError(pd, data.players);
    if (err) return Alert.alert('Check the details', err);
    const row = await attempt(() => api.add('badminton', 'players', bPlayerRecord(pd)));
    if (row) { setPd(emptyBPlayer()); setAdding(false); reload(); }
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <SearchBar value={q} onChange={setQ} placeholder="Name, player ID (BD-P-…), mobile or club" />
        <Btn title="Add player" onPress={() => setAdding(true)} />
        <Panel style={{ paddingVertical: 4 }}>
          {list.length === 0 && <View style={{ padding: 12 }}><Muted>{q.trim() ? `No player matches “${q.trim()}”.` : 'No players yet.'}</Muted></View>}
          {list.map((p, i) => {
            const s = st[String(p.player_id)];
            return (
              <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Avatar name={p.player_name} uri={p.profile_image} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={x.name}>{p.player_name}{p.phone_verified === 'Yes' ? ' ✓' : ''}</Text>
                  <Muted>{[bid(p.player_id), p.category, p.club].filter(Boolean).join(' · ')}</Muted>
                </View>
                {s ? <Text style={{ color: K.primary, fontFamily: F.b }}>{s.won}-{s.lost}</Text> : null}
              </Pressable>
            );
          })}
        </Panel>
      </ScrollView>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add player">
        <BadmintonPlayerForm value={pd} onChange={setPd} />
        <Btn title="Save player" onPress={save} />
      </Sheet>
    </View>
  );
}

/** Player profile: header, career numbers, form, points by match, winning shots, match history, report. */
export function BadmintonPlayer({ playerId, go }: { playerId: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTab] = useState<'overview' | 'matches'>('overview');
  const [edit, setEdit] = useState<BPlayerDraft | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const p = data.players.find((y) => same(y.player_id, playerId));
    if (!p) return null;
    const s = bPlayerStats(data)[String(playerId)];
    const hist = data.matches.map((m) => {
      const g = badmintonState(data.scores.filter((e) => same(e.match_id, m.match_id)), m, data);
      const side = [g.a, g.b].find((x) => (g.lineups[String(x.id)] ?? []).includes(String(playerId)));
      if (!side || !g.started) return null;
      const opp = side === g.a ? g.b : g.a;
      return { m, g, sum: bSummary(data, m), won: g.finished && g.winnerId != null ? (same(g.winnerId, side.id) ? 'W' : 'L') : '', pf: side.points, pa: opp.points };
    }).filter(Boolean).sort((a: any, b: any) => String(a.m.match_date ?? '').localeCompare(String(b.m.match_date ?? '')) || Number(a.m.match_id) - Number(b.m.match_id)) as any[];
    return { p, s, hist };
  }, [data, playerId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This player no longer exists.</Muted></Panel></ScrollView>;
  const { p, s, hist } = view;
  const recent = hist.slice(-6);
  const pickI = sel != null && sel < recent.length ? sel : null;
  const grid = (items: [string, string | number][]) => <View style={x.grid}>{items.map(([l, v]) => <View key={l} style={x.cell}><Text maxFontSizeMultiplier={TIGHT} style={x.num}>{v}</Text><Text style={x.lbl} numberOfLines={1}>{l}</Text></View>)}</View>;
  const pdf = async () => {
    try { const r = bPlayerReport(data, playerId); const { uri } = await Print.printToFileAsync({ html: r.html }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); }
    catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); }
  };
  const shots = Object.entries(s?.shots ?? {}).sort((a, b) => b[1] - a[1]);
  const COLORS = ['#0E7490', '#F59E0B', '#16A34A', '#7C3AED', '#DC2626', '#64748B'];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={x.ring}><Avatar name={p.player_name} uri={p.profile_image} size={76} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={x.hName}>{p.player_name}</Text>
              <Text style={x.hMeta}>{[p.category && `${p.category}`, p.handedness && `${p.handedness}-handed`, p.city].filter(Boolean).join(' · ') || 'Badminton player'}</Text>
              <Text style={{ color: '#fff', fontFamily: F.sb, fontSize: 13 }}>Player ID: {bid(p.player_id)}{p.phone_verified === 'Yes' ? '  ✓ Verified' : ''}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[s?.matches.size ?? 0, 'Matches'], [s?.won ?? 0, 'Won'], [s ? `${winPct(s)}%` : '–', 'Win rate']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.hNum}>{v}</Text><Text style={x.hMeta}>{l}</Text></View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {perms.canEditPlayer(p) || !p.created_by ? <Btn title="Edit" variant="secondary" onPress={() => setEdit(bPlayerFrom(p))} style={{ flex: 1 }} /> : null}
          <Btn title="Report (PDF)" variant="secondary" onPress={pdf} style={{ flex: 1 }} />
          <Btn title="Excel (CSV)" variant="secondary" onPress={async () => { try { const r = bPlayerReport(data, playerId); await shareCsv(r.title, r.html); } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } }} style={{ flex: 1 }} />
        </View>
        <Panel style={{ paddingVertical: 0, paddingHorizontal: 8 }}>
          <View style={x.tabs}>
            {([['overview', 'Overview'], ['matches', `Matches (${hist.length})`]] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]}><Text style={[x.tabText, tab === k && { color: K.primary }]}>{l}</Text></Pressable>
            ))}
          </View>
        </Panel>
        {tab === 'overview' && (
          <>
            <Panel style={{ gap: 12 }}>
              <Text style={x.h}>Career statistics</Text>
              {s ? grid([['Won', s.won], ['Lost', s.lost], ['Win rate', `${winPct(s)}%`], ['Games won', s.gamesWon], ['Games lost', s.gamesLost], ['Points won', s.pointsWon], ['Serve points', s.serveRallies ? `${Math.round((s.servePts / s.serveRallies) * 100)}%` : '–'], ['Winners', s.winners], ['Errors', s.errors], ['Longest run', s.longest], ['Singles', s.singles], ['Doubles', s.doubles], ['Walkovers won', s.woWon], ['Walkovers lost', s.woLost]]) : <Muted>No matches yet.</Muted>}
            </Panel>
            {hist.length > 0 && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>Recent form</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>{hist.slice(-10).map((r: any, i: number) => <View key={i} style={[x.form, { backgroundColor: r.won === 'W' ? C.successSoft : r.won === 'L' ? C.dangerSoft : C.raised }]}><Text style={{ color: r.won === 'W' ? C.success : r.won === 'L' ? C.danger : C.sub, fontFamily: F.b }}>{r.won || '•'}</Text></View>)}</View>
              </Panel>
            )}
            <Panel style={{ gap: 12 }}>
              <Text style={x.h}>Points in recent matches</Text>
              {recent.length ? (
                <>
                  <GroupedBars labels={recent.map((_: any, i: number) => `M${i + 1}`)} selected={pickI} onSelect={setSel} series={[{ name: 'Points won', color: '#0E7490', values: recent.map((r: any) => r.pf) }, { name: 'Points lost', color: '#F59E0B', values: recent.map((r: any) => r.pa) }]} />
                  {pickI != null ? <Pressable onPress={() => go({ name: 'summary', matchId: recent[pickI].m.match_id })}><Text style={{ color: C.text, fontFamily: F.sb }}>{recent[pickI].sum.first.name} v {recent[pickI].sum.second.name}</Text><Muted>{bResultText(data, recent[pickI].sum)} · open ›</Muted></Pressable> : <Muted>Tap a match for details.</Muted>}
                </>
              ) : <Muted>No matches yet.</Muted>}
            </Panel>
            {shots.length > 0 && (
              <Panel style={{ gap: 10 }}>
                <Text style={x.h}>Winning shots</Text>
                <Donut center={`${s!.winners}`} parts={shots.map(([l, v], i) => ({ label: l, value: v, color: COLORS[i % COLORS.length] }))} />
              </Panel>
            )}
            <Panel style={{ gap: 6 }}>
              <Text style={x.h}>Player details</Text>
              {[['Player ID', bid(p.player_id)], ['Date of birth', p.dob], ['Gender', p.gender], ['Playing hand', p.handedness], ['Plays', p.category], ['Doubles position', p.position], ['Club', p.club], ['City and state', p.city], ['Country', p.country], ['Height', p.height ? `${p.height} cm` : '']].filter(([, v]) => v).map(([l, v]) => (
                <View key={l} style={{ flexDirection: 'row' }}><Text style={{ width: 140, color: C.sub }}>{l}</Text><Text style={{ color: C.text, fontFamily: F.m, flex: 1 }}>{v}</Text></View>
              ))}
            </Panel>
          </>
        )}
        {tab === 'matches' && (
          <Panel style={{ paddingVertical: 4 }}>
            {hist.length === 0 && <View style={{ padding: 12 }}><Muted>No matches yet.</Muted></View>}
            {[...hist].reverse().map((r: any, i: number) => (
              <Pressable key={r.m.match_id} onPress={() => go(r.sum.status === 'finished' ? { name: 'summary', matchId: r.m.match_id } : { name: 'live', matchId: r.m.match_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <View style={[x.form, { backgroundColor: r.won === 'W' ? C.successSoft : r.won === 'L' ? C.dangerSoft : C.raised }]}><Text style={{ color: r.won === 'W' ? C.success : r.won === 'L' ? C.danger : C.sub, fontFamily: F.b, fontSize: 12 }}>{r.won || '•'}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={x.name} numberOfLines={1}>{r.sum.first.name} v {r.sum.second.name}</Text>
                  <Muted>{[r.m.match_date, r.g.gameText || 'not started'].filter(Boolean).join(' · ')}</Muted>
                </View>
              </Pressable>
            ))}
          </Panel>
        )}
      </ScrollView>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Edit player">
        {edit && <BadmintonPlayerForm value={edit} onChange={setEdit} playerId={p.player_id} />}
        <Btn title="Save" onPress={async () => {
          if (!edit) return;
          const err = bPlayerError(edit, data.players, p.player_id);
          if (err) return Alert.alert('Check the details', err);
          if (await attempt(() => api.update('badminton', 'players', Number(p.player_id), bPlayerRecord(edit)))) { setEdit(null); reload(); }
        }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 14 },
  ring: { borderWidth: 3, borderColor: '#fff', borderRadius: 44 },
  hName: { color: '#fff', fontFamily: F.b, fontSize: 22 },
  hMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  hNum: { color: '#fff', fontFamily: F.b, fontSize: 24 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: K.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  cell: { width: '33.33%', gap: 2 },
  num: { color: K.primary, fontFamily: F.m, fontSize: 22 },
  lbl: { color: C.sub, fontFamily: F.r, fontSize: 12 },
  form: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
