import { openInbox, shareJoinLink } from '../../invite';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { getMe, setMe } from '../../storage';
import { byRecent, loadTeamSport, playerTotals, resultText, summarize, teamName } from '../../team/core';
import { squadCap } from '../../tournament';
import { attempt, Btn, C, confirmDelete, DateField, F, Field, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { canRegister, registerOptions } from '../TournamentCard';
import { Icon, ListRow, Panel } from '../cricket/parts';
import { cleanPhone, phoneError, pickPhoto, samePhone } from '../cricket/PlayerForm';
import { Avatar, TeamLogo } from '../cricket/TeamDetails';
import TeamForm, { emptyTeam, newJoinCode, teamError, teamFrom, teamPayload, type TeamDraft } from '../cricket/TeamForm';
import type { Ctx } from './TeamHub';

const list = (v: any) => String(v ?? '').split(',').map((x2) => x2.trim()).filter(Boolean);
const pid = (sport: string, id: any) => `${sport.slice(0, 2).toUpperCase()}-P-${String(Number(id) || id).padStart(5, '0')}`;

// ---------- player form ----------
const KEYS = ['player_name', 'phone_number', 'profile_image', 'dob', 'gender', 'position', 'jersey_number', 'city', 'country', 'height', 'weight', 'foot'] as const;
type Draft = Record<(typeof KEYS)[number], string>;
const emptyP = (): Draft => Object.fromEntries(KEYS.map((k) => [k, ''])) as Draft;
const fromP = (p: any): Draft => { const d = emptyP(); KEYS.forEach((k) => { if (p?.[k] != null) d[k] = String(p[k]); }); return d; };
const recordP = (f: Draft) => ({ ...f, player_name: f.player_name.trim(), phone_number: cleanPhone(f.phone_number), jersey_number: f.jersey_number.replace(/\D/g, ''), role: f.position });
function errP(f: Draft, players: any[], teamId: any, selfId?: any) {
  if (!f.player_name.trim()) return 'Enter the full name.';
  const pe = phoneError(f.phone_number); if (pe) return pe;
  if (teamId != null && players.some((p) => !same(p.player_id, selfId) && same(p.team_id, teamId) && samePhone(p.phone_number, f.phone_number))) return 'Someone in this team already uses this number.';
  if (teamId != null && f.jersey_number && players.some((p) => !same(p.player_id, selfId) && same(p.team_id, teamId) && String(p.jersey_number) === f.jersey_number)) return `Jersey #${f.jersey_number} is already taken in this team.`;
  return '';
}
function PlayerForm({ ctx, value, onChange, playerId }: { ctx: Ctx; value: Draft; onChange: (v: Draft) => void; playerId?: any }) {
  const { R, K } = ctx;
  const set = (p: Partial<Draft>) => onChange({ ...value, ...p } as Draft);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ profile_image: u }); }}><Avatar name={value.player_name || '?'} uri={value.profile_image} size={64} /></Pressable>
        <View><Text style={{ color: C.text, fontFamily: F.b }}>Profile photo</Text><Text style={{ color: K.primary, fontFamily: F.sb, fontSize: 13 }}>Player ID: {playerId != null ? pid(R.id, playerId) : 'generated when saved'}</Text></View>
      </View>
      <Field label="Full name *" value={value.player_name} onChangeText={(v) => set({ player_name: v })} />
      <Field label="Mobile number *" value={value.phone_number} onChangeText={(v) => set({ phone_number: v })} keyboardType="phone-pad" />
      <DateField label="Date of birth" value={value.dob} onChange={(v) => set({ dob: v })} />
      <Select label="Gender" value={value.gender} onChange={(v) => set({ gender: v })} options={['Male', 'Female', 'Other'].map((g) => ({ value: g, label: g }))} />
      <Select label="Position" value={value.position} onChange={(v) => set({ position: v })} options={R.positions.map((p) => ({ value: p, label: p }))} />
      {(R.id === 'football') && <Select label="Preferred foot" value={value.foot} onChange={(v) => set({ foot: v })} options={['Right', 'Left', 'Both'].map((g) => ({ value: g, label: g }))} />}
      {(R.id === 'softball' || R.id === 'handball' || R.id === 'volleyball' || R.id === 'basketball' || R.id === 'hockey') && <Select label={R.id === 'softball' ? 'Bats / throws' : 'Dominant hand'} value={value.foot} onChange={(v) => set({ foot: v })} options={['Right', 'Left', 'Both'].map((g) => ({ value: g, label: g }))} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Jersey number" value={value.jersey_number} onChangeText={(v) => set({ jersey_number: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Height (cm)" value={value.height} onChangeText={(v) => set({ height: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Weight (kg)" value={value.weight} onChangeText={(v) => set({ weight: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.6 }}><Field label="City and state" value={value.city} onChangeText={(v) => set({ city: v })} /></View>
        <View style={{ flex: 1 }}><Field label="Country" value={value.country} onChangeText={(v) => set({ country: v })} placeholder="India" /></View>
      </View>
    </View>
  );
}

// ---------- teams ----------
export function TeamTeams({ ctx, tournamentId, create }: { ctx: Ctx; tournamentId?: any; create?: boolean }) {
  const { R, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<TeamDraft>(emptyTeam());
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState<Record<string, string> | null>(null);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  // join an existing team with its 6-character code: adds me (name + mobile) to its squad
  const openJoin = async () => { const me = await getMe(); setJoin({ code: '', name: me.name, phone: me.phone }); };
  const doJoin = async () => {
    if (!join) return;
    const f0: any = await api.teamByCode(ctx.R.id, join.code ?? '').catch(() => null);
    const team: any = f0 ? { ...(data.teams.find((t) => same(t.team_id, f0.team_id)) ?? {}), ...f0 } : null;
    if (!team) return Alert.alert('Code not found', 'Check the code with the team admin.');
    const pe = phoneError(join.phone ?? '');
    if (pe || !String(join.name ?? '').trim()) return Alert.alert('Your details', pe || 'Enter your name.');
    if (data.players.some((p) => same(p.team_id, team.team_id) && samePhone(p.phone_number, join.phone))) return Alert.alert('Already in the team', `You are already in ${team.team_name}.`);
    const cap = squadCap(data as any, team) || ctx.R.squadMax;
    if (cap && data.players.filter((p) => same(p.team_id, team.team_id)).length >= cap) return Alert.alert('Squad full', `${team.team_name} already has ${cap} players.`);
    if (await attempt(() => api.add(ctx.R.id, 'players', { player_name: join.name.trim(), phone_number: cleanPhone(join.phone), team_id: Number(team.team_id), join_code: join.code, profile_image: '' }))) {
      await setMe(join.name.trim(), cleanPhone(join.phone)); setJoin(null); reload(); go({ name: 'team', teamId: team.team_id });
    }
  };
  const joinSheet = (
    <Sheet visible={!!join} onClose={() => setJoin(null)} title="Join a team">
      {join && (<>
        <Field label="Team code" value={join.code} onChangeText={(v) => setJoin({ ...join, code: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() })} autoCapitalize="characters" placeholder="K7M2QX" />
        <Field label="Your name" value={join.name} onChangeText={(v) => setJoin({ ...join, name: v })} />
        <Field label="Your mobile" value={join.phone} onChangeText={(v) => setJoin({ ...join, phone: v })} keyboardType="phone-pad" />
        <Muted>Ask the team admin for the code (Team → Invite).</Muted>
        <Btn title="Join team" disabled={(join.code ?? '').length < 6} onPress={doJoin} />
      </>)}
    </Sheet>
  );
  if (create) {
    const tour = data.tournaments.find((t) => same(t.tournament_id, tid));
    const isOrg = (t: any) => perms.isOrganiser(t);
    return (
      <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ flex: 1, color: C.text, fontFamily: F.m }}>Already have a team code?</Text>
          <Btn title="Join with code" variant="secondary" onPress={openJoin} />
        </Panel>
        <Panel style={{ gap: 12 }}>
          <SearchSelect label="1. Tournament (optional)" placeholder="Search tournament" value={tid} onChange={(v) => { if (!v || canRegister(data, v, isOrg)) setTid(v); }} options={registerOptions(data, isOrg)} empty="No tournament yet: create one first, or leave this empty for a team without a tournament." />
          <Muted>{tour ? (isOrg(tour) ? 'You organise this tournament: the team is added straight away.' : 'The organiser approves the team.') : "Leave empty for a team that isn't in a tournament yet."}</Muted>
        </Panel>
        <Text style={x.h}>2. Team details</Text>
        <Panel style={{ gap: 12 }}>
          <TeamForm value={draft} onChange={setDraft} />
        </Panel>
        <Btn title={busy ? 'Creating…' : 'Create team'} disabled={busy} onPress={async () => {
          const err = teamError(draft, data.teams); if (err) return Alert.alert('Check the details', err);
          setBusy(true);
          const row = await api.add(R.id, 'teams', { ...teamPayload(draft), tournament_id: tour ? Number(tour.tournament_id) : '', status: tour && !isOrg(tour) ? 'pending' : 'approved', join_code: newJoinCode(), created_at: today() }).catch((e: any) => { Alert.alert('Could not create', e?.message ?? String(e)); return null; });
          setBusy(false);
          if (row?.team_id != null) go({ name: 'team', teamId: row.team_id });
        }} />
      </ScrollView>
      {joinSheet}
      </View>
    );
  }
  const shown = data.teams.filter((t) => (tournamentId == null || same(t.tournament_id, tournamentId)) && matches(q, t.team_name, t.city, t.short_name));
  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search teams" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn title="New team" onPress={() => go({ name: 'teams', create: true, tournamentId })} style={{ flex: 1 }} />
        <Btn title="Join with code" variant="secondary" onPress={openJoin} style={{ flex: 1 }} />
      </View>
      <Panel style={{ paddingVertical: 4 }}>
        {shown.length === 0 && <View style={{ padding: 12 }}><Muted>{q.trim() ? `No team matches “${q.trim()}”.` : 'No teams yet.'}</Muted></View>}
        {shown.map((t, i) => <ListRow key={t.team_id} first={i === 0} icon="mci:shield-outline" title={t.team_name} subtitle={[`${data.players.filter((p) => same(p.team_id, t.team_id)).length} players`, t.city, t.status === 'pending' ? 'awaiting approval' : ''].filter(Boolean).join(' · ')} onPress={() => go({ name: 'team', teamId: t.team_id })} />)}
      </Panel>
    </ScrollView>
    {joinSheet}
    </View>
  );
}

