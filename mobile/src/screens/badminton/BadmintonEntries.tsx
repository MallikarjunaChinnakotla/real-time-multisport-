import { openInbox, shareJoinLink } from '../../invite';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { bEligibility, bResultText, EVENTS, eventsOf, isDoublesEvent } from '../../badminton';
import { allSummariesB, byRecentB, loadBadminton } from '../../badmintonData';
import { registrationState } from '../../tournament';
import { getMe, setMe } from '../../storage';
import { attempt, Btn, C, confirmDelete, F, Field, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import { cleanPhone, phoneError, samePhone } from '../cricket/PlayerForm';
import { newJoinCode } from '../cricket/TeamForm';
import { Icon, ListRow, Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import type { BRoute } from './BadmintonHub';

const list = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const pname = (d: any, id: any) => d.players.find((p: any) => same(p.player_id, id))?.player_name ?? String(id);

/** Problems with an entry's players for its event: men's / women's / mixed doubles (when genders are known). */
export function entryProblems(d: any, event: string, ids: string[]) {
  const g = ids.map((id) => d.players.find((p: any) => same(p.player_id, id))?.gender || '');
  const out: string[] = [];
  if ((event === 'MS' || event === 'MD') && g.some((x) => x && x !== 'Male')) out.push("Men's events are for male players.");
  if ((event === 'WS' || event === 'WD') && g.some((x) => x && x !== 'Female')) out.push("Women's events are for female players.");
  if (event === 'XD' && g.length === 2 && g.every(Boolean) && !(g.includes('Male') && g.includes('Female'))) out.push('Mixed doubles needs one man and one woman.');
  return out;
}

/** Teams & pairs: every singles entry and doubles pair; create one (optionally into a tournament). */
export function BadmintonEntries({ tournamentId, create, go }: { tournamentId?: any; create?: boolean; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<Record<string, string>>({ entry_type: 'singles', event: 'OPEN', tid: tournamentId != null ? String(tournamentId) : '' });
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState<Record<string, string> | null>(null);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  const openJoin = async () => { const me = await getMe(); setJoin({ code: '', name: me.name, phone: me.phone, gender: '' }); };
  const doJoin = async () => {
    if (!join) return;
    const f0: any = await api.teamByCode('badminton', join.code ?? '').catch((e: any) => { Alert.alert('Code not found', e?.message ?? String(e)); return null; });
    if (!f0) return;
    const entry: any = { ...(data.teams.find((t) => same(t.team_id, f0.team_id)) ?? {}), ...f0 };
    if (!entry) return Alert.alert('Code not found', 'Check the code with the pair / team.');
    if (entry.entry_type === 'singles') return Alert.alert('Singles entry', "A singles entry has one player: it can't be joined.");
    const pe = phoneError(join.phone ?? '');
    if (pe || !String(join.name ?? '').trim()) return Alert.alert('Your details', pe || 'Enter your name.');
    const ids = list(entry.player_ids);
    if (entry.entry_type === 'doubles' && ids.length >= 2) return Alert.alert('Pair complete', `${entry.team_name} already has two players.`);
    const tour = data.tournaments.find((t) => same(t.tournament_id, entry.tournament_id));
    const cap = Number(tour?.players_per_team) || 0;
    if (entry.entry_type === 'team' && cap && ids.length >= cap) return Alert.alert('Squad full', `${entry.team_name} already has ${cap} players.`);
    setBusy(true);
    try {
      // the same mobile number = the same badminton player
      let me = data.players.find((p) => samePhone(p.phone_number, join.phone));
      if (me && ids.some((id) => same(id, me.player_id))) return Alert.alert('Already in', `You are already in ${entry.team_name}.`);
      const go2 = async () => {
        if (!me) me = await api.add('badminton', 'players', { player_name: join.name.trim(), phone_number: cleanPhone(join.phone), gender: join.gender ?? '', profile_image: '', created_at: today() });
        const next = [...ids, String(me.player_id)];
        const name = entry.entry_type === 'doubles' && ids.length === 1 && entry.team_name === pname(data, ids[0]) ? `${entry.team_name} / ${me.player_name}` : null;
        await api.update('badminton', 'teams', Number(entry.team_id), { player_ids: next.join(','), join_code: entry.join_code, ...(name ? { team_name: name } : {}) });
        await setMe(join.name.trim(), cleanPhone(join.phone)); setJoin(null); go({ name: 'entry', teamId: entry.team_id });
      };
      // doubles events: men's / women's / mixed rules (warn, like creating a pair)
      const probs = entry.entry_type === 'doubles' ? entryProblems({ players: [...data.players, { player_id: '__me', gender: me?.gender || join.gender }] }, entry.event, [...ids, String(me?.player_id ?? '__me')]) : [];
      if (probs.length) Alert.alert('Check the event', probs.join('\n'), [{ text: 'Cancel', style: 'cancel' }, { text: 'Join anyway', onPress: () => go2().catch((e: any) => Alert.alert('Could not join', e?.message ?? String(e))) }]);
      else await go2();
    } catch (e: any) { Alert.alert('Could not join', e?.message ?? String(e)); } finally { setBusy(false); }
  };
  const joinSheet = (
    <Sheet visible={!!join} onClose={() => setJoin(null)} title="Join a pair / team">
      {join && (<>
        <Field label="Code" value={join.code} onChangeText={(v) => setJoin({ ...join, code: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() })} autoCapitalize="characters" placeholder="K7M2QX" />
        <Field label="Your name" value={join.name} onChangeText={(v) => setJoin({ ...join, name: v })} />
        <Field label="Your mobile" value={join.phone} onChangeText={(v) => setJoin({ ...join, phone: v })} keyboardType="phone-pad" />
        <Select label="Gender (for men's / women's / mixed events)" value={join.gender ?? ''} onChange={(v) => setJoin({ ...join, gender: v ?? '' })} options={['Male', 'Female'].map((g) => ({ value: g, label: g }))} />
        <Muted>Your partner or team admin shares the code from the pair / team page (Invite). If you're already a player here, the same mobile number links you.</Muted>
        <Btn title={busy ? 'Joining…' : 'Join'} disabled={busy || (join.code ?? '').length < 6} onPress={doJoin} />
      </>)}
    </Sheet>
  );

  if (create) {
    const doubles = f.entry_type === 'doubles', team = f.entry_type === 'team';
    const members = list(f.members);
    const players = team ? members : ([f.p1, doubles ? f.p2 : ''].filter(Boolean) as string[]);
    const tour = data.tournaments.find((t) => same(t.tournament_id, f.tid));
    // the tournament's events decide which events can be entered
    const allowed = EVENTS.filter(([k]) => (team ? k === 'OPEN' : doubles ? isDoublesEvent(k) || k === 'OPEN' : !isDoublesEvent(k))).filter(([k]) => !tour || team || eventsOf(tour).includes(k));
    const pObjs = players.map((id) => data.players.find((p) => same(p.player_id, id))).filter(Boolean);
    const issues = tour ? bEligibility(tour, f.event, pObjs) : entryProblems(data, f.event, players).map((i) => ({ player: null, issue: i, hard: true }));
    const autoName = players.map((id) => pname(data, id)).join(' / ');
    const pOpts = data.players.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: [p.gender, p.club].filter(Boolean).join(' · ') }));
    const submit = async () => {
      if (players.length < 1) return Alert.alert('Players', team ? 'Add at least one player (others can join with the code).' : doubles ? 'Pick at least player 1 (the partner can join with the code).' : 'Pick the player.');
      if (tour && !team && !allowed.some(([k]) => k === f.event)) return Alert.alert('Event', `${tour.tournament_name} runs: ${eventsOf(tour).join(', ')}.`);
      if (doubles && f.p1 === f.p2) return Alert.alert('Players', 'Pick two different players.');
      if (tour) {
        const reg = registrationState(data as any, tour);
        if (!reg.open) return Alert.alert('Registration closed', reg.reason);
        // BWF: one entry per player per event (a player can't enter the same event with two partners)
        const evOf = (t: any) => (t.entry_type === 'team' ? 'TEAM' : t.event || eventsOf(tour)[0]);
        const mineEv = team ? 'TEAM' : f.event;
        const clash = data.teams.filter((t) => same(t.tournament_id, tour.tournament_id) && !['rejected', 'withdrawn'].includes(t.status) && evOf(t) === mineEv)
          .flatMap((t) => list(t.player_ids).filter((pid) => players.includes(pid)).map((pid) => `${pname(data, pid)} is already entered (${t.team_name})`));
        if (clash.length) return Alert.alert('Already entered in this event', clash.join('\n'));
      }
      const probs = issues.filter((i) => i.hard).map((i) => (i.player ? `${i.player.player_name}: ${i.issue}` : i.issue));
      const doIt = async () => {
        setBusy(true);
        const org = tour ? perms.isOrganiser(tour) : false;
        const row = await api.add('badminton', 'teams', {
          team_name: (f.team_name ?? '').trim() || autoName, entry_type: f.entry_type, event: f.event, player_ids: players.join(','),
          tournament_id: tour ? Number(tour.tournament_id) : '', status: tour && !org ? 'pending' : 'approved', created_at: today(), club: f.club ?? '',
          ...(f.entry_type === 'singles' ? {} : { join_code: newJoinCode() }),
        }).catch((e: any) => { Alert.alert('Could not create', e?.message ?? String(e)); return null; });
        setBusy(false);
        if (row?.team_id != null) go({ name: 'entry', teamId: row.team_id });
      };
      if (probs.length) Alert.alert('Not eligible', probs.join('\n'), [{ text: 'Cancel', style: 'cancel' }, { text: 'Create anyway', onPress: doIt }]);
      else doIt();
    };
    return (
      <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ flex: 1, color: C.text, fontFamily: F.m }}>Partner or team already created? Join with its code.</Text>
          <Btn title="Join with code" variant="secondary" onPress={openJoin} />
        </Panel>
        <Panel style={{ gap: 12 }}>
          <Select label="Type" value={f.entry_type} onChange={(v) => v && setF({ ...f, entry_type: v, event: v === 'team' ? 'OPEN' : v === 'singles' ? (isDoublesEvent(f.event) ? 'OPEN' : f.event) : (isDoublesEvent(f.event) ? f.event : 'MD'), p2: '' })} options={[{ value: 'singles', label: 'Singles (1 player)' }, { value: 'doubles', label: 'Doubles pair (2 players)' }, { value: 'team', label: 'Team (club squad for team ties)' }]} />
          {!team && <Select label="Event" value={f.event} onChange={(v) => v && setF({ ...f, event: v })} options={allowed.map(([value, label]) => ({ value, label }))} empty="This tournament doesn't run an event of this type." />}
          {team && (
            <>
              <SearchSelect label={`Add players (${members.length})`} placeholder="Search player" value="" onChange={(v) => v && !members.includes(v) && setF({ ...f, members: [...members, v].join(',') })} options={pOpts.filter((o) => !members.includes(o.value))} listWhenEmpty={false} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {members.map((id) => <Pressable key={id} onPress={() => setF({ ...f, members: members.filter((m) => m !== id).join(',') })} style={x.member}><Text style={{ color: C.text, fontFamily: F.sb }}>{pname(data, id)} ✕</Text></Pressable>)}
              </View>
              <Muted>A team plays ties made of singles and doubles rubbers; the players for each rubber are picked when it starts.</Muted>
            </>
          )}
          {!team && <SearchSelect label={doubles ? 'Player 1' : 'Player'} placeholder="Search player" value={f.p1 ?? ''} onChange={(v) => setF({ ...f, p1: v })} options={pOpts} listWhenEmpty={false} empty="Add players first (Players → Add player)." />}
          {doubles && <SearchSelect label="Player 2 (partner; or leave empty and share the code)" placeholder="Search player" value={f.p2 ?? ''} onChange={(v) => setF({ ...f, p2: v })} options={pOpts.filter((o) => o.value !== f.p1)} listWhenEmpty={false} />}
          <Field label="Name (optional)" value={f.team_name ?? ''} onChangeText={(v) => setF({ ...f, team_name: v })} placeholder={autoName || (doubles ? 'e.g. Sai / Arjun' : 'Player name')} />
          <Field label="Club / academy (optional)" value={f.club ?? ''} onChangeText={(v) => setF({ ...f, club: v })} />
          <SearchSelect label="Enter a tournament (optional)" placeholder="Search tournament" value={f.tid ?? ''} onChange={(v) => setF({ ...f, tid: v })} options={data.tournaments.filter((t) => registrationState(data as any, t).open).map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournament is open for entries." />
          {tour && !perms.isOrganiser(tour) && <Muted>The organiser approves tournament entries.</Muted>}
          {issues.map((i, k) => <Text key={k} style={{ color: i.hard ? C.danger : C.warn, fontFamily: F.r }}>{i.hard ? '⚠' : '•'} {i.player ? `${i.player.player_name}: ` : ''}{i.issue}</Text>)}
        </Panel>
        <Btn title={busy ? 'Creating…' : 'Create'} disabled={busy} onPress={submit} />
        {f.entry_type !== 'singles' && <Muted>A pair or team gets a code: your partner / teammates can join with it.</Muted>}
      </ScrollView>
      {joinSheet}
      </View>
    );
  }

  const shown = data.teams.filter((t) => (tournamentId == null || same(t.tournament_id, tournamentId)) && matches(q, t.team_name, t.club, ...list(t.player_ids).map((id) => pname(data, id))));
  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search team, pair, player or club" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn title="New team / pair" onPress={() => go({ name: 'entries', create: true, tournamentId })} style={{ flex: 1 }} />
        <Btn title="Join with code" variant="secondary" onPress={openJoin} style={{ flex: 1 }} />
      </View>
      <Panel style={{ paddingVertical: 4 }}>
        {shown.length === 0 && <View style={{ padding: 12 }}><Muted>{q.trim() ? `Nothing matches “${q.trim()}”.` : 'No teams or pairs yet.'}</Muted></View>}
        {shown.map((t, i) => <ListRow key={t.team_id} first={i === 0} icon={t.entry_type === 'team' ? 'mci:account-group' : t.entry_type === 'doubles' ? 'users' : 'user'} title={t.team_name} subtitle={[EVENTS.find(([k]) => k === t.event)?.[1], list(t.player_ids).map((id) => pname(data, id)).join(' & '), t.entry_type === 'doubles' && list(t.player_ids).length < 2 ? 'waiting for partner' : '', t.status === 'pending' ? 'awaiting approval' : ''].filter(Boolean).join(' · ')} onPress={() => go({ name: 'entry', teamId: t.team_id })} />)}
      </Panel>
    </ScrollView>
    {joinSheet}
    </View>
  );
}

