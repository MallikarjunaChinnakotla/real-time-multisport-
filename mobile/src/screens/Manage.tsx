import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { api, same, today } from '../api';
import { Sport } from '../sports';
import { getMe, getPref, setPref } from '../storage';
import TournamentForm, { emptyTour, tourError, tourPayload, type TourDraft } from './cricket/TournamentForm';
import { playerCode, roleLabel } from '../cricketData';
import PlayerForm, { draftError, draftToRecord, emptyDraft, samePhone, type PlayerDraft } from './cricket/PlayerForm';
import { attempt, Btn, C, Card, confirmDelete, DateField, F, Field, Item, matches, Muted, Page, s, SearchBar, SearchSelect, Select, Status, useLoader } from '../ui';
import TournamentCard, { tournamentOption, tournamentStatus } from './TournamentCard';

type P = { sport: Sport };

const need = (ok: boolean, msg: string) => {
  if (!ok) Alert.alert('Missing details', msg);
  return ok;
};

/** IDs of tournaments created on this phone (there are no accounts, so "mine" = made on this device). */
const myKey = (sportId: string) => `${sportId}.myTournaments`;

/**
 * Tournaments. mode 'browse' = search + Ongoing / Upcoming / Past (no create form);
 * 'create' = only the create form; 'both' (other sports) = form + recent list.
 */
