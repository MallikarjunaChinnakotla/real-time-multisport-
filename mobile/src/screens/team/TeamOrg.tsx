import { openInbox, shareJoinLink } from '../../invite';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { esc, kv, page, table } from '../../insights';
import { addToIdList, getIdList, getMe } from '../../storage';
import { loadTeamSport, playerName, playerTotals, resultText, rulesOfPack, standings, summarize, teamName, type TData } from '../../team/core';
import { autoGroups, bracket, formatOfTournament, groupCount, groupsOf, leagueFixtures, nextKnockoutMatches, registrationState, tournamentProgress, tournamentTeams, TOUR_FORMATS, tourFormatLabel } from '../../tournament';
import { attempt, Btn, C, confirmDelete, DateField, F, Field, matches, Muted, SearchBar, SearchSelect, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import TournamentCard, { longDate, tournamentStatus } from '../TournamentCard';
import { Icon, Panel } from '../cricket/parts';
import { pickPhoto } from '../cricket/PlayerForm';
import { Avatar } from '../cricket/TeamDetails';
import type { Ctx } from './TeamHub';

const opts = (xs: [string, string][]) => xs.map(([value, label]) => ({ value, label }));
const GOAL = ['football', 'hockey', 'handball'];
/** Knockout matches must produce a winner: goal sports get extra time / shootout. */
const koRules = (ctx: Ctx, t: any) => ({ ...rulesOfPack(ctx.R, t), ...(GOAL.includes(ctx.R.id) && (!t.extra_time || t.extra_time === 'none') ? { extra_time: ctx.R.id === 'hockey' ? 'so' : 'et_so' } : {}) });

export function TeamTournaments({ ctx, create }: { ctx: Ctx; create?: boolean }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const MINE = `${R.id}.myTournaments`;
  const [mine, setMine] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'' | 'Ongoing' | 'Upcoming' | 'Completed'>('');
  const [d0, setD0] = useState<Record<string, string>>({ tournament_name: '', logo: '', organizer: '', start_date: today(), end_date: today(), location: '', grounds: '', tournament_format: 'league', groups: '1', legs: '1', qualifiers: '', team_count: '', players_per_team: String(R.squadMax), reg_fee: '', reg_deadline: '', visibility: 'public', rules_text: '', age_category: 'Open', gender_category: 'Men', ...Object.fromEntries(R.rules.map((r) => [r.key, r.def])), ...Object.fromEntries((R.tournamentFields ?? []).map((r) => [r.key, r.def])) });
  const [saving, setSaving] = useState(false);
  useEffect(() => { getIdList(MINE).then(setMine); getMe().then((me) => me.name && setD0((x2) => ({ ...x2, organizer: x2.organizer || me.name }))); }, []);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (create) {
    const set = (p: Record<string, string>) => setD0({ ...d0, ...p });
    const submit = async () => {
      if (!d0.tournament_name.trim() || !d0.location.trim()) return Alert.alert('Missing details', 'Enter the name and city.');
      if (d0.end_date < d0.start_date) return Alert.alert('Dates', 'The end date must be on or after the start date.');
      if (d0.tournament_format !== 'knockout' && Number(d0.groups) > 1 && d0.team_count && Number(d0.team_count) < Number(d0.groups) * 2) return Alert.alert('Groups', `${d0.groups} groups need at least ${Number(d0.groups) * 2} teams.`);
      setSaving(true);
      try {
        const nums = ['groups', 'legs', 'qualifiers', 'team_count', 'players_per_team', ...(R.tournamentFields ?? []).filter((r) => r.options?.every(([v]) => /^\d+$/.test(v))).map((r) => r.key)];
        const body: any = {}; Object.entries(d0).forEach(([k2, v]) => { body[k2] = nums.includes(k2) ? (v === '' ? '' : Number(v)) : String(v).trim(); });
        const row = await api.add(R.id, 'tournaments', { ...body, created_at: today() });
        if (row?.tournament_id != null) { setMine(await addToIdList(MINE, row.tournament_id)); go({ name: 'tournament', tournamentId: row.tournament_id }); }
      } catch (e: any) { Alert.alert('Could not create', e?.message ?? String(e)); } finally { setSaving(false); }
    };
    return (
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ gap: 12 }}>
          <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ logo: u }); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Avatar name={d0.tournament_name || 'T'} uri={d0.logo} size={60} /><Muted>Tap to upload a logo</Muted></Pressable>
          <Field label="Tournament name *" value={d0.tournament_name} onChangeText={(v) => set({ tournament_name: v })} />
          <Field label="Organizer" value={d0.organizer} onChangeText={(v) => set({ organizer: v })} />
          <DateField label="Start date" value={d0.start_date} onChange={(v) => set({ start_date: v, end_date: d0.end_date < v ? v : d0.end_date })} />
          <DateField label="End date" value={d0.end_date} onChange={(v) => set({ end_date: v })} minimumDate={d0.start_date} />
          <Field label="City *" value={d0.location} onChangeText={(v) => set({ location: v })} />
          <Field label="Venues (comma separated)" value={d0.grounds} onChangeText={(v) => set({ grounds: v })} />
          <Select label="Category" value={d0.gender_category} onChange={(v) => v && set({ gender_category: v })} options={opts([['Men', 'Men'], ['Women', 'Women'], ['Mixed', 'Mixed'], ['Open', 'Open']])} />
          <Select label="Age category" value={d0.age_category} onChange={(v) => v && set({ age_category: v })} options={opts([['U-14', 'U-14'], ['U-17', 'U-17'], ['U-19', 'U-19'], ['Senior', 'Senior'], ['Open', 'Open']])} />
        </Panel>
        <Text style={x.h}>Match rules</Text>
        <Panel style={{ gap: 12 }}>
          {R.rules.map((r) => r.options ? <Select key={r.key} label={r.label} value={d0[r.key]} onChange={(v) => v && set({ [r.key]: v, ...(r.key === 'ruleset' ? { period_minutes: v === 'nba' ? '12' : '10' } : {}) })} options={opts(r.options)} />
            : <Field key={r.key} label={r.label} value={d0[r.key]} onChangeText={(v) => set({ [r.key]: v.replace(/\D/g, '') })} keyboardType="number-pad" />)}
          <Muted>{R.rulesSummary(d0)}. {R.tableNote}</Muted>
        </Panel>
        <Text style={x.h}>Format</Text>
        <Panel style={{ gap: 12 }}>
          <Select label="Tournament format" value={d0.tournament_format} onChange={(v) => v && set({ tournament_format: v })} options={TOUR_FORMATS.map(([k2, l]) => ({ value: k2, label: l }))} />
          {d0.tournament_format !== 'league' && <Select label="Third-place match" value={d0.third_place ?? ''} onChange={(v) => set({ third_place: v ?? '' })} options={[{ value: '', label: 'No' }, { value: 'Yes', label: 'Yes: the losing semi-finalists play off' }]} />}
          {d0.tournament_format !== 'knockout' && (<>
            <Select label="League stage" value={d0.groups === '1' ? 'normal' : 'groups'} onChange={(v) => v && set({ groups: v === 'normal' ? '1' : d0.groups === '1' ? '2' : d0.groups, qualifiers: '' })} options={opts([['normal', 'Normal (one table, everyone plays everyone)'], ['groups', 'Groups (Group A, B…)']])} />
            {d0.groups !== '1' && <Select label="Number of groups" value={d0.groups} onChange={(v) => v && set({ groups: v, qualifiers: '' })} options={['2', '3', '4', '8'].map((g2) => ({ value: g2, label: `${g2} groups` }))} />}
            <Select label="Each pair plays" value={d0.legs} onChange={(v) => v && set({ legs: v })} options={opts([['1', 'Once'], ['2', 'Twice (home and away)']])} />
          </>)}
          {d0.tournament_format === 'league_knockout' && <Select label={d0.groups === '1' ? 'Teams that reach the knockouts' : 'Qualify per group'} value={d0.qualifiers || (d0.groups === '1' ? '4' : '2')} onChange={(v) => v && set({ qualifiers: v })} options={(d0.groups === '1' ? ['2', '4', '8'] : ['1', '2']).map((q2) => ({ value: q2, label: `Top ${q2}` }))} />}
          {/* the sport's own tournament options (src/<sport>.ts → tournamentFields) */}
          {(R.tournamentFields ?? []).filter((r) => !r.show || r.show(d0.tournament_format)).map((r) => (
            <View key={r.key} style={{ gap: 4 }}><Select label={r.label} value={d0[r.key]} onChange={(v) => v && set({ [r.key]: v })} options={opts(r.options ?? [])} />{!!r.hint && <Muted>{r.hint}</Muted>}</View>
          ))}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Number of teams" value={d0.team_count} onChangeText={(v) => set({ team_count: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label="Max squad size" value={d0.players_per_team} onChangeText={(v) => set({ players_per_team: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
          </View>
          <Field label="Registration fee (optional)" value={d0.reg_fee} onChangeText={(v) => set({ reg_fee: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" />
          <DateField label="Registration deadline" value={d0.reg_deadline} onChange={(v) => set({ reg_deadline: v })} />
          <Select label="Visibility" value={d0.visibility} onChange={(v) => v && set({ visibility: v })} options={opts([['public', 'Public'], ['private', 'Private']])} />
        </Panel>
        <Field label="Other rules / notes" value={d0.rules_text} onChangeText={(v) => set({ rules_text: v })} multiline />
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
      <View style={x.seg}>{(['Ongoing', 'Upcoming', 'Completed'] as const).map((k2) => <Pressable key={k2} onPress={() => setCat(k2)} style={[x.segBtn, active === k2 && { backgroundColor: K.primary }]}><Text style={[x.segText, active === k2 && { color: '#fff' }]}>{k2 === 'Completed' ? 'Past' : k2} ({by[k2].length})</Text></Pressable>)}</View>
      {by[active].length === 0 && <Muted>No tournaments here.</Muted>}
      {by[active].map((t) => <TournamentCard key={t.tournament_id} t={t} teams={data.teams} matches={data.matches} showFormat={false} onManage={() => go({ name: 'tournament', tournamentId: t.tournament_id })} onDelete={() => confirmDelete(t.tournament_name, () => attempt(() => api.remove(R.id, 'tournaments', Number(t.tournament_id))).then(() => reload()))} />)}
    </ScrollView>
  );
}

function tournamentReportHtml(ctx: Ctx, d: TData, t: any) {
  const { R } = ctx, sums = d.matches.map((m) => summarize(R, d, m)), tf = (dd: any, tt: any, ss: any[]) => standings(R, dd, tt, ss);
  const tables = standings(R, d, t, sums), br = bracket(d as any, t, sums, tf), pr = tournamentProgress(d as any, t, sums, tf);
  const body = `${kv([['Format', tourFormatLabel(t)], ['Matches', `${pr.done} of ${pr.total}`], ['Champion', br.champion != null ? teamName(d, br.champion) : '–'], ['Rules', R.rulesSummary(t)]])}
    ${tables.map((g) => `<h2>${esc(g.label)}</h2>${table(['Team', 'P', 'W', 'D', 'L', 'F', 'A', 'Diff', 'Pts'], g.rows.map((r: any) => [r.name, r.played, r.won, r.drawn, r.lost, r.f, r.a, r.diff, r.points]))}`).join('')}
    <h2>Results</h2>${table(['Date', 'Match', 'Result'], sums.filter((s) => same(s.match.tournament_id, t.tournament_id) && s.status === 'finished').map((s) => [String(s.match.match_date ?? ''), `${s.first.name} ${s.state.detail} ${s.second.name}`, resultText(R, d, s)]))}`;
  return page(t.tournament_name, `${R.name} tournament report`, body);
}

type Tab = 'overview' | 'teams' | 'players' | 'fixtures' | 'table' | 'awards' | 'settings';
export function TeamTournament({ ctx, tournamentId }: { ctx: Ctx; tournamentId: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTabRaw] = useState<Tab>('overview');
  const [tq, setTq] = useState('');
  const setTab = (k2: Tab) => { setTabRaw(k2); setTq(''); };
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState<Record<string, string> | null>(null);
  const [alloc, setAlloc] = useState<any>(null);
  const tf = (dd: any, tt: any, ss: any[]) => standings(R, dd, tt, ss);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.tournaments.find((y) => same(y.tournament_id, tournamentId));
    if (!t) return null;
    const sums = data.matches.map((m) => summarize(R, data, m));
    const st = playerTotals(R, data, (m) => same(m.tournament_id, tournamentId));
    const best = R.stats[0];
    return { t, sums, mine: sums.filter((s) => same(s.match.tournament_id, tournamentId)), tables: standings(R, data, t, sums), br: bracket(data as any, t, sums, tf), progress: tournamentProgress(data as any, t, sums, tf),
      all: tournamentTeams(data as any, t, true), approved: tournamentTeams(data as any, t), reg: registrationState(data as any, t), nextKo: nextKnockoutMatches(data as any, t, sums, { tables: tf, rules: koRules(ctx, t) }),
      leaders: R.stats.slice(0, 3).map((c) => ({ c, row: Object.entries(st).filter(([, s2]) => (s2[c.key] ?? 0) > 0).sort((a2, b2) => (b2[1][c.key] ?? 0) - (a2[1][c.key] ?? 0))[0] })), best, st };
  }, [data, tournamentId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This tournament no longer exists.</Muted></Panel></ScrollView>;
  const { t, mine, tables, br, progress } = view;
  const org = perms.isOrganiser(t);
  const fmt = formatOfTournament(t), G = groupCount(t);
  const runAll = async (label: string, items: any[], fn: (i: any) => Promise<any>) => { setBusy(true); let n = 0; for (const it of items) { try { await fn(it); n++; } catch { /* counted */ } } setBusy(false); reload(); Alert.alert(label, `${n} of ${items.length} done.`); };
  // a sport can create its knockout matches its own way (e.g. two legs) — src/<sport>.ts → createKnockout
  const createKo = (m: any) => (R.createKnockout ? R.createKnockout(m, t, (row) => api.add(R.id, 'matches', row)) : api.add(R.id, 'matches', m));
  const updTeam = (id: any, patch: any) => attempt(() => api.update(R.id, 'teams', Number(id), patch)).then((ok) => { if (ok) reload(); });
  const updTour = (patch: any) => attempt(() => api.update(R.id, 'tournaments', Number(tournamentId), patch)).then((ok) => { if (ok) reload(); });
  const pending = view.all.filter((y) => y.status === 'pending');
  const generate = () => {
    if (!gen) return;
    if (G > 1 && (groupsOf(data as any, t).find((g2) => !g2.name)?.teams.length ?? 0)) return Alert.alert('Teams without a group', 'Auto-assign groups on the Teams tab first.');
    const times = (gen.times ?? '').split(',').map((s2) => s2.trim()).filter(Boolean);
    const list = leagueFixtures(data as any, t, { start: gen.start, perDay: Number(gen.perDay) || 2, times: times.length ? times : [''], legs: Number(t.legs) === 2 ? 2 : 1, rules: rulesOfPack(R, t) });
    setGen(null); runAll('Fixtures created', list, (m) => api.add(R.id, 'matches', m));
  };
  const pdf = async () => { try { const { uri } = await Print.printToFileAsync({ html: tournamentReportHtml(ctx, data, t) }); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); } catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? String(e)); } };
  const csv = async () => { try { const { shareCsv } = await import('../../badmintonData'); await shareCsv(t.tournament_name, tournamentReportHtml(ctx, data, t)); } catch (e: any) { Alert.alert('Could not export', e?.message ?? String(e)); } };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={[x.hero, { backgroundColor: K.dark }]}>
          <Text style={x.heroName}>{t.tournament_name}</Text>
          <Text style={[x.heroMeta, { color: K.darkSub }]}>{[String(t.start_date ?? '').slice(0, 4) && `Season ${String(t.start_date).slice(0, 4)}`, tournamentStatus(t), mine.some((s) => String(s.match.stage ?? '').startsWith('KO')) ? 'Knockout stage' : fmt === 'knockout' ? 'Knockout' : 'League stage'].filter(Boolean).join(' · ')}</Text>
          <Text style={[x.heroMeta, { color: K.darkSub }]}>{view.approved.length} teams · {tourFormatLabel(t)} · {R.rulesSummary(t)}</Text>
          <View style={x.bar}><View style={[x.barFill, { width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
          <Text style={[x.heroMeta, { color: K.darkSub }]}>{progress.done} of {progress.total} matches completed</Text>
        </View>
        <View style={x.mgGrid}>
          {([['overview', 'mci:view-grid-outline', 'Overview'], ['teams', 'users', 'Teams'], ['players', 'user', 'Players'], ['fixtures', 'calendar', 'Fixtures'], ['matches', 'mci:clipboard-list-outline', 'Matches'], ['table', 'mci:format-list-numbered', fmt === 'knockout' ? 'Draw' : 'Points Table'], ['awards', 'mci:medal-outline', 'Awards'], ['settings', 'settings', 'Settings']] as const).map(([k2, icon, l]) => (
            <Pressable key={k2} onPress={() => (k2 === 'matches' ? go({ name: 'matches', tournamentId }) : setTab(k2 as Tab))} style={({ pressed }) => [x.mgTile, tab === k2 && { borderColor: K.primary, backgroundColor: K.soft }, pressed && { opacity: 0.7 }]}>
              <Icon name={icon} size={22} color={K.primary} /><Text maxFontSizeMultiplier={TIGHT} style={[x.mgText, tab === k2 && { color: K.primary }]} numberOfLines={1}>{l}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'overview' && (<>
          {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><Text style={x.h}>Champions: {teamName(data, br.champion)}</Text></Panel>}
          <Panel style={{ gap: 6 }}>
            <Muted>{tournamentStatus(t)} · {longDate(t.start_date)} – {longDate(t.end_date)}</Muted>
            <Muted>{[t.location, t.grounds].filter(Boolean).join(' · ')}</Muted>
            {t.organizer ? <Muted>Organised by {t.organizer}</Muted> : null}
            <Muted>{view.reg.open ? `Registration open${t.reg_deadline ? ` until ${longDate(t.reg_deadline)}` : ''}` : view.reg.reason}{t.reg_fee ? ` · fee ₹${t.reg_fee}` : ''}</Muted>
            {t.rules_text ? <Muted>{t.rules_text}</Muted> : null}
          </Panel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn title="Invite teams (link)" variant="secondary" onPress={() => shareJoinLink(R.id, 'team', tournamentId, t.tournament_name)} style={{ flex: 1 }} />
            <Btn title="Requests" variant="secondary" onPress={openInbox} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn title="Register a team" disabled={!view.reg.open} onPress={() => go({ name: 'teams', tournamentId, create: true })} style={{ flex: 1 }} />
            <Btn title="PDF" variant="secondary" onPress={pdf} style={{ flex: 0.6 }} />
            <Btn title="CSV" variant="secondary" onPress={csv} style={{ flex: 0.6 }} />
          </View>
        </>)}
        {tab === 'teams' && (<>
          <Btn title="Register a team" variant="secondary" disabled={!view.reg.open} onPress={() => go({ name: 'teams', tournamentId, create: true })} />
          {org && pending.length > 0 && <Panel style={{ gap: 4 }}><Text style={x.h}>Waiting for approval</Text>{pending.map((tm) => (
            <View key={tm.team_id} style={x.row}><Text style={[x.name, { flex: 1 }]}>{tm.team_name}</Text>
              <Pressable onPress={() => updTeam(tm.team_id, { status: 'approved' })} style={[x.pill, { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: '#fff', fontFamily: F.b }}>Approve</Text></Pressable>
              <Pressable onPress={() => updTeam(tm.team_id, { status: 'rejected' })} style={x.pill}><Text style={{ color: C.danger, fontFamily: F.b }}>Reject</Text></Pressable></View>
          ))}</Panel>}
          <Panel style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={x.h}>Teams ({view.approved.length})</Text>{org && G > 1 && <Pressable disabled={busy} onPress={() => runAll('Groups created', autoGroups(view.approved, G), (a2) => api.update(R.id, 'teams', Number(a2.teamId), { group: a2.group }))}><Text style={{ color: K.primary, fontFamily: F.b }}>Auto-assign groups</Text></Pressable>}</View>
            {view.approved.length > 4 && <SearchBar value={tq} onChange={setTq} placeholder="Search teams" />}
            {view.approved.filter((tm) => matches(tq, tm.team_name, tm.group && `Group ${tm.group}`)).map((tm) => (
              <View key={tm.team_id} style={x.row}>
                <Pressable style={{ flex: 1 }} onPress={() => go({ name: 'team', teamId: tm.team_id })}><Text style={x.name}>{tm.team_name}</Text><Muted>{data.players.filter((p) => same(p.team_id, tm.team_id)).length} players{t.reg_fee ? ` · fee ${tm.fee_paid === 'Yes' ? 'paid' : 'due'}` : ''}</Muted></Pressable>
                {org && t.reg_fee ? <Pressable onPress={() => updTeam(tm.team_id, { fee_paid: tm.fee_paid === 'Yes' ? 'No' : 'Yes' })} style={[x.pill, tm.fee_paid === 'Yes' && { backgroundColor: K.soft }]}><Text style={{ color: C.text, fontFamily: F.sb }}>{tm.fee_paid === 'Yes' ? '₹ Paid' : '₹ Due'}</Text></Pressable> : null}
                {G > 1 && (org ? 'ABCDEFGH'.slice(0, G).split('').map((g2) => <Pressable key={g2} onPress={() => updTeam(tm.team_id, { group: g2 })} style={[x.gchip, tm.group === g2 && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: tm.group === g2 ? '#fff' : C.text, fontFamily: F.b }}>{g2}</Text></Pressable>) : tm.group ? <Muted>Group {tm.group}</Muted> : null)}
              </View>
            ))}
            {view.approved.length === 0 && <Muted>No teams yet.</Muted>}
          </Panel>
        </>)}
        {tab === 'players' && (<>
          <SearchBar value={tq} onChange={setTq} placeholder="Search player or team" />
          <Panel style={{ paddingVertical: 4 }}>
            {(() => {
              const idsT = new Set(view.approved.map((tm) => String(tm.team_id)));
              const ps = data.players.filter((p) => idsT.has(String(p.team_id)) && matches(tq, p.player_name, teamName(data, p.team_id), p.position));
              if (!ps.length) return <View style={{ padding: 12 }}><Muted>No players.</Muted></View>;
              return ps.sort((a2, b2) => (view.st[String(b2.player_id)]?.[view.best.key] ?? 0) - (view.st[String(a2.player_id)]?.[view.best.key] ?? 0)).map((p, i) => (
                <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.row, { paddingVertical: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                  <Avatar name={p.player_name} uri={p.profile_image} size={36} /><View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{teamName(data, p.team_id)}{p.position ? ` · ${p.position}` : ''}</Muted></View>
                  <Text style={{ color: K.primary, fontFamily: F.b }}>{view.st[String(p.player_id)]?.[view.best.key] ?? 0}</Text>
                </Pressable>
              ));
            })()}
          </Panel>
        </>)}
        {tab === 'fixtures' && (<>
          {org && fmt !== 'knockout' && !mine.some((s) => !String(s.match.stage ?? '').startsWith('KO')) && <Btn title="Generate league fixtures" disabled={busy} onPress={() => setGen({ start: t.start_date > today() ? t.start_date : today(), perDay: '2', times: '16:00, 18:00' })} />}
          {org && fmt !== 'league' && view.nextKo.length > 0 && <Btn title={`Create ${view.nextKo[0].ko_name.replace(/ \d+$/, '')} matches (${view.nextKo.length})`} disabled={busy} onPress={() => runAll('Knockout matches created', view.nextKo, createKo)} />}
          {org && <Btn title="Schedule a match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />}
          {mine.length > 0 && <SearchBar value={tq} onChange={setTq} placeholder="Search team, venue, date or round" />}
          {mine.length === 0 && <Muted>No fixtures yet.</Muted>}
          {[...mine].filter((s) => matches(tq, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name)).sort((a2, b2) => String(a2.match.match_date ?? '').localeCompare(String(b2.match.match_date ?? ''))).map((s) => (
            <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}><Text style={{ flex: 1, color: C.sub, fontFamily: F.r, fontSize: 13 }}>{[s.match.ko_name, s.match.group ? `Group ${s.match.group}` : '', s.match.match_date, s.match.match_time, s.match.venue].filter(Boolean).join(' · ')}</Text>{org && s.status === 'upcoming' && <Pressable hitSlop={10} onPress={() => setAlloc({ ...s.match, scorer_pin: '' })}><Icon name="edit-2" size={16} color={K.primary} /></Pressable>}</View>
              <Text style={x.name}>{s.first.name} {s.status !== 'upcoming' ? s.state.detail : 'v'} {s.second.name}</Text>
              <Text style={{ color: s.status === 'live' ? C.danger : C.sub, fontFamily: F.m }}>{s.status === 'live' ? '● LIVE' : resultText(R, data, s)}</Text>
            </Panel>
          ))}
        </>)}
        {tab === 'table' && (<>
          {fmt !== 'knockout' && tables.map((g2: any) => (
            <Panel key={g2.name} style={{ gap: 0 }}>
              <View style={[x.ptHead, { backgroundColor: K.dark }]}><Text style={x.heroName}>{tables.length > 1 ? g2.label : t.tournament_name}</Text><Text style={[x.heroMeta, { color: K.darkSub }]}>{tables.length > 1 ? t.tournament_name : 'League stage'}</Text></View>
              <PointsRows rows={g2.rows} qualify={g2.qualify} ctx={ctx} />
            </Panel>
          ))}
          {fmt !== 'knockout' && <Muted>{R.tableNote}</Muted>}
          {br.rounds.length > 0 && (
            <Panel style={{ gap: 8 }}>
              <Text style={x.h}>Knockout stage</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {br.rounds.map((R2) => (
                  <View key={R2.round} style={{ width: 190, justifyContent: 'space-around', gap: 12 }}>
                    {R2.matches.map((m) => { const fin = m.name === 'Final'; return (
                      <Pressable key={m.slot} disabled={!m.summary} onPress={() => m.summary && go({ name: 'summary', matchId: m.summary.match.match_id })} style={[x.ko, { borderColor: K.darkSub, backgroundColor: K.soft }, fin && { backgroundColor: K.dark, borderColor: K.dark }]}>
                        {fin && <Text style={{ color: '#fff', fontFamily: F.xb, textAlign: 'center', letterSpacing: 1 }}>FINAL</Text>}
                        {[m.a, m.b].map((sl, i) => <Text key={i} numberOfLines={1} style={{ textAlign: 'center', paddingVertical: 5, color: fin ? '#fff' : K.dark, fontFamily: m.winnerId != null && same(m.winnerId, sl.teamId) ? F.xb : F.sb, borderTopWidth: i ? 1 : 0, borderTopColor: fin ? 'rgba(255,255,255,0.2)' : C.line }}>{sl.teamId != null ? teamName(data, sl.teamId) : sl.label}</Text>)}
                        {!fin && <Text style={{ color: C.sub, fontSize: 11, textAlign: 'center' }}>{m.bye ? `${m.name} · bye` : m.name}</Text>}
                      </Pressable>
                    ); })}
                  </View>
                ))}
              </ScrollView>
            </Panel>
          )}
        </>)}
        {tab === 'awards' && (<>
          {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><View><Muted>Champions</Muted><Text style={x.h}>{teamName(data, br.champion)}</Text></View></Panel>}
          {view.leaders.map(({ c, row }) => (
            <Panel key={c.key} onPress={row ? () => go({ name: 'player', playerId: row[0] }) : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={[x.awIcon, { backgroundColor: K.soft }]}><Icon name="mci:medal" size={24} color={K.primary} /></View>
              <View style={{ flex: 1 }}><Muted>Most {c.label.toLowerCase()}{progress.done < progress.total ? ' (so far)' : ''}</Muted><Text style={{ color: C.text, fontFamily: F.b, fontSize: 16 }}>{row ? playerName(data, row[0]) : '—'}</Text>{row ? <Text style={{ color: K.primary, fontFamily: F.sb }}>{row[1][c.key]} · {teamName(data, data.players.find((p) => same(p.player_id, row[0]))?.team_id)}</Text> : null}</View>
            </Panel>
          ))}
        </>)}
        {tab === 'settings' && (<>
          {!org && <Panel><Muted>Only the organiser can change settings.</Muted></Panel>}
          {org && (<>
            <Panel style={{ gap: 10 }}>
              <Text style={x.h}>Settings</Text>
              {R.rules.filter((r) => r.options).map((r) => <Select key={r.key} label={r.label} value={String(t[r.key] ?? r.def)} onChange={(v) => v && updTour({ [r.key]: v })} options={opts(r.options!)} />)}
              <Select label="Visibility" value={t.visibility || 'public'} onChange={(v) => v && updTour({ visibility: v })} options={opts([['public', 'Public'], ['private', 'Private']])} />
              <Select label="Team registration" value={t.reg_closed === 'Yes' ? 'closed' : 'open'} onChange={(v) => v && updTour({ reg_closed: v === 'closed' ? 'Yes' : '' })} options={opts([['open', 'Open'], ['closed', 'Closed']])} />
              {(R.tournamentFields ?? []).filter((r) => !r.show || r.show(fmt)).map((r) => <Select key={r.key} label={r.label} value={String(t[r.key] ?? r.def)} onChange={(v) => v && updTour({ [r.key]: /^\d+$/.test(v) ? Number(v) : v })} options={opts(r.options ?? [])} />)}
              <Muted>Rule changes apply to matches created from now on.</Muted>
            </Panel>
            <Btn title="Delete tournament" variant="danger" onPress={() => confirmDelete(t.tournament_name, async () => { if (await attempt(() => api.remove(R.id, 'tournaments', Number(tournamentId)))) go({ name: 'tournaments' }); })} />
          </>)}
        </>)}
      </ScrollView>
      <Sheet visible={!!gen} onClose={() => setGen(null)} title="Generate fixtures">
        {gen && (<>
          <DateField label="First match day" value={gen.start} onChange={(v) => setGen({ ...gen, start: v })} />
          <Select label="Matches per day" value={gen.perDay} onChange={(v) => v && setGen({ ...gen, perDay: v })} options={['1', '2', '3', '4', '6'].map((n) => ({ value: n, label: n }))} />
          <Field label="Start times (comma separated)" value={gen.times} onChangeText={(v) => setGen({ ...gen, times: v })} />
          <Btn title="Create fixtures" onPress={generate} />
        </>)}
      </Sheet>
      <Sheet visible={!!alloc} onClose={() => setAlloc(null)} title="Edit fixture">
        {alloc && (<>
          <Field label="Venue" value={alloc.venue ?? ''} onChangeText={(v) => setAlloc({ ...alloc, venue: v })} />
          <DateField label="Date" value={alloc.match_date ?? ''} onChange={(v) => setAlloc({ ...alloc, match_date: v })} />
          <Field label="Start time (HH:MM)" value={alloc.match_time ?? ''} onChangeText={(v) => setAlloc({ ...alloc, match_time: v })} />
          <Field label="Referee / umpire" value={alloc.referee ?? ''} onChangeText={(v) => setAlloc({ ...alloc, referee: v })} />
          <Field label="Official's mobile" value={alloc.umpire1_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1_phone: v })} keyboardType="phone-pad" />
          <Field label="Scorer mobile" value={alloc.scorer_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_phone: v })} keyboardType="phone-pad" />
          <Field label={alloc.scorer_code_set ? 'New scorer code (blank = keep)' : 'Scorer code (optional)'} value={alloc.scorer_pin ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_pin: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
          <Btn title="Save" onPress={async () => { const patch: any = { venue: alloc.venue ?? '', match_date: alloc.match_date ?? '', match_time: alloc.match_time ?? '', referee: alloc.referee ?? '', umpire1_phone: alloc.umpire1_phone ?? '', scorer_phone: alloc.scorer_phone ?? '' }; if (alloc.scorer_pin) patch.scorer_pin = alloc.scorer_pin; if (await attempt(() => api.update(R.id, 'matches', Number(alloc.match_id), patch))) { setAlloc(null); reload(); } }} />
          <Btn title="Delete match" variant="danger" onPress={() => confirmDelete('this match', async () => { if (await attempt(() => api.remove(R.id, 'matches', Number(alloc.match_id)))) { setAlloc(null); reload(); } })} />
        </>)}
      </Sheet>
    </View>
  );
}

function PointsRows({ rows, qualify, ctx }: { rows: any[]; qualify: number; ctx: Ctx }) {
  const { R, K, go } = ctx;
  const cols: [string, (r: any) => any, number][] = [['P', (r) => r.played, 26], ['W', (r) => r.won, 26], ...(R.draws ? [['D', (r: any) => r.drawn, 26] as [string, (r: any) => any, number]] : []), ['L', (r) => r.lost, 26], [R.unit === 'sets' ? 'Sets' : 'Diff', (r) => (R.unit === 'sets' ? `${r.f}-${r.a}` : `${r.diff > 0 ? '+' : ''}${r.diff}`), 46], ['Pts', (r) => r.points, 34]];
  return (
    <View>
      <View style={x.tr}><Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Team</Text>{cols.map(([h, , w]) => <Text key={h} style={[x.th, { width: w }]}>{h}</Text>)}</View>
      {rows.map((r, i) => (
        <Pressable key={String(r.id)} onPress={() => go({ name: 'team', teamId: r.id })} style={[x.tr, { borderTopWidth: 1, borderTopColor: C.line }]}>
          <Text style={[x.td, { flex: 1, textAlign: 'left' }, i < qualify && r.played > 0 && { color: K.primary, fontFamily: F.b }]} numberOfLines={1}>{i + 1}. {r.name}</Text>
          {cols.map(([h, fn, w]) => <Text key={h} style={[x.td, { width: w }, h === 'Pts' && { fontFamily: F.xb, color: K.primary }]}>{fn(r)}</Text>)}
        </Pressable>
      ))}
    </View>
  );
}

export function TeamPointsTable({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const [picked, setPicked] = useState(tournamentId != null ? String(tournamentId) : '');
  const [q, setQ] = useState('');
  const view = useMemo(() => {
    if (!data) return null;
    const order = { Ongoing: 0, Upcoming: 1, Completed: 2 } as Record<string, number>;
    const list = data.tournaments.filter((t) => t.visibility !== 'private' && formatOfTournament(t) !== 'knockout').sort((a2, b2) => (order[tournamentStatus(a2)] ?? 3) - (order[tournamentStatus(b2)] ?? 3));
    const t = list.find((y) => String(y.tournament_id) === picked) ?? list[0];
    return { list, t, tables: t ? standings(R, data, t, data.matches.map((m) => summarize(R, data, m))) : [] };
  }, [data, picked]);
  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const { list, t, tables } = view;
  if (!t) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>No league tournaments yet.</Muted></Panel></ScrollView>;
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <SearchBar value={q} onChange={setQ} placeholder="Search tournament by name or city" />
      {q.trim() !== '' && <Panel style={{ paddingVertical: 4 }}>{list.filter((y) => matches(q, y.tournament_name, y.location, y.organizer)).slice(0, 10).map((y, i) => <Pressable key={y.tournament_id} onPress={() => { setPicked(String(y.tournament_id)); setQ(''); }} style={[{ paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}><Text style={x.name}>{y.tournament_name}</Text><Muted>{[tournamentStatus(y), y.location].filter(Boolean).join(' · ')}</Muted></Pressable>)}</Panel>}
      {list.length > 1 && !q.trim() && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{list.map((y) => { const on = same(y.tournament_id, t.tournament_id); return <Pressable key={y.tournament_id} onPress={() => setPicked(String(y.tournament_id))} style={[x.pill, on && { backgroundColor: K.primary, borderColor: K.primary }, { maxWidth: 220 }]}><Text style={{ color: on ? '#fff' : C.text, fontFamily: F.sb }} numberOfLines={1}>{y.tournament_name}</Text></Pressable>; })}</ScrollView>}
      <Pressable onPress={() => go({ name: 'tournament', tournamentId: t.tournament_id })} style={[x.ptHead, { backgroundColor: K.dark }]}><Text style={x.heroName}>{t.tournament_name}</Text><Text style={[x.heroMeta, { color: K.darkSub }]}>{[String(t.start_date ?? '').slice(0, 4) && `Season ${String(t.start_date).slice(0, 4)}`, tournamentStatus(t), tables.length > 1 ? `${tables.length} groups` : ''].filter(Boolean).join(' · ')}</Text></Pressable>
      {tables.length === 0 && <Panel><Muted>No teams approved yet.</Muted></Panel>}
      {tables.map((g2: any) => <Panel key={g2.name} style={{ gap: 0 }}>{tables.length > 1 && <Text style={[x.name, { marginBottom: 4 }]}>{g2.label}</Text>}<PointsRows rows={g2.rows} qualify={g2.qualify} ctx={ctx} /></Panel>)}
      {tables.length > 0 && <Muted>P played · W won{R.draws ? ' · D drawn' : ''} · L lost · {R.unit === 'sets' ? 'Sets won-lost' : 'Diff: difference'}. {R.tableNote}</Muted>}
    </ScrollView>
  );
}

export function TeamLeaderboard({ ctx, tournamentId }: { ctx: Ctx; tournamentId?: any }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const [cat, setCat] = useState<'players' | 'teams'>('players');
  const [metric, setMetric] = useState(R.stats[0].key);
  const [tid, setTid] = useState(tournamentId != null ? String(tournamentId) : '');
  const [q, setQ] = useState('');
  const view = useMemo(() => {
    if (!data) return null;
    const keep = (m: any) => !tid || same(m.tournament_id, tid);
    let rows: { id: string; name: string; sub: string; value: number; team?: boolean }[] = [];
    if (cat === 'players') {
      const st = playerTotals(R, data, keep);
      rows = Object.entries(st).map(([id, s2]) => { const p = data.players.find((y) => same(y.player_id, id)); return { id, name: p?.player_name ?? id, sub: `${teamName(data, p?.team_id)} · ${s2.matches} matches`, value: s2[metric] ?? 0 }; });
    } else {
      const T: Record<string, { w: number; l: number; d: number; f: number; a: number; pts: number }> = {};
      for (const s2 of data.matches.map((m) => summarize(R, data, m)).filter((s3) => s3.status === 'finished' && !s3.noResult && keep(s3.match))) for (const side of ['a', 'b'] as const) {
        const me = side === 'a' ? s2.first : s2.second, r = (T[String(me.id)] ??= { w: 0, l: 0, d: 0, f: 0, a: 0, pts: 0 });
        const [ff, aa] = R.forAgainst(s2, side); r.f += ff; r.a += aa; r.pts += R.tablePoints(s2, side);
        if (s2.winnerId == null) r.d++; else if (same(s2.winnerId, me.id)) r.w++; else r.l++;
      }
      rows = Object.entries(T).map(([id, r]) => ({ id, team: true, name: teamName(data, id), sub: `W${r.w}${R.draws ? ` D${r.d}` : ''} L${r.l} · ${r.f}-${r.a}`, value: metric === 'wins' ? r.w : metric === 'diff' ? r.f - r.a : metric === 'pct' ? Math.round((r.w / Math.max(1, r.w + r.l + r.d)) * 100) : r.pts }));
    }
    return rows.filter((r) => r.value !== 0).sort((a2, b2) => b2.value - a2.value).slice(0, 50);
  }, [data, cat, metric, tid]);
  if (!data || !view) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  const metrics = cat === 'players' ? R.stats.map((c) => ({ key: c.key, label: c.label })) : [{ key: 'pts', label: 'Table points' }, { key: 'wins', label: 'Wins' }, { key: 'diff', label: 'Difference' }, { key: 'pct', label: 'Win %' }];
  const top = view.slice(0, 3);
  return (
    <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', gap: 8 }}>{([['players', 'Players'], ['teams', 'Teams']] as const).map(([k2, l]) => <Pressable key={k2} onPress={() => { setCat(k2); setMetric(k2 === 'players' ? R.stats[0].key : 'pts'); }} style={[x.pill, cat === k2 && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: cat === k2 ? '#fff' : C.text, fontFamily: F.sb }}>{l}</Text></Pressable>)}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{metrics.map((m) => <Pressable key={m.key} onPress={() => setMetric(m.key)} style={[x.metric, metric === m.key && { borderColor: K.primary, backgroundColor: K.soft }]}><Text style={{ color: metric === m.key ? K.primary : C.sub, fontFamily: F.m, fontSize: 13 }}>{m.label}</Text></Pressable>)}</ScrollView>
      <SearchSelect label="Tournament (optional)" placeholder="Search tournament" value={tid} onChange={setTid} options={data.tournaments.map((t) => ({ value: String(t.tournament_id), label: t.tournament_name, sub: t.location }))} empty="No tournaments." />
      {top.length >= 3 && (
        <View style={[x.podium, { backgroundColor: K.dark }]}>
          <Text style={[x.podTitle, { color: K.darkSub }]}>TOP PERFORMERS</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            {[1, 0, 2].map((i) => { const r = top[i], first = i === 0; return (
              <Pressable key={r.id} onPress={() => go(r.team ? { name: 'team', teamId: r.id } : { name: 'player', playerId: r.id })} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                {first && <Icon name="mci:crown-outline" size={24} color="#FCD34D" />}
                <View style={[x.podAv, first && { width: 64, height: 64, borderRadius: 32, borderColor: '#FCD34D' }]}><Icon name={r.team ? 'mci:shield-outline' : 'user'} size={first ? 28 : 22} color="#fff" /></View>
                <Text style={x.podName} numberOfLines={1}>{r.name}</Text><Text style={x.podVal}>{r.value}</Text>
                <View style={[x.podBlock, { height: first ? 64 : i === 1 ? 46 : 32 }, first && { backgroundColor: '#FCD34D' }]}><Text style={[x.podRank, first && { color: K.dark }]}>{i + 1}</Text></View>
              </Pressable>
            ); })}
          </View>
        </View>
      )}
      <SearchBar value={q} onChange={setQ} placeholder="Find a name in the list" />
      <Panel style={{ paddingVertical: 4 }}>
        {view.length === 0 && <View style={{ padding: 12 }}><Muted>Nothing to rank yet.</Muted></View>}
        {view.map((r, i) => ({ r, i })).filter(({ r }) => matches(q, r.name, r.sub)).map(({ r, i }) => (
          <Pressable key={r.id} onPress={() => go(r.team ? { name: 'team', teamId: r.id } : { name: 'player', playerId: r.id })} style={[x.row, { paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Text style={{ width: 26, color: '#64748B' }}>{i + 1}</Text>
            <View style={{ flex: 1 }}><Text style={x.name} numberOfLines={1}>{r.name}</Text><Muted>{r.sub}</Muted></View>
            <Text style={{ color: K.primary, fontFamily: F.b, fontSize: 18 }}>{metric === 'pct' ? `${r.value}%` : r.value}</Text>
          </Pressable>
        ))}
      </Panel>
    </ScrollView>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 18 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  hero: { borderRadius: 18, padding: 18, gap: 6 },
  heroName: { color: '#fff', fontFamily: F.b, fontSize: 20 },
  heroMeta: { fontFamily: F.r, fontSize: 13 },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.2)', marginTop: 6 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: '#fff' },
  mgGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mgTile: { width: '31.9%', backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, alignItems: 'center', gap: 6, paddingVertical: 14 },
  mgText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  gchip: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  ptHead: { borderRadius: 12, padding: 14, gap: 2, marginBottom: 8 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  th: { color: C.text, fontFamily: F.sb, fontSize: 13, textAlign: 'right' },
  td: { color: C.text, fontFamily: F.r, fontSize: 14, textAlign: 'right' },
  ko: { borderWidth: 2, borderRadius: 12, padding: 6 },
  awIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  metric: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  podium: { borderRadius: 18, padding: 16, paddingBottom: 14, gap: 10 },
  podTitle: { fontFamily: F.m, fontSize: 12.5, textAlign: 'center', letterSpacing: 0.5 },
  podAv: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
  podName: { color: '#fff', fontFamily: F.m, fontSize: 13 },
  podVal: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  podBlock: { alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.13)', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  podRank: { color: '#fff', fontFamily: F.b, fontSize: 18 },
});
