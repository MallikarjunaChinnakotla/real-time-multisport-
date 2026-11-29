import { openInbox, shareJoinLink } from '../../invite';
import { useMemo, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { byRecent, playerCode, playingXI, resultText, roleLabel, shortDate, summarize, teamCode, teamRecord, teamStats } from '../../cricketData';
import { squadCap } from '../../tournament';
import { attempt, Btn, C, confirmDelete, F, Field, Muted, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Badge, Icon, Panel, teamColor } from './parts';
import PlayerForm, { cleanPhone, draftError, draftFrom, draftToRecord, emptyDraft, phoneError, samePhone, type PlayerDraft } from './PlayerForm';
import { teamAnalytics } from '../../analytics';
import { usePerms } from '../../auth';
import { MiniTable } from './charts';
import TeamForm, { newJoinCode, teamError, teamFrom, teamPayload, type TeamDraft } from './TeamForm';

export const initials = (name: string) =>
  String(name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

/** Player photo if there is one (stored as a small data URI on the player), else their initials. */
export function Avatar({ name, size = 44, uri }: { name: string; size?: number; uri?: string | null }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri && String(uri).startsWith('data:image')) return <Image source={{ uri: String(uri) }} style={[box, { backgroundColor: C.raised }]} />;
  return (
    <View style={[box, { backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: C.primary, fontFamily: F.b, fontSize: size * 0.34 }}>{initials(name)}</Text>
    </View>
  );
}

/** Team logo if uploaded, else a coloured shield. */
export function TeamLogo({ team, size = 48 }: { team: any; size?: number }) {
  if (team?.logo && String(team.logo).startsWith('data:image')) return <Avatar name={team.team_name} uri={team.logo} size={size} />;
  return <Badge icon="mci:shield-outline" color={teamColor(team?.team_id)} size={size} />;
}

/** One player row: avatar, name, role, and Captain / Vice-captain / Playing XI tags. */
export function PlayerRow({ p, captain, vice, inXI, onPress, first }: { p: any; captain: boolean; vice?: boolean; inXI: boolean; onPress?: () => void; first?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [d.prow, !first && d.prowLine, pressed && { opacity: 0.7 }]}>
      <Avatar name={p.player_name} uri={p.profile_image} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={d.pname} numberOfLines={1}>{p.player_name}</Text>
        <Text style={d.sub}>{roleLabel(p.role) || 'Role not set'}{inXI ? ' · Playing XI' : ''}</Text>
      </View>
      {captain && <Text style={d.captain}>Captain</Text>}
      {vice && <Text style={d.captain}>Vice-captain</Text>}
      {onPress && <Icon name="chevron-right" size={20} color={C.sub} />}
    </Pressable>
  );
}

const GRID: { key: string; icon: string; label: string }[] = [
  { key: 'squad', icon: 'users', label: 'Squad' },
  { key: 'add', icon: 'user-plus', label: 'Add Player' },
  { key: 'xi', icon: 'check-square', label: 'XI & Order' },
  { key: 'matches', icon: 'calendar', label: 'Matches' },
  { key: 'invite', icon: 'share-2', label: 'Invite Players' },
  { key: 'edit', icon: 'edit-3', label: 'Edit Team' },
];

export default function TeamDetails({ teamId, go, onDeleted }: { teamId: any; go: (r: Route) => void; onDeleted: () => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [adding, setAdding] = useState(false);
  const [addMode, setAddMode] = useState<'new' | 'existing'>('new');
  const [existing, setExisting] = useState('');
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteNo, setInviteNo] = useState('');
  const [draft, setDraft] = useState<PlayerDraft>(emptyDraft());
  const [team, setTeamDraft] = useState<TeamDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const perms = usePerms(data ?? null);

  const view = useMemo(() => {
    if (!data) return null;
    const t = data.teams.find((x) => same(x.team_id, teamId));
    if (!t) return null;
    const all = data.matches.map((m) => summarize(data, m)).sort(byRecent);
    const squad = data.players.filter((p) => same(p.team_id, teamId));
    const matches = all.filter((m) => same(m.first.id, teamId) || same(m.second.id, teamId));
    const tour = data.tournaments.find((x) => same(x.tournament_id, t.tournament_id));
    return { t, squad, matches, rec: teamRecord(all, teamId), stats: teamStats(data, all, teamId), tour, xi: playingXI(t), ana: teamAnalytics(data, teamId, all) };
  }, [data, teamId]);

  if (!data) return <ScrollView contentContainerStyle={d.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={d.page}><Panel><Muted>This team no longer exists.</Muted></Panel></ScrollView>;
  const { t, squad, tour, rec, stats } = view;
  const cap = squadCap(data, t);
  const isMgr = perms.isManager(t), canSquad = perms.canManageSquad(t);
  // Manager: everything. Captain: squad, players, XI, invites. Everyone else: view.
  const grid = GRID.filter((g) => isMgr || (canSquad ? g.key !== 'edit' : g.key === 'squad' || g.key === 'matches'));
  const full = cap > 0 && squad.length >= cap;

  const addPlayer = async () => {
    if (full) return Alert.alert('Squad full', `This tournament allows ${cap} players per team.`);
    let record: Record<string, any>;
    if (addMode === 'existing') {
      // The same person joins this team too: copy their profile (same mobile = same person).
      const p = data.players.find((x) => String(x.player_id) === existing);
      if (!p) return Alert.alert('Pick a player', 'Search for the player to add.');
      if (p.phone_number && squad.some((s) => samePhone(s.phone_number, p.phone_number))) return Alert.alert('Already in the squad', `${p.player_name} is already in this team.`);
      record = draftToRecord(draftFrom(p));
    } else {
      const err = draftError(draft, data.players, undefined, teamId);
      if (err) return Alert.alert('Check the details', err);
      record = draftToRecord(draft);
    }
    setSaving(true);
    const ok = await attempt(() => api.add('cricket', 'players', { ...record, team_id: Number(teamId) }));
    setSaving(false);
    if (ok) { setDraft(emptyDraft()); setExisting(''); setAdding(false); reload(); }
  };

  const saveTeam = async () => {
    if (!team) return;
    const err = teamError(team, data.teams, teamId);
    if (err) return Alert.alert('Check the details', err);
    setSaving(true);
    const ok = await attempt(() => api.update('cricket', 'teams', Number(teamId), teamPayload(team)));
    setSaving(false);
    if (ok) { setEditing(false); reload(); }
  };

  // ---------- Invitations: join code / link text / mobile number ----------
  const ensureCode = async () => {
    if (t.join_code) return String(t.join_code);
    const code = newJoinCode();
    await attempt(() => api.update('cricket', 'teams', Number(teamId), { join_code: code }));
    reload();
    return code;
  };
  const inviteText = (code: string) =>
    `Join ${t.team_name} on SportsHub!\nOpen SportsHub → Cricket → Teams → Join with code, and enter: ${code}\n` +
    `Team ID: ${teamCode(t.team_id)}${tour ? `\nTournament: ${tour.tournament_name}` : ''}`;
  const shareInvite = async () => shareJoinLink('cricket', 'player', teamId, t.team_name, await ensureCode());
  void inviteText;
  const smsInvite = async () => {
    const pe = phoneError(inviteNo);
    if (pe) return Alert.alert('Mobile number', pe);
    const sep = Platform.OS === 'ios' ? '&' : '?';
    const msg = inviteText(await ensureCode());
    Linking.openURL(`sms:${cleanPhone(inviteNo)}${sep}body=${encodeURIComponent(msg)}`).catch(() => Alert.alert('No SMS app', 'Use Share instead.'));
  };

  const onGrid = (key: string) => {
    switch (key) {
      case 'squad': return go({ name: 'squad', teamId });
      case 'add': setAddMode('new'); setAdding(true); return;
      case 'xi': return go({ name: 'xi', teamId });
      case 'matches': return go({ name: 'matches', teamId });
      case 'invite': setInviteNo(''); setInviting(true); return;
      case 'edit': setTeamDraft(teamFrom(t)); setEditing(true); return;
    }
  };

  const weight = (p: any) => Number(same(p.player_id, t.captain_id)) * 2 + Number(same(p.player_id, t.vice_captain_id));
  const preview = [...squad].sort((a, b) => weight(b) - weight(a)).slice(0, 5);
  const others = data.players.filter((p) => !same(p.team_id, teamId));
  const tournaments: any[] = stats.tournaments.map((id) => data.tournaments.find((x) => same(x.tournament_id, id))).filter(Boolean);
  if (tour && !tournaments.some((x) => same(x.tournament_id, tour.tournament_id))) tournaments.unshift(tour);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={d.page}>
        {/* Header */}
        <View style={d.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <TeamLogo team={t} size={72} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={d.heroName} numberOfLines={2}>{t.team_name}{t.short_name ? <Text style={d.heroShort}>  {t.short_name}</Text> : null}</Text>
              {[t.city, t.state].filter(Boolean).length ? <Text style={d.heroSub}>{[t.city, t.state].filter(Boolean).join(', ')}</Text> : tour?.location ? <Text style={d.heroSub}>{tour.location}</Text> : null}
              <Text style={d.heroSub}>Team ID: {teamCode(t.team_id)}{t.visibility === 'private' ? ' · Private' : ''}</Text>
              {t.status === 'pending' && <Text style={d.pending}>Awaiting tournament approval</Text>}
              {t.status === 'rejected' && <Text style={[d.pending, { color: '#FCA5A5' }]}>Registration rejected</Text>}
            </View>
          </View>
          {t.description ? <Text style={d.heroDesc}>{t.description}</Text> : null}
          <View style={d.heroStats}>
            {[[squad.length, 'Players'], [view.matches.length, 'Matches'], [`${rec.winRate}%`, 'Win rate']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <Text maxFontSizeMultiplier={TIGHT} style={d.heroNum}>{v}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={d.heroLabel}>{l}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Manage grid */}
        <Text style={d.section}>{canSquad ? 'Manage team' : 'Team'}</Text>
        <Panel style={d.grid}>
          {grid.map((g) => (
            <Pressable key={g.key} onPress={() => onGrid(g.key)} style={({ pressed }) => [d.cell, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <View style={d.cellIcon}><Icon name={g.icon} size={24} color={C.primary} /></View>
              <Text style={d.cellText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={TIGHT}>{g.label}</Text>
            </Pressable>
          ))}
        </Panel>

        {/* Squad preview */}
        <View style={d.sectionRow}>
          <Text style={d.section}>Team squad{cap ? ` (${squad.length}/${cap})` : ''}</Text>
          {squad.length > 0 && (
            <Pressable onPress={() => go({ name: 'squad', teamId })} hitSlop={8}>
              <Text style={d.link}>View all {squad.length}</Text>
            </Pressable>
          )}
        </View>
        <Panel style={{ paddingVertical: 4 }}>
          {squad.length === 0 ? (
            <View style={{ paddingVertical: 14, gap: 10 }}>
              <Muted>No players yet.</Muted>
              {canSquad && <Btn title="Add the first player" onPress={() => setAdding(true)} />}
            </View>
          ) : (
            preview.map((p, i) => (
              <PlayerRow key={p.player_id} first={i === 0} p={p} captain={same(p.player_id, t.captain_id)} vice={same(p.player_id, t.vice_captain_id)} inXI={view.xi.includes(String(p.player_id))} onPress={() => go({ name: 'player', playerId: p.player_id })} />
            ))
          )}
        </Panel>

        {/* Statistics */}
        <Text style={d.section}>Team statistics</Text>
        <Panel style={{ gap: 12 }}>
          <View style={d.statGrid}>
            {[[rec.played, 'Played'], [rec.won, 'Won'], [rec.lost, 'Lost'], [rec.tied + rec.nr, 'Tied / NR'],
              [stats.highest ?? '–', 'Highest total'], [stats.lowest ?? '–', 'Lowest total'], [stats.average ?? '–', 'Average score'], [`${rec.winRate}%`, 'Win rate']].map(([v, l]) => (
              <View key={String(l)} style={d.statCell}>
                <Text maxFontSizeMultiplier={TIGHT} style={d.statNum}>{v}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={d.statLabel} numberOfLines={1}>{l}</Text>
              </View>
            ))}
          </View>
          {stats.topBat && <Pressable onPress={() => go({ name: 'player', playerId: stats.topBat!.id })}><Muted>Top run scorer: <Text style={d.strong}>{stats.topBat.name} ({stats.topBat.runs})</Text></Muted></Pressable>}
          {stats.topBowl && <Pressable onPress={() => go({ name: 'player', playerId: stats.topBowl!.id })}><Muted>Top wicket taker: <Text style={d.strong}>{stats.topBowl.name} ({stats.topBowl.wickets})</Text></Muted></Pressable>}
        </Panel>

        {/* Strengths, weaknesses and phase analysis */}
        <Text style={d.section}>Strengths & weaknesses</Text>
        <Panel style={{ gap: 10 }}>
          {view.ana.innings < 2 ? <Muted>Needs at least 2 completed innings to compare with other teams.</Muted> : (
            <>
              {view.ana.strengths.length === 0 && view.ana.weaknesses.length === 0 && <Muted>Close to the SportsHub average in every area.</Muted>}
              {view.ana.strengths.map((s) => <View key={s} style={d.sw}><Icon name="trending-up" size={16} color={C.success} /><Text style={d.swText}>{s}</Text></View>)}
              {view.ana.weaknesses.map((s) => <View key={s} style={d.sw}><Icon name="trending-down" size={16} color={C.danger} /><Text style={d.swText}>{s}</Text></View>)}
            </>
          )}
          <MiniTable head={['Phase', 'Bat RR', 'Bowl econ', 'Avg RR']} rows={view.ana.phases.map((p) => [p.label, p.batRR != null ? p.batRR.toFixed(2) : '–', p.bowlEcon != null ? p.bowlEcon.toFixed(2) : '–', p.avgRR != null ? p.avgRR.toFixed(2) : '–'])} />
          <MiniTable head={['Results', 'Played', 'Won', 'Win %']} rows={[
            ['Batting first', view.ana.batFirst.played, view.ana.batFirst.won, view.ana.batFirst.pct != null ? `${view.ana.batFirst.pct}%` : '–'],
            ['Chasing', view.ana.chasing.played, view.ana.chasing.won, view.ana.chasing.pct != null ? `${view.ana.chasing.pct}%` : '–'],
          ]} />
          <Muted>
            Runs by order: top 3 {view.ana.order.top ?? '–'}% · 4-7 {view.ana.order.middle ?? '–'}% · 8+ {view.ana.order.lower ?? '–'}%
            {view.ana.boundaryPct != null ? ` · boundaries ${view.ana.boundaryPct}% of runs` : ''}{view.ana.dotPct != null ? ` · dot balls ${view.ana.dotPct}%` : ''}
          </Muted>
          {view.ana.byWicket.length > 0 && (
            <MiniTable head={['Partnership', 'Average', 'Times']} rows={view.ana.byWicket.slice(0, 10).map((w) => [`${w.wicket}${['st', 'nd', 'rd'][w.wicket - 1] ?? 'th'} wicket`, w.avg != null ? w.avg.toFixed(1) : '–', w.n])} />
          )}
        </Panel>

        <Btn title="Team report (PDF)" variant="secondary" onPress={() => go({ name: 'reports', kind: 'team', id: teamId })} />

        {/* History */}
        <Text style={d.section}>Team history</Text>
        <Panel style={{ paddingVertical: 4 }}>
          {tournaments.length === 0 && view.matches.length === 0 && <View style={{ paddingVertical: 12 }}><Muted>No tournaments or matches yet.</Muted></View>}
          {tournaments.map((x, i) => (
            <Pressable key={`t${x.tournament_id}`} onPress={() => go({ name: 'tournament', tournamentId: x.tournament_id })} style={[d.hist, i > 0 && d.prowLine]}>
              <Icon name="mci:trophy-outline" size={18} color={C.primary} />
              <Text style={[d.pname, { flex: 1, fontSize: 15 }]} numberOfLines={1}>{x.tournament_name}</Text>
              <Icon name="chevron-right" size={18} color={C.sub} />
            </Pressable>
          ))}
          {view.matches.slice(0, 5).map((m, i) => (
            <Pressable key={`m${m.match.match_id}`} onPress={() => go(m.status === 'finished' ? { name: 'summary', matchId: m.match.match_id } : { name: 'live', matchId: m.match.match_id })} style={[d.hist, (i > 0 || tournaments.length > 0) && d.prowLine]}>
              <Icon name="calendar" size={18} color={C.sub} />
              <View style={{ flex: 1 }}>
                <Text style={[d.pname, { fontSize: 15 }]} numberOfLines={1}>vs {same(m.first.id, teamId) ? m.second.name : m.first.name}</Text>
                <Muted>{shortDate(m.match.match_date)} · {resultText(data, m, teamId)}</Muted>
              </View>
            </Pressable>
          ))}
          {view.matches.length > 5 && <Pressable onPress={() => go({ name: 'matches', teamId })} style={[d.hist, d.prowLine]}><Text style={d.link}>All {view.matches.length} matches</Text></Pressable>}
        </Panel>
      </ScrollView>

      <Sheet visible={adding} onClose={() => setAdding(false)} title={`Add player to ${t.team_name}`}>
        <Select label="Add" value={addMode} onChange={(v) => v && setAddMode(v as any)} options={[{ value: 'new', label: 'New player' }, { value: 'existing', label: 'Existing player' }]} />
        {full && <Text style={{ color: C.danger, fontFamily: F.sb }}>Squad full ({cap} players).</Text>}
        {addMode === 'existing' ? (
          <SearchSelect label="Search players" placeholder="Name, Player ID or mobile" value={existing} onChange={setExisting} listWhenEmpty={false}
            options={others.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: [playerCode(p.player_id), data.teams.find((x) => same(x.team_id, p.team_id))?.team_name, p.phone_number ? String(p.phone_number) : ''].filter(Boolean).join(' · ') }))}
            empty="No other players yet." />
        ) : (
          <PlayerForm value={draft} onChange={setDraft} players={data.players} />
        )}
        <Btn title={saving ? 'Adding…' : 'Add player'} disabled={saving || full || (addMode === 'new' ? !draft.player_name.trim() : !existing)} onPress={addPlayer} />
      </Sheet>

      <Sheet visible={inviting} onClose={() => setInviting(false)} title="Invite players">
        <View style={d.codeBox}>
          <Muted>Team code</Muted>
          <Text style={d.code}>{t.join_code ? String(t.join_code) : '— — —'}</Text>
          <Muted>{t.join_code ? 'Players open Teams → Join with code.' : 'A code is created when you share.'}</Muted>
        </View>
        <Btn title="Share invite link" onPress={shareInvite} />
        <Muted>Anyone who taps the link sends you a join request; you approve it (Requests). The code lets players join straight away.</Muted>
        <Btn title="Join requests" variant="secondary" onPress={() => { setInviting(false); openInbox(); }} />
        <Field label="…or invite by mobile number" value={inviteNo} onChangeText={setInviteNo} keyboardType="phone-pad" placeholder="98765 43210" />
        <Btn title="Send SMS invite" variant="secondary" disabled={!inviteNo.trim()} onPress={smsInvite} />
      </Sheet>

      <Sheet visible={editing} onClose={() => setEditing(false)} title="Edit team">
        {team && <TeamForm value={team} onChange={setTeamDraft} squad={squad} />}
        <Btn title={saving ? 'Saving…' : 'Save changes'} disabled={saving} onPress={saveTeam} />
        <Btn
          title="Delete team"
          variant="danger"
          onPress={() => confirmDelete(t.team_name, async () => {
            if (await attempt(() => api.remove('cricket', 'teams', Number(teamId)))) { setEditing(false); onDeleted(); }
          })}
        />
      </Sheet>
    </View>
  );
}

const d = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { backgroundColor: '#123D2C', borderRadius: 18, padding: 20, gap: 14, borderWidth: 1, borderColor: '#1F5A40' },
  heroName: { color: '#fff', fontSize: 22, fontFamily: F.b },
  heroShort: { color: C.lime, fontSize: 15, fontFamily: F.b },
  heroSub: { color: '#B6CFC2', fontSize: 13, fontFamily: F.r },
  heroDesc: { color: '#E2EEE7', fontSize: 14, fontFamily: F.r },
  pending: { color: '#FCD34D', fontSize: 13, fontFamily: F.sb },
  heroStats: { flexDirection: 'row', paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  heroNum: { color: C.lime, fontSize: 26, fontFamily: F.xb },
  heroLabel: { color: '#B6CFC2', fontSize: 13, fontFamily: F.r },
  section: { color: C.text, fontSize: 19, fontFamily: F.b, marginTop: 6 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  link: { color: C.primary, fontSize: 15, fontFamily: F.sb },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 4 },
  cell: { width: '33.33%', alignItems: 'center', gap: 8, paddingVertical: 10 },
  cellIcon: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  cellText: { color: C.text, fontSize: 13, fontFamily: F.sb, paddingHorizontal: 4 },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  prowLine: { borderTopWidth: 1, borderTopColor: C.line },
  pname: { color: C.text, fontSize: 16, fontFamily: F.b },
  sub: { color: C.sub, fontSize: 13, fontFamily: F.r },
  captain: { color: C.primary, fontSize: 13, fontFamily: F.sb },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  statCell: { width: '25%', alignItems: 'center', gap: 2 },
  statNum: { color: C.primary, fontSize: 19, fontFamily: F.xb },
  statLabel: { color: C.sub, fontSize: 11, fontFamily: F.m },
  strong: { color: C.text, fontFamily: F.b },
  hist: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  sw: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  swText: { color: C.text, fontFamily: F.r, fontSize: 14, flex: 1 },
  codeBox: { alignItems: 'center', gap: 4, backgroundColor: C.raised, borderRadius: 14, padding: 16 },
  code: { color: C.text, fontFamily: F.xb, fontSize: 30, letterSpacing: 4 },
});
