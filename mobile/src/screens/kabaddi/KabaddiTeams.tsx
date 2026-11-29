import { shareJoinLink } from '../../invite';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { kCategoryIssues, kid, kResultText, playerStats, totalPts } from '../../kabaddi';
import { allSummaries, byRecentK, loadKabaddi } from '../../kabaddiData';
import { addToIdList, getIdList, getMe, setMe } from '../../storage';
import { squadCap } from '../../tournament';
import { attempt, Btn, C, confirmDelete, F, Field, Muted, SearchBar, SearchSelect, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { canRegister, registerOptions } from '../TournamentCard';
import { ListRow, Panel, teamColor } from '../cricket/parts';
import { cleanPhone, phoneError, samePhone } from '../cricket/PlayerForm';
import { Avatar, TeamLogo } from '../cricket/TeamDetails';
import TeamForm, { emptyTeam, newJoinCode, teamError, teamFrom, teamPayload, type TeamDraft } from '../cricket/TeamForm';
import type { KRoute } from './KabaddiHub';
import { kTeamAnalytics } from '../../kabaddiAnalytics';
import { Icon } from '../cricket/parts';
import KabaddiPlayerForm, { emptyKPlayer, kPlayerError, kPlayerRecord, type KPlayerDraft } from './KabaddiPlayerForm';
import { RED as K } from '../../ui';

const MINE = 'kabaddi.myTeams';

/** Teams: search, create (optionally registering for a tournament), join with a code, my teams, all teams. */
export function KabaddiTeams({ tournamentId, create, go }: { tournamentId?: any; create?: boolean; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [mine, setMine] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<TeamDraft>(emptyTeam());
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [join, setJoin] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { getIdList(MINE).then(setMine); }, []);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  const isOrg = (t: any) => perms.isOrganiser(t);
  const submit = async () => {
    const err = teamError(draft, data.teams);
    if (err) return Alert.alert('Check the details', err);
    setSaving(true);
    try {
      const row = await api.add('kabaddi', 'teams', { ...teamPayload(draft), join_code: newJoinCode(), created_at: today(), tournament_id: tid ? Number(tid) : '', status: tid ? (isOrg(data.tournaments.find((t) => same(t.tournament_id, tid))) ? 'approved' : 'pending') : '' });
      if (row?.team_id != null) { setMine(await addToIdList(MINE, row.team_id)); go({ name: 'team', teamId: row.team_id }); }
    } catch (e: any) { Alert.alert('Could not create team', e?.message ?? String(e)); } finally { setSaving(false); }
  };
  const doJoin = async () => {
    if (!join) return;
    const f0: any = await api.teamByCode('kabaddi', join.code ?? '').catch(() => null);
    const team: any = f0 ? { ...(data.teams.find((t) => same(t.team_id, f0.team_id)) ?? {}), ...f0 } : null;
    if (!team) return Alert.alert('Code not found');
    const pe = phoneError(join.phone ?? '');
    if (pe || !String(join.name ?? '').trim()) return Alert.alert('Your details', pe || 'Enter your name.');
    if (data.players.some((p) => same(p.team_id, team.team_id) && samePhone(p.phone_number, join.phone))) return Alert.alert('Already in the team');
    const cap = squadCap(data as any, team);
    if (cap && data.players.filter((p) => same(p.team_id, team.team_id)).length >= cap) return Alert.alert('Squad full');
    if (await attempt(() => api.add('kabaddi', 'players', { player_name: join.name.trim(), phone_number: cleanPhone(join.phone), team_id: Number(team.team_id), join_code: join.code }))) {
      await setMe(join.name, cleanPhone(join.phone)); setJoin(null); go({ name: 'team', teamId: team.team_id });
    }
  };

  const openJoin = async () => { const me = await getMe(); setJoin({ code: '', name: me.name, phone: me.phone }); };
  const joinSheet = (
    <Sheet visible={!!join} onClose={() => setJoin(null)} title="Join a team">
      {join && (
        <>
          <Field label="Team code" value={join.code} onChangeText={(v) => setJoin({ ...join, code: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() })} autoCapitalize="characters" placeholder="K7M2QX" />
          <Field label="Your name" value={join.name} onChangeText={(v) => setJoin({ ...join, name: v })} />
          <Field label="Your mobile" value={join.phone} onChangeText={(v) => setJoin({ ...join, phone: v })} keyboardType="phone-pad" />
          <Muted>Ask the team admin for the code (Team → Invite players).</Muted>
          <Btn title="Join team" disabled={(join.code ?? '').length < 6} onPress={doJoin} />
        </>
      )}
    </Sheet>
  );

  if (create) {
    return (
      <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ flex: 1, color: C.text, fontFamily: F.m }}>Already have a team code?</Text>
          <Btn title="Join with code" variant="secondary" onPress={openJoin} />
        </Panel>
        <Panel style={{ gap: 8 }}>
          <SearchSelect label="1. Tournament (optional)" placeholder="Search tournament" value={tid} onChange={(v) => { if (!v || canRegister(data, v, isOrg)) setTid(v); }} options={registerOptions(data, isOrg)} empty="No tournament yet: create one first, or leave this empty for a team without a tournament." />
          {tid ? <Muted>{isOrg(data.tournaments.find((t) => same(t.tournament_id, tid))) ? 'You organise this tournament: the team is added straight away.' : 'The organiser approves the registration.'}</Muted> : <Muted>Leave empty for a team that isn't in a tournament yet.</Muted>}
        </Panel>
        <Text style={x.h}>2. Team details</Text>
        <Panel><TeamForm value={draft} onChange={setDraft} /></Panel>
        <Btn title={saving ? 'Creating…' : 'Create team'} disabled={saving || !draft.team_name.trim()} onPress={submit} />
      </ScrollView>
      {joinSheet}
      </View>
    );
  }
  const visible = data.teams.filter((t) => (tournamentId == null || same(t.tournament_id, tournamentId)) && (t.visibility !== 'private' || mine.includes(String(t.team_id))) && String(t.team_name).toLowerCase().includes(q.trim().toLowerCase()));
  const my = visible.filter((t) => mine.includes(String(t.team_id))).slice(0, 3);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <SearchBar value={q} onChange={setQ} placeholder="Search teams" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn title="Create team" onPress={() => go({ name: 'teams', tournamentId, create: true })} style={{ flex: 1 }} />
          <Btn title="Join with code" variant="secondary" onPress={openJoin} style={{ flex: 1 }} />
        </View>
        {!q && my.length > 0 && <Text style={x.h}>My created teams</Text>}
        {!q && my.map((t) => <ListRow key={`m${t.team_id}`} icon="mci:shield-outline" color={teamColor(t.team_id)} title={t.team_name} subtitle={`${data.players.filter((p) => same(p.team_id, t.team_id)).length} players`} onPress={() => go({ name: 'team', teamId: t.team_id })} first />)}
        <Text style={x.h}>All teams ({visible.length})</Text>
        <Panel style={{ paddingVertical: 4 }}>
          {visible.length === 0 && <View style={{ padding: 12 }}><Muted>No teams.</Muted></View>}
          {visible.map((t, i) => <ListRow key={t.team_id} first={i === 0} icon="mci:shield-outline" color={teamColor(t.team_id)} title={t.team_name} subtitle={[data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name, t.status === 'pending' ? 'awaiting approval' : ''].filter(Boolean).join(' · ') || 'No tournament'} onPress={() => go({ name: 'team', teamId: t.team_id })} />)}
        </Panel>
      </ScrollView>
      {joinSheet}
    </View>
  );
}

