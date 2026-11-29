import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { api, same } from '../../api';
import { kTeamName } from '../../kabaddi';
import { loadKabaddi } from '../../kabaddiData';
import { squadCap } from '../../tournament';
import { attempt, Btn, C, F, matches, Muted, SearchBar, SearchSelect, Status, useLoader } from '../../ui';
import { ListRow, Panel } from '../cricket/parts';
import type { KRoute } from './KabaddiHub';
import KabaddiPlayerForm, { emptyKPlayer, kPlayerError, kPlayerRecord, type KPlayerDraft } from './KabaddiPlayerForm';

const kid = (id: any) => `KB-P-${String(Number(id) || id).padStart(5, '0')}`;

/** Players: add a player to a team (search the team first) and find any player by name, Player ID or mobile. */
export default function KabaddiPlayers({ teamId, go }: { teamId?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [team, setTeam] = useState(teamId != null ? String(teamId) : '');
  const [pd, setPd] = useState<KPlayerDraft>(emptyKPlayer());
  const [q, setQ] = useState('');
  const [added, setAdded] = useState<any>(null);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const add = async () => {
    const err = kPlayerError(pd, data.players, undefined, team);
    if (err) return Alert.alert('Check the details', err);
    const t = data.teams.find((y) => same(y.team_id, team));
    const cap = squadCap(data as any, t);
    if (cap && data.players.filter((p) => same(p.team_id, team)).length >= cap) return Alert.alert('Squad full', `${cap} players maximum.`);
    let row: any = null;
    if (await attempt(async () => { row = await api.add('kabaddi', 'players', { ...kPlayerRecord(pd), team_id: Number(team) }); })) { setAdded(row); setPd(emptyKPlayer()); reload(); }
  };
  const found = q.trim() ? data.players.filter((p) => matches(q, p.player_name, kid(p.player_id), p.phone_number, kTeamName(data, p.team_id))).slice(0, 25) : [];
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <Panel style={{ gap: 12 }}>
        <Text style={x.h}>Add player</Text>
        <SearchSelect label="1. Team *" placeholder="Search team" value={team} onChange={(v) => { setTeam(v); setAdded(null); }} options={data.teams.map((t) => ({ value: String(t.team_id), label: t.team_name, sub: [data.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name, `${data.players.filter((p) => same(p.team_id, t.team_id)).length} players`].filter(Boolean).join(' · ') }))} empty="No team yet: create a team first (Teams → Create team)." />
        {!team && data.teams.length > 0 && <Muted>Pick the player's team, then fill in the details.</Muted>}
        {team ? <Text style={x.h}>2. Player details</Text> : null}
        {team ? (
          <>
            <KabaddiPlayerForm value={pd} onChange={setPd} />
            <Btn title="Add player" disabled={!pd.player_name.trim()} onPress={add} />
            {added && <Text style={{ color: C.success, fontFamily: F.sb }}>✓ {added.player_name} added · ID {kid(added.player_id)}</Text>}
          </>
        ) : null}
      </Panel>
      <Btn title="Compare two players" variant="secondary" onPress={() => go({ name: 'compare' })} />
      <Panel style={{ gap: 8 }}>
        <Text style={x.h}>Find a player</Text>
        <SearchBar value={q} onChange={setQ} placeholder="Name, Player ID (KB-P-…) or mobile" />
        {!q.trim() && <Muted>Type to search.</Muted>}
        {q.trim() && !found.length && <Muted>No player matches.</Muted>}
        {found.map((p, i) => <ListRow key={p.player_id} first={i === 0} icon="mci:account" title={p.player_name} subtitle={`${kid(p.player_id)} · ${kTeamName(data, p.team_id)}${p.position ? ` · ${p.position}` : ''}`} onPress={() => go({ name: 'player', playerId: p.player_id })} />)}
      </Panel>
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
});