/** One entry: players, record, matches, tournament; rename / delete. */
export function BadmintonEntry({ teamId, go, onDeleted }: { teamId: any; go: (r: BRoute) => void; onDeleted: () => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [name, setName] = useState<string | null>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.teams.find((y) => same(y.team_id, teamId));
    if (!t) return null;
    const sums = allSummariesB(data).filter((s) => s.match.parent_tie == null && (same(s.first.id, teamId) || same(s.second.id, teamId))).sort(byRecentB);
    const done = sums.filter((s) => s.status === 'finished' && s.winnerId != null);
    return { t, sums, won: done.filter((s) => same(s.winnerId, teamId)).length, lost: done.filter((s) => !same(s.winnerId, teamId)).length };
  }, [data, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This entry no longer exists.</Muted></Panel></ScrollView>;
  const { t } = view;
  const tour = data.tournaments.find((y) => same(y.tournament_id, t.tournament_id));
  const canEdit = perms.isManager(t) || perms.admin;
  return (
    <ScrollView contentContainerStyle={x.page}>
      <View style={x.hero}>
        <Text style={x.hName}>{t.team_name}</Text>
        <Text style={x.hMeta}>{[t.entry_type === 'team' ? 'Team' : t.entry_type === 'doubles' ? 'Doubles pair' : 'Singles', EVENTS.find(([k]) => k === t.event)?.[1], t.club, tour?.tournament_name].filter(Boolean).join(' · ')}</Text>
        {t.status === 'pending' && <Text style={{ color: '#FCD34D', fontFamily: F.sb }}>Awaiting tournament approval</Text>}
        <View style={{ flexDirection: 'row' }}>
          {[[view.won + view.lost, 'Played'], [view.won, 'Won'], [view.lost, 'Lost'], [view.won + view.lost ? `${Math.round((view.won / (view.won + view.lost)) * 100)}%` : '–', 'Win rate']].map(([v, l]) => (
            <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={x.hNum}>{v}</Text><Text style={x.hMeta}>{l}</Text></View>
          ))}
        </View>
      </View>
      <Text style={x.h}>Players</Text>
      <Panel style={{ paddingVertical: 4 }}>
        {list(t.player_ids).map((id, i) => {
          const p = data.players.find((y) => same(y.player_id, id));
          return (
            <Pressable key={id} onPress={() => go({ name: 'player', playerId: id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
              <Avatar name={p?.player_name ?? '?'} uri={p?.profile_image} size={40} />
              <View style={{ flex: 1 }}><Text style={x.name}>{p?.player_name ?? `Player ${id}`}</Text><Muted>{[p?.handedness && `${p.handedness}-handed`, p?.position].filter(Boolean).join(' · ') || ' '}</Muted></View>
              <Icon name="chevron-right" size={18} color={C.sub} />
            </Pressable>
          );
        })}
      </Panel>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Matches" variant="secondary" onPress={() => go({ name: 'matches', teamId })} style={{ flex: 1 }} />
        {tour && <Btn title="Tournament" variant="secondary" onPress={() => go({ name: 'tournament', tournamentId: tour.tournament_id })} style={{ flex: 1 }} />}
      </View>
      <Text style={x.h}>Recent matches</Text>
      <Panel style={{ paddingVertical: 4 }}>
        {view.sums.length === 0 && <View style={{ padding: 12 }}><Muted>No matches yet.</Muted></View>}
        {view.sums.slice(0, 8).map((s, i) => (
          <Pressable key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={[x.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <View style={{ flex: 1 }}><Text style={x.name}>{s.first.name} {s.status !== 'upcoming' ? `${s.first.score}-${s.second.score}` : 'v'} {s.second.name}</Text><Muted>{bResultText(data, s)}</Muted></View>
          </Pressable>
        ))}
      </Panel>
      {t.entry_type !== 'singles' && canEdit && (
        <Panel style={{ gap: 8 }}>
          <Text style={x.name}>Invite {t.entry_type === 'doubles' ? 'your partner' : 'teammates'}</Text>
          {t.join_code ? (<>
            <Text style={{ color: C.text, fontFamily: F.xb, fontSize: 22, letterSpacing: 2 }}>{t.join_code}</Text>
            <Btn title="Share invite link" onPress={() => shareJoinLink('badminton', 'player', teamId, t.team_name, t.join_code)} />
            <Btn title="Share code only" variant="secondary" onPress={() => Share.share({ message: `Join ${t.team_name} (badminton) on SportsHub: Pairs / teams → Join with code → ${t.join_code}` })} />
            <Btn title="Join requests" variant="secondary" onPress={openInbox} />
            <Muted>The link sends you a request to approve; the code joins straight away.</Muted>
          </>) : <Btn title="Create invite code" variant="secondary" onPress={async () => { if (await attempt(() => api.update('badminton', 'teams', Number(teamId), { join_code: newJoinCode() }))) reload(); }} />}
          {t.entry_type === 'doubles' && list(t.player_ids).length >= 2 && <Muted>The pair is complete.</Muted>}
        </Panel>
      )}
      {canEdit && (
        <Panel style={{ gap: 8 }}>
          <Field label="Rename" value={name ?? t.team_name} onChangeText={setName} />
          {name != null && name.trim() && name !== t.team_name && <Btn title="Save name" variant="secondary" onPress={async () => { if (await attempt(() => api.update('badminton', 'teams', Number(teamId), { team_name: name.trim() }))) { setName(null); reload(); } }} />}
          <Btn title="Delete" variant="danger" onPress={() => confirmDelete(t.team_name, async () => { if (await attempt(() => api.remove('badminton', 'teams', Number(teamId)))) onDeleted(); })} />
        </Panel>
      )}
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  h: { color: C.text, fontFamily: F.b, fontSize: 18, marginTop: 4 },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 10 },
  hName: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  hMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  hNum: { color: '#fff', fontFamily: F.xb, fontSize: 22 },
  member: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: K.soft, borderWidth: 1, borderColor: '#A5F3FC' },
});
