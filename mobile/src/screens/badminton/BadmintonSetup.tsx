import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { bRulesSummary, bStartProblem, EVENTS, isDoublesEvent, TIE_FORMATS } from '../../badminton';
import { bRulesOf, createTie, loadBadminton } from '../../badmintonData';
import { Btn, C, DateField, F, Field, Muted, SearchSelect, Select, Status, TEAL as K, useLoader } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { Panel } from '../cricket/parts';
import { entryProblems } from './BadmintonEntries';
import type { BRoute } from './BadmintonHub';

const STEPS = ['Match type', 'Format', 'Players', 'Venue & officials', 'Toss', 'Start'];
const list = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** New badminton match: tournament or individual, singles / doubles, 1 or 3 games, sides, officials, toss. */
export default function BadmintonSetup({ tournamentId, go }: { tournamentId?: any; go: (r: BRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadBadminton, []);
  const perms = usePerms((data as any) ?? null);
  const [step, setStep] = useState(0);
  const [type, setType] = useState<'individual' | 'tournament'>(tournamentId != null ? 'tournament' : 'individual');
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [r, setR] = useState<Record<string, string>>({ match_type: 'singles', games_per_match: '3', points_per_game: '21', deuce: 'Yes', event: 'OPEN', challenges: 'No', tie_format: 'bo3' });
  const [side, setSide] = useState<Record<string, string>>({});
  const [f, setF] = useState<Record<string, string>>({ date: today() });
  const [toss, setToss] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  const tour = data.tournaments.find((t) => same(t.tournament_id, tid));
  const doubles = r.match_type === 'doubles', team = r.match_type === 'team';
  const etype = team ? 'team' : doubles ? 'doubles' : 'singles';
  const pname = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? '';
  const entries = data.teams.filter((t) => (type === 'tournament' ? same(t.tournament_id, tid) && (!t.status || t.status === 'approved') : true) && (t.entry_type || 'singles') === etype && !(type === 'tournament' && t.event && r.event !== 'OPEN' && t.event !== r.event));
  const pOpts = data.players.map((p) => ({ value: String(p.player_id), label: p.player_name, sub: [p.gender, p.club].filter(Boolean).join(' · ') }));
  // a side is an existing entry, or players picked directly (an entry is found / created for them)
  const playersOf = (k: 'a' | 'b') => (side[k] ? list(data.teams.find((t) => same(t.team_id, side[k]))?.player_ids) : [side[`${k}1`], doubles ? side[`${k}2`] : ''].filter(Boolean) as string[]);
  const labelOf = (k: 'a' | 'b') => (side[k] ? data.teams.find((t) => same(t.team_id, side[k]))?.team_name ?? '' : playersOf(k).map(pname).join(' / '));
  const need = doubles ? 2 : 1;

  const problem = () => {
    if (step === 0 && type === 'tournament' && !tid) return 'Pick the tournament.';
    if (step === 2 && team) return !side.a || !side.b ? 'Pick both teams.' : side.a === side.b ? 'Pick two different teams.' : '';
    if (step === 2) {
      const A = playersOf('a'), B = playersOf('b');
      if (A.length < need || B.length < need) return doubles ? 'Each side needs 2 players.' : 'Pick both players.';
      if (new Set([...A, ...B]).size < A.length + B.length) return 'A player can only be on one side.';
      if (doubles && (A[0] === A[1] || B[0] === B[1])) return 'Pick two different players for each pair.';
    }
    if (step === 3 && f.time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(f.time)) return 'Time as HH:MM.';
    if (step === 3 && f.code && !/^\d{4,6}$/.test(f.code)) return 'Scorer code: 4 to 6 digits.';
    if (step === 4 && toss.winner && !toss.choice) return 'Choose serve, receive or end (or clear the toss winner).';
    return '';
  };
  const next = () => {
    const p = problem();
    if (p) return Alert.alert('Check this step', p);
    if (step === 0 && tour) { setR({ ...r, ...bRulesOf(tour), ...(tour.team_event === 'Yes' ? { match_type: 'team', tie_format: tour.tie_format || 'bo3', event: 'OPEN' } : {}) }); setSide({}); }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  /** Use the chosen entry, or find / create a friendly entry for the picked players. */
  const entryFor = async (k: 'a' | 'b') => {
    if (side[k]) return Number(side[k]);
    const ps = playersOf(k), key = [...ps].sort().join(',');
    const found = data.teams.find((t) => !t.tournament_id && (t.entry_type === 'doubles') === doubles && [...list(t.player_ids)].sort().join(',') === key);
    if (found) return Number(found.team_id);
    const row = await api.add('badminton', 'teams', { team_name: ps.map(pname).join(' / '), entry_type: doubles ? 'doubles' : 'singles', event: r.event, player_ids: ps.join(','), tournament_id: '', status: 'approved', created_at: today() });
    return Number(row.team_id);
  };
  const create = async (startNow: boolean) => {
    setSaving(true);
    try {
      if (team) {
        const tie = await createTie({
          team1_id: Number(side.a), team2_id: Number(side.b), match_category: type, tournament_id: type === 'tournament' ? Number(tid) : '', stage: type === 'tournament' ? 'League' : '',
          games_per_match: r.games_per_match, points_per_game: r.points_per_game, deuce: r.deuce, challenges: r.challenges, event: 'OPEN',
          venue: (f.venue ?? '').trim(), court: (f.court ?? '').trim(), match_date: f.date, match_time: f.time ?? '', umpire1: f.umpire ?? '', scorer: f.scorer ?? '',
          scorer_phone: (f.scorerPhone ?? '').replace(/[^\d+]/g, ''), scorer_pin: f.code ?? '', umpire1_phone: (f.umpirePhone ?? '').replace(/[^\d+]/g, ''), created_at: today(),
        }, r.tie_format);
        if (tie?.match_id != null) go(startNow ? { name: 'live', matchId: tie.match_id } : { name: 'matches' });
        return;
      }
      const a = await entryFor('a'), b = await entryFor('b');
      const firstServer = toss.winner ? (toss.choice === 'serve' ? toss.winner : toss.choice === 'receive' ? (toss.winner === 'a' ? 'b' : 'a') : toss.server || '') : '';
      const sideId = (k: string) => (k === 'a' ? a : k === 'b' ? b : '');
      const body: any = {
        team1_id: a, team2_id: b, match_category: type, tournament_id: type === 'tournament' ? Number(tid) : '', stage: type === 'tournament' ? 'League' : '',
        ...r, team1_players: playersOf('a').join(','), team2_players: playersOf('b').join(','),
        venue: (f.venue ?? '').trim(), court: (f.court ?? '').trim(), match_date: f.date, match_time: f.time ?? '',
        umpire1: f.umpire ?? '', service_judge: f.sj ?? '', scorer: f.scorer ?? '', scorer_phone: (f.scorerPhone ?? '').replace(/[^\d+]/g, ''), scorer_pin: f.code ?? '',
        umpire1_phone: (f.umpirePhone ?? '').replace(/[^\d+]/g, ''), created_at: today(),
      };
      const ready = !bStartProblem(body, data);
      if (toss.winner && ready) Object.assign(body, { toss_winner: sideId(toss.winner), toss_choice: toss.choice, first_server: sideId(firstServer) || '' });
      const row = await api.add('badminton', 'matches', body);
      if (startNow && row?.match_id != null) go({ name: 'live', matchId: row.match_id }); else go({ name: 'matches' });
    } catch (e: any) { Alert.alert('Could not create the match', e?.message ?? String(e)); } finally { setSaving(false); }
  };

  const sidePicker = (k: 'a' | 'b', title: string) => (
    <View style={{ gap: 8 }}>
      <Text style={x.sub}>{title}</Text>
      <SearchSelect label={team ? 'Team' : doubles ? 'Pair' : 'Entry'} placeholder={doubles ? 'Search pair' : 'Search entry'} value={side[k] ?? ''} onChange={(v) => setSide({ ...side, [k]: v })}
        options={entries.filter((t) => !same(t.team_id, side[k === 'a' ? 'b' : 'a'])).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: list(t.player_ids).map(pname).join(' & ') }))} listWhenEmpty={type === 'tournament'} empty={type === 'tournament' ? 'No approved entries for this type.' : 'No saved entries yet: pick players below.'} />
      {!side[k] && type === 'individual' && !team && (
        <>
          <Muted>…or pick the {doubles ? 'players' : 'player'}:</Muted>
          <SearchSelect label={doubles ? 'Player 1' : 'Player'} placeholder="Search player" value={side[`${k}1`] ?? ''} onChange={(v) => setSide({ ...side, [`${k}1`]: v })} options={pOpts} listWhenEmpty={false} empty="Add players first." />
          {doubles && <SearchSelect label="Player 2" placeholder="Search player" value={side[`${k}2`] ?? ''} onChange={(v) => setSide({ ...side, [`${k}2`]: v })} options={pOpts.filter((o) => o.value !== side[`${k}1`])} listWhenEmpty={false} />}
        </>
      )}
      {entryProblems(data, r.event, playersOf(k)).map((p) => <Text key={p} style={{ color: C.warn, fontFamily: F.r }}>⚠ {p}</Text>)}
    </View>
  );

  const draft = { team1_id: 1, team2_id: 2, ...r, team1_players: playersOf('a').join(','), team2_players: playersOf('b').join(',') };
  const notReady = team ? (!side.a || !side.b ? 'Pick both teams.' : '') : bStartProblem(draft, { teams: [], players: data.players });
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <View style={x.dots}>
          {STEPS.map((s, i) => <Pressable key={s} onPress={() => i < step && setStep(i)} style={[x.dot, i <= step && x.dotOn]}><Text style={[x.dotText, i <= step && { color: '#fff' }]}>{i + 1}</Text></Pressable>)}
        </View>
        <Text style={x.h}>{STEPS[step]}</Text>
        <Panel style={{ gap: 12 }}>
          {step === 0 && (
            <>
              <Select label="Match" value={type} onChange={(v) => v && (setType(v as any), setSide({}))} options={[{ value: 'individual', label: 'Individual / friendly' }, { value: 'tournament', label: 'Tournament match' }]} />
              {type === 'tournament' && <SearchSelect label="Tournament" placeholder="Search tournament" value={tid} onChange={(v) => { setTid(v); setSide({}); }} options={data.tournaments.filter((t) => tournamentStatus(t) !== 'Completed' && (perms.isOrganiser(t))).map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournament you organise." />}
            </>
          )}
          {step === 1 && (
            <>
              <Select label="Match" value={r.match_type} onChange={(v) => v && (setR({ ...r, match_type: v, event: v === 'doubles' ? (isDoublesEvent(r.event) ? r.event : 'MD') : v === 'team' ? 'OPEN' : (isDoublesEvent(r.event) ? 'OPEN' : r.event) }), setSide({}))} options={[{ value: 'singles', label: 'Singles' }, { value: 'doubles', label: 'Doubles' }, { value: 'team', label: 'Team tie (several rubbers)' }]} />
              {team && <Select label="Tie format" value={r.tie_format} onChange={(v) => v && setR({ ...r, tie_format: v })} options={Object.entries(TIE_FORMATS).map(([value, f2]) => ({ value, label: f2.label }))} />}
              {!team && <Select label="Event" value={r.event} onChange={(v) => v && setR({ ...r, event: v })} options={EVENTS.filter(([k]) => (doubles ? isDoublesEvent(k) || k === 'OPEN' : !isDoublesEvent(k))).map(([value, label]) => ({ value, label }))} />}
              <Select label="Games" value={r.games_per_match} onChange={(v) => v && setR({ ...r, games_per_match: v })} options={[{ value: '1', label: 'Single game' }, { value: '3', label: 'Best of 3 games' }]} />
              <Select label="Points per game" value={r.points_per_game} onChange={(v) => v && setR({ ...r, points_per_game: v })} options={[{ value: '21', label: '21 (standard)' }, { value: '15', label: '15' }, { value: '11', label: '11' }]} />
              <Select label="At 20-all (setting)" value={r.deuce} onChange={(v) => v && setR({ ...r, deuce: v })} options={[{ value: 'Yes', label: 'Win by 2 (max 30)' }, { value: 'No', label: 'First to the target wins' }]} />
              <Select label="Instant review (line-call challenges)" value={r.challenges} onChange={(v) => v && setR({ ...r, challenges: v })} options={[{ value: 'No', label: 'Off' }, { value: 'Yes', label: 'On: 2 lost challenges per side per game' }]} />
              <Muted>{team ? `${TIE_FORMATS[r.tie_format]?.label}. Each rubber: ` : ''}{bRulesSummary(r)}{tour ? ' · from the tournament, change if needed' : ''}</Muted>
            </>
          )}
          {step === 2 && (<>{sidePicker('a', 'Side A')}<View style={{ height: 1, backgroundColor: C.line }} />{sidePicker('b', 'Side B')}</>)}
          {step === 3 && (
            <>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1.6 }}><Field label="Venue" value={f.venue ?? ''} onChangeText={(v) => setF({ ...f, venue: v })} placeholder="Indoor stadium" /></View>
                <View style={{ flex: 1 }}><Field label="Court" value={f.court ?? ''} onChangeText={(v) => setF({ ...f, court: v })} placeholder="Court 1" /></View>
              </View>
              <DateField label="Date" value={f.date ?? ''} onChange={(v) => setF({ ...f, date: v })} />
              <Field label="Start time (HH:MM)" value={f.time ?? ''} onChangeText={(v) => setF({ ...f, time: v })} />
              <Field label="Umpire" value={f.umpire ?? ''} onChangeText={(v) => setF({ ...f, umpire: v })} />
              <Field label="Umpire mobile (can approve the result)" value={f.umpirePhone ?? ''} onChangeText={(v) => setF({ ...f, umpirePhone: v })} keyboardType="phone-pad" />
              <Field label="Service judge" value={f.sj ?? ''} onChangeText={(v) => setF({ ...f, sj: v })} />
              <Field label="Scorer" value={f.scorer ?? ''} onChangeText={(v) => setF({ ...f, scorer: v })} />
              <Field label="Scorer mobile (that account can score)" value={f.scorerPhone ?? ''} onChangeText={(v) => setF({ ...f, scorerPhone: v })} keyboardType="phone-pad" />
              <Field label="Scorer code (optional)" value={f.code ?? ''} onChangeText={(v) => setF({ ...f, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            </>
          )}
          {step === 4 && team && <Muted>Team ties have no toss: each rubber has its own toss when it starts.</Muted>}
          {step === 4 && !team && (
            <>
              <Select label="Toss won by" value={toss.winner ?? ''} onChange={(v) => setToss({ winner: v })} options={[{ value: 'a', label: labelOf('a') || 'Side A' }, { value: 'b', label: labelOf('b') || 'Side B' }]} />
              {toss.winner ? <Select label="Chose to" value={toss.choice ?? ''} onChange={(v) => setToss({ ...toss, choice: v })} options={[{ value: 'serve', label: 'Serve first' }, { value: 'receive', label: 'Receive first' }, { value: 'end', label: 'Choose the end' }]} /> : null}
              {toss.choice === 'end' && <Select label="So who serves first? (the other side decides)" value={toss.server ?? ''} onChange={(v) => setToss({ ...toss, server: v })} options={[{ value: 'a', label: labelOf('a') }, { value: 'b', label: labelOf('b') }]} />}
              <Muted>The toss winner chooses to serve, receive, or which end to start from; the other side takes the remaining choice. You can also do the toss on the scoring screen.</Muted>
            </>
          )}
          {step === 5 && (
            <View style={{ gap: 6 }}>
              <Text style={x.review}>{labelOf('a')} vs {labelOf('b')}</Text>
              <Muted>{type === 'tournament' ? tour?.tournament_name : 'Individual match'}{f.venue ? ` · ${f.venue}` : ''}{f.court ? ` · ${f.court}` : ''} · {f.date} {f.time ?? ''}</Muted>
              <Muted>{EVENTS.find(([k]) => k === r.event)?.[1]} · {bRulesSummary(r)}</Muted>
              <Muted>{toss.winner && toss.choice ? `${labelOf(toss.winner as any)} won the toss and chose to ${toss.choice === 'serve' ? 'serve' : toss.choice === 'receive' ? 'receive' : 'pick the end'}` : 'Toss on the scoring screen'}</Muted>
              {!!notReady && <Text style={{ color: C.danger, fontFamily: F.r }}>{notReady}</Text>}
            </View>
          )}
        </Panel>
      </ScrollView>
      <View style={x.footer}>
        {step > 0 && <Btn title="Back" variant="secondary" onPress={() => setStep((s) => s - 1)} style={{ flex: 1 }} />}
        {step < STEPS.length - 1
          ? <Btn title={step === 4 && !toss.winner ? 'Skip toss' : 'Next'} onPress={next} style={{ flex: 2 }} />
          : <>
            <Btn title="Save for later" variant="secondary" disabled={saving} onPress={() => create(false)} style={{ flex: 1 }} />
            <Btn title={saving ? 'Creating…' : 'Start live scoring'} disabled={saving || !!notReady} onPress={() => create(true)} style={{ flex: 1.4 }} />
          </>}
      </View>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  dotOn: { backgroundColor: K.primary, borderColor: K.primary },
  dotText: { color: C.sub, fontFamily: F.b },
  h: { color: C.text, fontFamily: F.b, fontSize: 20 },
  sub: { color: C.text, fontFamily: F.b, fontSize: 16 },
  review: { color: C.text, fontFamily: F.b, fontSize: 18 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.card, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
