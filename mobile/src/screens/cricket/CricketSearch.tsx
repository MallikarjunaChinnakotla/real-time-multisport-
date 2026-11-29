import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { same } from '../../api';
import { playerCareer, playerCode, teamNameOf, tournamentMeta } from '../../cricketData';
import { econ, overs, sr } from '../../scoring';
import { getIdList } from '../../storage';
import { C, F, Sheet, Status, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Icon, ListRow, Panel, teamColor } from './parts';

type Filter = 'all' | 'tournaments' | 'teams' | 'players';
const FILTERS: [Filter, string][] = [['all', 'All'], ['tournaments', 'Tournaments'], ['teams', 'Teams'], ['players', 'Players']];

export default function CricketSearch({ go }: { go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [player, setPlayer] = useState<any>(null); // player shown in the stats sheet
  const [mine, setMine] = useState<{ teams: string[]; tours: string[] }>({ teams: [], tours: [] });
  // Private teams / tournaments only show up on the phone that created them.
  useEffect(() => { Promise.all([getIdList('cricket.myTeams'), getIdList('cricket.myTournaments')]).then(([teams, tours]) => setMine({ teams, tours })); }, []);

  const res = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!data || !term) return null;
    const has = (v: any) => String(v ?? '').toLowerCase().includes(term);
    const tName = (id: any) => data.tournaments.find((t) => same(t.tournament_id, id))?.tournament_name;
    const tournaments = data.tournaments.filter((t) => (t.visibility !== 'private' || mine.tours.includes(String(t.tournament_id))) && (has(t.tournament_name) || has(t.location)));
    const teams = data.teams.filter((t) => (t.visibility !== 'private' || mine.teams.includes(String(t.team_id))) && (has(t.team_name) || has(t.short_name) || has(t.city) || has(tName(t.tournament_id))));
    // A player matches by name, team, Player ID (CR-P-00012, or just 12) or mobile number.
    const digits = term.replace(/\D/g, '');
    const players = data.players.filter((p) => has(p.player_name) || has(teamNameOf(data, p.team_id)) || has(playerCode(p.player_id))
      || (digits.length >= 4 && String(p.phone_number ?? '').replace(/\D/g, '').includes(digits)));
    return { tournaments, teams, players };
  }, [data, q, mine]);

  const shown = (f: Filter) => filter === 'all' || filter === f;
  const count = res
    ? (shown('tournaments') ? res.tournaments.length : 0) + (shown('teams') ? res.teams.length : 0) + (shown('players') ? res.players.length : 0)
    : 0;
  const career = player && data ? playerCareer(data, player.player_id) : null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <View style={x.field}>
          <Icon name="search" size={22} color={C.sub} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search tournaments, teams, players"
            placeholderTextColor={C.faint}
            selectionColor={C.primary}
            autoFocus
            returnKeyType="search"
            style={x.input}
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel="Clear search">
              <Icon name="x" size={22} color={C.text} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {FILTERS.map(([f, label]) => (
            <Pressable key={f} onPress={() => setFilter(f)} style={[x.chip, filter === f && x.chipOn]}>
              <Text style={[x.chipText, filter === f && { color: C.onPrimary }]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {!data && <Status loading={loading} error={error} onRetry={reload} />}
        {data && !res && <Text style={x.sub}>Type a name — a tournament, team, player or city.</Text>}
        {res && <Text style={x.sub}>{count} result{count === 1 ? '' : 's'} found</Text>}

        {res && shown('tournaments') && res.tournaments.length > 0 && (
          <>
            <Text style={x.section}>Tournaments</Text>
            <Panel style={x.listPanel}>
              {res.tournaments.map((t, i) => (
                <ListRow key={t.tournament_id} first={i === 0} icon="mci:trophy" title={t.tournament_name} subtitle={`${tournamentMeta(data!, t)} · tap for matches`} onPress={() => go({ name: 'matches', tournamentId: t.tournament_id })} />
              ))}
            </Panel>
          </>
        )}

        {res && shown('teams') && res.teams.length > 0 && (
          <>
            <Text style={x.section}>Teams</Text>
            <Panel style={x.listPanel}>
              {res.teams.map((t, i) => {
                const n = data!.players.filter((p) => same(p.team_id, t.team_id)).length;
                const tn = data!.tournaments.find((y) => same(y.tournament_id, t.tournament_id))?.tournament_name;
                return (
                  <ListRow
                    key={t.team_id}
                    first={i === 0}
                    icon="mci:shield-outline"
                    color={teamColor(t.team_id)}
                    title={t.team_name}
                    subtitle={[tn, `${n} player${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                    onPress={() => go({ name: 'matches', teamId: t.team_id })}
                  />
                );
              })}
            </Panel>
          </>
        )}

        {res && shown('players') && res.players.length > 0 && (
          <>
            <Text style={x.section}>Players</Text>
            <Panel style={x.listPanel}>
              {res.players.map((p, i) => (
                <ListRow
                  key={p.player_id}
                  first={i === 0}
                  icon="mci:account"
                  title={p.player_name}
                  subtitle={`${teamNameOf(data!, p.team_id)} · ${playerCode(p.player_id)}`}
                  onPress={() => go({ name: 'player', playerId: p.player_id })}
                />
              ))}
            </Panel>
          </>
        )}

        {res && count === 0 && <Text style={x.sub}>Nothing matches “{q.trim()}”. Try another spelling.</Text>}
      </ScrollView>

      {/* Player stats */}
      <Sheet visible={!!player} onClose={() => setPlayer(null)} title={player?.player_name ?? ''}>
        {player && career && (
          <>
            <Text style={x.sub}>{teamNameOf(data!, player.team_id)} · {career.matches} match{career.matches === 1 ? '' : 'es'}</Text>
            <View style={x.statGrid}>
              <Stat label="Runs" v={career.bat?.runs ?? 0} />
              <Stat label="Balls" v={career.bat?.balls ?? 0} />
              <Stat label="Strike rate" v={sr(career.bat?.runs ?? 0, career.bat?.balls ?? 0)} />
              <Stat label="4s / 6s" v={`${career.bat?.fours ?? 0} / ${career.bat?.sixes ?? 0}`} />
              <Stat label="Wickets" v={career.bowl?.wickets ?? 0} />
              <Stat label="Overs" v={overs(career.bowl?.balls ?? 0)} />
              <Stat label="Economy" v={econ(career.bowl?.runs ?? 0, career.bowl?.balls ?? 0)} />
              <Stat label="Maidens" v={career.bowl?.maidens ?? 0} />
            </View>
            <Pressable onPress={() => { setPlayer(null); go({ name: 'squad', teamId: player.team_id }); }}>
              <Text style={[x.link, { textAlign: 'center' }]}>See {teamNameOf(data!, player.team_id)} squad</Text>
            </Pressable>
          </>
        )}
      </Sheet>
    </View>
  );
}


const Stat = ({ label, v }: { label: string; v: any }) => (
  <View style={x.stat}>
    <Text style={x.statNum}>{v}</Text>
    <Text style={x.sub}>{label}</Text>
  </View>
);

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 700, alignSelf: 'center' },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.input, borderWidth: 1, borderColor: C.line,
    borderRadius: 16, paddingHorizontal: 16,
  },
  input: { flex: 1, color: C.text, fontSize: 17, fontFamily: F.r, paddingVertical: 14 },
  chip: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { color: C.text, fontSize: 15, fontFamily: F.sb },
  sub: { color: C.sub, fontSize: 14, fontFamily: F.r },
  section: { color: C.text, fontSize: 20, fontFamily: F.b, marginTop: 6 },
  listPanel: { paddingVertical: 4 },
  pickedWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, alignItems: 'center' },
  picked: {
    width: '100%', maxWidth: 668, flexDirection: 'row', gap: 14, alignItems: 'center', backgroundColor: C.card, borderRadius: 16, borderWidth: 2,
    borderColor: C.primary, padding: 16,
  },
  trophy: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  pickedTitle: { color: C.text, fontSize: 18, fontFamily: F.b },
  link: { color: C.primary, fontSize: 14, fontFamily: F.sb },
  dot: { color: C.primary, fontFamily: F.sb },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', flexGrow: 1, backgroundColor: C.raised, borderRadius: 12, padding: 12, gap: 2 },
  statNum: { color: C.text, fontSize: 22, fontFamily: F.xb },
});
