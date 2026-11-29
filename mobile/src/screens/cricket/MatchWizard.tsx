import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { isApproved, playingXI, roleLabel } from '../../cricketData';
import { groundsOf } from '../../tournament';
import { Btn, C, DateField, F, Field, Muted, SearchSelect, Select, Status, useLoader } from '../../ui';
import { tournamentOption } from '../TournamentCard';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import MatchRulesForm, { defaultRuleValues, rulesError, rulesFrom, rulesPayload, rulesSummary, type RuleValues } from './MatchRulesForm';
import { Icon, Panel } from './parts';
import { Avatar } from './TeamDetails';
import { usePerms } from '../../auth';

const STEPS = ['Match type', 'Teams', 'Match rules', 'Venue, time & officials', 'Playing squads', 'Toss', 'Opening players', 'Start'];
type Squad = { xi: string[]; captain: string; keeper: string }; // xi in batting order

/** Match creation: type → teams → rules → venue & officials → squads → toss → openers → start live scoring. */
export default function MatchWizard({ tournamentId, go }: { tournamentId?: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [step, setStep] = useState(0);
  const [type, setType] = useState<'individual' | 'tournament'>(tournamentId != null ? 'tournament' : 'individual');
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [rules, setRules] = useState<RuleValues>(defaultRuleValues());
  const [venue, setVenue] = useState('');
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('');
  const [scorer, setScorer] = useState('');
  const [scorerPin, setScorerPin] = useState('');
  const [ump1, setUmp1] = useState('');
  const [ump2, setUmp2] = useState('');
  const [scorerPhone, setScorerPhone] = useState('');
  const [ump1Phone, setUmp1Phone] = useState('');
  const [ump2Phone, setUmp2Phone] = useState('');
  const perms = usePerms(data ?? null);
  const [squads, setSquads] = useState<Record<string, Squad>>({});
  const [squadTab, setSquadTab] = useState<'a' | 'b'>('a');
  const [tossWinner, setTossWinner] = useState('');
  const [tossChoice, setTossChoice] = useState('');
  const [striker, setStriker] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [opener, setOpener] = useState('');
  const [saving, setSaving] = useState(false);

  const tour = data?.tournaments.find((t) => same(t.tournament_id, tid));
  const teamsHere = useMemo(() => (data?.teams ?? []).filter((t) => (type === 'tournament' ? same(t.tournament_id, tid) && isApproved(t) : true)), [data, type, tid]);
  const teamName = (id: any) => data?.teams.find((t) => same(t.team_id, id))?.team_name ?? '';
  const squadOf = (id: any) => (data?.players ?? []).filter((p) => same(p.team_id, id));
  const pps = Number(rules.players_per_side) || 11;

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  /** Squad for a team, starting from its saved Playing XI / batting order. */
  const sq = (id: string): Squad => squads[id] ?? (() => {
    const team = data.teams.find((t) => same(t.team_id, id));
    const order = String(team?.batting_order ?? '').split(',').filter(Boolean);
    const xi = playingXI(team).filter((p) => squadOf(id).some((q) => String(q.player_id) === p));
    const sorted = [...xi].sort((p, q) => (order.indexOf(p) < 0 ? 99 : order.indexOf(p)) - (order.indexOf(q) < 0 ? 99 : order.indexOf(q)));
    return { xi: sorted.slice(0, pps), captain: team?.captain_id != null && xi.includes(String(team.captain_id)) ? String(team.captain_id) : '', keeper: '' };
  })();
  const setSq = (id: string, patch: Partial<Squad>) => setSquads((s) => ({ ...s, [id]: { ...sq(id), ...patch } }));

  const batFirst = tossWinner && tossChoice ? (tossChoice === 'bat' ? tossWinner : tossWinner === a ? b : a) : '';
  const bowlFirst = batFirst ? (batFirst === a ? b : a) : '';

  // ---------- validation per step ----------
  const problem = (): string => {
    switch (step) {
      case 0: return type === 'tournament' && !tid ? 'Pick the tournament.' : '';
      case 1: return !a || !b ? 'Pick both teams.' : a === b ? 'Pick two different teams.' : '';
      case 2: return rulesError(rules);
      case 3: return !venue.trim() ? 'Enter the ground.' : !date ? 'Pick the date.' : time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time.trim()) ? 'Time as HH:MM, e.g. 16:30.' : scorerPin && !/^\d{4,6}$/.test(scorerPin) ? 'Scorer code: 4 to 6 digits.' : '';
      case 4: {
        for (const id of [a, b]) {
          const s = sq(id), n = squadOf(id).length;
          if (n >= 2 && s.xi.length < Math.min(2, n)) return `${teamName(id)}: pick the Playing XI (at least 2).`;
          if (s.xi.length > pps) return `${teamName(id)}: only ${pps} can play.`;
        }
        return '';
      }
      case 5: return tossWinner && !tossChoice ? 'Choose bat or bowl (or clear the toss winner to do it later).' : '';
      case 6: return striker && striker === nonStriker ? 'Striker and non-striker must be different.' : '';
      default: return '';
    }
  };
  const next = () => {
    const p = problem();
    if (p) return Alert.alert('Check this step', p);
    if (step === 0 && type === 'tournament' && tour) {
      // Tournament match: start from the tournament's rules and grounds.
      setRules(rulesFrom(tour));
      if (!venue && groundsOf(tour)[0]) setVenue(groundsOf(tour)[0]);
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const payload = () => {
    const out: Record<string, any> = {
      team1_id: Number(a), team2_id: Number(b), match_type: type,
      tournament_id: type === 'tournament' ? Number(tid) : '',
      stage: type === 'tournament' ? 'League' : '',
      ...rulesPayload(rules),
      venue: venue.trim(), match_date: date, match_time: time.trim(),
      scorer: scorer.trim(), scorer_pin: scorerPin.trim(), umpire1: ump1.trim(), umpire2: ump2.trim(),
      scorer_phone: scorerPhone.replace(/[^\d+]/g, ''), umpire1_phone: ump1Phone.replace(/[^\d+]/g, ''), umpire2_phone: ump2Phone.replace(/[^\d+]/g, ''),
      created_at: today(),
    };
    ([['team1', a], ['team2', b]] as const).forEach(([k, id]) => {
      const s = sq(id);
      if (s.xi.length) {
        out[`${k}_xi`] = s.xi.join(',');
        out[`${k}_order`] = s.xi.join(','); // the order they were picked = batting order
        out[`${k}_subs`] = squadOf(id).map((p) => String(p.player_id)).filter((p) => !s.xi.includes(p)).join(',');
      }
      if (s.captain) out[`${k}_captain`] = Number(s.captain);
      if (s.keeper) out[`wk_${Number(id)}`] = s.keeper;
    });
    if (tossWinner && tossChoice) { out.toss_winner = Number(tossWinner); out.toss_decision = tossChoice; }
    if (striker) out.open_striker = striker;
    if (nonStriker) out.open_non_striker = nonStriker;
    if (opener) out.open_bowler = opener;
    return out;
  };

  const create = async (startNow: boolean) => {
    setSaving(true);
    try {
      const row = await api.add('cricket', 'matches', payload());
      if (startNow && row?.match_id != null) go({ name: 'live', matchId: row.match_id });
      else {
        Alert.alert('Match scheduled', `${teamName(a)} vs ${teamName(b)} · ${date}${time ? ` ${time}` : ''}`);
        go({ name: 'matches', tournamentId: type === 'tournament' ? tid : undefined });
      }
    } catch (e: any) {
      Alert.alert('Could not create the match', e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const teamOpts = teamsHere.map((t) => ({ value: String(t.team_id), label: t.team_name, sub: `${squadOf(t.team_id).length} players` }));
  const pname = (id: string) => data.players.find((p) => String(p.player_id) === id)?.player_name ?? id;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        {/* Stepper */}
        <View style={x.stepper}>
          {STEPS.map((s, i) => (
            <Pressable key={s} onPress={() => i < step && setStep(i)} style={[x.dot, i <= step && x.dotOn]} accessibilityLabel={`Step ${i + 1}: ${s}`}>
              <Text style={[x.dotText, i <= step && { color: C.onPrimary }]}>{i + 1}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={x.stepTitle}>{step + 1}. {STEPS[step]}</Text>

        <Panel style={{ gap: 12 }}>
          {step === 0 && (
            <>
              <Select label="Match type" value={type} onChange={(v) => v && setType(v as any)} options={[{ value: 'individual', label: 'Individual match' }, { value: 'tournament', label: 'Tournament match' }]} />
              {type === 'tournament' && (
                <SearchSelect label="Tournament (ones you organise)" placeholder="Search tournament" value={tid} onChange={(v) => { setTid(v); setA(''); setB(''); }} options={data.tournaments.filter((t) => perms.isOrganiser(t)).map(tournamentOption)} empty={perms.signedIn ? 'You don\'t organise any tournament.' : 'Sign in to schedule tournament matches.'} />
              )}
              <Muted>{type === 'tournament' ? 'Counts in the tournament points table. Rules and grounds come from the tournament.' : 'A one-off match between any two teams.'}</Muted>
            </>
          )}

          {step === 1 && (
            <>
              <SearchSelect label="Team A" placeholder="Search team" value={a} onChange={(v) => { setA(v); setTossWinner(''); }} options={teamOpts.filter((o) => o.value !== b)} empty={type === 'tournament' ? 'No approved teams in this tournament yet.' : 'Create a team first.'} />
              <SearchSelect label="Team B" placeholder="Search team" value={b} onChange={(v) => { setB(v); setTossWinner(''); }} options={teamOpts.filter((o) => o.value !== a)} empty="No other teams." />
            </>
          )}

          {step === 2 && <MatchRulesForm value={rules} onChange={setRules} />}

          {step === 3 && (
            <>
              <Field label="Ground" value={venue} onChangeText={setVenue} placeholder="Chinnaswamy Stadium" />
              {tour && groundsOf(tour).length > 0 && (
                <Select label="Tournament grounds" value={venue} onChange={(v) => v && setVenue(v)} options={groundsOf(tour).map((g) => ({ value: g, label: g }))} />
              )}
              <DateField label="Match date" value={date} onChange={setDate} minimumDate={today()} />
              <Field label="Starting time (HH:MM)" value={time} onChangeText={setTime} placeholder="16:30" keyboardType="numbers-and-punctuation" />
              <Select label="Quick pick" value={time} onChange={(v) => v && setTime(v)} options={['07:00', '09:30', '14:00', '16:30', '19:30'].map((v) => ({ value: v, label: v }))} />
              <Text style={x.sub}>Officials</Text>
              <Field label="Scorer" value={scorer} onChangeText={setScorer} placeholder="Who scores this match" />
              <Field label="Scorer mobile (that account can score)" value={scorerPhone} onChangeText={setScorerPhone} keyboardType="phone-pad" placeholder="Leave blank if you score it yourself" />
              <Field label="Scorer code (optional, 4-6 digits)" value={scorerPin} onChangeText={(v) => setScorerPin(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="Only phones with this code can score" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="Umpire 1" value={ump1} onChangeText={setUmp1} /></View>
                <View style={{ flex: 1 }}><Field label="Umpire 2" value={ump2} onChangeText={setUmp2} /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="Umpire 1 mobile" value={ump1Phone} onChangeText={setUmp1Phone} keyboardType="phone-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Umpire 2 mobile" value={ump2Phone} onChangeText={setUmp2Phone} keyboardType="phone-pad" /></View>
              </View>
              <Muted>Umpires with an account can approve the result after the match.</Muted>
            </>
          )}

          {step === 4 && (
            <>
              <View style={x.tabs}>
                {(['a', 'b'] as const).map((k) => (
                  <Pressable key={k} onPress={() => setSquadTab(k)} style={[x.tab, squadTab === k && x.tabOn]}>
                    <Text style={[x.tabText, squadTab === k && { color: C.onPrimary }]} numberOfLines={1}>{teamName(k === 'a' ? a : b)}</Text>
                  </Pressable>
                ))}
              </View>
              {(() => {
                const id = squadTab === 'a' ? a : b, s = sq(id), list = squadOf(id);
                if (!list.length) return <Muted>This team has no players yet. Add players to the team, or carry on without a Playing XI.</Muted>;
                return (
                  <>
                    <Muted>Tap players in batting order. {s.xi.length}/{pps} picked · the rest are substitutes.</Muted>
                    {list.map((p) => {
                      const pid = String(p.player_id), pos = s.xi.indexOf(pid);
                      return (
                        <Pressable key={pid} style={x.row} onPress={() => {
                          if (pos >= 0) setSq(id, { xi: s.xi.filter((q) => q !== pid), captain: s.captain === pid ? '' : s.captain, keeper: s.keeper === pid ? '' : s.keeper });
                          else if (s.xi.length >= pps) Alert.alert('XI is full', `Only ${pps} can play. Remove someone first.`);
                          else setSq(id, { xi: [...s.xi, pid] });
                        }}>
                          <Avatar name={p.player_name} uri={p.profile_image} size={36} />
                          <View style={{ flex: 1 }}>
                            <Text style={x.name}>{p.player_name}</Text>
                            <Muted>{[roleLabel(p.role), pos < 0 ? 'Substitute' : ''].filter(Boolean).join(' · ') || ' '}</Muted>
                          </View>
                          <View style={[x.pos, pos >= 0 && x.posOn]}><Text style={[x.posText, pos >= 0 && { color: C.onPrimary }]}>{pos >= 0 ? pos + 1 : '+'}</Text></View>
                        </Pressable>
                      );
                    })}
                    <Select label="Captain" value={s.captain} onChange={(v) => setSq(id, { captain: v })} options={s.xi.map((q) => ({ value: q, label: pname(q) }))} empty="Pick the XI first." />
                    <Select label="Wicketkeeper" value={s.keeper} onChange={(v) => setSq(id, { keeper: v })} options={s.xi.map((q) => ({ value: q, label: pname(q) }))} empty="Pick the XI first." />
                  </>
                );
              })()}
            </>
          )}

          {step === 5 && (
            <>
              <Select label="Toss won by" value={tossWinner} onChange={(v) => { setTossWinner(v); setStriker(''); setNonStriker(''); setOpener(''); }} options={[a, b].map((id) => ({ value: id, label: teamName(id) }))} />
              {tossWinner ? <Select label="Chose to" value={tossChoice} onChange={(v) => { setTossChoice(v); setStriker(''); setNonStriker(''); setOpener(''); }} options={[{ value: 'bat', label: 'Bat first' }, { value: 'bowl', label: 'Bowl first' }]} /> : null}
              <Muted>Not tossed yet? Skip: the toss can be recorded on the scoring screen.</Muted>
            </>
          )}

          {step === 6 && (
            batFirst ? (
              <>
                {(() => {
                  const batXI = sq(batFirst).xi.length ? sq(batFirst).xi : squadOf(batFirst).map((p) => String(p.player_id));
                  const bowlXI = (sq(bowlFirst).xi.length ? sq(bowlFirst).xi : squadOf(bowlFirst).map((p) => String(p.player_id))).filter((q) => q !== sq(bowlFirst).keeper);
                  return (
                    <>
                      <Select label={`Striker (${teamName(batFirst)})`} value={striker} onChange={setStriker} options={batXI.filter((q) => q !== nonStriker).map((q) => ({ value: q, label: pname(q) }))} empty="No players." />
                      <Select label="Non-striker" value={nonStriker} onChange={setNonStriker} options={batXI.filter((q) => q !== striker).map((q) => ({ value: q, label: pname(q) }))} empty="No players." />
                      <Select label={`Opening bowler (${teamName(bowlFirst)})`} value={opener} onChange={setOpener} options={bowlXI.map((q) => ({ value: q, label: pname(q) }))} empty="No players." />
                    </>
                  );
                })()}
                <Muted>Optional: you can also pick them on the scoring screen.</Muted>
              </>
            ) : <Muted>Record the toss first to know who bats. You'll pick openers on the scoring screen.</Muted>
          )}

          {step === 7 && (
            <View style={{ gap: 8 }}>
              <Text style={x.review}>{teamName(a)} vs {teamName(b)}</Text>
              <Line icon="flag" text={type === 'tournament' ? `Tournament: ${tour?.tournament_name ?? ''}` : 'Individual match'} />
              <Line icon="sliders" text={rulesSummary(rulesPayload(rules))} />
              <Line icon="map-pin" text={`${venue} · ${date}${time ? ` · ${time}` : ''}`} />
              {(scorer || ump1 || ump2) ? <Line icon="user-check" text={[scorer && `Scorer: ${scorer}${scorerPin ? ' (code set)' : ''}`, (ump1 || ump2) && `Umpires: ${[ump1, ump2].filter(Boolean).join(', ')}`].filter(Boolean).join(' · ')} /> : null}
              <Line icon="users" text={`XI: ${sq(a).xi.length} / ${sq(b).xi.length} picked`} />
              <Line icon="disc" text={tossWinner && tossChoice ? `${teamName(tossWinner)} won the toss, chose to ${tossChoice}` : 'Toss on the scoring screen'} />
              {striker ? <Line icon="play" text={`Openers: ${pname(striker)} & ${pname(nonStriker)} · ${opener ? pname(opener) : 'bowler later'}`} /> : null}
            </View>
          )}
        </Panel>
      </ScrollView>

      <View style={x.footer}>
        {step > 0 && <Btn title="Back" variant="secondary" onPress={() => setStep((s) => s - 1)} style={{ flex: 1 }} />}
        {step < STEPS.length - 1 ? (
          <Btn title={step === 5 && !tossWinner ? 'Skip toss' : step === 6 && !striker ? 'Skip' : 'Next'} onPress={next} style={{ flex: 2 }} />
        ) : (
          <>
            <Btn title="Save for later" variant="secondary" disabled={saving} onPress={() => create(false)} style={{ flex: 1 }} />
            <Btn title={saving ? 'Creating…' : 'Start live scoring'} disabled={saving} onPress={() => create(true)} style={{ flex: 1.4 }} />
          </>
        )}
      </View>
    </View>
  );
}

const Line = ({ icon, text }: { icon: string; text: string }) => (
  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
    <Icon name={icon} size={16} color={C.primary} />
    <Text style={{ color: C.text, fontFamily: F.r, fontSize: 14, flex: 1 }}>{text}</Text>
  </View>
);

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' },
  stepper: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  dotOn: { backgroundColor: C.primary, borderColor: C.primary },
  dotText: { color: C.sub, fontFamily: F.b, fontSize: 13 },
  stepTitle: { color: C.text, fontFamily: F.b, fontSize: 19 },
  sub: { color: C.text, fontFamily: F.b, fontSize: 15, marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center' },
  tabOn: { backgroundColor: C.primary, borderColor: C.primary },
  tabText: { color: C.text, fontFamily: F.sb },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  pos: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  posOn: { backgroundColor: C.primary, borderColor: C.primary },
  posText: { color: C.sub, fontFamily: F.xb, fontSize: 13 },
  review: { color: C.text, fontFamily: F.xb, fontSize: 20 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg, width: '100%', maxWidth: 760, alignSelf: 'center' },
});