export function TeamPage({ ctx, teamId, onDeleted }: { ctx: Ctx; teamId: any; onDeleted: () => void }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'find' | 'new'>('find');
  const [findQ, setFindQ] = useState('');
  const [pd, setPd] = useState<Draft>(emptyP());
  const [editing, setEditing] = useState<TeamDraft | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.teams.find((y) => same(y.team_id, teamId));
    if (!t) return null;
    const sums = data.matches.map((m) => summarize(R, data, m)).filter((s) => same(s.first.id, teamId) || same(s.second.id, teamId)).sort(byRecent);
    const done = sums.filter((s) => s.status === 'finished' && !s.noResult);
    const won = done.filter((s) => same(s.winnerId, teamId)).length, drawn = done.filter((s) => s.winnerId == null).length;
    let f = 0, a = 0; done.forEach((s) => { const [ff, aa] = R.forAgainst(s, same(s.first.id, teamId) ? 'a' : 'b'); f += ff; a += aa; });
    return { t, sums, played: done.length, won, drawn, lost: done.length - won - drawn, f, a, squad: data.players.filter((p) => same(p.team_id, teamId)), st: playerTotals(R, data, (m) => same(m.team1_id, teamId) || same(m.team2_id, teamId)) };
  }, [data, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const { t, squad, st } = view;
  const canSquad = perms.canManageSquad(t), isMgr = perms.isManager(t);
  const cap = squadCap(data as any, t) || R.squadMax;
  const term = findQ.trim().toLowerCase(), digits = findQ.replace(/\D/g, '');
  const found = term.length < 2 ? [] : data.players.filter((p) => !same(p.team_id, teamId) && (String(p.player_name ?? '').toLowerCase().includes(term) || pid(R.id, p.player_id).toLowerCase().includes(term) || (digits.length >= 4 && String(p.phone_number ?? '').replace(/\D/g, '').includes(digits)))).slice(0, 12);
  const best = R.stats[0];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={[x.hero, { backgroundColor: K.dark }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <TeamLogo team={t} size={60} />
            <View style={{ flex: 1 }}>
              <Text style={x.heroName}>{t.team_name}</Text>
              <Text style={[x.heroMeta, { color: K.darkSub }]}>{[t.city, data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name].filter(Boolean).join(' · ')}</Text>
              {(t.captain_id || t.coach_name) ? <Text style={[x.heroMeta, { color: K.darkSub }]}>{[t.captain_id && `Captain: ${data.players.find((p) => same(p.player_id, t.captain_id))?.player_name ?? '–'}`, t.coach_name && `Coach: ${t.coach_name}`].filter(Boolean).join(' · ')}</Text> : null}
              {t.status === 'pending' && <Text style={{ color: '#FCD34D', fontFamily: F.sb }}>Awaiting tournament approval</Text>}
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[view.played, 'Played'], [view.won, 'Won'], ...(R.draws ? [[view.drawn, 'Drawn']] : []), [view.lost, 'Lost'], [`${view.f}-${view.a}`, R.unit === 'sets' ? 'Sets' : R.unit === 'runs' ? 'Runs' : R.unit === 'points' ? 'Points' : 'Goals']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text><Text style={[x.heroMeta, { color: K.darkSub }]}>{l}</Text></View>
            ))}
          </View>
        </View>
        <Panel style={x.grid}>
          {([['squad', 'users', 'Squad'], ['add', 'user-plus', 'Add Player'], ['matches', 'calendar', 'Matches'], ['invite', 'share-2', 'Invite'], ['edit', 'edit-3', 'Edit Team']] as const).filter(([k]) => isMgr || (canSquad ? k !== 'edit' : k === 'squad' || k === 'matches')).map(([k, icon, l]) => (
            <Pressable key={k} style={x.cellBtn} onPress={() => { if (k === 'squad') go({ name: 'squad', teamId }); else if (k === 'add') setAdding(true); else if (k === 'matches') go({ name: 'matches', teamId }); else if (k === 'invite') Alert.alert('Invite players', 'Share a link: whoever taps it sends you a join request to approve. Or share the team code to let them join straight away.', [{ text: 'Join requests', onPress: openInbox }, { text: 'Share link', onPress: () => shareJoinLink(R.id, 'player', teamId, t.team_name, t.join_code) }, { text: 'Cancel', style: 'cancel' }]); else setEditing(teamFrom(t)); }}>
              <View style={[x.cellIcon, { backgroundColor: K.soft }]}><Icon name={icon} size={22} color={K.primary} /></View><Text style={x.cellText}>{l}</Text>
            </Pressable>
          ))}
        </Panel>
        <Text style={x.h}>Squad ({squad.length}/{cap})</Text>
        {squad.length < R.squadMin && <Text style={{ color: C.danger, fontFamily: F.r }}>A {R.name.toLowerCase()} team needs at least {R.squadMin} players to start a match.</Text>}
        <Panel style={{ paddingVertical: 4 }}>
          {squad.length === 0 && <View style={{ padding: 12 }}><Muted>No players yet.</Muted></View>}
          {[...squad].sort((a2, b2) => (st[String(b2.player_id)]?.[best.key] ?? 0) - (st[String(a2.player_id)]?.[best.key] ?? 0)).map((p, i) => (
            <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Avatar name={p.player_name} uri={p.profile_image} size={40} />
              <View style={{ flex: 1 }}><Text style={x.name}>{p.jersey_number ? `#${p.jersey_number} ` : ''}{p.player_name}{same(p.player_id, t.captain_id) ? ' (C)' : ''}</Text><Muted>{p.position || 'Position not set'} · {st[String(p.player_id)]?.[best.key] ?? 0} {best.label.toLowerCase()}</Muted></View>
            </Pressable>
          ))}
        </Panel>
        <Text style={x.h}>Recent matches</Text>
        <Panel style={{ paddingVertical: 4 }}>
          {view.sums.length === 0 && <View style={{ padding: 12 }}><Muted>No matches yet.</Muted></View>}
          {view.sums.slice(0, 6).map((s, i) => (
            <Pressable key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <View style={{ flex: 1 }}><Text style={x.name}>{s.first.name} {s.status !== 'upcoming' ? `${s.first.score}-${s.second.score}` : 'v'} {s.second.name}</Text><Muted>{resultText(R, data, s)}</Muted></View>
            </Pressable>
          ))}
        </Panel>
      </ScrollView>
      <Sheet visible={adding} onClose={() => setAdding(false)} title={`Add player to ${t.team_name}`}>
        <View style={x.seg}>{([['find', 'Search'], ['new', 'New player']] as const).map(([k, l]) => <Pressable key={k} onPress={() => setMode(k)} style={[x.segBtn, mode === k && { backgroundColor: K.primary }]}><Text style={{ color: mode === k ? '#fff' : C.text, fontFamily: F.sb }}>{l}</Text></Pressable>)}</View>
        {mode === 'find' ? (
          <>
            <SearchBar value={findQ} onChange={setFindQ} placeholder="Name, player ID or mobile" />
            {term.length >= 2 && !found.length && <Muted>No player found. Add them as a new player.</Muted>}
            {found.map((p) => (
              <Pressable key={p.player_id} onPress={() => { if (squad.length >= cap) return Alert.alert('Squad full', `${cap} players maximum.`); Alert.alert('Add to squad', `Add ${p.player_name} to ${t.team_name}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Add', onPress: async () => { if (await attempt(() => api.update(R.id, 'players', Number(p.player_id), { team_id: Number(teamId) }))) { setAdding(false); reload(); } } }]); }} style={x.row}>
                <Avatar name={p.player_name} uri={p.profile_image} size={36} /><View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{pid(R.id, p.player_id)} · {p.team_id ? teamName(data, p.team_id) : 'no team'}</Muted></View><Text style={{ color: K.primary, fontFamily: F.b }}>Add</Text>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <PlayerForm ctx={ctx} value={pd} onChange={setPd} />
            <Btn title="Add player" onPress={async () => {
              const err = errP(pd, data.players, teamId); if (err) return Alert.alert('Check the details', err);
              if (squad.length >= cap) return Alert.alert('Squad full', `${cap} players maximum.`);
              if (await attempt(() => api.add(R.id, 'players', { ...recordP(pd), team_id: Number(teamId) }))) { setPd(emptyP()); setAdding(false); reload(); }
            }} />
          </>
        )}
      </Sheet>
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title="Edit team">
        {editing && <TeamForm value={editing} onChange={setEditing} squad={squad} />}
        <Btn title="Save" onPress={async () => { if (editing && (await attempt(() => api.update(R.id, 'teams', Number(teamId), teamPayload(editing))))) { setEditing(null); reload(); } }} />
        <Btn title="Delete team" variant="danger" onPress={() => confirmDelete(t.team_name, async () => { if (await attempt(() => api.remove(R.id, 'teams', Number(teamId)))) { setEditing(null); onDeleted(); } })} />
      </Sheet>
    </View>
  );
}

/** Squad: position, jersey, captain / vice-captain, coach, default starting line-up, move / remove. */
export function TeamSquad({ ctx, teamId }: { ctx: Ctx; teamId: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [picked, setPicked] = useState<any>(null);
  const [coach, setCoach] = useState<string | null>(null);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const team = data.teams.find((t) => same(t.team_id, teamId));
  if (!team) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>No team.</Muted></Panel></ScrollView>;
  const squad = data.players.filter((p) => same(p.team_id, teamId));
  const can = perms.canManageSquad(team), mgr = perms.isManager(team);
  const lu = list(team.starting_lineup).filter((v) => squad.some((p) => String(p.player_id) === v));
  const upd = async (patch: any) => { if (await attempt(() => api.update(R.id, 'players', Number(picked.player_id), patch))) { setPicked({ ...picked, ...patch }); reload(); } };
  const updTeam = async (patch: any) => { if (await attempt(() => api.update(R.id, 'teams', Number(teamId), patch))) reload(); };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <Text style={x.h}>{team.team_name}</Text>
        <Muted>{squad.length} players · {lu.length}/{R.onField} in the default starting line-up · tap a player to manage{can ? ', tap the circle to add to / remove from the line-up' : ''}</Muted>
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="mci:whistle-outline" size={22} color={K.primary} />
          <Text style={[x.name, { flex: 1 }]}>{team.coach_name ? `Coach: ${team.coach_name}` : 'No coach assigned'}</Text>
          {mgr && <Text onPress={() => setCoach(team.coach_name ?? '')} style={{ color: K.primary, fontFamily: F.sb }}>{team.coach_name ? 'Change' : 'Assign'}</Text>}
        </Panel>
        {R.positions.concat(['']).map((pos) => {
          const items = squad.filter((p) => (p.position || '') === pos);
          if (!items.length) return null;
          return (
            <View key={pos || 'none'} style={{ gap: 6 }}>
              <Text style={x.group}>{pos || 'Position not set'} ({items.length})</Text>
              <Panel style={{ paddingVertical: 4 }}>
                {items.map((p, i) => {
                  const on = lu.includes(String(p.player_id));
                  return (
                    <Pressable key={p.player_id} onPress={() => setPicked(p)} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                      <Avatar name={p.player_name} uri={p.profile_image} size={38} />
                      <View style={{ flex: 1 }}><Text style={x.name}>{p.jersey_number ? `#${p.jersey_number} ` : ''}{p.player_name}{same(p.player_id, team.captain_id) ? ' (C)' : same(p.player_id, team.vice_captain_id) ? ' (VC)' : ''}</Text><Muted>{on ? 'Starting line-up' : 'Substitute'}</Muted></View>
                      {can && <Pressable hitSlop={8} onPress={() => updTeam({ starting_lineup: (on ? lu.filter((v) => v !== String(p.player_id)) : lu.length >= R.onField ? lu : [...lu, String(p.player_id)]).join(',') })} style={[x.box, on && { backgroundColor: K.primary, borderColor: K.primary }]}>{on && <Icon name="check" size={16} color="#fff" />}</Pressable>}
                    </Pressable>
                  );
                })}
              </Panel>
            </View>
          );
        })}
      </ScrollView>
      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked?.player_name ?? ''}>
        {picked && (can ? (
          <>
            <Select label="Position" value={picked.position || ''} onChange={(v) => v && upd({ position: v, role: v })} options={R.positions.map((p) => ({ value: p, label: p }))} />
            <Field label="Jersey number" value={String(picked.jersey_number ?? '')} onChangeText={(v) => setPicked({ ...picked, jersey_number: v.replace(/\D/g, '').slice(0, 3) })} onEndEditing={() => upd({ jersey_number: picked.jersey_number })} keyboardType="number-pad" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Make captain" variant="secondary" disabled={same(picked.player_id, team.captain_id)} onPress={() => updTeam({ captain_id: Number(picked.player_id) })} style={{ flex: 1 }} />
              <Btn title="Make vice-captain" variant="secondary" disabled={same(picked.player_id, team.vice_captain_id)} onPress={() => updTeam({ vice_captain_id: Number(picked.player_id) })} style={{ flex: 1 }} />
            </View>
            <Btn title="View profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />
            {mgr && <Pressable onPress={() => confirmDelete(picked.player_name, async () => { if (await attempt(() => api.update(R.id, 'players', Number(picked.player_id), { team_id: '' }))) { setPicked(null); reload(); } })} style={{ alignItems: 'center', padding: 8 }}><Text style={{ color: C.danger, fontFamily: F.sb }}>Remove from team</Text></Pressable>}
          </>
        ) : <Btn title="View profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />)}
      </Sheet>
      <Sheet visible={coach != null} onClose={() => setCoach(null)} title="Team coach">
        <Field label="Coach name" value={coach ?? ''} onChangeText={setCoach} />
        <Btn title="Save" onPress={async () => { await updTeam({ coach_name: (coach ?? '').trim() }); setCoach(null); }} />
      </Sheet>
    </View>
  );
}

