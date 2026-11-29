import { openInbox, shareJoinLink } from '../../invite';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { bannedIn, bEligibility, bPlayerStats, bResultText, bRulesSummary, bTeamName, EVENTS, eventsOf, isDoublesEvent, rubbersOf, TIE_FORMATS, winPct } from '../../badminton';
import { addFixture, allSummariesB, bStandings, bTablesFn, bTournamentReport, eventRules, forEvent, loadBadminton, shareCsv, thirdPlaceMatch } from '../../badmintonData';
import { addToIdList, getIdList, getMe } from '../../storage';
import { autoGroups, bracket, formatOfTournament, groupCount, groupsOf, leagueFixtures, nextKnockoutMatches, registrationState, tournamentProgress, tournamentTeams, TOUR_FORMATS, tourFormatLabel } from '../../tournament';
import { attempt, Btn, C, confirmDelete, DateField, F, Field, matches, Muted, SearchBar, Select, Sheet, Status, TEAL as K, TIGHT, useLoader } from '../../ui';
import TournamentCard, { longDate, tournamentStatus } from '../TournamentCard';
import { Icon, Panel } from '../cricket/parts';
import { pickPhoto } from '../cricket/PlayerForm';
import { Avatar } from '../cricket/TeamDetails';
import type { BRoute } from './BadmintonHub';

const MINE = 'badminton.myTournaments';
type Draft = Record<string, string>;
const emptyDraft = (organizer = ''): Draft => ({
  tournament_name: '', logo: '', organizer, start_date: today(), end_date: today(), location: '', grounds: '', tournament_format: 'knockout',
  groups: '1', legs: '1', qualifiers: '', team_count: '', reg_fee: '', reg_deadline: '', visibility: 'public', rules_text: '',
  event: 'MS', events: 'MS', match_type: 'singles', games_per_match: '3', points_per_game: '21', deuce: 'Yes', age_category: 'Open',
  team_event: 'No', tie_format: 'bo3', third_place: 'No', challenges: 'No',
});
const opts = (xs: [string, string][]) => xs.map(([value, label]) => ({ value, label }));

