import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { playingXI, roleLabel, ROLES } from '../../cricketData';
import { usePerms } from '../../auth';
import { loadCricket } from './CricketHome';
import { attempt, Btn, C, confirmDelete, F, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, useLoader } from '../../ui';
import type { Route } from './CricketHub';
import { Icon, Panel } from './parts';
import { Avatar, PlayerRow } from './TeamDetails';

const load = async (teamId: any) => {
  const [teams, players] = await Promise.all([api.list('cricket', 'teams'), api.list('cricket', 'players')]);
  return { team: teams.find((t) => same(t.team_id, teamId)), squad: players.filter((p) => same(p.team_id, teamId)), teams };
};

/** Whole squad. Tap a player to set their role, make them captain, or remove them. */
export default function TeamSquad({ teamId, go }: { teamId: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(() => load(teamId), [teamId]);
  const [picked, setPicked] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const all = useLoader(loadCricket, []);
  const perms = usePerms(all.data ?? null);

  if (!data) return <ScrollView contentContainerStyle={q.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!data.team) return <ScrollView contentContainerStyle={q.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const { team, squad } = data;
  const xi = playingXI(team);
  const byRole = (r: string) => squad.filter((p) => (p.role || '') === r && matches(search, p.player_name, p.role, p.phone_number));

  const setRole = async (role: string) => {
    if (await attempt(() => api.update('cricket', 'players', Number(picked.player_id), { role }))) {
      setPicked({ ...picked, role });
      reload();
    }
  };
  const makeCaptain = async () => {
    if (await attempt(() => api.update('cricket', 'teams', Number(teamId), { captain_id: Number(picked.player_id) }))) {
      setPicked(null);
      reload();
    }
  };
  const makeVice = async () => {
    if (await attempt(() => api.update('cricket', 'teams', Number(teamId), { vice_captain_id: Number(picked.player_id), ...(same(team.captain_id, picked.player_id) ? { captain_id: '' } : {}) }))) {
      setPicked(null);
      reload();
    }
  };
  /** Move the player to another team (membership change); clears captain / vice-captain here. */
  const movePlayer = async () => {
    const dest = data.teams.find((x) => String(x.team_id) === moveTo);
    if (!dest) return;
    const ok = await attempt(async () => {
      await api.update('cricket', 'players', Number(picked.player_id), { team_id: Number(dest.team_id) });
      const patch: any = {};
      if (same(team.captain_id, picked.player_id)) patch.captain_id = '';
      if (same(team.vice_captain_id, picked.player_id)) patch.vice_captain_id = '';
      const xiNow = playingXI(team).filter((x) => x !== String(picked.player_id));
      if (xiNow.length !== playingXI(team).length) patch.playing_xi = xiNow.join(',');
      if (Object.keys(patch).length) await api.update('cricket', 'teams', Number(teamId), patch);
    });
    if (ok) { setPicked(null); setMoveTo(''); reload(); }
  };
  const removePlayer = () =>
    confirmDelete(picked.player_name, async () => {
      if (await attempt(() => api.remove('cricket', 'players', Number(picked.player_id)))) { setPicked(null); reload(); }
    });

  const groups = [...ROLES, ''].map((r) => ({ title: roleLabel(r) || 'Role not set', list: byRole(r) })).filter((g) => g.list.length);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={q.page}>
        <Text style={q.title}>{team.team_name}</Text>
        <Muted>{squad.length} player{squad.length === 1 ? '' : 's'} · {xi.length}/11 in Playing XI · tap a player to edit</Muted>
        {squad.length > 0 && <SearchBar value={search} onChange={setSearch} placeholder="Search squad by name or role" />}
        {squad.length === 0 && <Panel><Muted>No players yet. Use “Add Player” on the team page.</Muted></Panel>}
        {squad.length > 0 && groups.length === 0 && <Muted>No player matches your search.</Muted>}
        {groups.map((g) => (
          <View key={g.title} style={{ gap: 8 }}>
            <Text style={q.group}>{g.title} ({g.list.length})</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {g.list.map((p, i) => (
                <PlayerRow key={p.player_id} first={i === 0} p={p} captain={same(p.player_id, team.captain_id)} vice={same(p.player_id, team.vice_captain_id)} inXI={xi.includes(String(p.player_id))} onPress={() => setPicked(p)} />
              ))}
            </Panel>
          </View>
        ))}
      </ScrollView>

      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked?.player_name ?? ''}>
        {picked && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={picked.player_name} size={52} />
              <View style={{ flex: 1 }}>
                <Text style={q.pname}>{picked.player_name}</Text>
                <Muted>{picked.phone_number ? String(picked.phone_number) : 'No phone number'}</Muted>
              </View>
            </View>
            {perms.canManageSquad(team) ? <>
            <Select label="Role" value={picked.role || ''} onChange={(v) => v && setRole(v)} options={ROLES.map((r) => ({ value: r, label: roleLabel(r) }))} />
            <Btn title="View full profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />
            {same(picked.player_id, team.captain_id) ? (
              <View style={q.capRow}><Icon name="star" size={18} color={C.primary} /><Text style={q.capText}>Team captain</Text></View>
            ) : (
              <Btn title="Make captain" variant="secondary" onPress={makeCaptain} />
            )}
            {same(picked.player_id, team.vice_captain_id) ? (
              <View style={q.capRow}><Icon name="star" size={18} color={C.primary} /><Text style={q.capText}>Vice-captain</Text></View>
            ) : (
              <Btn title="Make vice-captain" variant="secondary" onPress={makeVice} />
            )}
            <SearchSelect label="Move to another team" placeholder="Search team" value={moveTo} onChange={setMoveTo} listWhenEmpty={false}
              options={data.teams.filter((x) => !same(x.team_id, teamId)).map((x) => ({ value: String(x.team_id), label: x.team_name }))} empty="No other teams." />
            {moveTo ? <Btn title="Move player" variant="secondary" onPress={movePlayer} /> : null}
            </> : <Btn title="View full profile" onPress={() => { const id = picked.player_id; setPicked(null); go({ name: 'player', playerId: id }); }} />}
            <Pressable onPress={removePlayer} style={{ alignItems: 'center', paddingVertical: 6 }}>
              <Text style={{ color: C.danger, fontFamily: F.sb }}>Remove from team</Text>
            </Pressable>
          </>
        )}
      </Sheet>
    </View>
  );
}

const q = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { color: C.text, fontSize: 22, fontFamily: F.b },
  group: { color: C.sub, fontSize: 13, fontFamily: F.b, letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 6 },
  pname: { color: C.text, fontSize: 18, fontFamily: F.b },
  capRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', paddingVertical: 10, backgroundColor: C.primarySoft, borderRadius: 12 },
  capText: { color: C.primary, fontFamily: F.b, fontSize: 15 },
});
