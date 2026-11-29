import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { DEF_SPOTS, POSITIONS, RAID_SIDES } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { attempt, Btn, C, confirmDelete, F, Field, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { Icon, Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import { cleanPhone, phoneError } from '../cricket/PlayerForm';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';

const list = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** Whole squad grouped by role: set role & mat position, captain / vice-captain, move to another team, remove. */
export function KabaddiSquad({ teamId, go }: { teamId: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [picked, setPicked] = useState<any>(null);
  const [q, setQ] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const [coach, setCoach] = useState<{ name: string; phone: string } | null>(null);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const team = data.teams.find((t) => same(t.team_id, teamId));
  if (!team) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const squad = data.players.filter((p) => same(p.team_id, teamId) && matches(q, p.player_name, p.position, p.spot));
  const can = perms.canManageSquad(team), mgr = perms.isManager(team);
  const seven = list(team.starting_seven);
  const upd = async (patch: any) => { if (await attempt(() => api.update('kabaddi', 'players', Number(picked.player_id), patch))) { setPicked({ ...picked, ...patch }); reload(); } };
  const updTeam = async (patch: any) => { if (await attempt(() => api.update('kabaddi', 'teams', Number(teamId), patch))) { setPicked(null); reload(); } };
  const groups = [...POSITIONS, ''].map((r) => ({ title: r || 'Role not set', items: squad.filter((p) => (p.position || '') === r) })).filter((g) => g.items.length);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <Text style={x.h}>{team.team_name}</Text>
        <Muted>{data.players.filter((p) => same(p.team_id, teamId)).length} players · {seven.length} in the starting seven · tap a player to manage</Muted>
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="mci:whistle-outline" size={22} color={K.primary} />
          <View style={{ flex: 1 }}>
            <Text style={x.name}>{team.coach_name ? `Coach: ${team.coach_name}` : 'No coach assigned'}</Text>
            {team.coach_phone ? <Muted>{team.coach_phone}</Muted> : null}
          </View>
          {mgr && <Pressable onPress={() => setCoach({ name: team.coach_name ?? '', phone: team.coach_phone ?? '' })} hitSlop={8}><Text style={{ color: K.primary, fontFamily: F.sb }}>{team.coach_name ? 'Change' : 'Assign'}</Text></Pressable>}
        </Panel>
        <SearchBar value={q} onChange={setQ} placeholder="Search squad" />
        {groups.map((g) => (
          <View key={g.title} style={{ gap: 6 }}>
            <Text style={x.group}>{g.title} ({g.items.length})</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {g.items.map((p, i) => (
                <Pressable key={p.player_id} onPress={() => setPicked(p)} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                  <Avatar name={p.player_name} uri={p.profile_image} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={x.name}>{p.player_name}{same(p.player_id, team.captain_id) ? ' (C)' : same(p.player_id, team.vice_captain_id) ? ' (VC)' : ''}</Text>
                    <Muted>{[p.spot, seven.includes(String(p.player_id)) ? 'Starting seven' : 'Substitute'].filter(Boolean).join(' · ')}</Muted>
                  </View>
                  <Icon name="chevron-right" size={18} color={C.sub} />
                </Pressable>
              ))}
            </Panel>
          </View>
        ))}
      </ScrollView>
      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked?.player_name ?? ''}>
        {picked && (can ? (
          <>
            <Select label="Playing role" value={picked.position || ''} onChange={(v) => v && upd({ position: v, role: v })} options={POSITIONS.map((r) => ({ value: r, label: r }))} />
            <Select label="Raider preference" value={picked.raid_side || ''} onChange={(v) => v && upd({ raid_side: v })} options={RAID_SIDES.map((r) => ({ value: r, label: r }))} />
            <Select label="Defensive position" value={picked.spot || ''} onChange={(v) => v && upd({ spot: v })} options={DEF_SPOTS.map((r) => ({ value: r, label: r }))} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Make captain" variant="secondary" disabled={same(picked.player_id, team.captain_id)} onPress={() => updTeam({ captain_id: Number(picked.player_id) })} style={{ flex: 1 }} />
              <Btn title="Make vice-captain" variant="secondary" disabled={same(picked.player_id, team.vice_captain_id)} onPress={() => updTeam({ vice_captain_id: Number(picked.player_id) })} style={{ flex: 1 }} />
            </View>
            <Btn title="View profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />
            {mgr && (
              <>
                <SearchSelect label="Move to another team" placeholder="Search team" value={moveTo} onChange={setMoveTo} listWhenEmpty={false} options={data.teams.filter((t) => !same(t.team_id, teamId)).map((t) => ({ value: String(t.team_id), label: t.team_name }))} />
                {moveTo ? <Btn title="Move player" variant="secondary" onPress={async () => { if (await attempt(() => api.update('kabaddi', 'players', Number(picked.player_id), { team_id: Number(moveTo) }))) { setPicked(null); setMoveTo(''); reload(); } }} /> : null}
                <Pressable onPress={() => confirmDelete(picked.player_name, async () => { if (await attempt(() => api.remove('kabaddi', 'players', Number(picked.player_id)))) { setPicked(null); reload(); } })} style={{ alignItems: 'center', padding: 8 }}>
                  <Text style={{ color: C.danger, fontFamily: F.sb }}>Remove from team</Text>
                </Pressable>
              </>
            )}
          </>
        ) : <Btn title="View profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />)}
      </Sheet>
      <Sheet visible={!!coach} onClose={() => setCoach(null)} title="Team coach">
        {coach && (
          <>
            <Field label="Coach name" value={coach.name} onChangeText={(v) => setCoach({ ...coach, name: v })} />
            <Field label="Mobile number" value={coach.phone} onChangeText={(v) => setCoach({ ...coach, phone: v })} keyboardType="phone-pad" />
            <Btn title="Save" onPress={async () => {
              if (coach.phone && phoneError(coach.phone)) return Alert.alert('Mobile', phoneError(coach.phone));
              if (await attempt(() => api.update('kabaddi', 'teams', Number(teamId), { coach_name: coach.name.trim(), coach_phone: coach.phone ? cleanPhone(coach.phone) : '' }))) { setCoach(null); reload(); }
            }} />
          </>
        )}
      </Sheet>
    </View>
  );
}

/** Court slots for the starting seven (x / y as a share of the court; front row = nearest the mid line). */
export const SLOTS = [
  { key: 'LC', label: 'LC', name: 'Left corner', x: 0.15, y: 0.3 },
  { key: 'C', label: 'Centre', name: 'Centre', x: 0.5, y: 0.3 },
  { key: 'RC', label: 'RC', name: 'Right corner', x: 0.85, y: 0.3 },
  { key: 'LI', label: 'LI', name: 'Left in', x: 0.3, y: 0.56 },
  { key: 'RI', label: 'RI', name: 'Right in', x: 0.7, y: 0.56 },
  { key: 'LCV', label: 'L Cover', name: 'Left cover', x: 0.38, y: 0.83 },
  { key: 'RCV', label: 'R Cover', name: 'Right cover', x: 0.62, y: 0.83 },
] as const;
const MAX_SUBS = 5;
/** Saved formation (7 slots, blanks allowed); older teams only have starting_seven, which fills the slots in order. */
export const formationOf = (team: any): string[] => {
  const f = String(team?.formation ?? '').split(',').map((v) => v.trim());
  const base = f.some(Boolean) ? f : list(team?.starting_seven);
  return SLOTS.map((_, i) => base[i] ?? '');
};

/** Starting seven on a court diagram (tap a spot to pick the player) plus up to 5 substitutes. */
export function KabaddiSeven({ teamId, onSaved }: { teamId: any; onSaved: () => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [subs, setSubs] = useState<string[] | null>(null);
  const [slotPick, setSlotPick] = useState<number | null>(null);
  const [subEdit, setSubEdit] = useState(false);
  const [w, setW] = useState(0);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const team = data.teams.find((t) => same(t.team_id, teamId));
  if (!team) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>No team.</Muted></Panel></ScrollView>;
  const squad = data.players.filter((p) => same(p.team_id, teamId));
  const byId = (id: string) => squad.find((p) => String(p.player_id) === id);
  const cur = (slots ?? formationOf(team)).map((id) => (id && byId(id) ? id : ''));
  const curSubs = (subs ?? list(team.substitutes)).filter((id) => byId(id) && !cur.includes(id));
  const can = perms.canManageSquad(team);
  const filled = cur.filter(Boolean).length;
  const first = (n: string) => String(n ?? '').split(' ')[0];

  // court geometry (measured from the frame's width)
  const pad = w * 0.06, courtW = w - pad * 2, courtH = courtW * 0.8, lobby = courtW * 0.07;
  const av = Math.min(64, Math.max(40, courtW * 0.12));
  const assign = (slot: number, id: string) => {
    const next = cur.map((v) => (v === id ? '' : v));
    next[slot] = id;
    setSlots(next);
    setSubs(curSubs.filter((v) => v !== id));
    setSlotPick(null);
  };
  const save = async () => {
    const doSave = async () => { if (await attempt(() => api.update('kabaddi', 'teams', Number(teamId), { formation: cur.join(','), starting_seven: cur.filter(Boolean).join(','), substitutes: curSubs.join(',') }))) onSaved(); };
    if (filled < SLOTS.length) Alert.alert('Starting seven', `Only ${filled} of 7 spots are filled. Save anyway?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Save', onPress: doSave }]);
    else doSave();
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <Panel style={{ gap: 12 }}>
          <View>
            <Text style={x.h}>Starting Seven</Text>
            <Muted>{team.team_name} · Team formation · {filled}/7</Muted>
          </View>
          <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[x.frame, { padding: pad }]}>
            {w > 0 && (
              <View style={[x.court, { width: courtW, height: courtH }]}>
                <View style={[x.lobby, { left: 0, width: lobby }]} />
                <View style={[x.lobby, { right: 0, width: lobby }]} />
                <View style={[x.line, { top: courtH * 0.16 }]} />
                <View style={[x.line, { top: courtH * 0.72 }]} />
                {SLOTS.map((s, i) => {
                  const p = cur[i] ? byId(cur[i]) : null;
                  return (
                    <Pressable key={s.key} disabled={!can} onPress={() => setSlotPick(i)} accessibilityLabel={`${s.name}: ${p ? p.player_name : 'empty'}`}
                      style={{ position: 'absolute', left: s.x * courtW - 50, top: s.y * courtH - av / 2 - 6, width: 100, alignItems: 'center' }}>
                      {p ? (
                        <View style={[x.av, { width: av, height: av, borderRadius: av / 2 }]}>
                          {p.profile_image ? <Avatar name={p.player_name} uri={p.profile_image} size={av - 6} /> : <Icon name="mci:account" size={av * 0.62} color="#fff" />}
                        </View>
                      ) : (
                        <View style={[x.avEmpty, { width: av, height: av, borderRadius: av / 2 }]}><Icon name="plus" size={av * 0.4} color="#fff" /></View>
                      )}
                      <Text maxFontSizeMultiplier={TIGHT} style={x.slotName} numberOfLines={1}>{p ? first(p.player_name) : 'Add'}</Text>
                      <Text maxFontSizeMultiplier={TIGHT} style={x.slotLbl}>{s.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
          <Muted>Illustrative defensive formation. Actual player positions can change during play.{can ? ' Tap a spot to choose who plays there.' : ''}</Muted>
        </Panel>
        <Panel style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Text style={[x.h, { flex: 1, fontSize: 17 }]}>Substitutes</Text>
            {can && <Pressable onPress={() => setSubEdit(true)} hitSlop={8}><Text style={{ color: K.primary, fontFamily: F.sb }}>Edit</Text></Pressable>}
          </View>
          {curSubs.length === 0 && <Muted>{can ? `Tap Edit to pick up to ${MAX_SUBS} reserve players.` : 'No reserves picked.'}</Muted>}
          {curSubs.map((id) => (
            <View key={id} style={x.subRow}>
              <Icon name="user" size={18} color={C.sub} />
              <Text style={{ flex: 1, color: C.text, fontFamily: F.r, fontSize: 15 }} numberOfLines={1}>{byId(id)?.player_name}</Text>
              <Muted>Reserve</Muted>
            </View>
          ))}
        </Panel>
      </ScrollView>
      <View style={x.footer}>
        {can ? <Btn title="Confirm Starting Seven" big onPress={save} /> : <Muted>Only the captain or team manager can change this.</Muted>}
      </View>
      <Sheet visible={slotPick != null} onClose={() => setSlotPick(null)} title={slotPick != null ? SLOTS[slotPick].name : ''}>
        {slotPick != null && cur[slotPick] ? <Btn title="Leave this spot empty" variant="secondary" onPress={() => { const n = [...cur]; n[slotPick] = ''; setSlots(n); setSlotPick(null); }} /> : null}
        {squad.length === 0 && <Muted>Add players to the squad first.</Muted>}
        {squad.map((p) => {
          const id = String(p.player_id), at = cur.indexOf(id);
          return (
            <Pressable key={id} onPress={() => slotPick != null && assign(slotPick, id)} style={({ pressed }) => [x.row, pressed && { opacity: 0.7 }]}>
              <Avatar name={p.player_name} uri={p.profile_image} size={38} />
              <View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{[p.position, p.spot].filter(Boolean).join(' · ') || ' '}</Muted></View>
              {at >= 0 && <Muted>{at === slotPick ? 'Here now' : SLOTS[at].label}</Muted>}
            </Pressable>
          );
        })}
      </Sheet>
      <Sheet visible={subEdit} onClose={() => setSubEdit(false)} title={`Substitutes (${curSubs.length}/${MAX_SUBS})`}>
        <Muted>Reserves who can come on during the match (up to {MAX_SUBS}).</Muted>
        {squad.filter((p) => !cur.includes(String(p.player_id))).map((p) => {
          const id = String(p.player_id), on = curSubs.includes(id);
          return (
            <Pressable key={id} onPress={() => setSubs(on ? curSubs.filter((v) => v !== id) : curSubs.length >= MAX_SUBS ? (Alert.alert('Substitutes', `${MAX_SUBS} maximum.`), curSubs) : [...curSubs, id])} style={x.row}>
              <Avatar name={p.player_name} uri={p.profile_image} size={38} />
              <Text style={[x.name, { flex: 1 }]}>{p.player_name}</Text>
              <View style={[x.box, on && x.boxOn]}>{on && <Icon name="check" size={16} color="#fff" />}</View>
            </Pressable>
          );
        })}
        <Btn title="Done" onPress={() => setSubEdit(false)} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 21 },
  group: { color: C.sub, fontFamily: F.b, fontSize: 13, letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  box: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: K.primary, borderColor: K.primary },
  frame: { backgroundColor: '#FCE5C8', borderRadius: 18, alignItems: 'center' },
  court: { backgroundColor: '#CD6155', borderWidth: 3, borderColor: '#fff', overflow: 'hidden' },
  lobby: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#E6B26F' },
  line: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: '#fff' },
  av: { backgroundColor: K.dark, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avEmpty: { borderWidth: 2, borderColor: '#fff', borderStyle: 'dashed', backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  slotName: { color: '#fff', fontFamily: F.b, fontSize: 14, marginTop: 2 },
  slotLbl: { color: '#fff', fontFamily: F.r, fontSize: 12 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