export function Tournaments({ sport, onManage, mode = 'both' }: P & { onManage?: (t: any) => void; mode?: 'browse' | 'create' | 'both' }) {
  const [tq, setTq] = useState('');
  const [cat, setCat] = useState<'' | 'Ongoing' | 'Upcoming' | 'Completed'>('');
  const { data, loading, error, reload } = useLoader(
    async () => ({
      tournaments: await api.list(sport.id, 'tournaments'),
      teams: await api.list(sport.id, 'teams'),
      matches: await api.list(sport.id, 'matches'),
    }),
    [sport.id],
  );
  const [mine, setMine] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(today());
  const [location, setLocation] = useState('');
  const [saving, setSaving] = useState(false);
  const cricket = sport.id === 'cricket';
  const [draft, setDraft] = useState<TourDraft>(emptyTour());

  useEffect(() => {
    getPref(myKey(sport.id)).then((v) => {
      try { setMine(v ? JSON.parse(v) : []); } catch { setMine([]); }
    });
    if (cricket) getMe().then((me) => me.name && setDraft((d) => (d.organizer ? d : { ...d, organizer: me.name })));
  }, [sport.id, cricket]);

  /** Cricket: the full tournament form. */
  const addCricket = async () => {
    const err = tourError(draft);
    if (err) return Alert.alert('Check the details', err);
    setSaving(true);
    try {
      const created = await api.add(sport.id, 'tournaments', { ...tourPayload(draft), created_at: today() });
      if (created?.tournament_id != null) {
        const next = [String(created.tournament_id), ...mine.filter((x) => x !== String(created.tournament_id))].slice(0, 50);
        setMine(next);
        setPref(myKey(sport.id), JSON.stringify(next));
        setDraft(emptyTour(draft.organizer));
        reload();
        if (onManage) onManage(created);
      }
    } catch (e: any) {
      Alert.alert('Something went wrong', e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const add = async () => {
    if (!need(!!(name && start && end && location), 'Fill in name, dates and location.')) return;
    if (!need(end >= start, 'The end date must be on or after the start date.')) return;
    setSaving(true);
    try {
      const created = await api.add(sport.id, 'tournaments', {
        tournament_name: name, start_date: start, end_date: end, location, created_at: today(),
      });
      if (created?.tournament_id != null) {
        const next = [String(created.tournament_id), ...mine.filter((x) => x !== String(created.tournament_id))].slice(0, 50);
        setMine(next);
        setPref(myKey(sport.id), JSON.stringify(next));
      }
      setName('');
      setLocation('');
      reload();
    } catch (e: any) {
      Alert.alert('Something went wrong', e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = (t: any) =>
    confirmDelete(t.tournament_name, () => attempt(() => api.remove(sport.id, 'tournaments', t.tournament_id)).then(reload));

  // Newest first (IDs grow as tournaments are created). Prefer the ones made on this phone.
  // Private tournaments are only listed on the phone that created them.
  const newest = [...(data?.tournaments ?? [])]
    .filter((t) => t.visibility !== 'private' || mine.includes(String(t.tournament_id)))
    .sort((a, b) => Number(b.tournament_id) - Number(a.tournament_id));
  const myOnes = newest.filter((t) => mine.includes(String(t.tournament_id)));
  const recent = (myOnes.length ? myOnes : newest).slice(0, 3);
  const manage = (t: any) => (onManage ? onManage(t) : undefined);

  // ---------- Browse: search + categories ----------
  if (mode === 'browse') {
    const found = newest.filter((t) => matches(tq, t.tournament_name, t.location, t.organizer, t.grounds));
    const byCat = { Ongoing: [] as any[], Upcoming: [] as any[], Completed: [] as any[] };
    found.forEach((t) => byCat[tournamentStatus(t)].push(t));
    byCat.Ongoing.sort((a, b) => String(a.end_date ?? '').localeCompare(String(b.end_date ?? '')));     // ending soonest first
    byCat.Upcoming.sort((a, b) => String(a.start_date ?? '').localeCompare(String(b.start_date ?? ''))); // starting soonest first
    byCat.Completed.sort((a, b) => String(b.end_date ?? '').localeCompare(String(a.end_date ?? '')));   // most recent first
    const active = cat || (byCat.Ongoing.length ? 'Ongoing' : byCat.Upcoming.length ? 'Upcoming' : 'Completed');
    const shown = byCat[active];
    const tabs: [typeof active, string][] = [['Ongoing', 'Ongoing'], ['Upcoming', 'Upcoming'], ['Completed', 'Past']];
    return (
      <Page>
        <SearchBar value={tq} onChange={setTq} placeholder="Search tournaments by name, city or organiser" />
        <View style={{ flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 }}>
          {tabs.map(([k, label]) => (
            <Pressable key={k} onPress={() => setCat(k)} style={{ flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center', backgroundColor: active === k ? C.primary : 'transparent' }}>
              <Text style={{ fontFamily: F.b, color: active === k ? C.onPrimary : C.sub }}>{label} ({byCat[k].length})</Text>
            </Pressable>
          ))}
        </View>
        <Status loading={loading} error={error} onRetry={reload} />
        {data && shown.length === 0 && (
          <Muted>{tq.trim() ? `No ${active === 'Completed' ? 'past' : active.toLowerCase()} tournament matches “${tq.trim()}”.` : `No ${active === 'Completed' ? 'past' : active.toLowerCase()} tournaments.`}</Muted>
        )}
        {data && shown.map((t) => (
          <TournamentCard key={t.tournament_id} t={t} teams={data.teams} matches={data.matches} showFormat={cricket} onManage={() => manage(t)} onDelete={() => remove(t)} />
        ))}
      </Page>
    );
  }

  return (
    <Page>
      {cricket ? (
        <Card title="Create tournament">
          <TournamentForm value={draft} onChange={setDraft} />
          <Btn title={saving ? 'Creating…' : 'Create tournament'} disabled={saving} onPress={addCricket} />
        </Card>
      ) : (
        <Card title="Add tournament">
          <Field label="Name" value={name} onChangeText={setName} placeholder="Summer Cup" />
          <DateField label="Start date" value={start} onChange={(v) => { setStart(v); if (end < v) setEnd(v); }} />
          <DateField label="End date" value={end} onChange={setEnd} minimumDate={start} />
          <Field label="Location" value={location} onChangeText={setLocation} placeholder="City stadium" />
          <Btn title={saving ? 'Adding…' : 'Add tournament'} disabled={saving} onPress={add} />
        </Card>
      )}
      <Status loading={loading} error={error} onRetry={reload} />
      {mode === 'both' && data && recent.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 8 }}>
            <Text style={s.cardTitle}>{myOnes.length ? 'Recently created' : 'Newest tournaments'}</Text>
            <Muted>Latest {recent.length}</Muted>
          </View>
          {recent.map((t) => (
            <TournamentCard
              key={t.tournament_id}
              t={t}
              teams={data.teams}
              matches={data.matches}
              showFormat={sport.id === 'cricket'}
              onManage={() => manage(t)}
              onDelete={() => remove(t)}
            />
          ))}
        </>
      )}
      {mode === 'both' && data && newest.length > 3 && (
        <Card title={`All tournaments (${newest.length})`}>
          {newest.map((t) => (
            <Item
              key={t.tournament_id}
              title={t.tournament_name}
              subtitle={`${t.start_date ?? ''} → ${t.end_date ?? ''}${t.location ? ' · ' + t.location : ''}`}
              onPress={onManage ? () => manage(t) : undefined}
              onDelete={() => remove(t)}
            />
          ))}
        </Card>
      )}
      {mode === 'both' && data && newest.length === 0 && <Muted>No tournaments yet — add your first one above.</Muted>}
    </Page>
  );
}

export function Teams({ sport, initialTournamentId }: P & { initialTournamentId?: any }) {
  const { data, loading, error, reload } = useLoader(
    async () => ({ tournaments: await api.list(sport.id, 'tournaments'), teams: await api.list(sport.id, 'teams') }),
    [sport.id],
  );
  const [tid, setTid] = useState(initialTournamentId != null ? String(initialTournamentId) : '');
  const [name, setName] = useState('');

  const add = async () => {
    if (!need(!!(tid && name), 'Pick a tournament and enter a team name.')) return;
    if (await attempt(() => api.add(sport.id, 'teams', { team_name: name, tournament_id: Number(tid) }))) {
      setName('');
      reload();
    }
  };

  const tName = (id: any) => data?.tournaments.find((t) => same(t.tournament_id, id))?.tournament_name ?? `#${id}`;
  const [tq, setTq] = useState('');
  // Picking a tournament also filters the list below; the search box filters by team or tournament name.
  const shownTeams = (data?.teams ?? []).filter(
    (t) => (!tid || same(t.tournament_id, tid)) && matches(tq, t.team_name, tName(t.tournament_id), t.team_id),
  );

  return (
    <Page>
      <Status loading={loading} error={error} onRetry={reload} />
      {data && (
        <>
          <Card title="Add team">
            <SearchSelect
              label="Tournament (ongoing only)"
              placeholder="Search tournament name or city"
              value={tid}
              onChange={setTid}
              options={data.tournaments.filter((t) => tournamentStatus(t) === 'Ongoing').map(tournamentOption)}
              empty="No tournament is ongoing right now — teams can only join an ongoing tournament."
            />
            <Field label="Team name" value={name} onChangeText={setName} placeholder="Tigers" />
            <Btn title="Add team" onPress={add} />
          </Card>
          <Card title={tid ? `Teams · ${tName(tid)} (${shownTeams.length})` : `Teams (${shownTeams.length})`}>
            <SearchBar value={tq} onChange={setTq} placeholder="Search teams" />
            {shownTeams.length === 0 && <Muted>{tq ? 'No team matches your search.' : 'No teams yet.'}</Muted>}
            {shownTeams.map((t) => (
              <Item
                key={t.team_id}
                title={t.team_name}
                subtitle={tName(t.tournament_id)}
                onDelete={() => confirmDelete(t.team_name, () => attempt(() => api.remove(sport.id, 'teams', t.team_id)).then(reload))}
              />
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}

export function Players({ sport, initialTeamId, onOpen, onCompare }: P & { initialTeamId?: any; onOpen?: (playerId: any) => void; onCompare?: () => void }) {
  const { data, loading, error, reload } = useLoader(
    async () => ({
      teams: await api.list(sport.id, 'teams'),
      players: await api.list(sport.id, 'players'),
      tournaments: await api.list(sport.id, 'tournaments'),
    }),
    [sport.id],
  );
  const [teamId, setTeamId] = useState(initialTeamId != null ? String(initialTeamId) : '');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(''); // last confirmation message
  const [pq, setPq] = useState('');
  const [draft, setDraft] = useState<PlayerDraft>(emptyDraft());
  const [lastAdded, setLastAdded] = useState<any>(null); // cricket: the player just registered (for the invite)
  const cricket = sport.id === 'cricket';

  const teamName = (id: any) => data?.teams.find((t) => same(t.team_id, id))?.team_name ?? `#${id}`;
  const squadSize = (id: any) => (data?.players ?? []).filter((p) => same(p.team_id, id)).length;

  const pickTeam = (v: string) => { setTeamId(v); setAdded(''); setLastAdded(null); };

  /** Cricket: register with the full form. The mobile number is the key: a number already used elsewhere is the same person. */
  const addCricket = async () => {
    if (!need(!!teamId, 'Pick a team first.')) return;
    const err = draftError(draft, data?.players ?? [], undefined, teamId);
    if (err) return Alert.alert('Check the details', err);
    // Tournament squad limit (players per team).
    const tm = data?.teams.find((x) => same(x.team_id, teamId));
    const cap = Number(data?.tournaments.find((x) => same(x.tournament_id, tm?.tournament_id))?.players_per_team) || 0;
    if (cap && squadSize(teamId) >= cap) return Alert.alert('Squad full', `${teamName(teamId)} already has ${cap} players (tournament limit).`);
    const other = (data?.players ?? []).find((p) => samePhone(p.phone_number, draft.phone_number));
    const go = async () => {
      setSaving(true);
      let row: any = null;
      const ok = await attempt(async () => { row = await api.add(sport.id, 'players', { ...draftToRecord(draft), team_id: Number(teamId) }); });
      setSaving(false);
      if (!ok) return;
      setAdded(`${draft.player_name.trim()} added to ${teamName(teamId)}`);
      setLastAdded(row);
      setDraft(emptyDraft());
      reload();
    };
    if (other) {
      Alert.alert('Mobile already registered', `${other.player_name} (${playerCode(other.player_id)}, ${teamName(other.team_id)}) uses this number. Add them to ${teamName(teamId)} too?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Add', onPress: go },
      ]);
    } else go();
  };
  const inviteAdded = () => lastAdded && Share.share({
    message: `Hi ${String(lastAdded.player_name).split(' ')[0]}! You've been added to ${teamName(lastAdded.team_id)} on SportsHub.
Your Player ID: ${playerCode(lastAdded.player_id)}.`,
  });

  const add = async () => {
    if (!need(!!(teamId && name.trim()), 'Pick a team and enter a player name.')) return;
    setSaving(true);
    const ok = await attempt(() =>
      api.add(sport.id, 'players', { player_name: name.trim(), team_id: Number(teamId), role, phone_number: phone, profile_image: '' }),
    );
    setSaving(false);
    if (ok) {
      setAdded(`${name.trim()} added to ${teamName(teamId)}`);
      setName('');
      setRole('');
      setPhone('');
      reload();
    }
  };

  // No full list: players only appear while searching (name, team, role or phone).
  const found = pq.trim()
    ? (data?.players ?? []).filter((p) => matches(pq, p.player_name, teamName(p.team_id), p.role, p.phone_number, cricket ? playerCode(p.player_id) : '')).slice(0, 20)
    : [];

  return (
    <Page>
      <Status loading={loading} error={error} onRetry={reload} />
      {data && (
        <>
          <Card title="Add player">
            <SearchSelect
              label="1. Team"
              placeholder="Search team name"
              value={teamId}
              onChange={pickTeam}
              listWhenEmpty={false}
              options={data.teams.map((t) => ({
                value: String(t.team_id),
                label: t.team_name,
                sub: [data.tournaments.find((x) => same(x.tournament_id, t.tournament_id))?.tournament_name, `${squadSize(t.team_id)} players`].filter(Boolean).join(' · '),
              }))}
              empty="Add a team first."
            />
            {teamId ? (
              <>
                {cricket ? (
                  <>
                    <PlayerForm value={draft} onChange={(v) => { setDraft(v); setAdded(''); }} players={data.players} />
                    <Btn title={saving ? 'Adding…' : 'Add player'} disabled={saving || !draft.player_name.trim()} onPress={addCricket} />
                  </>
                ) : (
                  <>
                    <Field label="2. Player name" value={name} onChangeText={(v) => { setName(v); setAdded(''); }} placeholder="Arjun Reddy" />
                    <Field label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
                    <Btn title={saving ? 'Adding…' : 'Add player'} disabled={saving || !name.trim()} onPress={add} />
                  </>
                )}
                {added ? <Text style={{ color: C.success, fontFamily: F.sb }}>✓ {added}{lastAdded ? ` · ID ${playerCode(lastAdded.player_id)}` : ''} · {squadSize(teamId)} players now</Text> : null}
                {lastAdded ? (
                  <View style={s.row}>
                    <Btn title="Send invite" variant="secondary" onPress={inviteAdded} style={{ flex: 1 }} />
                    {onOpen ? <Btn title="Open profile" variant="secondary" onPress={() => onOpen(lastAdded.player_id)} style={{ flex: 1 }} /> : null}
                  </View>
                ) : null}
              </>
            ) : null}
          </Card>

          {cricket && onCompare ? <Btn title="Compare two players" variant="secondary" onPress={onCompare} /> : null}
          <Card title="Find a player">
            <SearchBar value={pq} onChange={setPq} placeholder={cricket ? 'Search by name or Player ID (CR-P-…)' : 'Search by name, team or role'} />
            {!pq.trim() && <Muted>Type a name to find a player.</Muted>}
            {pq.trim() && found.length === 0 && <Muted>No player matches your search.</Muted>}
            {found.map((p) => (
              <Item
                key={p.player_id}
                title={p.player_name}
                subtitle={[cricket ? playerCode(p.player_id) : '', teamName(p.team_id), cricket ? roleLabel(p.role) : p.role].filter(Boolean).join(' · ')}
                onPress={onOpen ? () => onOpen(p.player_id) : undefined}
                onDelete={() => confirmDelete(p.player_name, () => attempt(() => api.remove(sport.id, 'players', p.player_id)).then(reload))}
              />
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}

export function Matches({ sport, initialTournamentId, teamId }: P & { initialTournamentId?: any; teamId?: any }) {
  const { data, loading, error, reload } = useLoader(
    async () => ({
      tournaments: await api.list(sport.id, 'tournaments'),
      teams: await api.list(sport.id, 'teams'),
      matches: await api.list(sport.id, 'matches'),
    }),
    [sport.id],
  );
  const [tid, setTid] = useState(initialTournamentId != null ? String(initialTournamentId) : '');
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [date, setDate] = useState(today());
  const [venue, setVenue] = useState('');
  const [overs, setOvers] = useState('20');

  const teamName = (id: any) => data?.teams.find((t) => same(t.team_id, id))?.team_name ?? `#${id}`;
  const tTeams = (data?.teams ?? []).filter((t) => same(t.tournament_id, tid));
  const teamOpts = tTeams.map((t) => ({ value: String(t.team_id), label: t.team_name }));
  // Picking a tournament also filters the list below to its fixtures.
  const shownMatches = (data?.matches ?? []).filter(
    (m) => (!tid || same(m.tournament_id, tid)) && (teamId == null || same(m.team1_id, teamId) || same(m.team2_id, teamId)),
  );

  const add = async () => {
    if (!need(!!(tid && t1 && t2 && date && venue), 'Fill in tournament, both teams, date and venue.')) return;
    if (!need(t1 !== t2, 'Pick two different teams.')) return;
    const payload: any = { tournament_id: Number(tid), team1_id: Number(t1), team2_id: Number(t2), match_date: date, venue };
    if (sport.id === 'cricket') payload.overs_per_innings = Number(overs) || 20;
    if (await attempt(() => api.add(sport.id, 'matches', payload))) {
      setT1('');
      setT2('');
      setVenue('');
      reload();
    }
  };

  return (
    <Page>
      <Status loading={loading} error={error} onRetry={reload} />
      {data && (
        <>
          <Card title="Schedule match">
            <SearchSelect
              label="Tournament"
              placeholder="Search tournament name or city"
              value={tid}
              onChange={(v) => { setTid(v); setT1(''); setT2(''); }}
              options={data.tournaments.map(tournamentOption)}
              empty="Add a tournament first."
            />
            {tid ? (
              <>
                <Select label="Team 1" value={t1} onChange={setT1} options={teamOpts} empty="This tournament has no teams yet." />
                <Select label="Team 2" value={t2} onChange={setT2} options={teamOpts.filter((o) => o.value !== t1)} empty="This tournament has no teams yet." />
              </>
            ) : null}
            <DateField label="Date" value={date} onChange={setDate} />
            <Field label="Venue" value={venue} onChangeText={setVenue} />
            {sport.id === 'cricket' && <Field label="Overs per innings" value={overs} onChangeText={setOvers} keyboardType="number-pad" />}
            <Btn title="Schedule match" onPress={add} />
          </Card>
          <Card title={tid ? `Fixtures · ${data.tournaments.find((t) => same(t.tournament_id, tid))?.tournament_name ?? ''}` : `Matches (${data.matches.length})`}>
            {shownMatches.length === 0 && <Muted>No matches yet.</Muted>}
            {shownMatches.map((m) => (
              <Item
                key={m.match_id}
                title={`${teamName(m.team1_id)} vs ${teamName(m.team2_id)}`}
                subtitle={`#${m.match_id} · ${m.match_date ?? ''}${m.venue ? ' · ' + m.venue : ''}`}
                onDelete={() => confirmDelete(`match #${m.match_id}`, () => attempt(() => api.remove(sport.id, 'matches', m.match_id)).then(reload))}
              />
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}
