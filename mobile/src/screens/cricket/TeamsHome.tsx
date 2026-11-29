import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, same, today } from '../../api';
import { byRecent, summarize, teamCode, teamRecord } from '../../cricketData';
import { addToIdList, getIdList, getMe, setMe } from '../../storage';
import { registrationState, squadCap } from '../../tournament';
import { attempt, Btn, C, confirmDelete, F, Field, Muted, SearchSelect, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { longDate, tournamentOption } from '../TournamentCard';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Icon, ListRow, Panel, teamColor } from './parts';
import { cleanPhone, phoneError, samePhone } from './PlayerForm';
import { TeamLogo } from './TeamDetails';
import TeamForm, { emptyTeam, newJoinCode, teamError, teamPayload, type TeamDraft } from './TeamForm';

const MY_TEAMS = 'cricket.myTeams'; // team ids created on this phone (no accounts → "mine" = made here)

/** Teams dashboard: search, create, join with a code, my latest three teams, teams I've joined, all teams. */
export default function TeamsHome({ go, tournamentId }: { go: (r: Route) => void; tournamentId?: any }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [mine, setMine] = useState<string[]>([]);
  const [me, setMeState] = useState({ name: '', phone: '' });
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<TeamDraft>(emptyTeam());
  const [tid, setTid] = useState('');
  const [joining, setJoining] = useState(false);
  const [join, setJoin] = useState({ code: '', name: '', phone: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getIdList(MY_TEAMS).then(setMine);
    getMe().then(setMeState);
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.matches.map((m) => summarize(data, m)).sort(byRecent);
    // Joined = teams with a player who has my mobile number (Profile → My details).
    const joinedIds = new Set(me.phone ? data.players.filter((p) => samePhone(p.phone_number, me.phone)).map((p) => String(p.team_id)) : []);
    const visible = (t: any) => t.visibility !== 'private' || mine.includes(String(t.team_id)) || joinedIds.has(String(t.team_id));
    const inScope = data.teams.filter((t) => (tournamentId == null || same(t.tournament_id, tournamentId)) && visible(t));
    const newest = [...inScope].sort((a, b) => Number(b.team_id) - Number(a.team_id));
    const myOnes = newest.filter((t) => mine.includes(String(t.team_id)));
    const joined = newest.filter((t) => joinedIds.has(String(t.team_id)) && !mine.includes(String(t.team_id)));
    const term = q.trim().toLowerCase();
    const found = term
      ? newest.filter((t) => [t.team_name, t.short_name, t.city, teamCode(t.team_id)].some((v) => String(v ?? '').toLowerCase().includes(term)) || String(t.team_id) === term)
      : newest;
    // Tournaments still taking registrations.
    const open = data.tournaments.filter((t) => registrationState(data, t).open);
    return { all, myOnes, joined, recent: myOnes.slice(0, 3), found, open };
  }, [data, mine, me.phone, q, tournamentId]);

  const openCreate = () => {
    setDraft(emptyTeam());
    const pre = view?.open.find((t) => same(t.tournament_id, tournamentId));
    setTid(pre ? String(pre.tournament_id) : '');
    setCreating(true);
  };

  const create = async () => {
    if (!data) return;
    const err = teamError(draft, data.teams);
    if (err) return Alert.alert('Check the details', err);
    setSaving(true);
    try {
      // Joining a tournament = a registration the organiser approves on the tournament's Teams tab.
      const t = await api.add('cricket', 'teams', {
        ...teamPayload(draft), join_code: newJoinCode(), created_at: today(),
        tournament_id: tid ? Number(tid) : '', status: tid ? 'pending' : '',
      });
      if (t?.team_id != null) {
        setMine(await addToIdList(MY_TEAMS, t.team_id));
        setCreating(false);
        if (tid) Alert.alert('Registration sent', 'The organiser approves teams on the tournament\'s Teams tab.');
        go({ name: 'team', teamId: t.team_id });
      }
    } catch (e: any) {
      Alert.alert('Could not create team', e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  /** Join a team with its code: adds me (name + mobile) to the squad. */
  const doJoin = async () => {
    if (!data) return;
    const f0: any = await api.teamByCode('cricket', join.code.trim()).catch(() => null);
    const team: any = f0 ? { ...(data.teams.find((t) => same(t.team_id, f0.team_id)) ?? {}), ...f0 } : null;
    if (!team) return Alert.alert('Code not found', 'Check the 6-character team code.');
    if (!join.name.trim()) return Alert.alert('Your name', 'Enter your name.');
    const pe = phoneError(join.phone);
    if (pe) return Alert.alert('Mobile number', pe);
    const squad = data.players.filter((p) => same(p.team_id, team.team_id));
    if (squad.some((p) => samePhone(p.phone_number, join.phone))) return Alert.alert('Already in the team', `You're already in ${team.team_name}.`);
    const cap = squadCap(data, team);
    if (cap && squad.length >= cap) return Alert.alert('Squad full', `${team.team_name} already has ${cap} players.`);
    setSaving(true);
    const ok = await attempt(() => api.add('cricket', 'players', { player_name: join.name.trim(), phone_number: cleanPhone(join.phone), team_id: Number(team.team_id), profile_image: '' }));
    setSaving(false);
    if (ok) {
      await setMe(join.name, cleanPhone(join.phone));
      setMeState({ name: join.name.trim(), phone: cleanPhone(join.phone) });
      setJoining(false);
      reload();
      go({ name: 'team', teamId: team.team_id });
    }
  };

  const remove = (t: any) => confirmDelete(t.team_name, () => attempt(() => api.remove('cricket', 'teams', t.team_id)).then(reload));

  const card = (t: any) => {
    const rec = teamRecord(view!.all, t.team_id);
    const players = data!.players.filter((p) => same(p.team_id, t.team_id)).length;
    const tour = data!.tournaments.find((y) => same(y.tournament_id, t.tournament_id));
    return (
      <Panel key={t.team_id} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <TeamLogo team={t} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={x.name} numberOfLines={1}>{t.team_name}{t.short_name ? <Text style={x.short}>  {t.short_name}</Text> : null}</Text>
            <Text style={x.sub} numberOfLines={1}>{[`${players} player${players === 1 ? '' : 's'}`, [t.city, t.state].filter(Boolean).join(', ') || tour?.location].filter(Boolean).join(' · ')}</Text>
            <Text style={x.tiny}>{[t.status === 'pending' ? 'Awaiting approval' : tour?.tournament_name, t.created_at ? `Created ${longDate(t.created_at)}` : teamCode(t.team_id)].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable hitSlop={12} style={{ padding: 4 }} accessibilityLabel="More options"
            onPress={() => Alert.alert(t.team_name, teamCode(t.team_id), [
              { text: 'Manage', onPress: () => go({ name: 'team', teamId: t.team_id }) },
              { text: 'Delete', style: 'destructive', onPress: () => remove(t) },
              { text: 'Cancel', style: 'cancel' },
            ])}>
            <Icon name="more-vertical" size={20} color={C.sub} />
          </Pressable>
        </View>
        <View style={x.stats}>
          {[[rec.played, 'Played', C.text], [rec.won, 'Won', C.success], [rec.lost, 'Lost', C.text], [`${rec.winRate}%`, 'Win rate', C.primary]].map(([v, l, col]) => (
            <View key={String(l)} style={x.stat}>
              <Text maxFontSizeMultiplier={TIGHT} style={[x.statNum, { color: col as string }]}>{v}</Text>
              <Text maxFontSizeMultiplier={TIGHT} style={x.statLabel}>{l}</Text>
            </View>
          ))}
        </View>
        <Pressable onPress={() => go({ name: 'team', teamId: t.team_id })} style={({ pressed }) => [x.manage, pressed && { opacity: 0.8 }]}>
          <Text style={x.manageText}>Manage team</Text>
          <Icon name="arrow-right" size={16} color={C.primary} />
        </Pressable>
      </Panel>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <View style={x.search}>
          <Icon name="search" size={20} color={C.sub} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search teams by name, city or ID" placeholderTextColor={C.faint} selectionColor={C.primary} style={x.searchInput} />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={10}><Icon name="x" size={20} /></Pressable> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={openCreate} style={({ pressed }) => [x.create, { flex: 1.4 }, pressed && { opacity: 0.85 }]}>
            <Icon name="plus-circle" size={20} color={C.onPrimary} />
            <Text style={x.createText}>Create New Team</Text>
          </Pressable>
          <Pressable onPress={() => { setJoin({ code: '', name: me.name, phone: me.phone }); setJoining(true); }} style={({ pressed }) => [x.joinBtn, { flex: 1 }, pressed && { opacity: 0.85 }]}>
            <Icon name="log-in" size={18} color={C.primary} />
            <Text style={x.joinText}>Join with code</Text>
          </Pressable>
        </View>

        {!data && <Status loading={loading} error={error} onRetry={reload} />}

        {data && view && !q && (
          <>
            <View style={x.head}>
              <Text style={x.headTitle}>My created teams</Text>
              {view.myOnes.length > 0 && <Muted>Latest {view.recent.length} of {view.myOnes.length}</Muted>}
            </View>
            {view.recent.length === 0 && <Muted>Teams you create on this phone show up here.</Muted>}
            {view.recent.map(card)}

            <Text style={x.headTitle}>Joined teams</Text>
            {!me.phone && <Muted>Join a team with its code (or add your mobile in Profile) to see teams you play for.</Muted>}
            {me.phone && view.joined.length === 0 && <Muted>No teams with your mobile number yet.</Muted>}
            {view.joined.length > 0 && (
              <Panel style={{ paddingVertical: 4 }}>
                {view.joined.map((t, i) => (
                  <ListRow key={t.team_id} first={i === 0} icon="mci:shield-outline" color={teamColor(t.team_id)} title={t.team_name}
                    subtitle={[teamCode(t.team_id), data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name].filter(Boolean).join(' · ')}
                    onPress={() => go({ name: 'team', teamId: t.team_id })} />
                ))}
              </Panel>
            )}
          </>
        )}

        {data && view && (
          <>
            <Text style={x.headTitle}>{q ? `${view.found.length} result${view.found.length === 1 ? '' : 's'}` : `All teams (${view.found.length})`}</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {view.found.length === 0 && <View style={{ paddingVertical: 12 }}><Muted>{q ? 'No team matches that name or ID.' : 'No teams yet.'}</Muted></View>}
              {view.found.map((t, i) => (
                <ListRow key={t.team_id} first={i === 0} icon="mci:shield-outline" color={teamColor(t.team_id)} title={t.team_name}
                  subtitle={[teamCode(t.team_id), data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name ?? 'No tournament', t.status === 'pending' ? 'awaiting approval' : ''].filter(Boolean).join(' · ')}
                  onPress={() => go({ name: 'team', teamId: t.team_id })} />
              ))}
            </Panel>
          </>
        )}
      </ScrollView>

      <Sheet visible={creating} onClose={() => setCreating(false)} title="Create new team">
        <TeamForm value={draft} onChange={setDraft} />
        <SearchSelect
          label="Register for a tournament (optional)"
          placeholder="Search tournament"
          value={tid}
          onChange={setTid}
          options={(view?.open ?? []).map(tournamentOption)}
          empty="No tournament is taking registrations right now."
        />
        {tid ? <Muted>The organiser approves the registration before the team appears in fixtures and the table.</Muted> : null}
        <Btn title={saving ? 'Creating…' : 'Create team'} disabled={saving || !draft.team_name.trim()} onPress={create} />
      </Sheet>

      <Sheet visible={joining} onClose={() => setJoining(false)} title="Join a team">
        <Field label="Team code" value={join.code} onChangeText={(v) => setJoin({ ...join, code: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() })} placeholder="K7M2QX" autoCapitalize="characters" />
        <Field label="Your name" value={join.name} onChangeText={(v) => setJoin({ ...join, name: v })} />
        <Field label="Your mobile number" value={join.phone} onChangeText={(v) => setJoin({ ...join, phone: v })} keyboardType="phone-pad" />
        <Muted>Ask the team admin for the code (Team → Invite Players).</Muted>
        <Btn title={saving ? 'Joining…' : 'Join team'} disabled={saving || join.code.length < 6} onPress={doJoin} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.input, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: C.text, fontSize: 16, fontFamily: F.r, paddingVertical: 13 },
  create: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primary, borderRadius: 14, paddingVertical: 15 },
  createText: { color: C.onPrimary, fontSize: 16, fontFamily: F.b },
  joinBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primarySoft, borderRadius: 14, paddingVertical: 15 },
  joinText: { color: C.primary, fontSize: 15, fontFamily: F.b },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 6 },
  headTitle: { color: C.text, fontSize: 19, fontFamily: F.b, marginTop: 6 },
  name: { color: C.text, fontSize: 17, fontFamily: F.b },
  short: { color: C.sub, fontSize: 13, fontFamily: F.sb },
  sub: { color: C.sub, fontSize: 14, fontFamily: F.r },
  tiny: { color: C.faint, fontSize: 12, fontFamily: F.r },
  stats: { flexDirection: 'row', paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statNum: { fontSize: 22, fontFamily: F.xb },
  statLabel: { color: C.sub, fontSize: 13, fontFamily: F.r },
  manage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 13, backgroundColor: C.primarySoft },
  manageText: { color: C.primary, fontSize: 15, fontFamily: F.b },
});