// ---------- players ----------
export function TeamPlayers({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  const { R, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(!!create);
  const [tid, setTid] = useState('');
  const [pd, setPd] = useState<Draft>(emptyP());
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const shown = data.players.filter((p) => matches(q, p.player_name, pid(R.id, p.player_id), p.phone_number, teamName(data, p.team_id))).sort((a2, b2) => String(a2.player_name).localeCompare(String(b2.player_name)));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <SearchBar value={q} onChange={setQ} placeholder="Name, player ID, mobile or team" />
        <Btn title="Add player" onPress={() => setAdding(true)} />
        <Panel style={{ paddingVertical: 4 }}>
          {shown.length === 0 && <View style={{ padding: 12 }}><Muted>{q.trim() ? `No player matches “${q.trim()}”.` : 'No players yet.'}</Muted></View>}
          {shown.map((p, i) => (
            <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Avatar name={p.player_name} uri={p.profile_image} size={40} /><View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{[pid(R.id, p.player_id), p.position, teamName(data, p.team_id)].filter(Boolean).join(' · ')}</Muted></View>
            </Pressable>
          ))}
        </Panel>
      </ScrollView>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add player">
        <SearchSelect label="1. Team *" placeholder="Search team" value={tid} onChange={setTid} options={data.teams.map((t) => ({ value: String(t.team_id), label: t.team_name, sub: [data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name, `${data.players.filter((p) => same(p.team_id, t.team_id)).length} players`].filter(Boolean).join(' · ') }))} empty="No team yet: create a team first (New team)." />
        {!tid && data.teams.length > 0 && <Muted>Pick the player's team, then fill in the details.</Muted>}
        {tid ? <><Text style={x.h}>2. Player details</Text><PlayerForm ctx={ctx} value={pd} onChange={setPd} /></> : null}
        <Btn title="Save player" disabled={!tid} onPress={async () => {
          if (!tid) return Alert.alert('Team', 'Pick the team first.');
          const err = errP(pd, data.players, tid); if (err) return Alert.alert('Check the details', err);
          if (await attempt(() => api.add(R.id, 'players', { ...recordP(pd), team_id: Number(tid) }))) { setPd(emptyP()); setAdding(false); reload(); }
        }} />
      </Sheet>
    </View>
  );
}

export function TeamPlayer({ ctx, playerId }: { ctx: Ctx; playerId: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const p = data.players.find((y) => same(y.player_id, playerId));
    if (!p) return null;
    const st = playerTotals(R, data)[String(playerId)];
    const hist = data.matches.map((m) => summarize(R, data, m)).filter((s) => s.status !== 'upcoming' && (s.state.stats[String(playerId)] || [s.match.team1_lineup, s.match.team2_lineup].some((v) => list(v).includes(String(playerId))) || same(s.first.id, p.team_id) || same(s.second.id, p.team_id))).sort(byRecent);
    return { p, st, hist };
  }, [data, playerId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This player no longer exists.</Muted></Panel></ScrollView>;
  const { p, st, hist } = view;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={[x.hero, { backgroundColor: K.dark }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ borderWidth: 3, borderColor: '#fff', borderRadius: 44 }}><Avatar name={p.player_name} uri={p.profile_image} size={76} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={x.heroName}>{p.jersey_number ? `#${p.jersey_number} ` : ''}{p.player_name}</Text>
              <Text style={[x.heroMeta, { color: K.darkSub }]}>{[p.position, p.city].filter(Boolean).join(' · ') || `${R.name} player`}</Text>
              <Text style={{ color: '#fff', fontFamily: F.sb, fontSize: 13 }}>Player ID: {pid(R.id, p.player_id)}</Text>
              <Text style={[x.heroMeta, { color: K.darkSub }]} onPress={() => p.team_id && go({ name: 'team', teamId: p.team_id })}>{teamName(data, p.team_id)} ›</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[st?.matches ?? 0, 'Matches'], ...R.stats.slice(0, 2).map((c) => [st?.[c.key] ?? 0, c.label])].map(([v, l]) => <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text><Text style={[x.heroMeta, { color: K.darkSub }]}>{l}</Text></View>)}
          </View>
        </View>
        {(perms.canEditPlayer(p) || !p.created_by) && <Btn title="Edit" variant="secondary" onPress={() => setEdit(fromP(p))} />}
        <Panel style={{ gap: 12 }}>
          <Text style={x.h}>Career statistics</Text>
          <View style={x.statGrid}>
            {R.stats.map((c) => <View key={c.key} style={x.stat}><Text maxFontSizeMultiplier={TIGHT} style={[x.statNum, { color: K.primary }]}>{st?.[c.key] ?? 0}</Text><Text style={x.statLbl} numberOfLines={1}>{c.label}</Text></View>)}
            {R.id === 'basketball' && st?.matches ? <View style={x.stat}><Text style={[x.statNum, { color: K.primary }]}>{((st.pts ?? 0) / st.matches).toFixed(1)}</Text><Text style={x.statLbl}>Points / game</Text></View> : null}
            {R.id === 'softball' && st?.ab ? <View style={x.stat}><Text style={[x.statNum, { color: K.primary }]}>{((st.h ?? 0) / st.ab).toFixed(3).replace(/^0/, '')}</Text><Text style={x.statLbl}>Batting average</Text></View> : null}
          </View>
        </Panel>
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>Matches</Text>
          {hist.length === 0 && <Muted>No matches yet.</Muted>}
          {hist.slice(0, 15).map((s) => {
            const mine = s.state.stats[String(playerId)] ?? {};
            return (
              <Pressable key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line }}>
                <Text style={x.name}>{s.first.name} {s.state.detail} {s.second.name}</Text>
                <Muted>{[s.match.match_date, ...R.stats.filter((c) => mine[c.key]).map((c) => `${mine[c.key]} ${c.label.toLowerCase()}`)].filter(Boolean).join(' · ')}</Muted>
              </Pressable>
            );
          })}
        </Panel>
        <Panel style={{ gap: 6 }}>
          <Text style={x.h}>Player details</Text>
          {[['Player ID', pid(R.id, p.player_id)], ['Date of birth', p.dob], ['Gender', p.gender], ['Position', p.position], [R.id === 'football' ? 'Preferred foot' : 'Dominant hand', p.foot], ['Jersey', p.jersey_number ? `#${p.jersey_number}` : ''], ['Height', p.height ? `${p.height} cm` : ''], ['Weight', p.weight ? `${p.weight} kg` : ''], ['City', p.city], ['Country', p.country]].filter(([, v]) => v).map(([l, v]) => (
            <View key={l} style={{ flexDirection: 'row' }}><Text style={{ width: 130, color: C.sub }}>{l}</Text><Text style={{ color: C.text, fontFamily: F.m, flex: 1 }}>{v}</Text></View>
          ))}
        </Panel>
      </ScrollView>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Edit player">
        {edit && <PlayerForm ctx={ctx} value={edit} onChange={setEdit} playerId={p.player_id} />}
        <Btn title="Save" onPress={async () => { if (!edit) return; const err = errP(edit, data.players, p.team_id, p.player_id); if (err) return Alert.alert('Check the details', err); if (await attempt(() => api.update(R.id, 'players', Number(p.player_id), recordP(edit)))) { setEdit(null); reload(); } }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 18, marginTop: 4 },
  group: { color: C.sub, fontFamily: F.b, fontSize: 13, letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 4 },
  hero: { borderRadius: 18, padding: 18, gap: 14 },
  heroName: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  heroMeta: { fontFamily: F.r, fontSize: 13 },
  heroNum: { color: '#fff', fontFamily: F.xb, fontSize: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8 },
  cellBtn: { width: '33.33%', alignItems: 'center', gap: 6, paddingVertical: 10 },
  cellIcon: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cellText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  seg: { flexDirection: 'row', backgroundColor: C.raised, borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  stat: { width: '33.33%', gap: 2 },
  statNum: { fontFamily: F.m, fontSize: 22 },
  statLbl: { color: C.sub, fontFamily: F.r, fontSize: 12 },
});
