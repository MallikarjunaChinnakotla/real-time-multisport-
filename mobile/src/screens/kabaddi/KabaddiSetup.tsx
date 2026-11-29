import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { loadKabaddi } from '../../kabaddiData';
import { Btn, C, DateField, F, Field, Muted, SearchSelect, Select, Status, useLoader } from '../../ui';
import { tournamentOption } from '../TournamentCard';
import { Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import type { KRoute } from './KabaddiHub';
import KabaddiRulesForm, { defaultKRules, kRulesError, kRulesFrom, kRulesPayload, kRulesSummary, type KRuleValues } from './RulesForm';
import { RED as K } from '../../ui';
import { MIN_SQUAD } from '../../kabaddi';

const STEPS = ['Match type', 'Teams', 'Rules', 'Venue & officials', 'Starting seven', 'Toss', 'Start'];

/** New kabaddi match: type → teams → rules → venue & officials → starting seven → toss → start live scoring. */
export default function KabaddiSetup({ tournamentId, go }: { tournamentId?: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [step, setStep] = useState(0);
  const [type, setType] = useState<'individual' | 'tournament'>(tournamentId != null ? 'tournament' : 'individual');
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [rules, setRules] = useState<KRuleValues>(defaultKRules());
  const [f, setF] = useState<Record<string, string>>({ date: today() });
  const [seven, setSeven] = useState<Record<string, string[]>>({});
  const [bench, setBench] = useState<Record<string, string[]>>({});
  const [tw, setTw] = useState('');
  const [td, setTd] = useState('');
  const [saving, setSaving] = useState(false);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const tour = data.tournaments.find((t) => same(t.tournament_id, tid));
  const teams = data.teams.filter((t) => (type === 'tournament' ? same(t.tournament_id, tid) && (!t.status || t.status === 'approved') : true));
  const tn = (id: any) => data.teams.find((t) => same(t.team_id, id))?.team_name ?? '';
  const squad = (id: any) => data.players.filter((p) => same(p.team_id, id));
  const onMat = Number(rules.players_on_mat) || 7;
  const short = [a, b].filter((id) => id && squad(id).length < MIN_SQUAD); // teams below the 7-player minimum
  // Default: the team's saved starting seven, else the first players in the squad.
  const sevenOf = (id: string) => seven[id] ?? (() => {
    const saved = String(data.teams.find((t) => same(t.team_id, id))?.starting_seven ?? '').split(',').filter((v) => v && squad(id).some((p) => String(p.player_id) === v));
    return (saved.length ? saved : squad(id).map((p) => String(p.player_id))).slice(0, onMat);
  })();

  const maxSubs = Number(rules.subs_per_half) || 5;
  // Default bench: the team's saved substitutes, else everyone not starting (up to the limit).
  const benchOf = (id: string) => bench[id] ?? (() => {
    const st = sevenOf(id);
    const saved = String(data.teams.find((t) => same(t.team_id, id))?.substitutes ?? '').split(',').filter((v) => v && !st.includes(v) && squad(id).some((p) => String(p.player_id) === v));
    return (saved.length ? saved : squad(id).map((p) => String(p.player_id)).filter((v) => !st.includes(v))).slice(0, maxSubs);
  })();
  const problem = () => {
    if (step === 0 && type === 'tournament' && !tid) return 'Pick the tournament.';
    if (step === 1) return !a || !b ? 'Pick both teams.' : a === b ? 'Pick two different teams.' : '';
    if (step === 2) return kRulesError(rules);
    if (step === 3) return !String(f.venue ?? '').trim() ? 'Enter the venue.' : f.time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(f.time) ? 'Time as HH:MM.' : f.code && !/^\d{4,6}$/.test(f.code) ? 'Scorer code: 4 to 6 digits.' : '';
    if (step === 4) for (const id of [a, b]) { const n = squad(id).length; if (n >= MIN_SQUAD && sevenOf(id).length < onMat) return `${tn(id)}: pick ${onMat} starters.`; }
    if (step === 5 && tw && !td) return 'Choose raid or court (or clear the toss winner).';
    return '';
  };
  const next = () => {
    const p = problem();
    if (p) return Alert.alert('Check this step', p);
    if (step === 0 && tour) setRules(kRulesFrom(tour));
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const create = async (startNow: boolean) => {
    setSaving(true);
    try {
      const row = await api.add('kabaddi', 'matches', {
        team1_id: Number(a), team2_id: Number(b), match_type: type, tournament_id: type === 'tournament' ? Number(tid) : '', stage: type === 'tournament' ? 'League' : '',
        ...kRulesPayload(rules), venue: String(f.venue ?? '').trim(), match_date: f.date, match_time: f.time ?? '',
        scorer: f.scorer ?? '', scorer_phone: (f.scorerPhone ?? '').replace(/[^\d+]/g, ''), scorer_pin: f.code ?? '',
        referee: f.referee ?? '', umpire1: f.u1 ?? '', umpire2: f.u2 ?? '', umpire1_phone: (f.u1p ?? '').replace(/[^\d+]/g, ''),
        team1_seven: sevenOf(a).join(','), team2_seven: sevenOf(b).join(','), team1_subs: benchOf(a).join(','), team2_subs: benchOf(b).join(','),
        team1_captain: f.cap1 ?? '', team2_captain: f.cap2 ?? '',
        // a recorded toss makes the match live, so only keep it when both squads have 7+ players
        ...(tw && td && !short.length ? { toss_winner: Number(tw), toss_decision: td } : {}), created_at: today(),
      });
      if (startNow && row?.match_id != null) go({ name: 'live', matchId: row.match_id }); else go({ name: 'matches' });
    } catch (e: any) { Alert.alert('Could not create the match', e?.message ?? String(e)); }
    finally { setSaving(false); }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <View style={x.stepper}>
          {STEPS.map((s, i) => <Pressable key={s} onPress={() => i < step && setStep(i)} style={[x.dot, i <= step && x.dotOn]}><Text style={[x.dotText, i <= step && { color: K.onPrimary }]}>{i + 1}</Text></Pressable>)}
        </View>
        <Text style={x.h}>{step + 1}. {STEPS[step]}</Text>
        <Panel style={{ gap: 12 }}>
          {step === 0 && (
            <>
              <Select label="Match type" value={type} onChange={(v) => v && setType(v as any)} options={[{ value: 'individual', label: 'Individual match' }, { value: 'tournament', label: 'Tournament match' }]} />
              {type === 'tournament' && <SearchSelect label="Tournament (ones you organise)" placeholder="Search tournament" value={tid} onChange={(v) => { setTid(v); setA(''); setB(''); }} options={data.tournaments.filter((t) => perms.isOrganiser(t)).map(tournamentOption)} empty={perms.signedIn ? "You don't organise any tournament." : 'Sign in to schedule tournament matches.'} />}
            </>
          )}
          {step === 1 && (
            <>
              <SearchSelect label="Team A" placeholder="Search team" value={a} onChange={setA} options={teams.filter((t) => String(t.team_id) !== b).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: `${squad(t.team_id).length} players` }))} empty="No teams." />
              <SearchSelect label="Team B" placeholder="Search team" value={b} onChange={setB} options={teams.filter((t) => String(t.team_id) !== a).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: `${squad(t.team_id).length} players` }))} empty="No other teams." />
            </>
          )}
          {step === 2 && <KabaddiRulesForm value={rules} onChange={setRules} />}
          {step === 3 && (
            <>
              <Field label="Venue" value={f.venue ?? ''} onChangeText={(v) => setF({ ...f, venue: v })} placeholder="Indoor stadium" />
              <DateField label="Date" value={f.date ?? today()} onChange={(v) => setF({ ...f, date: v })} minimumDate={today()} />
              <Field label="Start time (HH:MM)" value={f.time ?? ''} onChangeText={(v) => setF({ ...f, time: v })} placeholder="19:30" />
              <Field label="Referee" value={f.referee ?? ''} onChangeText={(v) => setF({ ...f, referee: v })} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="Umpire 1" value={f.u1 ?? ''} onChangeText={(v) => setF({ ...f, u1: v })} /></View>
                <View style={{ flex: 1 }}><Field label="Umpire 2" value={f.u2 ?? ''} onChangeText={(v) => setF({ ...f, u2: v })} /></View>
              </View>
              <Field label="Umpire 1 mobile (can approve the result)" value={f.u1p ?? ''} onChangeText={(v) => setF({ ...f, u1p: v })} keyboardType="phone-pad" />
              <Field label="Scorer" value={f.scorer ?? ''} onChangeText={(v) => setF({ ...f, scorer: v })} />
              <Field label="Scorer mobile (that account can score)" value={f.scorerPhone ?? ''} onChangeText={(v) => setF({ ...f, scorerPhone: v })} keyboardType="phone-pad" />
              <Field label="Scorer code (optional, 4-6 digits)" value={f.code ?? ''} onChangeText={(v) => setF({ ...f, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            </>
          )}
          {step === 4 && [a, b].map((id, k) => {
            const list = squad(id), picked = sevenOf(id), subs = benchOf(id);
            return (
              <View key={id} style={{ gap: 8 }}>
                <Text style={x.sub}>{tn(id)} · {picked.length}/{Math.min(onMat, list.length || onMat)} starters · {subs.length}/{maxSubs} substitutes</Text>
                <Muted>Tap to cycle: Starting → Substitute → Not playing.</Muted>
                {list.length === 0 && <Muted>No players in this team yet (scores will still count).</Muted>}
                {list.map((p) => {
                  const pid = String(p.player_id), on = picked.includes(pid), sub = subs.includes(pid);
                  return (
                    <Pressable key={pid} style={x.row} onPress={() => {
                      if (on) { setSeven({ ...seven, [id]: picked.filter((v) => v !== pid) }); setBench({ ...bench, [id]: subs.length < maxSubs ? [...subs, pid] : subs }); }
                      else if (sub) setBench({ ...bench, [id]: subs.filter((v) => v !== pid) });
                      else if (picked.length < onMat) { setSeven({ ...seven, [id]: [...picked, pid] }); setBench({ ...bench, [id]: subs }); }
                      else if (subs.length < maxSubs) setBench({ ...bench, [id]: [...subs, pid] });
                      else Alert.alert('Squad full', `${onMat} starters and ${maxSubs} substitutes already picked.`);
                    }}>
                      <Avatar name={p.player_name} uri={p.profile_image} size={34} />
                      <Text style={[x.name, { flex: 1 }]}>{p.player_name}</Text>
                      <Text style={{ color: on ? K.primary : sub ? C.text : C.faint, fontFamily: F.b }}>{on ? 'Starting' : sub ? 'Substitute' : 'Not playing'}</Text>
                    </Pressable>
                  );
                })}
                <Select label="Captain" value={f[`cap${k + 1}`] ?? ''} onChange={(v) => setF({ ...f, [`cap${k + 1}`]: v })} options={picked.map((pid) => ({ value: pid, label: data.players.find((p) => String(p.player_id) === pid)?.player_name ?? pid }))} />
              </View>
            );
          })}
          {step === 5 && (
            <>
              <Select label="Toss won by" value={tw} onChange={setTw} options={[a, b].map((id) => ({ value: id, label: tn(id) }))} />
              {tw ? <Select label="Chose to" value={td} onChange={setTd} options={[{ value: 'raid', label: 'Raid first' }, { value: 'court', label: 'Choose court side' }]} /> : null}
              <Muted>Skip if the toss happens later: you can record it on the scoring screen.</Muted>
            </>
          )}
          {step === 6 && (
            <View style={{ gap: 6 }}>
              {short.length > 0 && (
                <View style={{ gap: 4, backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12, marginBottom: 6 }}>
                  <Text style={{ color: C.danger, fontFamily: F.b }}>Can't start live scoring yet</Text>
                  {short.map((id) => <Text key={id} style={{ color: C.danger, fontFamily: F.r }}>{tn(id)} has {squad(id).length} player{squad(id).length === 1 ? '' : 's'}: a kabaddi team needs at least {MIN_SQUAD}.</Text>)}
                  <Muted>You can still save the match for later and start it once both squads are complete.</Muted>
                </View>
              )}
              <Text style={x.review}>{tn(a)} vs {tn(b)}</Text>
              <Muted>{type === 'tournament' ? tour?.tournament_name : 'Individual match'} · {f.venue} · {f.date} {f.time ?? ''}</Muted>
              <Muted>{kRulesSummary(kRulesPayload(rules))}</Muted>
              <Muted>{tw && td ? `${tn(tw)} won the toss and chose to ${td === 'raid' ? 'raid first' : 'pick the court'}` : 'Toss on the scoring screen'}</Muted>
            </View>
          )}
        </Panel>
      </ScrollView>
      <View style={x.footer}>
        {step > 0 && <Btn title="Back" variant="secondary" onPress={() => setStep((s) => s - 1)} style={{ flex: 1 }} />}
        {step < STEPS.length - 1
          ? <Btn title={step === 5 && !tw ? 'Skip toss' : 'Next'} onPress={next} style={{ flex: 2 }} />
          : <>
              <Btn title="Save for later" variant="secondary" disabled={saving} onPress={() => create(false)} style={{ flex: 1 }} />
              <Btn title={saving ? 'Creating…' : 'Start live scoring'} disabled={saving || short.length > 0} onPress={() => create(true)} style={{ flex: 1.4 }} />
            </>}
      </View>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' },
  stepper: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  dotOn: { backgroundColor: K.primary, borderColor: K.primary },
  dotText: { color: C.sub, fontFamily: F.b },
  h: { color: C.text, fontFamily: F.b, fontSize: 19 },
  sub: { color: C.text, fontFamily: F.b, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  name: { color: C.text, fontFamily: F.sb, fontSize: 15 },
  review: { color: C.text, fontFamily: F.xb, fontSize: 20 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
