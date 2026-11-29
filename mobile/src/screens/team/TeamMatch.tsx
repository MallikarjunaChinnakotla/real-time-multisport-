import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { esc, page, table } from '../../insights';
import { byRecent, lineupOf, loadTeamSport, playerName, resultText, rulesOfPack, startProblem, summarize, teamName, type TData, type TSummary } from '../../team/core';
import { Btn, C, DateField, F, Field, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { MiniTable } from '../cricket/charts';
import { Panel } from '../cricket/parts';
import { Avatar } from '../cricket/TeamDetails';
import type { Ctx } from './TeamHub';

const STEPS = ['Match type', 'Teams', 'Rules', 'Line-ups', 'Venue & officials', 'Start'];

/** New match: tournament or friendly, teams, the sport's rules, starting line-ups, venue and officials. */
export function TeamSetup({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [step, setStep] = useState(0);
  const [type, setType] = useState<'individual' | 'tournament'>(tournamentId != null ? 'tournament' : 'individual');
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [a, setA] = useState(''), [b, setB] = useState('');
  const [rules, setRules] = useState<Record<string, string>>(Object.fromEntries(R.rules.map((r) => [r.key, r.def])));
  const [lu, setLu] = useState<Record<string, string[]>>({});
  const [f, setF] = useState<Record<string, string>>({ date: today() });
  const [saving, setSaving] = useState(false);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const tour = data.tournaments.find((t) => same(t.tournament_id, tid));
  const teams = data.teams.filter((t) => (type === 'tournament' ? same(t.tournament_id, tid) && (!t.status || t.status === 'approved') : true));
  // players suspended for this match (football: red cards / yellow-card runs earlier in the tournament)
  const banned: Record<string, string> = type === 'tournament' && tid && a && b ? R.banned?.(data, { tournament_id: tid, team1_id: a, team2_id: b, match_date: f.date, match_id: 999999999 }) ?? {} : {};
  const squad = (id: string) => data.players.filter((p) => same(p.team_id, id) && !banned[String(p.player_id)]);
  const luOf = (id: string) => lu[id] ?? (() => {
    const saved = String(data.teams.find((t) => same(t.team_id, id))?.starting_lineup ?? '').split(',').filter((v) => v && squad(id).some((p) => String(p.player_id) === v));
    return (saved.length ? saved : squad(id).map((p) => String(p.player_id))).slice(0, R.onField);
  })();
  const problem = () => {
    if (step === 0 && type === 'tournament' && !tid) return 'Pick the tournament.';
    if (step === 1) return !a || !b ? 'Pick both teams.' : a === b ? 'Pick two different teams.' : '';
    if (step === 2) { const bad = R.rules.find((r) => r.numeric && rules[r.key] && !(Number(rules[r.key]) > 0)); return bad ? `${bad.label}: enter a number.` : ''; }
    if (step === 3) { const short = [a, b].find((id) => squad(id).length >= Math.min(R.squadMin, R.onField) && luOf(id).length < Math.min(R.squadMin, R.onField)); if (short) return `${tn(short)}: pick at least ${Math.min(R.squadMin, R.onField)} starters.`; }
    if (step === 4 && f.time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(f.time)) return 'Time as HH:MM.';
    if (step === 4 && f.code && !/^\d{4,6}$/.test(f.code)) return 'Scorer code: 4 to 6 digits.';
    return '';
  };
  const next = () => { const p = problem(); if (p) return Alert.alert('Check this step', p); if (step === 0 && tour) setRules({ ...rules, ...rulesOfPack(R, tour) }); setStep((s) => s + 1); };
  const draft = { team1_id: a, team2_id: b };
  const notReady = a && b ? startProblem(R, draft, data) : 'Pick both teams.';
  const create = async (startNow: boolean) => {
    setSaving(true);
    try {
      const row = await api.add(R.id, 'matches', {
        team1_id: Number(a), team2_id: Number(b), match_type: type, tournament_id: type === 'tournament' ? Number(tid) : '', stage: type === 'tournament' ? 'League' : '', ...rules,
        team1_lineup: luOf(a).join(','), team2_lineup: luOf(b).join(','), venue: (f.venue ?? '').trim(), match_date: f.date, match_time: f.time ?? '',
        referee: f.referee ?? '', umpire1: f.umpire ?? '', umpire1_phone: (f.umpirePhone ?? '').replace(/[^\d+]/g, ''), scorer: f.scorer ?? '', scorer_phone: (f.scorerPhone ?? '').replace(/[^\d+]/g, ''), scorer_pin: f.code ?? '', created_at: today(),
      });
      if (startNow && row?.match_id != null) go({ name: 'live', matchId: row.match_id }); else go({ name: 'matches' });
    } catch (e: any) { Alert.alert('Could not create the match', e?.message ?? String(e)); } finally { setSaving(false); }
  };
  const tn = (id: any) => teamName(data, id);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <View style={x.dots}>{STEPS.map((s2, i) => <Pressable key={s2} onPress={() => i < step && setStep(i)} style={[x.dot, i <= step && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={[x.dotText, i <= step && { color: '#fff' }]}>{i + 1}</Text></Pressable>)}</View>
        <Text style={x.h}>{STEPS[step]}</Text>
        <Panel style={{ gap: 12 }}>
          {step === 0 && (<>
            <Select label="Match" value={type} onChange={(v) => v && (setType(v as any), setA(''), setB(''))} options={[{ value: 'individual', label: 'Friendly / individual' }, { value: 'tournament', label: 'Tournament match' }]} />
            {type === 'tournament' && <SearchSelect label="Tournament" placeholder="Search tournament" value={tid} onChange={(v) => { setTid(v); setA(''); setB(''); }} options={data.tournaments.filter((t) => tournamentStatus(t) !== 'Completed' && (perms.isOrganiser(t))).map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournament you organise." />}
          </>)}
          {step === 1 && (<>
            <SearchSelect label={R.id === 'softball' ? 'Visiting team (bats first)' : 'Team A (home)'} placeholder="Search team" value={a} onChange={setA} options={teams.filter((t) => String(t.team_id) !== b).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: `${squad(String(t.team_id)).length} players` }))} empty="No teams yet." />
            <SearchSelect label={R.id === 'softball' ? 'Home team (bats second)' : 'Team B (away)'} placeholder="Search team" value={b} onChange={setB} options={teams.filter((t) => String(t.team_id) !== a).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: `${squad(String(t.team_id)).length} players` }))} />
          </>)}
          {step === 2 && (<>
            {R.rules.map((r) => r.options ? <Select key={r.key} label={r.label} value={rules[r.key] ?? r.def} onChange={(v) => v && setRules({ ...rules, [r.key]: v, ...(r.key === 'ruleset' ? { period_minutes: v === 'nba' ? '12' : '10' } : {}) })} options={r.options.map(([value, label]) => ({ value, label }))} />
              : <Field key={r.key} label={r.label} value={rules[r.key] ?? ''} onChangeText={(v) => setRules({ ...rules, [r.key]: v.replace(/\D/g, '') })} keyboardType="number-pad" />)}
            <Muted>{R.rulesSummary(rules)}{tour ? ' · from the tournament, change if needed' : ''}</Muted>
          </>)}
          {step === 3 && [a, b].map((id) => {
            const list = squad(id), picked = luOf(id);
            return (
              <View key={id} style={{ gap: 8 }}>
                <Text style={x.sub}>{tn(id)} · {picked.length}/{Math.min(R.onField, list.length || R.onField)} {R.id === 'softball' ? 'in the batting order' : 'starting'}</Text>
                {R.id === 'softball' && <Muted>Tap in batting order (1 to 9).</Muted>}
                {Object.entries(banned).filter(([p]) => same(data.players.find((y) => same(y.player_id, p))?.team_id, id)).map(([p, why]) => <Text key={p} style={{ color: C.danger, fontFamily: F.r }}>Suspended: {playerName(data, p)} ({why})</Text>)}
                {list.length < R.squadMin && <Text style={{ color: C.danger, fontFamily: F.r }}>Only {list.length} players: a team needs at least {R.squadMin} to start.</Text>}
                {list.map((p) => {
                  const pid = String(p.player_id), at = picked.indexOf(pid);
                  return (
                    <Pressable key={pid} style={x.row} onPress={() => setLu({ ...lu, [id]: at >= 0 ? picked.filter((v) => v !== pid) : picked.length >= R.onField ? (Alert.alert('Line-up full', `${R.onField} start.`), picked) : [...picked, pid] })}>
                      <Avatar name={p.player_name} uri={p.profile_image} size={34} />
                      <View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{[p.position, p.jersey_number && `#${p.jersey_number}`].filter(Boolean).join(' · ') || ' '}</Muted></View>
                      <Text style={{ color: at >= 0 ? K.primary : C.faint, fontFamily: F.b }}>{at >= 0 ? (R.id === 'softball' ? `${at + 1}` : 'Starting') : 'Substitute'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
          {step === 4 && (<>
            <Field label="Venue" value={f.venue ?? ''} onChangeText={(v) => setF({ ...f, venue: v })} />
            <DateField label="Date" value={f.date ?? ''} onChange={(v) => setF({ ...f, date: v })} />
            <Field label="Start time (HH:MM)" value={f.time ?? ''} onChangeText={(v) => setF({ ...f, time: v })} />
            <Field label={R.id === 'softball' || R.id === 'hockey' ? 'Umpire' : 'Referee'} value={f.referee ?? ''} onChangeText={(v) => setF({ ...f, referee: v })} />
            <Field label="Official's mobile (can approve the result)" value={f.umpirePhone ?? ''} onChangeText={(v) => setF({ ...f, umpirePhone: v })} keyboardType="phone-pad" />
            <Field label="Scorer" value={f.scorer ?? ''} onChangeText={(v) => setF({ ...f, scorer: v })} />
            <Field label="Scorer mobile (that account can score)" value={f.scorerPhone ?? ''} onChangeText={(v) => setF({ ...f, scorerPhone: v })} keyboardType="phone-pad" />
            <Field label="Scorer code (optional)" value={f.code ?? ''} onChangeText={(v) => setF({ ...f, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
          </>)}
          {step === 5 && (
            <View style={{ gap: 6 }}>
              <Text style={x.review}>{tn(a)} vs {tn(b)}</Text>
              <Muted>{type === 'tournament' ? tour?.tournament_name : 'Friendly'}{f.venue ? ` · ${f.venue}` : ''} · {f.date} {f.time ?? ''}</Muted>
              <Muted>{R.rulesSummary(rules)}</Muted>
              <Muted>Toss on the scoring screen.</Muted>
              {!!notReady && <Text style={{ color: C.danger, fontFamily: F.r }}>{notReady}</Text>}
            </View>
          )}
        </Panel>
      </ScrollView>
      <View style={x.footer}>
        {step > 0 && <Btn title="Back" variant="secondary" onPress={() => setStep((s2) => s2 - 1)} style={{ flex: 1 }} />}
        {step < STEPS.length - 1 ? <Btn title="Next" onPress={next} style={{ flex: 2 }} /> : <>
          <Btn title="Save for later" variant="secondary" disabled={saving} onPress={() => create(false)} style={{ flex: 1 }} />
          <Btn title={saving ? 'Creating…' : 'Start live scoring'} disabled={saving || !!notReady} onPress={() => create(true)} style={{ flex: 1.4 }} />
        </>}
      </View>
    </View>
  );
}

/** Match report HTML (PDF / CSV). */
export function matchReportHtml(ctx: Ctx, d: TData, s: TSummary) {
  const { R } = ctx, g = s.state;
  const box = (t: any) => {
    const ids = [...new Set([...lineupOf(s.match, t, d.players, R.onField), ...Object.keys(g.stats).filter((p) => same(d.players.find((x2) => same(x2.player_id, p))?.team_id, t))])];
    return table(['Player', ...R.stats.map((c) => c.label)], ids.map((p) => [playerName(d, p), ...R.stats.map((c) => g.stats[p]?.[c.key] ?? 0)]));
  };
  const body = `<h2>${esc(resultText(R, d, s))}</h2><p class="muted">${esc(R.rulesSummary(s.match))}</p>
    ${g.line.length ? table(['', ...g.line.map((l) => l.label), 'Total'], [[s.first.name, ...g.line.map((l) => l.a), s.first.score], [s.second.name, ...g.line.map((l) => l.b), s.second.score]]) : ''}
    ${(R.summaryTables?.(s) ?? []).map((tb) => `<h2>${esc(tb.title)}</h2>${table(tb.head, tb.rows)}`).join('')}
    <h2>${esc(s.first.name)}</h2>${box(s.first.id)}<h2>${esc(s.second.name)}</h2>${box(s.second.id)}
    <h2>Timeline</h2>${table(['Event'], g.log.map((l) => [`${l.team != null ? `${teamName(d, l.team)}: ` : ''}${l.text}`]))}`;
  return page(`${s.first.name} v ${s.second.name}`, `${R.name} match report · ${s.match.match_date ?? ''}`, body);
}

/** Match result: header, score line, team comparison, box score, timeline, PDF / CSV, approval, disputes. */
export function TeamSummary({ ctx, matchId }: { ctx: Ctx; matchId: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTab] = useState<'summary' | 'box' | 'log'>('summary');
  const [issue, setIssue] = useState<{ kind: string; text: string } | null>(null);
  const s = useMemo(() => { const m = data?.matches.find((y) => same(y.match_id, matchId)); return data && m ? summarize(R, data, m) : null; }, [data, matchId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!s) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;
  const g = s.state, pn = (id: any) => playerName(data, id);
  const tour = data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id));
  const sideStats = (t: any) => {
    const tot: Record<string, number> = {};
    for (const [p, st] of Object.entries(g.stats)) if (same(data.players.find((y) => same(y.player_id, p))?.team_id, t)) for (const [k2, v] of Object.entries(st)) tot[k2] = (tot[k2] ?? 0) + v;
    return tot;
  };
  const A = sideStats(s.first.id), B = sideStats(s.second.id);
  const best = R.stats[0];
  const top = (t: any) => Object.entries(g.stats).filter(([p]) => same(data.players.find((y) => same(y.player_id, p))?.team_id, t)).sort((x1, x2) => (x2[1][best.key] ?? 0) - (x1[1][best.key] ?? 0)).slice(0, 3);
  const pdf = async () => { try { const { uri } = await Print.printToFileAsync({ html: matchReportHtml(ctx, data, s) }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); } catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); } };
  const csv = async () => { try { const { shareCsv } = await import('../../badmintonData'); await shareCsv(`${s.first.name} v ${s.second.name}`, matchReportHtml(ctx, data, s)); } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } };
  const update = async (patch: any) => { try { await api.update(R.id, 'matches', Number(s.match.match_id), patch); reload(); } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); } };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={[x.hero, { backgroundColor: K.dark }]}>
          <Text style={[x.heroMeta, { color: K.darkSub }]} numberOfLines={1}>{[tour?.tournament_name, s.match.ko_name || (s.match.group ? `Group ${s.match.group}` : ''), `Match ${s.match.match_id}`].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            {[s.first, s.second].map((t, i) => (
              <React.Fragment key={String(t.id)}>
                {i === 1 && <Text style={[x.vs, { color: K.darkSub }]}>VS</Text>}
                <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                  <Text style={[x.heroTeam, same(s.winnerId, t.id) && { color: '#FDE68A' }]} numberOfLines={1}>{t.name}</Text>
                  <Text maxFontSizeMultiplier={TIGHT} style={x.heroScore}>{t.score}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          <View style={x.line} />
          <Text style={x.heroResult}>{resultText(R, data, s)}</Text>
          <Text style={[x.heroMeta, { color: K.darkSub, marginTop: 4 }]}>{[s.match.match_date, s.match.venue, g.detail !== `${s.first.score}-${s.second.score}` ? g.detail : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={x.tabs}>{([['summary', 'Summary'], ['box', 'Box score'], ['log', 'Timeline']] as const).map(([k2, l]) => <Pressable key={k2} onPress={() => setTab(k2)} style={[x.tab, tab === k2 && { borderBottomColor: K.primary }]}><Text style={[x.tabText, tab === k2 && { color: K.primary }]}>{l}</Text></Pressable>)}</View>
        {tab === 'summary' && (
          <>
            {(R.summaryTables?.(s) ?? []).map((tb) => <Panel key={tb.title} style={{ gap: 6 }}><Text style={x.h}>{tb.title}</Text><MiniTable head={tb.head} firstWide={1.6} rows={tb.rows} /></Panel>)}
            {g.line.length > 0 && <Panel style={{ gap: 6 }}><Text style={x.h}>{R.id === 'volleyball' ? 'Sets' : R.id === 'softball' ? 'Line score' : 'By period'}</Text><MiniTable head={['', ...g.line.map((l) => l.label), R.id === 'softball' ? 'R' : 'T', ...(R.id === 'softball' ? ['H', 'E'] : [])]} firstWide={1.6} rows={[[s.first.name, ...g.line.map((l) => l.a), s.first.score, ...(R.id === 'softball' ? [g.a.hits, g.a.errors] : [])], [s.second.name, ...g.line.map((l) => l.b), s.second.score, ...(R.id === 'softball' ? [g.b.hits, g.b.errors] : [])]]} /></Panel>}
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Match comparison</Text>
              {R.stats.filter((c) => (A[c.key] ?? 0) + (B[c.key] ?? 0) > 0).map((c) => {
                const a2 = A[c.key] ?? 0, b2 = B[c.key] ?? 0;
                return (
                  <View key={c.key} style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row' }}><Text style={x.cmpNum}>{a2}</Text><Text style={x.cmpLbl}>{c.label}</Text><Text style={[x.cmpNum, { textAlign: 'right' }]}>{b2}</Text></View>
                    <View style={{ flexDirection: 'row', gap: 4 }}><View style={[x.bar, { flex: Math.max(a2, 0.0001), backgroundColor: K.primary }]} /><View style={[x.bar, { flex: Math.max(b2, 0.0001), backgroundColor: '#EA580C' }]} /></View>
                  </View>
                );
              })}
              {R.stats.every((c) => !(A[c.key] ?? 0) && !(B[c.key] ?? 0)) && <Muted>Player statistics appear when events name the player.</Muted>}
            </Panel>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {[s.first, s.second].map((t) => (
                <Panel key={String(t.id)} style={{ flex: 1, gap: 4 }}>
                  <Text style={[x.label, { color: K.primary }]}>{t.name}</Text>
                  {top(t.id).length === 0 ? <Muted>—</Muted> : top(t.id).map(([p, st]) => <Pressable key={p} onPress={() => go({ name: 'player', playerId: p })}><Text style={{ color: C.text, fontFamily: F.sb }} numberOfLines={1}>{pn(p)}</Text><Muted>{st[best.key] ?? 0} {best.label.toLowerCase()}</Muted></Pressable>)}
                </Panel>
              ))}
            </View>
            {s.status === 'finished' && (
              <Panel style={{ gap: 6 }}>
                <Text style={x.h}>Official's approval</Text>
                {s.match.umpire_approved === 'Yes' ? <Text style={{ color: C.success, fontFamily: F.b }}>✓ Result approved{s.match.approved_by ? ` by ${s.match.approved_by}` : ''}</Text> : <Muted>Not approved yet.</Muted>}
                {s.match.umpire_approved !== 'Yes' && (perms.isUmpire(s.match) || perms.matchOwner(s.match)) && <Btn title="Approve result" onPress={() => update({ umpire_approved: 'Yes', approved_by: perms.me?.name ?? 'Official', approved_at: today() })} />}
              </Panel>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="PDF" variant="secondary" onPress={pdf} style={{ flex: 1 }} />
              <Btn title="CSV" variant="secondary" onPress={csv} style={{ flex: 1 }} />
              <Btn title="Share" variant="secondary" onPress={() => Share.share({ message: `${s.first.name} ${s.first.score}-${s.second.score} ${s.second.name}\n${resultText(R, data, s)}\n— SportsHub` })} style={{ flex: 1 }} />
            </View>
            {s.status !== 'finished' && <Btn title="Open live scoring" onPress={() => go({ name: 'live', matchId: s.match.match_id })} />}
            <Pressable onPress={() => setIssue({ kind: 'score', text: '' })} style={{ alignItems: 'center', padding: 6 }}><Text style={{ color: C.danger, fontFamily: F.sb }}>Report a problem with this match</Text></Pressable>
          </>
        )}
        {tab === 'box' && [s.first, s.second].map((t) => {
          const idsP = [...new Set([...lineupOf(s.match, t.id, data.players, R.onField), ...Object.keys(g.stats).filter((p) => same(data.players.find((y) => same(y.player_id, p))?.team_id, t.id))])];
          return <Panel key={String(t.id)} style={{ gap: 6 }}><Text style={x.h}>{t.name}</Text>{idsP.length ? <MiniTable head={['Player', ...R.stats.slice(0, 5).map((c) => c.label.split(' ')[0])]} firstWide={1.8} rows={idsP.map((p) => [pn(p), ...R.stats.slice(0, 5).map((c) => g.stats[p]?.[c.key] ?? 0)])} /> : <Muted>No players recorded.</Muted>}</Panel>;
        })}
        {tab === 'log' && <Panel style={{ gap: 0 }}>{g.log.length === 0 && <Muted>No events.</Muted>}{g.log.map((l, i) => <Text key={i} style={[{ color: C.text, fontFamily: F.r, paddingVertical: 7 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>{l.team != null ? `${teamName(data, l.team)}: ` : ''}{l.text}</Text>)}</Panel>}
      </ScrollView>
      <Sheet visible={!!issue} onClose={() => setIssue(null)} title="Report a problem">
        {issue && (<>
          <Select label="What's wrong?" value={issue.kind} onChange={(v) => v && setIssue({ ...issue, kind: v })} options={[{ value: 'score', label: 'Wrong score' }, { value: 'player', label: 'Wrong player' }, { value: 'fraud', label: 'Fake match' }, { value: 'conduct', label: 'Conduct' }, { value: 'other', label: 'Other' }]} />
          <Field label="Details" value={issue.text} onChangeText={(v) => setIssue({ ...issue, text: v })} multiline />
          <Btn title="Send to admin" onPress={async () => {
            if (!perms.signedIn) return Alert.alert('Sign in first', 'Profile → Account.');
            if (issue.text.trim().length < 5) return Alert.alert('Describe the problem');
            try { await api.addDispute({ sport: R.id, match_id: s.match.match_id, kind: issue.kind, text: issue.text.trim() }); setIssue(null); Alert.alert('Reported', 'The platform admin will review it.'); } catch (e: any) { Alert.alert('Could not send', e?.message ?? String(e)); }
          }} />
        </>)}
      </Sheet>
    </View>
  );
}

/** All matches: live (not completed), upcoming, completed, with search. */
export function TeamMatches({ ctx, tournamentId, teamId, tab: initial }: { ctx: Ctx; tournamentId?: any; teamId?: any; tab?: 'live' | 'upcoming' | 'finished' }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const [tab, setTab] = useState<'' | 'live' | 'upcoming' | 'finished'>(initial ?? '');
  const [q, setQ] = useState('');
  const sums = useMemo(() => (data ? data.matches.map((m) => summarize(R, data, m)).filter((s) => (tournamentId == null || same(s.match.tournament_id, tournamentId)) && (teamId == null || same(s.first.id, teamId) || same(s.second.id, teamId))).sort(byRecent) : []), [data, tournamentId, teamId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const found = sums.filter((s) => matches(q, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name, data.tournaments.find((t) => same(t.tournament_id, s.match.tournament_id))?.tournament_name));
  const groups = { live: found.filter((s) => s.status === 'live'), upcoming: found.filter((s) => s.status === 'upcoming').reverse(), finished: found.filter((s) => s.status === 'finished') };
  const active = tab || (groups.live.length ? 'live' : groups.upcoming.length ? 'upcoming' : 'finished');
  return (
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search team, tournament, venue or date" />
      <View style={x.seg}>{([['live', 'Live'], ['upcoming', 'Upcoming'], ['finished', 'Completed']] as const).map(([k2, l]) => <Pressable key={k2} onPress={() => setTab(k2)} style={[x.segBtn, active === k2 && { backgroundColor: K.primary }]}><Text style={[x.segText, active === k2 && { color: '#fff' }]}>{l} ({groups[k2].length})</Text></Pressable>)}</View>
      {groups[active].length === 0 && <Muted>{q.trim() ? `No match for “${q.trim()}” here.` : 'No matches here.'}</Muted>}
      {groups[active].map((s) => (
        <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 6 }}>
          <Muted>{[s.match.ko_name, s.match.match_date, s.match.match_time, s.match.venue].filter(Boolean).join(' · ')}</Muted>
          {[s.first, s.second].map((t) => <View key={String(t.id)} style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={[x.team, same(s.winnerId, t.id) && { fontFamily: F.xb }]} numberOfLines={1}>{t.name}</Text>{s.status !== 'upcoming' && <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{t.score}</Text>}</View>)}
          {s.status !== 'upcoming' && <Muted>{s.state.periodLabel}{s.state.detail ? ` · ${s.state.detail}` : ''}</Muted>}
          <Text style={{ color: s.status === 'live' ? C.danger : K.primary, fontFamily: F.b }}>{s.status === 'live' ? '● LIVE · not completed' : resultText(R, data, s)}</Text>
        </Panel>
      ))}
      <Btn title="New match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  dotText: { color: C.sub, fontFamily: F.b },
  h: { color: C.text, fontFamily: F.b, fontSize: 18 },
  sub: { color: C.text, fontFamily: F.b, fontSize: 16 },
  review: { color: C.text, fontFamily: F.b, fontSize: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.card, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { borderRadius: 18, padding: 16 },
  heroMeta: { fontFamily: F.r, fontSize: 13, textAlign: 'center' },
  vs: { fontFamily: F.m, paddingHorizontal: 8 },
  heroTeam: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  heroScore: { color: '#fff', fontFamily: F.b, fontSize: 48, fontVariant: ['tabular-nums'] },
  line: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 12 },
  heroResult: { color: '#fff', fontFamily: F.b, fontSize: 16, textAlign: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  label: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  cmpNum: { width: 40, color: C.text, fontFamily: F.sb, fontSize: 15 },
  cmpLbl: { flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.r, fontSize: 13 },
  bar: { height: 6, borderRadius: 3 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  team: { flex: 1, color: C.text, fontFamily: F.sb, fontSize: 16 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 22, fontVariant: ['tabular-nums'] },
});
