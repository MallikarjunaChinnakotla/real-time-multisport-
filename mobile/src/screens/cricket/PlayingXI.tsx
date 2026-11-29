import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { playingXI, roleLabel } from '../../cricketData';
import { attempt, Btn, C, F, matches, Muted, SearchBar, Status, useLoader } from '../../ui';
import { usePerms } from '../../auth';
import { loadCricket } from './CricketHome';
import { Icon, Panel } from './parts';
import { Avatar } from './TeamDetails';

/**
 * Pick who plays and the batting order (the order you tap = the order they bat; reorder with the arrows).
 * Saved on the team as the default for its next matches; each match can still change it at setup.
 */
export default function PlayingXI({ teamId, onSaved }: { teamId: any; onSaved: () => void }) {
  const { data, loading, error, reload } = useLoader(async () => {
    const [teams, players, tournaments] = await Promise.all([api.list('cricket', 'teams'), api.list('cricket', 'players'), api.list('cricket', 'tournaments')]);
    const team = teams.find((t) => same(t.team_id, teamId));
    const tour = tournaments.find((t) => same(t.tournament_id, team?.tournament_id));
    return { team, squad: players.filter((p) => same(p.team_id, teamId)), max: Number(tour?.players_per_side) || 11 };
  }, [teamId]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const all = useLoader(loadCricket, []);
  const perms = usePerms(all.data ?? null);

  useEffect(() => {
    if (!data?.team) return;
    const xi = playingXI(data.team);
    const order = String(data.team.batting_order ?? '').split(',').filter(Boolean);
    setChosen([...xi].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b))));
  }, [data]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!data.team) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const MAX = data.max;
  const name = (id: string) => data.squad.find((p) => String(p.player_id) === id)?.player_name ?? id;

  const toggle = (id: string) =>
    setChosen((c) => {
      if (c.includes(id)) return c.filter((v) => v !== id);
      if (c.length >= MAX) { Alert.alert('Playing XI is full', `Remove someone first — only ${MAX} can play.`); return c; }
      return [...c, id];
    });
  const move = (i: number, dir: -1 | 1) => setChosen((c) => {
    const j = i + dir;
    if (j < 0 || j >= c.length) return c;
    const n = [...c];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  const save = async () => {
    setSaving(true);
    const ok = await attempt(() => api.update('cricket', 'teams', Number(teamId), { playing_xi: chosen.join(','), batting_order: chosen.join(',') }));
    setSaving(false);
    if (ok) onSaved();
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.counter}>
          <Text style={x.count}>{chosen.length}<Text style={x.of}> / {MAX}</Text></Text>
          <Muted>{chosen.length === MAX ? 'Playing XI complete' : `Pick ${MAX - chosen.length} more`}</Muted>
        </View>

        {chosen.length > 0 && (
          <>
            <Text style={x.section}>Batting order</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {chosen.map((id, i) => (
                <View key={id} style={[x.row, i > 0 && x.line]}>
                  <View style={x.num}><Text style={x.numText}>{i + 1}</Text></View>
                  <Text style={[x.name, { flex: 1 }]} numberOfLines={1}>{name(id)}{same(id, data.team.captain_id) ? ' (C)' : ''}</Text>
                  <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={8} style={{ opacity: i === 0 ? 0.3 : 1 }} accessibilityLabel="Move up"><Icon name="arrow-up" size={20} color={C.primary} /></Pressable>
                  <Pressable onPress={() => move(i, 1)} disabled={i === chosen.length - 1} hitSlop={8} style={{ opacity: i === chosen.length - 1 ? 0.3 : 1 }} accessibilityLabel="Move down"><Icon name="arrow-down" size={20} color={C.primary} /></Pressable>
                </View>
              ))}
            </Panel>
          </>
        )}

        <Text style={x.section}>Squad</Text>
        {data.squad.length > 0 && <SearchBar value={q} onChange={setQ} placeholder="Search players" />}
        {data.squad.length === 0 && <Panel><Muted>No players in this team yet.</Muted></Panel>}
        <Panel style={{ paddingVertical: 4 }}>
          {data.squad.filter((p) => matches(q, p.player_name, p.role)).map((p, i) => {
            const id = String(p.player_id);
            const pos = chosen.indexOf(id);
            return (
              <Pressable key={id} onPress={() => toggle(id)} style={[x.row, i > 0 && x.line]} accessibilityRole="checkbox" accessibilityState={{ checked: pos >= 0 }}>
                <Avatar name={p.player_name} uri={p.profile_image} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={x.name}>{p.player_name}{same(p.player_id, data.team.captain_id) ? ' (C)' : same(p.player_id, data.team.vice_captain_id) ? ' (VC)' : ''}</Text>
                  <Muted>{roleLabel(p.role) || 'Role not set'}{pos < 0 && chosen.length >= MAX ? ' · substitute' : ''}</Muted>
                </View>
                <View style={[x.box, pos >= 0 && x.boxOn]}>{pos >= 0 && <Text style={x.boxNum}>{pos + 1}</Text>}</View>
              </Pressable>
            );
          })}
        </Panel>
      </ScrollView>
      <View style={x.footer}>
        {perms.canManageSquad(data.team) ? (
          <Btn title={saving ? 'Saving…' : `Save XI & batting order (${chosen.length})`} disabled={saving} onPress={save} />
        ) : <Muted>Only the captain or team manager can change the Playing XI.</Muted>}
      </View>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' },
  counter: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  count: { color: C.primary, fontSize: 34, fontFamily: F.xb },
  of: { color: C.sub, fontSize: 20, fontFamily: F.b },
  section: { color: C.text, fontSize: 17, fontFamily: F.b, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  name: { color: C.text, fontSize: 16, fontFamily: F.b },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  numText: { color: C.primary, fontFamily: F.xb, fontSize: 13 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.primary, borderColor: C.primary },
  boxNum: { color: C.onPrimary, fontFamily: F.xb, fontSize: 13 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