/** Tournaments: browse (search + ongoing / upcoming / past) or create. */
export function BadmintonTournaments({ create, go }: { create?: boolean; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const [mine, setMine] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'' | 'Ongoing' | 'Upcoming' | 'Completed'>('');
  const [d0, setD0] = useState<Draft>(emptyDraft());
  const [saving, setSaving] = useState(false);
  useEffect(() => { getIdList(MINE).then(setMine); getMe().then((me) => me.name && setD0((d) => ({ ...d, organizer: d.organizer || me.name }))); }, []);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  if (create) {
    const set = (p: Draft) => setD0({ ...d0, ...p });
    const submit = async () => {
      if (!d0.tournament_name.trim() || !d0.location.trim()) return Alert.alert('Missing details', 'Enter the name and city.');
      if (d0.end_date < d0.start_date) return Alert.alert('Dates', 'The end date must be on or after the start date.');
      if (d0.tournament_format !== 'knockout' && Number(d0.groups) > 1 && d0.team_count && Number(d0.team_count) < Number(d0.groups) * 2) return Alert.alert('Groups', `${d0.groups} groups need at least ${Number(d0.groups) * 2} entries.`);
      setSaving(true);
      try {
        const nums = ['groups', 'legs', 'qualifiers', 'team_count', 'games_per_match', 'points_per_game'];
        const body: any = {};
        Object.entries(d0).forEach(([k, v]) => { body[k] = nums.includes(k) ? (v === '' ? '' : Number(v)) : String(v).trim(); });
        const row = await api.add('badminton', 'tournaments', { ...body, created_at: today() });
        if (row?.tournament_id != null) { setMine(await addToIdList(MINE, row.tournament_id)); go({ name: 'tournament', tournamentId: row.tournament_id }); }
      } catch (e: any) { Alert.alert('Could not create', e?.message ?? String(e)); } finally { setSaving(false); }
    };
    return (
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ gap: 12 }}>
          <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ logo: u }); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={d0.tournament_name || 'T'} uri={d0.logo} size={60} /><Muted>Tap to upload a logo</Muted>
          </Pressable>
          <Field label="Tournament name *" value={d0.tournament_name} onChangeText={(v) => set({ tournament_name: v })} placeholder="City Open Badminton" />
          <Field label="Organizer" value={d0.organizer} onChangeText={(v) => set({ organizer: v })} />
          <DateField label="Start date" value={d0.start_date} onChange={(v) => set({ start_date: v, end_date: d0.end_date < v ? v : d0.end_date })} />
          <DateField label="End date" value={d0.end_date} onChange={(v) => set({ end_date: v })} minimumDate={d0.start_date} />
          <Field label="City *" value={d0.location} onChangeText={(v) => set({ location: v })} />
          <Field label="Venue / courts (comma separated)" value={d0.grounds} onChangeText={(v) => set({ grounds: v })} placeholder="Court 1, Court 2" />
        </Panel>
        <Text style={x.h}>Event and scoring</Text>
        <Panel style={{ gap: 12 }}>
          <Select label="Entries" value={d0.team_event} onChange={(v) => v && set({ team_event: v })} options={opts([['No', 'Players & pairs (individual events)'], ['Yes', 'Teams (team ties of several rubbers)']])} />
          {d0.team_event === 'Yes' ? (
            <Select label="Tie format" value={d0.tie_format} onChange={(v) => v && set({ tie_format: v })} options={Object.entries(TIE_FORMATS).map(([value, f2]) => ({ value, label: f2.label }))} />
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={{ color: C.sub, fontFamily: F.sb, fontSize: 13 }}>Events (tap to add or remove)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {EVENTS.map(([k, l]) => {
                  const cur = d0.events.split(',').filter(Boolean), on = cur.includes(k);
                  return (
                    <Pressable key={k} onPress={() => { const next = on ? cur.filter((v) => v !== k) : [...cur, k]; if (!next.length) return; set({ events: next.join(','), event: next[0], match_type: next.length === 1 && isDoublesEvent(next[0]) ? 'doubles' : d0.match_type }); }} style={[x.evChip, on && { backgroundColor: K.primary, borderColor: K.primary }]}>
                      <Text style={{ color: on ? '#fff' : C.text, fontFamily: F.sb }}>{l}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Muted>Each event has its own entries, table and draw.</Muted>
            </View>
          )}
          {d0.team_event !== 'Yes' && d0.events === 'OPEN' && <Select label="Singles or doubles" value={d0.match_type} onChange={(v) => v && set({ match_type: v })} options={opts([['singles', 'Singles'], ['doubles', 'Doubles']])} />}
          <Select label="Games per match" value={d0.games_per_match} onChange={(v) => v && set({ games_per_match: v })} options={opts([['1', 'Single game'], ['3', 'Best of 3 games']])} />
          <Select label="Points per game" value={d0.points_per_game} onChange={(v) => v && set({ points_per_game: v })} options={opts([['21', '21 (standard)'], ['15', '15'], ['11', '11']])} />
          <Select label="At 20-all (setting)" value={d0.deuce} onChange={(v) => v && set({ deuce: v })} options={opts([['Yes', 'Win by 2 (max 30)'], ['No', 'First to the target wins']])} />
          <Select label="Age category" value={d0.age_category} onChange={(v) => v && set({ age_category: v })} options={opts([['U-11', 'U-11'], ['U-13', 'U-13'], ['U-15', 'U-15'], ['U-17', 'U-17'], ['U-19', 'U-19'], ['Senior', 'Senior'], ['Veterans', 'Veterans'], ['Open', 'Open']])} />
          <Select label="Instant review (challenges)" value={d0.challenges} onChange={(v) => v && set({ challenges: v })} options={opts([['No', 'Off'], ['Yes', 'On: 2 lost challenges per side per game']])} />
          <Muted>{bRulesSummary(d0)}. Every match in the tournament starts with this; it can be changed for one match at setup.</Muted>
        </Panel>
        <Text style={x.h}>Format</Text>
        <Panel style={{ gap: 12 }}>
          <Select label="Tournament format" value={d0.tournament_format} onChange={(v) => v && set({ tournament_format: v })} options={TOUR_FORMATS.map(([k, l]) => ({ value: k, label: k === 'knockout' ? 'Knockout (draw)' : l }))} />
          {d0.tournament_format !== 'knockout' && (
            <>
              <Select label="League stage" value={d0.groups === '1' ? 'normal' : 'groups'} onChange={(v) => v && set({ groups: v === 'normal' ? '1' : d0.groups === '1' ? '2' : d0.groups, qualifiers: '' })} options={opts([['normal', 'Normal (one table, everyone plays everyone)'], ['groups', 'Groups (Group A, B…)']])} />
              {d0.groups !== '1' && <Select label="Number of groups" value={d0.groups} onChange={(v) => v && set({ groups: v, qualifiers: '' })} options={['2', '3', '4', '8'].map((g) => ({ value: g, label: `${g} groups` }))} />}
              <Select label="Each pair plays" value={d0.legs} onChange={(v) => v && set({ legs: v })} options={opts([['1', 'Once'], ['2', 'Twice']])} />
            </>
          )}
          {d0.tournament_format === 'league_knockout' && <Select label={d0.groups === '1' ? 'Entries that reach the knockouts' : 'Qualify per group'} value={d0.qualifiers || (d0.groups === '1' ? '4' : '2')} onChange={(v) => v && set({ qualifiers: v })} options={(d0.groups === '1' ? ['2', '4', '8'] : ['1', '2']).map((q2) => ({ value: q2, label: `Top ${q2}` }))} />}
          {d0.tournament_format !== 'league' && <Select label="3rd / 4th place play-off" value={d0.third_place} onChange={(v) => v && set({ third_place: v })} options={opts([['No', 'No (joint 3rd)'], ['Yes', 'Yes: semi-final losers play for 3rd']])} />}
          <Field label="Maximum entries" value={d0.team_count} onChangeText={(v) => set({ team_count: v.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="16" />
          <Field label="Entry fee (optional)" value={d0.reg_fee} onChangeText={(v) => set({ reg_fee: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" />
          <DateField label="Entry deadline" value={d0.reg_deadline} onChange={(v) => set({ reg_deadline: v })} />
          <Select label="Visibility" value={d0.visibility} onChange={(v) => v && set({ visibility: v })} options={opts([['public', 'Public'], ['private', 'Private']])} />
        </Panel>
        <Field label="Other rules / notes" value={d0.rules_text} onChangeText={(v) => set({ rules_text: v })} multiline placeholder="Shuttle type, dress code, warm-up time…" />
        <Btn title={saving ? 'Creating…' : 'Create tournament'} disabled={saving} onPress={submit} />
      </ScrollView>
    );
  }

  const list = data.tournaments.filter((t) => (t.visibility !== 'private' || mine.includes(String(t.tournament_id))) && matches(q, t.tournament_name, t.location, t.organizer));
  const by = { Ongoing: list.filter((t) => tournamentStatus(t) === 'Ongoing'), Upcoming: list.filter((t) => tournamentStatus(t) === 'Upcoming'), Completed: list.filter((t) => tournamentStatus(t) === 'Completed') };
  const active = cat || (by.Ongoing.length ? 'Ongoing' : by.Upcoming.length ? 'Upcoming' : 'Completed');
  return (
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search tournaments" />
      <View style={x.seg}>
        {(['Ongoing', 'Upcoming', 'Completed'] as const).map((k) => (
          <Pressable key={k} onPress={() => setCat(k)} style={[x.segBtn, active === k && { backgroundColor: K.primary }]}><Text style={[x.segText, active === k && { color: '#fff' }]}>{k === 'Completed' ? 'Past' : k} ({by[k].length})</Text></Pressable>
        ))}
      </View>
      {by[active].length === 0 && <Muted>No tournaments here.</Muted>}
      {by[active].map((t) => <TournamentCard key={t.tournament_id} t={t} teams={data.teams} matches={data.matches} showFormat={false} onManage={() => go({ name: 'tournament', tournamentId: t.tournament_id })}
        onDelete={() => confirmDelete(t.tournament_name, () => attempt(() => api.remove('badminton', 'tournaments', Number(t.tournament_id))).then(() => reload()))} />)}
    </ScrollView>
  );
}

type Tab = 'overview' | 'entries' | 'players' | 'fixtures' | 'table' | 'awards' | 'settings';

/** One tournament: header, management grid, entries (approve / groups / fees), fixtures, table, draw, awards, settings. */
export function BadmintonTournament({ tournamentId, go }: { tournamentId: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTabRaw] = useState<Tab>('overview');
  const [tq, setTq] = useState('');
  const setTab = (k: Tab) => { setTabRaw(k); setTq(''); };
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState<Record<string, string> | null>(null);
  const [evPick, setEvPick] = useState('');
  const [seedFor, setSeedFor] = useState<any>(null);
  const [alloc, setAlloc] = useState<any>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.tournaments.find((y) => same(y.tournament_id, tournamentId));
    if (!t) return null;
    // several events: everything below is for the selected event only
    const evs = t.team_event === 'Yes' ? ['OPEN'] : eventsOf(t), ev = evs.includes(evPick) ? evPick : evs[0];
    const dE = forEvent(data, t, ev), rules = eventRules(t, ev);
    const sums = allSummariesB(dE);
    const tieIds = new Set(dE.matches.filter((m) => same(m.tournament_id, tournamentId)).map((m) => String(m.match_id)));
    const ids = new Set([...tieIds, ...data.matches.filter((m) => m.parent_tie != null && tieIds.has(String(m.parent_tie))).map((m) => String(m.match_id))]);
    const st = bPlayerStats(data, (m) => ids.has(String(m.match_id)));
    const top = Object.entries(st).filter(([, s]) => s.won > 0).sort((a, b) => b[1].won - a[1].won || winPct(b[1]) - winPct(a[1]))[0];
    const points = Object.entries(st).sort((a, b) => b[1].pointsWon - a[1].pointsWon)[0];
    return {
      t, evs, ev, dE, rules, sums, mine: sums.filter((s) => same(s.match.tournament_id, tournamentId)), tables: bStandings(dE, t, sums),
      br: bracket(dE as any, t, sums, bTablesFn), progress: tournamentProgress(dE as any, t, sums, bTablesFn),
      all: tournamentTeams(dE as any, t, true), approved: tournamentTeams(dE as any, t), reg: registrationState(data as any, t),
      nextKo: nextKnockoutMatches(dE as any, t, sums, { tables: bTablesFn, rules }), third: thirdPlaceMatch(dE, t, sums, rules), top, points, st,
    };
  }, [data, tournamentId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This tournament no longer exists.</Muted></Panel></ScrollView>;
  const { t, mine, tables, br, progress, ev, evs, dE, rules } = view;
  const third = mine.find((s) => s.match.stage === 'KO3');
  const banned = bannedIn(data, t.tournament_id);
  const dq = (tm: any) => String(tm.player_ids ?? '').split(',').map((v: string) => v.trim()).filter((p: string) => banned.has(p));
  const elig = (tm: any) => bEligibility(t, tm.event || ev, String(tm.player_ids ?? '').split(',').filter(Boolean).map((id) => data.players.find((p) => same(p.player_id, id.trim()))).filter(Boolean));
  const approve = (tm: any) => {
    const hard = elig(tm).filter((i) => i.hard).map((i) => `• ${i.player.player_name}: ${i.issue}`); // team squads: age category; pairs: age + gender
    if (tm.entry_type === 'doubles' && String(tm.player_ids ?? '').split(',').filter((v: string) => v.trim()).length < 2) hard.push('• The pair has only one player: the partner still has to join with the code.');
    if (!hard.length) return updTeam(tm.team_id, { status: 'approved' });
    Alert.alert('Check this entry', hard.join('\n'), [{ text: 'Cancel', style: 'cancel' }, { text: 'Approve anyway', onPress: () => updTeam(tm.team_id, { status: 'approved' }) }]);
  };
  const org = perms.isOrganiser(t);
  const fmt = formatOfTournament(t), G = groupCount(t);
  const pname = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  const runAll = async (label: string, items: any[], fn: (i: any) => Promise<any>) => {
    setBusy(true); let n = 0;
    for (const it of items) { try { await fn(it); n++; } catch { /* counted */ } }
    setBusy(false); reload(); Alert.alert(label, `${n} of ${items.length} done.`);
  };
  const updTeam = (id: any, patch: any) => attempt(() => api.update('badminton', 'teams', Number(id), patch)).then((ok) => { if (ok) reload(); });
  const updTour = (patch: any) => attempt(() => api.update('badminton', 'tournaments', Number(tournamentId), patch)).then((ok) => { if (ok) reload(); });
  const pending = view.all.filter((y) => y.status === 'pending');
  const csv = async () => { try { await shareCsv(`${t.tournament_name}${evs.length > 1 ? ` ${ev}` : ''}`, bTournamentReport(dE, t)); } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } };
  /** Withdraw an entry: league results involving it are disregarded (BWF); its unplayed knockout match is a walkover. */
  const withdraw = (tm: any) => Alert.alert(`Withdraw ${tm.team_name}?`, 'League results involving this entry no longer count, its unplayed league matches are cancelled and an unplayed knockout match becomes a walkover for the opponent.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Withdraw', style: 'destructive', onPress: async () => {
      setBusy(true);
      try {
        await api.update('badminton', 'teams', Number(tm.team_id), { status: 'withdrawn' });
        for (const s2 of mine.filter((x2) => x2.status !== 'finished' && (same(x2.first.id, tm.team_id) || same(x2.second.id, tm.team_id)))) {
          const opp = same(s2.first.id, tm.team_id) ? s2.second.id : s2.first.id;
          await api.update('badminton', 'matches', Number(s2.match.match_id), String(s2.match.stage ?? '').startsWith('KO') ? { walkover: 'Yes', walkover_winner: Number(opp) } : { abandoned: 'Yes', withdrawn: 'Yes' });
        }
      } catch (e: any) { Alert.alert('Could not withdraw', e?.message ?? String(e)); }
      setBusy(false); reload();
    } },
  ]);
  const saveAlloc = async () => {
    const keys = ['venue', 'court', 'match_date', 'match_time', 'umpire1', 'umpire1_phone', 'service_judge', 'scorer', 'scorer_phone'];
    const patch: any = Object.fromEntries(keys.map((k) => [k, String(alloc[k] ?? '').trim()]));
    if (patch.match_time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(patch.match_time)) return Alert.alert('Time', 'Use HH:MM.');
    if (alloc.scorer_pin) patch.scorer_pin = alloc.scorer_pin;
    setBusy(true);
    try {
      await api.update('badminton', 'matches', Number(alloc.match_id), patch);
      if (alloc.tie === 'Yes') for (const r of rubbersOf(data, alloc)) await api.update('badminton', 'matches', Number(r.match_id), { venue: patch.venue, court: patch.court, match_date: patch.match_date, match_time: patch.match_time });
      setAlloc(null);
    } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); }
    setBusy(false); reload();
  };
  const deleteFixture = (m: any) => Alert.alert('Delete this match?', 'Only matches that have not started can be deleted.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { for (const r of m.tie === 'Yes' ? rubbersOf(data, m) : []) await api.remove('badminton', 'matches', Number(r.match_id)); await api.remove('badminton', 'matches', Number(m.match_id)); setAlloc(null); reload(); }
      catch (e: any) { Alert.alert('Could not delete', e?.message ?? String(e)); }
    } },
  ]);
  const pdf = async () => {
    try { const { uri } = await Print.printToFileAsync({ html: bTournamentReport(dE, t) }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); }
    catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); }
  };
  const generate = () => {
    if (!gen) return;
    const unassigned = groupsOf(dE as any, t).find((g) => !g.name)?.teams.length ?? 0;
    if (G > 1 && unassigned) return Alert.alert('Entries without a group', 'Auto-assign groups on the Entries tab first.');
    const times = (gen.times ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const list = leagueFixtures(dE as any, t, { start: gen.start, perDay: Number(gen.perDay) || 4, times: times.length ? times : [''], legs: Number(t.legs) === 2 ? 2 : 1, rules });
    setGen(null);
    runAll(t.team_event === 'Yes' ? 'Ties created' : 'Fixtures created', list, (m) => addFixture(m));
  };
  const year = String(t.start_date ?? '').slice(0, 4);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <Text style={x.heroName}>{t.tournament_name}</Text>
          <Text style={x.heroMeta}>{[year && `Season ${year}`, tournamentStatus(t) === 'Completed' ? 'Completed' : tournamentStatus(t) === 'Upcoming' ? 'Upcoming' : mine.some((s) => s.match.stage === 'KO') ? 'Knockout stage' : fmt === 'knockout' ? 'Draw' : 'League stage'].filter(Boolean).join(' · ')}</Text>
          <Text style={x.heroMeta}>{t.team_event === 'Yes' ? `Team event · ${TIE_FORMATS[t.tie_format || 'bo3']?.label.split(' (')[0]}` : EVENTS.find(([k]) => k === ev)?.[1]} · {view.approved.length} entries · {tourFormatLabel(t)} · {bRulesSummary(t)}</Text>
          <View style={x.bar}><View style={[x.barFill, { width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
          <Text style={x.heroMeta}>{progress.done} of {progress.total} matches completed</Text>
        </View>
        {evs.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {evs.map((k) => <Pressable key={k} onPress={() => setEvPick(k)} style={[x.evChip, ev === k && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: ev === k ? '#fff' : C.text, fontFamily: F.sb }}>{EVENTS.find(([e]) => e === k)?.[1] ?? k}</Text></Pressable>)}
          </ScrollView>
        )}
        <View style={x.mgGrid}>
          {([['overview', 'mci:view-grid-outline', 'Overview'], ['entries', 'users', 'Entries'], ['players', 'user', 'Players'], ['fixtures', 'calendar', 'Fixtures'], ['matches', 'mci:clipboard-list-outline', 'Matches'], ['table', 'mci:format-list-numbered', fmt === 'knockout' ? 'Draw' : 'Points Table'], ['awards', 'mci:medal-outline', 'Awards'], ['settings', 'settings', 'Settings']] as const).map(([k, icon, l]) => (
            <Pressable key={k} onPress={() => (k === 'matches' ? go({ name: 'matches', tournamentId }) : setTab(k as Tab))} style={({ pressed }) => [x.mgTile, tab === k && { borderColor: K.primary, backgroundColor: K.soft }, pressed && { opacity: 0.7 }]}>
              <Icon name={icon} size={22} color={K.primary} />
              <Text maxFontSizeMultiplier={TIGHT} style={[x.mgText, tab === k && { color: K.primary }]} numberOfLines={1}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'overview' && (
          <>
            {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><Text style={x.h}>Champion: {bTeamName(data, br.champion)}</Text></Panel>}
            <Panel style={{ gap: 6 }}>
              <Muted>{tournamentStatus(t)} · {longDate(t.start_date)} – {longDate(t.end_date)}</Muted>
              <Muted>{[t.location, t.grounds].filter(Boolean).join(' · ')}</Muted>
              {t.organizer ? <Muted>Organised by {t.organizer}</Muted> : null}
              <Muted>{view.reg.open ? `Entries open${t.reg_deadline ? ` until ${longDate(t.reg_deadline)}` : ''}` : view.reg.reason}{t.reg_fee ? ` · fee ₹${t.reg_fee}` : ''}{t.age_category && t.age_category !== 'Open' ? ` · ${t.age_category}` : ''}</Muted>
              {t.rules_text ? <Muted>{t.rules_text}</Muted> : null}
            </Panel>
<View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Invite teams (link)" variant="secondary" onPress={() => shareJoinLink('badminton', 'team', tournamentId, t.tournament_name)} style={{ flex: 1 }} />
              <Btn title="Requests" variant="secondary" onPress={openInbox} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Enter a team / pair" disabled={!view.reg.open} onPress={() => go({ name: 'entries', tournamentId, create: true })} style={{ flex: 1 }} />
              <Btn title="PDF report" variant="secondary" onPress={pdf} style={{ flex: 1 }} />
            </View>
            <Btn title="Export to Excel (CSV)" variant="secondary" onPress={csv} />
          </>
        )}

        {tab === 'entries' && (
          <>
            <Btn title="Enter a team / pair" variant="secondary" disabled={!view.reg.open} onPress={() => go({ name: 'entries', tournamentId, create: true })} />
            {org && pending.length > 0 && (
              <Panel style={{ gap: 4 }}>
                <Text style={x.h}>Waiting for approval</Text>
                {pending.map((tm) => (
                  <View key={tm.team_id} style={x.row}>
                    <View style={{ flex: 1 }}><Text style={x.name}>{tm.team_name}</Text>{elig(tm).length > 0 && <Text style={{ color: elig(tm).some((i) => i.hard) ? C.danger : C.warn, fontSize: 12, fontFamily: F.r }}>{elig(tm).map((i) => `${i.player.player_name}: ${i.issue}`).join('; ')}</Text>}</View>
                    <Pressable onPress={() => approve(tm)} style={[x.pill, { backgroundColor: K.primary }]}><Text style={{ color: '#fff', fontFamily: F.b }}>Approve</Text></Pressable>
                    <Pressable onPress={() => updTeam(tm.team_id, { status: 'rejected' })} style={x.pill}><Text style={{ color: C.danger, fontFamily: F.b }}>Reject</Text></Pressable>
                  </View>
                ))}
              </Panel>
            )}
            <Panel style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={x.h}>Entries ({view.approved.length})</Text>
                {org && G > 1 && <Pressable disabled={busy} onPress={() => runAll('Groups created', autoGroups(view.approved, G), (a2) => api.update('badminton', 'teams', Number(a2.teamId), { group: a2.group }))}><Text style={{ color: K.primary, fontFamily: F.b }}>Auto-assign groups</Text></Pressable>}
              </View>
              {view.approved.length > 4 && <SearchBar value={tq} onChange={setTq} placeholder="Search entries" />}
              {view.approved.filter((tm) => matches(tq, tm.team_name, tm.club, tm.group && `Group ${tm.group}`)).map((tm) => (
                <View key={tm.team_id} style={x.row}>
                  <Pressable style={{ flex: 1 }} onPress={() => go({ name: 'entry', teamId: tm.team_id })}><Text style={x.name}>{tm.seed ? `[${tm.seed}] ` : ''}{tm.team_name}</Text>{dq(tm).length > 0 && <Text style={{ color: C.danger, fontSize: 12, fontFamily: F.sb }}>Disqualified (black card): {dq(tm).map(pname).join(', ')}</Text>}{t.reg_fee ? <Muted>Fee {tm.fee_paid === 'Yes' ? 'paid' : 'due'}</Muted> : null}{elig(tm).some((i) => i.hard) && <Text style={{ color: C.danger, fontSize: 12 }}>⚠ {elig(tm).filter((i) => i.hard).map((i) => i.issue).join('; ')}</Text>}</Pressable>
                  {org && <Pressable onPress={() => withdraw(tm)} hitSlop={6}><Icon name="user-x" size={18} color={C.danger} /></Pressable>}
                  {org && fmt !== 'league' && <Pressable onPress={() => setSeedFor(tm)} style={[x.pill, tm.seed && { backgroundColor: K.soft }]}><Text style={{ color: C.text, fontFamily: F.sb }}>{tm.seed ? `Seed ${tm.seed}` : 'Seed'}</Text></Pressable>}
                  {org && t.reg_fee ? <Pressable onPress={() => updTeam(tm.team_id, { fee_paid: tm.fee_paid === 'Yes' ? 'No' : 'Yes' })} style={[x.pill, tm.fee_paid === 'Yes' && { backgroundColor: K.soft }]}><Text style={{ color: C.text, fontFamily: F.sb }}>{tm.fee_paid === 'Yes' ? '₹ Paid' : '₹ Due'}</Text></Pressable> : null}
                  {G > 1 && (org ? 'ABCDEFGH'.slice(0, G).split('').map((g) => (
                    <Pressable key={g} onPress={() => updTeam(tm.team_id, { group: g })} style={[x.gchip, tm.group === g && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: tm.group === g ? '#fff' : C.text, fontFamily: F.b }}>{g}</Text></Pressable>
                  )) : tm.group ? <Muted>Group {tm.group}</Muted> : null)}
                </View>
              ))}
              {view.approved.length === 0 && <Muted>No entries yet.</Muted>}
            </Panel>
            {view.all.some((y) => y.status === 'withdrawn') && (
              <Panel style={{ gap: 4 }}>
                <Text style={x.h}>Withdrawn</Text>
                {view.all.filter((y) => y.status === 'withdrawn').map((y) => <Muted key={y.team_id}>{y.team_name}: league results disregarded</Muted>)}
              </Panel>
            )}
          </>
        )}

        {tab === 'players' && (
          <>
            <SearchBar value={tq} onChange={setTq} placeholder="Search player or entry" />
            <Panel style={{ paddingVertical: 4 }}>
              {(() => {
                const rows = view.approved.flatMap((tm) => String(tm.player_ids ?? '').split(',').filter(Boolean).map((pid) => ({ pid: pid.trim(), tm }))).filter((r) => matches(tq, pname(r.pid), r.tm.team_name));
                if (!rows.length) return <View style={{ padding: 12 }}><Muted>{tq.trim() ? `No player matches “${tq.trim()}”.` : 'No players yet.'}</Muted></View>;
                return rows.map((r, i) => {
                  const s = view.st[r.pid];
                  return (
                    <Pressable key={`${r.pid}-${r.tm.team_id}`} onPress={() => go({ name: 'player', playerId: r.pid })} style={[x.row, { paddingVertical: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                      <View style={{ flex: 1 }}><Text style={x.name}>{pname(r.pid)}</Text><Muted>{r.tm.team_name}</Muted></View>
                      <Text style={{ color: K.primary, fontFamily: F.b }}>{s ? `${s.won}-${s.lost}` : '0-0'}</Text>
                    </Pressable>
                  );
                });
              })()}
            </Panel>
          </>
        )}

        {tab === 'fixtures' && (
          <>
            {org && fmt !== 'knockout' && !mine.some((s) => s.match.stage !== 'KO') && <Btn title="Generate league fixtures" disabled={busy} onPress={() => setGen({ start: t.start_date > today() ? t.start_date : today(), perDay: '6', times: '09:00, 09:30, 10:00, 10:30, 11:00, 11:30' })} />}
            {org && fmt !== 'league' && view.nextKo.length > 0 && <Btn title={`Create ${view.nextKo[0].ko_name.replace(/ \d+$/, '')} matches (${view.nextKo.length})`} disabled={busy} onPress={() => runAll('Draw matches created', view.nextKo, (m) => addFixture(m))} />}
            {org && view.third && <Btn title="Create the 3rd place match" disabled={busy} onPress={() => runAll('3rd place match created', [view.third], (m) => addFixture(m))} />}
            {org && <Btn title="Schedule a match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />}
            {mine.length > 0 && <SearchBar value={tq} onChange={setTq} placeholder="Search entry, court, date or round" />}
            {mine.length === 0 && <Muted>No fixtures yet.</Muted>}
            {[...mine].filter((s) => matches(tq, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name)).sort((a, b) => String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? ''))).map((s) => (
              <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, color: C.sub, fontFamily: F.r, fontSize: 13 }}>{[s.match.ko_name, s.match.group ? `Group ${s.match.group}` : '', s.match.tie === 'Yes' ? 'Team tie' : '', s.match.match_date, s.match.match_time, s.match.venue, s.match.court].filter(Boolean).join(' · ')}</Text>
                  {org && s.status !== 'finished' && <Pressable hitSlop={10} onPress={() => setAlloc({ ...s.match, scorer_pin: '' })}><Icon name="edit-2" size={16} color={K.primary} /></Pressable>}
                </View>
                <Text style={x.name}>{s.first.name} {s.status !== 'upcoming' ? `${s.first.score}-${s.second.score}` : 'v'} {s.second.name}</Text>
                <Text style={{ color: s.status === 'live' ? C.danger : C.sub, fontFamily: F.m }}>{s.status === 'live' ? '● LIVE' : bResultText(data, s)}</Text>
              </Panel>
            ))}
          </>
        )}

        {tab === 'table' && (
          <>
            {fmt !== 'knockout' && tables.map((g: any) => (
              <Panel key={g.name} style={{ gap: 0 }}>
                <View style={x.ptHead}><Text style={x.heroName}>{tables.length > 1 ? g.label : t.tournament_name}</Text><Text style={x.heroMeta}>{tables.length > 1 ? t.tournament_name : 'League stage'}</Text></View>
                <View style={x.tr}>
                  <Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Entry</Text>
                  {['P', 'W', 'L', 'GD', 'PD', 'Pts'].map((hd) => <Text key={hd} style={[x.th, { width: hd === 'PD' ? 44 : hd === 'Pts' ? 36 : 28 }]}>{hd}</Text>)}
                </View>
                {g.rows.map((r: any, i: number) => (
                  <Pressable key={String(r.id)} style={[x.tr, { borderTopWidth: 1, borderTopColor: C.line }]} onPress={() => go({ name: 'entry', teamId: r.id })}>
                    <Text style={[x.td, { flex: 1, textAlign: 'left' }, i < g.qualify && r.played > 0 && { color: K.primary, fontFamily: F.b }]} numberOfLines={1}>{r.name}</Text>
                    {[r.played, r.won, r.lost].map((v, j) => <Text key={j} style={[x.td, { width: 28 }]}>{v}</Text>)}
                    <Text style={[x.td, { width: 28 }]}>{r.gd > 0 ? '+' : ''}{r.gd}</Text>
                    <Text style={[x.td, { width: 44 }]}>{r.pd > 0 ? '+' : ''}{r.pd}</Text>
                    <Text style={[x.td, { width: 36, fontFamily: F.xb, color: K.primary }]}>{r.points}</Text>
                  </Pressable>
                ))}
                <Muted>{t.team_event === 'Yes' ? 'Team event: W/L are ties · GD: rubbers difference · PD: games difference.' : 'P: Played · W: Won · L: Lost · GD: Games difference · PD: Points difference.'} Win = 2 points. Two tied: head-to-head; three or more tied: games difference, then points difference.</Muted>
              </Panel>
            ))}
            {br.rounds.length > 0 && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>{fmt === 'knockout' ? 'Draw' : 'Knockout stage'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {br.rounds.map((R2) => (
                    <View key={R2.round} style={{ width: 190, justifyContent: 'space-around', gap: 12 }}>
                      {R2.matches.map((m) => {
                        const fin = m.name === 'Final';
                        return (
                          <Pressable key={m.slot} disabled={!m.summary} onPress={() => m.summary && go({ name: 'summary', matchId: m.summary.match.match_id })} style={[x.ko, fin && { backgroundColor: K.dark, borderColor: K.dark }]}>
                            {fin && <Text style={{ color: '#fff', fontFamily: F.xb, textAlign: 'center', letterSpacing: 1 }}>FINAL</Text>}
                            {[m.a, m.b].map((sl, i) => (
                              <Text key={i} numberOfLines={1} style={{ textAlign: 'center', paddingVertical: 5, color: fin ? '#fff' : K.dark, fontFamily: m.winnerId != null && same(m.winnerId, sl.teamId) ? F.xb : F.sb, borderTopWidth: i ? 1 : 0, borderTopColor: fin ? 'rgba(255,255,255,0.2)' : C.line }}>
                                {sl.teamId != null ? bTeamName(data, sl.teamId) : sl.label}
                              </Text>
                            ))}
                            {!fin && <Text style={{ color: C.sub, fontSize: 11, textAlign: 'center' }}>{m.bye ? `${m.name} · bye` : m.name}</Text>}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </ScrollView>
              </Panel>
            )}
            {third && (
              <Panel onPress={() => go(third.status === 'finished' ? { name: 'summary', matchId: third.match.match_id } : { name: 'live', matchId: third.match.match_id })} style={{ gap: 4 }}>
                <Text style={x.h}>3rd place</Text>
                <Text style={x.name}>{third.first.name} {third.status !== 'upcoming' ? `${third.first.score}-${third.second.score}` : 'v'} {third.second.name}</Text>
                <Muted>{bResultText(dE, third)}</Muted>
              </Panel>
            )}
            {fmt === 'knockout' && br.rounds.length === 0 && <Muted>The draw appears once at least 2 entries are approved.</Muted>}
            {fmt !== 'league' && <Muted>Seeds (set on the Entries tab) are placed so that seeds 1 and 2 can only meet in the final, 3 and 4 not before the semi-finals.</Muted>}
          </>
        )}

        {tab === 'awards' && (
          <>
            {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><View><Muted>Champion{evs.length > 1 ? ` · ${ev}` : ''}</Muted><Text style={x.h}>{bTeamName(data, br.champion)}</Text></View></Panel>}
            {third?.status === 'finished' && third.winnerId != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:medal" size={30} color="#B45309" /><View><Muted>3rd place</Muted><Text style={x.h}>{bTeamName(data, third.winnerId)}</Text></View></Panel>}
            {[['Most wins', 'mci:medal', view.top, (s: any) => `${s.won} wins · ${winPct(s)}% win rate`], ['Most points won', 'mci:badminton', view.points, (s: any) => `${s.pointsWon} points · ${s.gamesWon} games`]].map(([label, icon, row, sub]: any) => (
              <Panel key={label} onPress={row ? () => go({ name: 'player', playerId: row[0] }) : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={x.awIcon}><Icon name={icon} size={24} color={K.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Muted>{label}{progress.done < progress.total ? ' (so far)' : ''}</Muted>
                  <Text style={{ color: C.text, fontFamily: F.b, fontSize: 16 }}>{row ? pname(row[0]) : '—'}</Text>
                  {row ? <Text style={{ color: K.primary, fontFamily: F.sb, fontSize: 13 }}>{sub(row[1])}</Text> : null}
                </View>
              </Panel>
            ))}
          </>
        )}

        {tab === 'settings' && (
          <>
            {!org && <Panel><Muted>Only the organiser can change tournament settings.</Muted></Panel>}
            {org && (
              <>
                <Panel style={{ gap: 10 }}>
                  <Text style={x.h}>Settings</Text>
                  <Select label="Games per match" value={String(t.games_per_match ?? '3')} onChange={(v) => v && updTour({ games_per_match: Number(v) })} options={opts([['1', 'Single game'], ['3', 'Best of 3 games']])} />
                  <Select label="Points per game" value={String(t.points_per_game ?? '21')} onChange={(v) => v && updTour({ points_per_game: Number(v) })} options={opts([['21', '21'], ['15', '15'], ['11', '11']])} />
                  <Select label="3rd / 4th place play-off" value={t.third_place === 'Yes' ? 'Yes' : 'No'} onChange={(v) => v && updTour({ third_place: v })} options={opts([['No', 'No'], ['Yes', 'Yes']])} />
                  <Select label="Instant review (challenges)" value={t.challenges === 'Yes' ? 'Yes' : 'No'} onChange={(v) => v && updTour({ challenges: v })} options={opts([['No', 'Off'], ['Yes', 'On']])} />
                  <Muted>Changes apply to matches created from now on.</Muted>
                  <Select label="Visibility" value={t.visibility || 'public'} onChange={(v) => v && updTour({ visibility: v })} options={opts([['public', 'Public'], ['private', 'Private']])} />
                  <Select label="Entries" value={t.reg_closed === 'Yes' ? 'closed' : 'open'} onChange={(v) => v && updTour({ reg_closed: v === 'closed' ? 'Yes' : '' })} options={opts([['open', 'Open'], ['closed', 'Closed']])} />
                </Panel>
                <Btn title="Delete tournament" variant="danger" onPress={() => confirmDelete(t.tournament_name, async () => { if (await attempt(() => api.remove('badminton', 'tournaments', Number(tournamentId)))) go({ name: 'tournaments' }); })} />
              </>
            )}
          </>
        )}
      </ScrollView>

      <Sheet visible={!!alloc} onClose={() => setAlloc(null)} title="Edit fixture">
        {alloc && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1.5 }}><Field label="Venue" value={alloc.venue ?? ''} onChangeText={(v) => setAlloc({ ...alloc, venue: v })} /></View>
              <View style={{ flex: 1 }}><Field label="Court" value={alloc.court ?? ''} onChangeText={(v) => setAlloc({ ...alloc, court: v })} /></View>
            </View>
            {String(t.grounds ?? '').split(',').filter((g2) => g2.trim()).length > 0 && <Select label="Tournament courts" value={alloc.court ?? ''} onChange={(v) => v && setAlloc({ ...alloc, court: v })} options={String(t.grounds).split(',').map((g2) => g2.trim()).filter(Boolean).map((g2) => ({ value: g2, label: g2 }))} />}
            <DateField label="Date" value={alloc.match_date ?? ''} onChange={(v) => setAlloc({ ...alloc, match_date: v })} />
            <Field label="Start time (HH:MM)" value={alloc.match_time ?? ''} onChangeText={(v) => setAlloc({ ...alloc, match_time: v })} />
            <Field label="Umpire" value={alloc.umpire1 ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1: v })} />
            <Field label="Umpire mobile" value={alloc.umpire1_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1_phone: v })} keyboardType="phone-pad" />
            <Field label="Service judge" value={alloc.service_judge ?? ''} onChangeText={(v) => setAlloc({ ...alloc, service_judge: v })} />
            <Field label="Scorer" value={alloc.scorer ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer: v })} />
            <Field label="Scorer mobile" value={alloc.scorer_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_phone: v })} keyboardType="phone-pad" />
            <Field label={alloc.scorer_code_set ? 'New scorer code (blank = keep)' : 'Scorer code (optional)'} value={alloc.scorer_pin ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_pin: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            <Btn title="Save" disabled={busy} onPress={saveAlloc} />
            {mine.find((x2) => same(x2.match.match_id, alloc.match_id))?.status === 'upcoming' && <Btn title="Delete match" variant="danger" onPress={() => deleteFixture(alloc)} />}
          </>
        )}
      </Sheet>

      <Sheet visible={!!seedFor} onClose={() => setSeedFor(null)} title={seedFor ? `Seed for ${seedFor.team_name}` : ''}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Array.from({ length: Math.min(16, Math.max(2, view.approved.length)) }, (_, i) => String(i + 1)).map((n) => {
            const taken = view.approved.find((y) => String(y.seed) === n && !same(y.team_id, seedFor?.team_id));
            return <Pressable key={n} disabled={!!taken} onPress={async () => { await updTeam(seedFor.team_id, { seed: Number(n) }); setSeedFor(null); }} style={[x.gchip, { width: 44 }, String(seedFor?.seed) === n && { backgroundColor: K.primary, borderColor: K.primary }, taken && { opacity: 0.3 }]}><Text style={{ color: String(seedFor?.seed) === n ? '#fff' : C.text, fontFamily: F.b }}>{n}</Text></Pressable>;
          })}
        </View>
        <Btn title="No seed" variant="secondary" onPress={async () => { await updTeam(seedFor.team_id, { seed: '' }); setSeedFor(null); }} />
        <Muted>Seed 1 and 2 are placed in opposite halves of the draw; unseeded entries follow in entry order.</Muted>
      </Sheet>

      <Sheet visible={!!gen} onClose={() => setGen(null)} title="Generate fixtures">
        {gen && (
          <>
            <DateField label="First match day" value={gen.start} onChange={(v) => setGen({ ...gen, start: v })} />
            <Select label="Matches per day" value={gen.perDay} onChange={(v) => v && setGen({ ...gen, perDay: v })} options={['2', '4', '6', '8', '12'].map((n) => ({ value: n, label: n }))} />
            <Field label="Start times (comma separated)" value={gen.times} onChangeText={(v) => setGen({ ...gen, times: v })} />
            <Muted>Every entry plays every other entry in its group{Number(t.legs) === 2 ? ' twice' : ''}. Courts from the tournament are used in turn.</Muted>
            <Btn title="Create fixtures" onPress={generate} />
          </>
        )}
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 18 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 6 },
  heroName: { color: '#fff', fontFamily: F.b, fontSize: 20 },
  heroMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.2)', marginTop: 6 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: '#fff' },
  mgGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mgTile: { width: '31.9%', backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, alignItems: 'center', gap: 6, paddingVertical: 14 },
  mgText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.line },
  gchip: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  ptHead: { backgroundColor: K.dark, borderRadius: 12, padding: 14, gap: 2, marginBottom: 8 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  th: { color: C.text, fontFamily: F.sb, fontSize: 13, textAlign: 'right' },
  td: { color: C.text, fontFamily: F.r, fontSize: 14, textAlign: 'right' },
  ko: { borderWidth: 2, borderColor: '#A5F3FC', backgroundColor: K.soft, borderRadius: 12, padding: 6 },
  evChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  awIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
});