/** One team: squad (add / captain), record, top players, matches, invite and edit. */
export function KabaddiTeam({ teamId, go, onDeleted }: { teamId: any; go: (r: KRoute) => void; onDeleted: () => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [adding, setAdding] = useState(false);
  const [addMode, setAddMode] = useState<'find' | 'new' | 'invite'>('find');
  const [findQ, setFindQ] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [pd, setPd] = useState<KPlayerDraft>(emptyKPlayer());
  const [editing, setEditing] = useState<TeamDraft | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.teams.find((y) => same(y.team_id, teamId));
    if (!t) return null;
    const sums = allSummaries(data).filter((s) => same(s.first.id, teamId) || same(s.second.id, teamId)).sort(byRecentK);
    const done = sums.filter((s) => s.status === 'finished');
    const won = done.filter((s) => same(s.winnerId, teamId)).length, tied = done.filter((s) => s.winnerId == null && !s.noResult).length;
    const scored = done.reduce((a, s) => a + (same(s.first.id, teamId) ? s.first.score : s.second.score), 0);
    const squad = data.players.filter((p) => same(p.team_id, teamId));
    const st = playerStats(data);
    return { an: kTeamAnalytics(data, teamId), tours: [...new Set(sums.map((s) => s.match.tournament_id).concat([t.tournament_id]).filter((v) => v != null && v !== ''))].map((id) => data.tournaments.find((y) => same(y.tournament_id, id))).filter(Boolean) as any[], t, sums, played: done.length, won, tied, lost: done.length - won - tied - done.filter((s) => s.noResult).length, avg: done.length ? Math.round(scored / done.length) : null, squad, st };
  }, [data, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const { t, squad, st } = view;
  const canSquad = perms.canManageSquad(t), isMgr = perms.isManager(t);
  const cap = squadCap(data as any, t);
  const pts = (id: any) => (st[String(id)] ? totalPts(st[String(id)]) : 0);
  const addPlayer = async () => {
    const err = kPlayerError(pd, data.players, undefined, teamId);
    if (err) return Alert.alert('Check the details', err);
    if (cap && squad.length >= cap) return Alert.alert('Squad full', `${cap} players maximum.`);
    if (await attempt(() => api.add('kabaddi', 'players', { ...kPlayerRecord(pd), team_id: Number(teamId) }))) { setPd(emptyKPlayer()); setAdding(false); reload(); }
  };
  const term = findQ.trim().toLowerCase(), digits = findQ.replace(/\D/g, '');
  const found = term.length < 2 ? [] : data.players.filter((p) => !same(p.team_id, teamId) && (
    String(p.player_name ?? '').toLowerCase().includes(term) || kid(p.player_id).toLowerCase().includes(term) || (digits.length >= 4 && String(p.phone_number ?? '').replace(/\D/g, '').includes(digits)))).slice(0, 12);
  const bring = (p: any) => {
    if (cap && squad.length >= cap) return Alert.alert('Squad full', `${cap} players maximum.`);
    const from = p.team_id != null && p.team_id !== '' ? data.teams.find((y) => same(y.team_id, p.team_id))?.team_name : '';
    Alert.alert('Add to squad', `Add ${p.player_name}${from ? ` (now in ${from})` : ''} to ${t.team_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add', onPress: async () => { if (await attempt(() => api.update('kabaddi', 'players', Number(p.player_id), { team_id: Number(teamId) }))) { setFindQ(''); setAdding(false); reload(); } } },
    ]);
  };
  const smsInvite = async () => {
    const pe = phoneError(invPhone);
    if (pe) return Alert.alert('Mobile', pe);
    let code = t.join_code;
    if (!code) { code = newJoinCode(); await attempt(() => api.update('kabaddi', 'teams', Number(teamId), { join_code: code })); reload(); }
    const msg = `You're invited to join ${t.team_name} (kabaddi) on SportsHub. Open Kabaddi → Teams → Join with code → ${code}`;
    Linking.openURL(`sms:${cleanPhone(invPhone)}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(msg)}`).catch(() => Share.share({ message: msg }));
    setInvPhone('');
  };
  const invite = async () => {
    let code = t.join_code;
    if (!code) { code = newJoinCode(); await attempt(() => api.update('kabaddi', 'teams', Number(teamId), { join_code: code })); reload(); }
    shareJoinLink('kabaddi', 'player', teamId, t.team_name, code);
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <TeamLogo team={t} size={64} />
            <View style={{ flex: 1 }}>
              <Text style={x.heroName}>{t.team_name}{t.short_name ? `  ${t.short_name}` : ''}</Text>
              <Text style={x.heroMeta}>{[t.city, t.state].filter(Boolean).join(', ') || data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name || ''}</Text>
              {(t.captain_id || t.coach_name) ? <Text style={x.heroMeta} numberOfLines={1}>{[t.captain_id && `Captain: ${data.players.find((y) => same(y.player_id, t.captain_id))?.player_name ?? '–'}`, t.coach_name && `Coach: ${t.coach_name}`].filter(Boolean).join(' · ')}</Text> : null}
              {t.status === 'pending' && <Text style={{ color: '#FCD34D', fontFamily: F.sb }}>Awaiting tournament approval</Text>}
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[view.played, 'Played'], [view.won, 'Won'], [view.lost, 'Lost'], [view.avg ?? '–', 'Avg score']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text><Text style={x.heroMeta}>{l}</Text></View>
            ))}
          </View>
        </View>
        <Text style={x.h}>{canSquad ? 'Manage team' : 'Team'}</Text>
        <Panel style={x.grid}>
          {([['squad', 'users', 'Squad'], ['add', 'user-plus', 'Add Player'], ['seven', 'check-square', 'Starting 7'], ['matches', 'calendar', 'Matches'], ['invite', 'share-2', 'Invite'], ['edit', 'edit-3', 'Edit Team']] as const)
            .filter(([k]) => isMgr || (canSquad ? k !== 'edit' : k === 'squad' || k === 'matches'))
            .map(([k, icon, label]) => (
              <Pressable key={k} style={x.cellBtn} onPress={() => {
                if (k === 'squad') go({ name: 'squad', teamId }); else if (k === 'add') setAdding(true); else if (k === 'seven') go({ name: 'seven', teamId });
                else if (k === 'matches') go({ name: 'matches', teamId }); else if (k === 'invite') invite(); else setEditing(teamFrom(t));
              }}>
                <View style={x.cellIcon}><Icon name={icon} size={22} color={K.primary} /></View>
                <Text style={x.cellText} numberOfLines={1}>{label}</Text>
              </Pressable>
            ))}
        </Panel>
        <Text style={x.h}>Squad ({squad.length}{cap ? `/${cap}` : ''})</Text>
        <Panel style={{ paddingVertical: 4 }}>
          {squad.length === 0 && <View style={{ padding: 12 }}><Muted>No players yet.</Muted></View>}
          {[...squad].sort((a, b) => pts(b.player_id) - pts(a.player_id)).map((p, i) => {
            const s = st[String(p.player_id)];
            return (
              <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.prow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Avatar name={p.player_name} uri={p.profile_image} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={x.name}>{p.player_name}{same(p.player_id, t.captain_id) ? ' (C)' : ''}</Text>
                  <Muted>{[p.position, p.spot].filter(Boolean).join(' · ') || 'Position not set'}{s ? ` · ${s.raidPts} raid · ${s.tacklePts} tackle` : ''}</Muted>
                </View>
                {canSquad && !same(p.player_id, t.captain_id) && <Pressable onPress={() => attempt(() => api.update('kabaddi', 'teams', Number(teamId), { captain_id: Number(p.player_id) })).then(reload)} hitSlop={6}><Text style={{ color: K.primary, fontFamily: F.b, fontSize: 12 }}>Make captain</Text></Pressable>}
              </Pressable>
            );
          })}
        </Panel>
        {(() => {
          const tr = data.tournaments.find((y) => same(y.tournament_id, t.tournament_id));
          if (!tr || !(tr.age_category === 'Junior' || tr.age_category === 'Sub-junior' || tr.weight_category || tr.gender_category === 'Men' || tr.gender_category === 'Women')) return null;
          const is = kCategoryIssues(tr, squad);
          return (
            <Panel style={{ gap: 4 }}>
              <Text style={x.h}>Eligibility · {tr.tournament_name}</Text>
              <Muted>{[tr.gender_category, tr.age_category, tr.weight_category].filter(Boolean).join(' · ')}</Muted>
              {is.length === 0 && <Text style={{ color: C.success, fontFamily: F.sb }}>✓ Every player meets the category rules</Text>}
              {is.map((i, k) => <Text key={k} style={{ color: i.hard ? C.danger : C.warn, fontFamily: F.r }}>{i.hard ? '⚠' : '•'} {i.player.player_name}: {i.issue}</Text>)}
            </Panel>
          );
        })()}
        <Text style={x.h}>Team statistics</Text>
        <Panel style={{ gap: 10 }}>
          <View style={x.stats}>
            {[[view.an.raidSuccess, 'Raid success'], [view.an.tackleSuccess, 'Tackle success'], [view.an.avgRaid, 'Raid pts / match'], [view.an.avgTackle, 'Tackle pts / match'],
              [`${view.an.allOutFor}/${view.an.allOutAgainst}`, 'All outs for/against'], [view.an.superTackles, 'Super tackles'], [view.an.doOrDie, 'Do-or-die won'], [view.an.emptyRate, 'Empty raids']].map(([v, l]) => (
              <View key={String(l)} style={x.stat}><Text maxFontSizeMultiplier={TIGHT} style={x.statNum}>{v}</Text><Text style={x.statLbl} numberOfLines={1}>{l}</Text></View>
            ))}
          </View>
          <Muted>SportsHub average: raid success {view.an.league.raidSuccess}, tackle success {view.an.league.tackleSuccess}. Points by half: 1st {view.an.firstHalf} · 2nd {view.an.secondHalf}.</Muted>
        </Panel>
        <Text style={x.h}>Strengths & weaknesses</Text>
        <Panel style={{ gap: 6 }}>
          {view.an.matches < 2 && <Muted>Needs at least 2 matches to compare with other teams.</Muted>}
          {view.an.matches >= 2 && !view.an.strengths.length && !view.an.weaknesses.length && <Muted>Close to the average in every area.</Muted>}
          {view.an.strengths.map((s2) => <Text key={s2} style={{ color: C.success, fontFamily: F.r }}>▲ {s2}</Text>)}
          {view.an.weaknesses.map((s2) => <Text key={s2} style={{ color: C.danger, fontFamily: F.r }}>▼ {s2}</Text>)}
        </Panel>
        <Btn title="Team report (PDF)" variant="secondary" onPress={() => go({ name: 'reports', kind: 'team', id: teamId })} />
        {view.tours.length > 0 && (
          <>
            <Text style={x.h}>Tournaments</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {view.tours.map((tr: any, i: number) => <ListRow key={tr.tournament_id} first={i === 0} icon="mci:trophy-outline" title={tr.tournament_name} subtitle={tr.location} onPress={() => go({ name: 'tournament', tournamentId: tr.tournament_id })} />)}
            </Panel>
          </>
        )}
        <Text style={x.h}>Recent matches</Text>
        <Panel style={{ paddingVertical: 4 }}>
          {view.sums.slice(0, 5).map((s, i) => (
            <Pressable key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={[x.prow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <View style={{ flex: 1 }}>
                <Text style={x.name}>{s.first.name} {s.first.score} – {s.second.score} {s.second.name}</Text>
                <Muted>{kResultText(data, s)}</Muted>
              </View>
            </Pressable>
          ))}
          {!view.sums.length && <View style={{ padding: 12 }}><Muted>No matches yet.</Muted></View>}
        </Panel>
      </ScrollView>
      <Sheet visible={adding} onClose={() => setAdding(false)} title={`Add player to ${t.team_name}`}>
        <View style={x.seg}>
          {([['find', 'Search'], ['new', 'New player'], ['invite', 'Invite']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setAddMode(k)} style={[x.segBtn, addMode === k && { backgroundColor: K.primary }]}><Text style={{ color: addMode === k ? '#fff' : C.text, fontFamily: F.sb }}>{l}</Text></Pressable>
          ))}
        </View>
        {addMode === 'find' && (
          <>
            <SearchBar value={findQ} onChange={setFindQ} placeholder="Name, player ID (KB-P-…) or mobile" />
            {term.length >= 2 && !found.length && <Muted>No player found. Add them as a new player or send an invite.</Muted>}
            {found.map((p) => (
              <Pressable key={p.player_id} onPress={() => bring(p)} style={({ pressed }) => [x.prow, pressed && { opacity: 0.7 }]}>
                <Avatar name={p.player_name} uri={p.profile_image} size={38} />
                <View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{kid(p.player_id)}{p.team_id ? ` · ${data.teams.find((y) => same(y.team_id, p.team_id))?.team_name ?? ''}` : ' · no team'}</Muted></View>
                <Text style={{ color: K.primary, fontFamily: F.b }}>Add</Text>
              </Pressable>
            ))}
          </>
        )}
        {addMode === 'new' && (
          <>
            <KabaddiPlayerForm value={pd} onChange={setPd} players={data.players} />
            <Btn title="Add player" onPress={addPlayer} />
          </>
        )}
        {addMode === 'invite' && (
          <>
            <Muted>Send a text with the team's join code. They sign up and join the squad themselves.</Muted>
            <Field label="Mobile number" value={invPhone} onChangeText={setInvPhone} keyboardType="phone-pad" />
            <Btn title="Send invite" onPress={smsInvite} />
          </>
        )}
      </Sheet>
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title="Edit team">
        {editing && <TeamForm value={editing} onChange={setEditing} squad={squad} />}
        <Btn title="Save" onPress={async () => { if (editing && (await attempt(() => api.update('kabaddi', 'teams', Number(teamId), teamPayload(editing))))) { setEditing(null); reload(); } }} />
        <Btn title="Delete team" variant="danger" onPress={() => confirmDelete(t.team_name, async () => { if (await attempt(() => api.remove('kabaddi', 'teams', Number(teamId)))) { setEditing(null); onDeleted(); } })} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 18, marginTop: 4 },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 14 },
  heroName: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  heroMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  heroNum: { color: K.hi, fontFamily: F.xb, fontSize: 24 },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8 },
  seg: { flexDirection: 'row', backgroundColor: C.raised, borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  cellBtn: { width: '33.33%', alignItems: 'center', gap: 6, paddingVertical: 10 },
  cellIcon: { width: 52, height: 52, borderRadius: 14, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  cellText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  stat: { width: '25%', alignItems: 'center', gap: 2 },
  statNum: { color: K.primary, fontFamily: F.xb, fontSize: 17 },
  statLbl: { color: C.sub, fontFamily: F.m, fontSize: 10 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
});
