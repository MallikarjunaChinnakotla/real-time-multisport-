import { openInbox, shareJoinLink } from '../../invite';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { usePerms } from '../../auth';
import { kCategoryIssues, kResultText, kTeamName, playerStats, totalPts } from '../../kabaddi';
import { allSummaries, kRulesOf, kStandings, loadKabaddi } from '../../kabaddiData';
import { addToIdList, getIdList, getMe } from '../../storage';
import {
  autoGroups, bracket, formatOfTournament, groundsOf, groupCount, groupsOf, leagueFixtures, nextKnockoutMatches, registrationState, tournamentProgress, tournamentTeams, TOUR_FORMATS, tourFormatLabel,
} from '../../tournament';
import { attempt, Btn, C, confirmDelete, DateField, F, Field, matches, Muted, SearchBar, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import TournamentCard, { longDate, tournamentStatus } from '../TournamentCard';
import { Icon, Panel } from '../cricket/parts';
import { pickPhoto } from '../cricket/PlayerForm';
import { Avatar } from '../cricket/TeamDetails';
import type { KRoute } from './KabaddiHub';
import KabaddiRulesForm, { defaultKRules, kRulesError, kRulesFrom, kRulesPayload, kRulesSummary, type KRuleValues } from './RulesForm';
import { RED as K } from '../../ui';

const MINE = 'kabaddi.myTournaments';
type Draft = Record<string, string>;
const emptyDraft = (organizer = ''): Draft => ({
  tournament_name: '', logo: '', organizer, start_date: today(), end_date: today(), location: '', grounds: '', tournament_format: 'league',
  groups: '1', legs: '1', qualifiers: '', team_count: '', players_per_team: '12', reg_fee: '', reg_deadline: '', visibility: 'public', rules_text: '',
  surface: 'Mat', kabaddi_format: 'Standard', gender_category: 'Men', age_category: 'Open', weight_category: '',
});

/** Tournaments: browse (search + ongoing / upcoming / past) or create. */
export function KabaddiTournaments({ create, go }: { create?: boolean; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [mine, setMine] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'' | 'Ongoing' | 'Upcoming' | 'Completed'>('');
  const [d0, setD0] = useState<Draft>(emptyDraft());
  const [rules, setRules] = useState<KRuleValues>(defaultKRules());
  const [saving, setSaving] = useState(false);
  useEffect(() => { getIdList(MINE).then(setMine); getMe().then((me) => me.name && setD0((d) => ({ ...d, organizer: d.organizer || me.name }))); }, []);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;

  if (create) {
    const set = (p: Draft) => setD0({ ...d0, ...p });
    const submit = async () => {
      if (!d0.tournament_name.trim() || !d0.location.trim()) return Alert.alert('Missing details', 'Enter the name and city.');
      if (d0.end_date < d0.start_date) return Alert.alert('Dates', 'The end date must be on or after the start date.');
      if (d0.tournament_format !== 'knockout' && Number(d0.groups) > 1 && d0.team_count && Number(d0.team_count) < Number(d0.groups) * 2) return Alert.alert('Groups', `${d0.groups} groups need at least ${Number(d0.groups) * 2} teams (2 per group).`);
      const re = kRulesError(rules);
      if (re) return Alert.alert('Rules', re);
      setSaving(true);
      try {
        const nums = ['groups', 'legs', 'qualifiers', 'team_count', 'players_per_team'];
        const body: any = {};
        Object.entries(d0).forEach(([k, v]) => { body[k] = nums.includes(k) ? (v === '' ? '' : Number(v)) : v.trim?.() ?? v; });
        const row = await api.add('kabaddi', 'tournaments', { ...body, ...kRulesPayload(rules), created_at: today() });
        if (row?.tournament_id != null) { setMine(await addToIdList(MINE, row.tournament_id)); go({ name: 'tournament', tournamentId: row.tournament_id }); }
      } catch (e: any) { Alert.alert('Could not create', e?.message ?? String(e)); } finally { setSaving(false); }
    };
    return (
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        <Panel style={{ gap: 12 }}>
          <Pressable onPress={async () => { const u = await pickPhoto(); if (u) set({ logo: u }); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={d0.tournament_name || 'T'} uri={d0.logo} size={60} />
            <Muted>Tap to upload a logo</Muted>
          </Pressable>
          <Field label="Tournament name *" value={d0.tournament_name} onChangeText={(v) => set({ tournament_name: v })} placeholder="City Kabaddi League" />
          <Field label="Organizer" value={d0.organizer} onChangeText={(v) => set({ organizer: v })} />
          <DateField label="Start date" value={d0.start_date} onChange={(v) => set({ start_date: v, end_date: d0.end_date < v ? v : d0.end_date })} />
          <DateField label="End date" value={d0.end_date} onChange={(v) => set({ end_date: v })} minimumDate={d0.start_date} />
          <Field label="City *" value={d0.location} onChangeText={(v) => set({ location: v })} />
          <Field label="Venue (ground or indoor stadium)" value={d0.grounds} onChangeText={(v) => set({ grounds: v })} placeholder="Indoor stadium, Mat 2 (comma separated)" />
          <Select label="Playing surface" value={d0.surface} onChange={(v) => v && set({ surface: v })} options={['Mat', 'Mud'].map((v) => ({ value: v, label: v }))} />
          <Select label="Kabaddi format" value={d0.kabaddi_format} onChange={(v) => v && set({ kabaddi_format: v })} options={['Standard', 'Custom'].map((v) => ({ value: v, label: v === 'Standard' ? 'Standard style' : v }))} />
          <Select label="Category" value={d0.gender_category} onChange={(v) => v && set({ gender_category: v })} options={['Men', 'Women', 'Mixed', 'Other'].map((v) => ({ value: v, label: v }))} />
          <Select label="Age category" value={d0.age_category} onChange={(v) => v && set({ age_category: v })} options={['Senior', 'Junior', 'Sub-junior', 'Open'].map((v) => ({ value: v, label: v }))} />
          <Field label="Weight category (if any)" value={d0.weight_category} onChangeText={(v) => set({ weight_category: v })} placeholder="e.g. up to 85 kg" />
          <Select label="Tournament format" value={d0.tournament_format} onChange={(v) => v && set({ tournament_format: v })} options={TOUR_FORMATS.map(([k, l]) => ({ value: k, label: l }))} />
          {d0.tournament_format !== 'league' && <Select label="Third-place match" value={d0.third_place ?? ''} onChange={(v) => set({ third_place: v ?? '' })} options={[{ value: '', label: 'No' }, { value: 'Yes', label: 'Yes: the losing semi-finalists play off' }]} />}
          {d0.tournament_format !== 'knockout' && (
            <>
              <Select label="League stage" value={d0.groups === '1' ? 'normal' : 'groups'} onChange={(v) => v && set({ groups: v === 'normal' ? '1' : d0.groups === '1' ? '2' : d0.groups, qualifiers: '' })}
                options={[{ value: 'normal', label: 'Normal (one table, everyone plays everyone)' }, { value: 'groups', label: 'Groups (Group A, B…)' }]} />
              {d0.groups !== '1' && <Select label="Number of groups" value={d0.groups} onChange={(v) => v && set({ groups: v, qualifiers: '' })} options={['2', '3', '4'].map((g) => ({ value: g, label: `${g} groups` }))} />}
              <Muted>{d0.groups === '1' ? 'All teams are in one points table.' : `Teams are split into ${d0.groups} groups (assign them on the tournament's Teams tab); each group has its own points table.`}</Muted>
              <Select label="Each pair plays" value={d0.legs} onChange={(v) => v && set({ legs: v })} options={[{ value: '1', label: 'Once' }, { value: '2', label: 'Twice (home and away)' }]} />
            </>
          )}
          {d0.tournament_format === 'league_knockout' && <Select label={d0.groups === '1' ? 'Teams that reach the knockouts' : 'Qualify per group'} value={d0.qualifiers || (d0.groups === '1' ? '4' : '2')} onChange={(v) => v && set({ qualifiers: v })} options={(d0.groups === '1' ? ['2', '4', '8'] : ['1', '2', '4']).map((q2) => ({ value: q2, label: `Top ${q2}` }))} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Number of teams" value={d0.team_count} onChangeText={(v) => set({ team_count: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label="Squad size" value={d0.players_per_team} onChangeText={(v) => set({ players_per_team: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
          </View>
          <Field label="Registration fee (optional)" value={d0.reg_fee} onChangeText={(v) => set({ reg_fee: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" />
          <DateField label="Registration deadline" value={d0.reg_deadline} onChange={(v) => set({ reg_deadline: v })} />
          <Select label="Visibility" value={d0.visibility} onChange={(v) => v && set({ visibility: v })} options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }]} />
        </Panel>
        <Text style={x.h}>Match rules</Text>
        <Panel><KabaddiRulesForm value={rules} onChange={setRules} /></Panel>
        <Muted>Match duration and ruleset (Federation / PKL-style / Custom) come from these rules; every match in the tournament starts with them.</Muted>
        <Field label="Other rules / notes" value={d0.rules_text} onChangeText={(v) => set({ rules_text: v })} multiline />
        <Btn title={saving ? 'Creating…' : 'Create tournament'} disabled={saving} onPress={submit} />
      </ScrollView>
    );
  }

  const list = data.tournaments.filter((t) => (t.visibility !== 'private' || mine.includes(String(t.tournament_id))) && [t.tournament_name, t.location, t.organizer].some((v) => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase())));
  const by = { Ongoing: list.filter((t) => tournamentStatus(t) === 'Ongoing'), Upcoming: list.filter((t) => tournamentStatus(t) === 'Upcoming'), Completed: list.filter((t) => tournamentStatus(t) === 'Completed') };
  const active = cat || (by.Ongoing.length ? 'Ongoing' : by.Upcoming.length ? 'Upcoming' : 'Completed');
  return (
    <ScrollView contentContainerStyle={x.page}>
      <SearchBar value={q} onChange={setQ} placeholder="Search tournaments" />
      <View style={x.seg}>
        {(['Ongoing', 'Upcoming', 'Completed'] as const).map((k) => (
          <Pressable key={k} onPress={() => setCat(k)} style={[x.segBtn, active === k && x.segOn]}><Text style={[x.segText, active === k && { color: K.onPrimary }]}>{k === 'Completed' ? 'Past' : k} ({by[k].length})</Text></Pressable>
        ))}
      </View>
      {by[active].length === 0 && <Muted>No tournaments here.</Muted>}
      {by[active].map((t) => <TournamentCard key={t.tournament_id} t={t} teams={data.teams} matches={data.matches} showFormat={false} onManage={() => go({ name: 'tournament', tournamentId: t.tournament_id })}
        onDelete={() => confirmDelete(t.tournament_name, () => attempt(() => api.remove('kabaddi', 'tournaments', Number(t.tournament_id))).then(() => reload()))} />)}
    </ScrollView>
  );
}

type Tab = 'overview' | 'fixtures' | 'teams' | 'table' | 'players' | 'awards' | 'settings';

/** One kabaddi tournament: progress header, Overview / Fixtures / Teams / Points Table (PKL points, knockouts). */
export function KabaddiTournament({ tournamentId, go }: { tournamentId: any; go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const perms = usePerms((data as any) ?? null);
  const [tab, setTabRaw] = useState<Tab>('overview');
  const [tq, setTq] = useState('');
  const setTab = (k: Tab) => { setTabRaw(k); setTq(''); };
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState<Record<string, string> | null>(null);
  const [edit, setEdit] = useState<KRuleValues | null>(null);
  const [alloc, setAlloc] = useState<any>(null);
  const view = useMemo(() => {
    if (!data) return null;
    const t = data.tournaments.find((x2) => same(x2.tournament_id, tournamentId));
    if (!t) return null;
    const sums = allSummaries(data);
    const tables = kStandings(data, t, sums);
    const tablesFn = (dd: any, tt: any, ss: any[]) => kStandings(dd, tt, ss);
    const ids = new Set(data.matches.filter((m) => same(m.tournament_id, tournamentId)).map((m) => String(m.match_id)));
    const st = playerStats(data, (m) => ids.has(String(m.match_id)));
    const top = (f: (s: any) => number) => Object.entries(st).filter(([, s]) => f(s) > 0).sort((a, b) => f(b[1]) - f(a[1]))[0];
    return {
      t, sums, mine: sums.filter((s) => same(s.match.tournament_id, tournamentId)), tables, tablesFn,
      br: bracket(data as any, t, sums, tablesFn), progress: tournamentProgress(data as any, t, sums, tablesFn),
      all: tournamentTeams(data as any, t, true), approved: tournamentTeams(data as any, t), reg: registrationState(data as any, t),
      nextKo: nextKnockoutMatches(data as any, t, sums, { tables: tablesFn, rules: { ...kRulesOf(t), tie_breaker: kRulesOf(t).tie_breaker && kRulesOf(t).tie_breaker !== 'tie' ? kRulesOf(t).tie_breaker : 'golden_raid' } }),
      raider: top((s) => s.raidPts), defender: top((s) => s.tacklePts), mvp: top((s) => totalPts(s)),
    };
  }, [data, tournamentId]);
  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This tournament no longer exists.</Muted></Panel></ScrollView>;
  const { t, mine, tables, br, progress } = view;
  const org = perms.isOrganiser(t);
  const fmt = formatOfTournament(t), G = groupCount(t);
  const pname = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  const runAll = async (label: string, items: any[], fn: (i: any) => Promise<any>) => {
    setBusy(true); let n = 0;
    for (const it of items) { try { await fn(it); n++; } catch { /* count */ } }
    setBusy(false); reload(); Alert.alert(label, `${n} of ${items.length} done.`);
  };
  const updTeam = (id: any, patch: any) => attempt(() => api.update('kabaddi', 'teams', Number(id), patch)).then((ok) => { if (ok) reload(); });
  const pending = view.all.filter((x2) => x2.status === 'pending');
  const hasCategory = !!(t.gender_category && t.gender_category !== 'Mixed' && t.gender_category !== 'Other') || t.age_category === 'Junior' || t.age_category === 'Sub-junior' || !!t.weight_category;
  const eligibility = (tm: any) => (hasCategory ? kCategoryIssues(t, data.players.filter((p) => same(p.team_id, tm.team_id))) : []);
  const eligNote = (tm: any) => {
    const is = eligibility(tm), hard = is.filter((i) => i.hard), soft = is.filter((i) => !i.hard);
    if (!is.length) return hasCategory ? <Text style={{ color: C.success, fontFamily: F.r, fontSize: 12 }}>✓ All players eligible</Text> : null;
    return <Text style={{ color: hard.length ? C.danger : C.warn, fontFamily: F.r, fontSize: 12 }}>{hard.length ? `⚠ ${hard.map((i) => `${i.player.player_name} (${i.issue})`).join('; ')}` : ''}{hard.length && soft.length ? ' · ' : ''}{soft.length ? `${soft.length} missing detail${soft.length === 1 ? '' : 's'}` : ''}</Text>;
  };
  const approve = (tm: any) => {
    const hard = eligibility(tm).filter((i) => i.hard);
    if (!hard.length) return updTeam(tm.team_id, { status: 'approved' });
    Alert.alert('Not eligible', `${hard.length} player${hard.length === 1 ? '' : 's'} break the ${[t.gender_category, t.age_category, t.weight_category].filter(Boolean).join(' / ')} rules:\n${hard.map((i) => `• ${i.player.player_name}: ${i.issue}`).join('\n')}`, [
      { text: 'Cancel', style: 'cancel' }, { text: 'Approve anyway', onPress: () => updTeam(tm.team_id, { status: 'approved' }) },
    ]);
  };
  const generate = () => {
    if (!gen) return;
    const unassigned = groupsOf(data as any, t).find((g) => !g.name)?.teams.length ?? 0;
    if (G > 1 && unassigned) return Alert.alert('Teams without a group', 'Auto-assign groups on the Teams tab first.');
    const times = (gen.times ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const list = leagueFixtures(data as any, t, { start: gen.start, perDay: Number(gen.perDay) || 2, times: times.length ? times : [''], legs: Number(t.legs) === 2 ? 2 : 1, rules: kRulesOf(t) });
    setGen(null);
    runAll('Fixtures created', list, (m) => api.add('kabaddi', 'matches', m));
  };
  const share = () => Share.share({ message: [`🏆 ${t.tournament_name}`, `${progress.done} of ${progress.total} matches`, br.champion != null ? `Champions: ${kTeamName(data, br.champion)}` : '',
    ...tables.flatMap((g) => [``, g.label, ...g.rows.map((r: any, i: number) => `${i + 1}. ${r.name}  P${r.played} W${r.won} L${r.lost} T${r.tied} Pts ${r.points} (${r.diff >= 0 ? '+' : ''}${r.diff})`)]),
    view.raider ? `\nBest raider: ${pname(view.raider[0])} (${view.raider[1].raidPts})` : '', view.defender ? `Best defender: ${pname(view.defender[0])} (${view.defender[1].tacklePts})` : '', '— SportsHub'].filter((l) => l !== '').join('\n') });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.hero}>
          <Text style={x.heroName}>{t.tournament_name}</Text>
          <Text style={x.heroMeta}>{[String(t.season ?? t.start_date ?? '').slice(0, 4) && `Season ${String(t.season ?? t.start_date).slice(0, 4)}`, tournamentStatus(t) === 'Completed' ? 'Completed' : tournamentStatus(t) === 'Upcoming' ? 'Upcoming' : mine.some((s) => s.match.stage === 'KO') ? 'Knockout stage' : 'League stage'].filter(Boolean).join(' · ')}</Text>
          <Text style={x.heroMeta}>{view.approved.length} teams · {tourFormatLabel(t)} · {[t.surface, t.gender_category, t.age_category !== 'Open' && t.age_category, t.weight_category].filter(Boolean).join(' · ') || kRulesSummary(t)}</Text>
          <View style={x.bar}><View style={[x.barFill, { width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }]} /></View>
          <Text style={x.heroMeta}>{progress.done} of {progress.total} matches completed</Text>
        </View>
        <View style={x.mgGrid}>
          {([['overview', 'mci:view-grid-outline', 'Overview'], ['teams', 'users', 'Teams'], ['players', 'user', 'Players'], ['fixtures', 'calendar', 'Fixtures'], ['matches', 'mci:clipboard-list-outline', 'Matches'], ['table', 'mci:format-list-numbered', 'Points Table'], ['awards', 'mci:medal-outline', 'Awards'], ['settings', 'settings', 'Settings']] as const).map(([k, icon, l]) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => (k === 'matches' ? go({ name: 'matches', tournamentId }) : setTab(k))} style={({ pressed }) => [x.mgTile, on && { borderColor: K.primary, backgroundColor: K.soft }, pressed && { opacity: 0.7 }]}>
                <Icon name={icon} size={22} color={K.primary} />
                <Text maxFontSizeMultiplier={TIGHT} style={[x.mgText, on && { color: K.primary }]} numberOfLines={1}>{l}</Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'overview' && (
          <>
            {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><Text style={x.h}>Champions: {kTeamName(data, br.champion)}</Text></Panel>}
            <Panel style={{ gap: 6 }}>
              <Muted>{tournamentStatus(t)} · {longDate(t.start_date)} – {longDate(t.end_date)}</Muted>
              <Muted>{[t.location, groundsOf(t).join(', ')].filter(Boolean).join(' · ')}</Muted>
              {t.organizer ? <Muted>Organised by {t.organizer}</Muted> : null}
              <Muted>{view.reg.open ? `Registration open${t.reg_deadline ? ` until ${longDate(t.reg_deadline)}` : ''}` : view.reg.reason}{t.reg_fee ? ` · fee ₹${t.reg_fee}` : ''}</Muted>
              {t.rules_text ? <Muted>{t.rules_text}</Muted> : null}
            </Panel>
            <Panel style={{ gap: 4 }}>
              <Text style={x.h}>Format</Text>
              <Muted>{[tourFormatLabel(t), t.surface && `${t.surface} surface`, t.kabaddi_format && `${t.kabaddi_format} style`, t.gender_category, t.age_category, t.weight_category].filter(Boolean).join(' · ')}</Muted>
              <Muted>{kRulesSummary(t)}</Muted>
            </Panel>
<View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Invite teams (link)" variant="secondary" onPress={() => shareJoinLink('kabaddi', 'team', tournamentId, t.tournament_name)} style={{ flex: 1 }} />
              <Btn title="Requests" variant="secondary" onPress={openInbox} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Share standings" onPress={share} style={{ flex: 1 }} />
              <Btn title="PDF report" variant="secondary" onPress={() => go({ name: 'reports', kind: 'tournament', id: tournamentId } as any)} style={{ flex: 1 }} />
            </View>
          </>
        )}

        {tab === 'awards' && (
          <>
            {br.champion != null && <Panel style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="mci:trophy" size={30} color="#B7791F" /><View><Muted>Champions</Muted><Text style={x.h}>{kTeamName(data, br.champion)}</Text></View></Panel>}
            {[['Most valuable player', 'mci:medal', view.mvp, (s: any) => `${totalPts(s)} points (${s.raidPts} raid + ${s.tacklePts} tackle)`], ['Best raider', 'mci:run-fast', view.raider, (s: any) => `${s.raidPts} raid points · ${s.superRaids} super raids`], ['Best defender', 'mci:shield-outline', view.defender, (s: any) => `${s.tacklePts} tackle points · ${s.superTackles} super tackles`]].map(([label, icon, row, sub]: any) => (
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

        {tab === 'players' && <SearchBar value={tq} onChange={setTq} placeholder="Search player, team or role" />}
        {tab === 'players' && (
          <Panel style={{ paddingVertical: 4 }}>
            {(() => {
              const ids = new Set(view.approved.map((tm) => String(tm.team_id)));
              const ps = data.players.filter((p) => ids.has(String(p.team_id)) && matches(tq, p.player_name, p.position, kTeamName(data, p.team_id), p.jersey_number));
              const st = playerStats(data, (m) => same(m.tournament_id, tournamentId));
              if (!ps.length) return <View style={{ padding: 12 }}><Muted>{tq.trim() ? `No player matches “${tq.trim()}”.` : 'No players registered yet.'}</Muted></View>;
              return [...ps].sort((a, b) => (st[String(b.player_id)] ? totalPts(st[String(b.player_id)]) : 0) - (st[String(a.player_id)] ? totalPts(st[String(a.player_id)]) : 0)).map((p, i) => {
                const s = st[String(p.player_id)];
                return (
                  <Pressable key={p.player_id} onPress={() => go({ name: 'player', playerId: p.player_id })} style={[x.row, { paddingVertical: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                    <Avatar name={p.player_name} uri={p.profile_image} size={36} />
                    <View style={{ flex: 1 }}><Text style={x.name}>{p.player_name}</Text><Muted>{kTeamName(data, p.team_id)}{p.position ? ` · ${p.position}` : ''}</Muted></View>
                    <Text style={{ color: K.primary, fontFamily: F.b }}>{s ? totalPts(s) : 0}</Text>
                  </Pressable>
                );
              });
            })()}
          </Panel>
        )}

        {tab === 'settings' && (
          <>
            {!org && <Panel><Muted>Only the organiser can change tournament settings.</Muted></Panel>}
            {org && (
              <>
                <Panel style={{ gap: 10 }}>
                  <Text style={x.h}>Settings</Text>
                  <Select label="Visibility" value={t.visibility || 'public'} onChange={(v) => v && attempt(() => api.update('kabaddi', 'tournaments', Number(tournamentId), { visibility: v })).then((ok) => { if (ok) reload(); })} options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }]} />
                  <Select label="Team registration" value={t.reg_closed === 'Yes' ? 'closed' : 'open'} onChange={(v) => v && attempt(() => api.update('kabaddi', 'tournaments', Number(tournamentId), { reg_closed: v === 'closed' ? 'Yes' : '' })).then((ok) => { if (ok) reload(); })} options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
                  <Btn title="Edit match rules" variant="secondary" onPress={() => setEdit(kRulesFrom(t))} />
                </Panel>
                <Btn title="Delete tournament" variant="danger" onPress={() => confirmDelete(t.tournament_name, async () => { if (await attempt(() => api.remove('kabaddi', 'tournaments', Number(tournamentId)))) go({ name: 'tournaments' }); })} />
              </>
            )}
          </>
        )}

        {tab === 'teams' && (
          <>
            {!org && <Muted>Only the organiser can approve teams and set groups.</Muted>}
            <Btn title="Register a team" variant="secondary" disabled={!view.reg.open} onPress={() => go({ name: 'teams', tournamentId, create: true })} />
            {org && pending.length > 0 && (
              <Panel style={{ gap: 4 }}>
                <Text style={x.h}>Waiting for approval</Text>
                {pending.map((tm) => (
                  <View key={tm.team_id} style={x.row}>
                    <View style={{ flex: 1 }}><Text style={x.name}>{tm.team_name}</Text>{eligNote(tm)}</View>
                    <Pressable onPress={() => approve(tm)} style={[x.pill, { backgroundColor: K.primary }]}><Text style={{ color: '#fff', fontFamily: F.b }}>Approve</Text></Pressable>
                    <Pressable onPress={() => updTeam(tm.team_id, { status: 'rejected' })} style={x.pill}><Text style={{ color: C.danger, fontFamily: F.b }}>Reject</Text></Pressable>
                  </View>
                ))}
              </Panel>
            )}
            <Panel style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={x.h}>Teams ({view.approved.length})</Text>
                {org && G > 1 && <Pressable disabled={busy} onPress={() => runAll('Groups created', autoGroups(view.approved, G), (a2) => api.update('kabaddi', 'teams', Number(a2.teamId), { group: a2.group }))}><Text style={{ color: K.primary, fontFamily: F.b }}>Auto-assign groups</Text></Pressable>}
              </View>
              {view.approved.length > 4 && <SearchBar value={tq} onChange={setTq} placeholder="Search teams" />}
              {view.approved.filter((tm) => matches(tq, tm.team_name, tm.city, tm.group && `Group ${tm.group}`)).map((tm) => (
                <View key={tm.team_id} style={x.row}>
                  <Pressable style={{ flex: 1 }} onPress={() => go({ name: 'team', teamId: tm.team_id })}><Text style={x.name}>{tm.team_name}</Text>{t.reg_fee ? <Muted>Fee {tm.fee_paid === 'Yes' ? 'paid' : 'due'}</Muted> : null}{eligNote(tm)}</Pressable>
                  {org && t.reg_fee ? <Pressable onPress={() => updTeam(tm.team_id, { fee_paid: tm.fee_paid === 'Yes' ? 'No' : 'Yes' })} style={[x.pill, tm.fee_paid === 'Yes' && { backgroundColor: K.soft }]}><Text style={{ color: C.text, fontFamily: F.sb }}>{tm.fee_paid === 'Yes' ? '₹ Paid' : '₹ Due'}</Text></Pressable> : null}
                  {G > 1 && (org ? 'ABCDEFGH'.slice(0, G).split('').map((g) => (
                    <Pressable key={g} onPress={() => updTeam(tm.team_id, { group: g })} style={[x.gchip, tm.group === g && { backgroundColor: K.primary, borderColor: K.primary }]}><Text style={{ color: tm.group === g ? '#fff' : C.text, fontFamily: F.b }}>{g}</Text></Pressable>
                  )) : tm.group ? <Muted>Group {tm.group}</Muted> : null)}
                </View>
              ))}
            </Panel>
          </>
        )}

        {tab === 'fixtures' && (
          <>
            {org && fmt !== 'knockout' && !mine.some((s) => s.match.stage !== 'KO') && <Btn title="Generate league fixtures" disabled={busy} onPress={() => setGen({ start: t.start_date > today() ? t.start_date : today(), perDay: '2', times: '18:00, 20:00' })} />}
            {org && fmt !== 'league' && view.nextKo.length > 0 && <Btn title={`Create ${view.nextKo[0].ko_name.replace(/ \d+$/, '')} matches (${view.nextKo.length})`} disabled={busy} onPress={() => runAll('Knockout matches created', view.nextKo, (m) => api.add('kabaddi', 'matches', m))} />}
            {org && <Btn title="Schedule a match" variant="secondary" onPress={() => go({ name: 'setup', tournamentId })} />}
            {mine.length > 0 && <SearchBar value={tq} onChange={setTq} placeholder="Search team, venue, date or round" />}
            {mine.length === 0 && <Muted>No fixtures yet.</Muted>}
            {[...mine].filter((s) => matches(tq, s.first.name, s.second.name, s.match.venue, s.match.match_date, s.match.ko_name, s.match.group && `Group ${s.match.group}`)).sort((a, b) => String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? ''))).map((s) => (
              <Panel key={s.match.match_id} onPress={() => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id })} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Muted>{[s.match.ko_name, s.match.group ? `Group ${s.match.group}` : '', s.match.match_date, s.match.match_time, s.match.venue].filter(Boolean).join(' · ')}</Muted>
                  {org && s.status !== 'finished' && <Pressable hitSlop={10} onPress={() => setAlloc({ ...s.match, scorer_pin: '' })}><Icon name="edit-2" size={16} color={K.primary} /></Pressable>}
                </View>
                <Text style={x.name}>{s.first.name} {s.status !== 'upcoming' ? `${s.first.score} – ${s.second.score}` : 'v'} {s.second.name}</Text>
                <Text style={{ color: s.status === 'live' ? C.danger : C.sub, fontFamily: F.m }}>{s.status === 'live' ? '● LIVE' : kResultText(data, s)}</Text>
              </Panel>
            ))}
          </>
        )}

        {tab === 'table' && (
          <>
            {fmt === 'knockout' && <Muted>Knockout tournament: no points table.</Muted>}
            {fmt !== 'knockout' && tables.map((g) => (
              <Panel key={g.name} style={{ gap: 2 }}>
                <View style={x.ptHead}><Text style={x.heroName}>{tables.length > 1 ? g.label : t.tournament_name}</Text><Text style={x.heroMeta}>{tables.length > 1 ? t.tournament_name : [String(t.start_date ?? '').slice(0, 4) && `Season ${String(t.start_date).slice(0, 4)}`, 'League stage'].filter(Boolean).join(' · ')}</Text></View>
                <View style={x.tr}>
                  <Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Team</Text>
                  {['P', 'W', 'L', 'T', 'SD', 'Pts'].map((hd) => <Text key={hd} style={[x.th, { width: hd === 'SD' ? 44 : 30 }]}>{hd}</Text>)}
                </View>
                {g.rows.map((r: any, i: number) => (
                  <Pressable key={String(r.id)} style={[x.tr, { borderTopWidth: 1, borderTopColor: C.line }]} onPress={() => go({ name: 'team', teamId: r.id })}>
                    <Text style={[x.td, { flex: 1, textAlign: 'left' }, i < g.qualify && r.played > 0 && { color: K.primary, fontFamily: F.b }]} numberOfLines={1}>{r.name}</Text>
                    {[r.played, r.won, r.lost, r.tied + r.nr].map((v, j) => <Text key={j} style={[x.td, { width: 30 }]}>{v}</Text>)}
                    <Text style={[x.td, { width: 44 }]}>{r.diff > 0 ? '+' : ''}{r.diff}</Text>
                    <Text style={[x.td, { width: 30, fontFamily: F.xb }]}>{r.points}</Text>
                  </Pressable>
                ))}
                <Muted>P: Played · W: Won · L: Lost · T: Tied · SD: Score difference</Muted>
                <Muted>{t.points_system === 'simple' ? 'Win 2, tie 1, loss 0.' : 'PKL: win 5, tie 3, loss by ≤7 1, bigger loss 0.'} Ties broken by score difference. Highlighted = qualifying.</Muted>
              </Panel>
            ))}
            {br.rounds.length > 0 && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>Knockout stage</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {br.rounds.map((R2) => (
                    <View key={R2.round} style={{ width: 190, justifyContent: 'space-around', gap: 12 }}>
                      {R2.matches.map((m) => {
                        const fin = m.name === 'Final';
                        return (
                          <Pressable key={m.slot} disabled={!m.summary} onPress={() => m.summary && go({ name: 'summary', matchId: m.summary.match.match_id })} style={[x.ko, fin && { backgroundColor: K.dark, borderColor: K.dark }]}>
                            {fin && <Text style={{ color: K.hi, fontFamily: F.xb, textAlign: 'center', letterSpacing: 1 }}>FINAL</Text>}
                            {[m.a, m.b].map((sl, i) => (
                              <Text key={i} numberOfLines={1} style={{ textAlign: 'center', paddingVertical: 5, color: fin ? '#fff' : K.dark, fontFamily: m.winnerId != null && same(m.winnerId, sl.teamId) ? F.xb : F.sb, borderTopWidth: i ? 1 : 0, borderTopColor: fin ? 'rgba(255,255,255,0.2)' : C.line }}>
                                {sl.teamId != null ? kTeamName(data, sl.teamId) : sl.label}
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
          </>
        )}
      </ScrollView>

      <Sheet visible={!!gen} onClose={() => setGen(null)} title="Generate fixtures">
        {gen && (
          <>
            <DateField label="First match day" value={gen.start} onChange={(v) => setGen({ ...gen, start: v })} />
            <Select label="Matches per day" value={gen.perDay} onChange={(v) => v && setGen({ ...gen, perDay: v })} options={['1', '2', '3', '4', '6'].map((n) => ({ value: n, label: n }))} />
            <Field label="Start times (comma separated)" value={gen.times} onChangeText={(v) => setGen({ ...gen, times: v })} />
            <Btn title="Generate" onPress={generate} />
          </>
        )}
      </Sheet>
      <Sheet visible={!!alloc} onClose={() => setAlloc(null)} title="Venue, time & officials">
        {alloc && (
          <>
            <Field label="Venue / mat" value={alloc.venue ?? ''} onChangeText={(v) => setAlloc({ ...alloc, venue: v })} />
            {groundsOf(t).length > 0 && <Select label="Tournament venues" value={alloc.venue ?? ''} onChange={(v) => v && setAlloc({ ...alloc, venue: v })} options={groundsOf(t).map((g) => ({ value: g, label: g }))} />}
            <DateField label="Date" value={alloc.match_date ?? ''} onChange={(v) => setAlloc({ ...alloc, match_date: v })} />
            <Field label="Start time (HH:MM)" value={alloc.match_time ?? ''} onChangeText={(v) => setAlloc({ ...alloc, match_time: v })} />
            <Field label="Referee" value={alloc.referee ?? ''} onChangeText={(v) => setAlloc({ ...alloc, referee: v })} />
            <Field label="Umpire 1" value={alloc.umpire1 ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1: v })} />
            <Field label="Umpire 1 mobile" value={alloc.umpire1_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1_phone: v })} keyboardType="phone-pad" />
            <Field label="Scorer" value={alloc.scorer ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer: v })} />
            <Field label="Scorer mobile" value={alloc.scorer_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_phone: v })} keyboardType="phone-pad" />
            <Field label={alloc.scorer_code_set ? 'New scorer code (blank = keep)' : 'Scorer code (optional)'} value={alloc.scorer_pin ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_pin: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            <Btn title="Save" onPress={async () => {
              const ph = (v: any) => String(v ?? '').replace(/[^\d+]/g, '');
              const patch: any = { venue: alloc.venue, match_date: alloc.match_date, match_time: alloc.match_time, referee: alloc.referee, umpire1: alloc.umpire1, umpire1_phone: ph(alloc.umpire1_phone), scorer: alloc.scorer, scorer_phone: ph(alloc.scorer_phone) };
              if (alloc.scorer_pin) patch.scorer_pin = alloc.scorer_pin;
              if (await attempt(() => api.update('kabaddi', 'matches', Number(alloc.match_id), patch))) { setAlloc(null); reload(); }
            }} />
          </>
        )}
      </Sheet>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Match rules">
        {edit && <KabaddiRulesForm value={edit} onChange={setEdit} />}
        <Btn title="Save" onPress={async () => { if (edit && (await attempt(() => api.update('kabaddi', 'tournaments', Number(tournamentId), kRulesPayload(edit))))) { setEdit(null); reload(); } }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segOn: { backgroundColor: K.primary },
  segText: { fontFamily: F.b, color: C.sub },
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 18, gap: 8 },
  heroName: { color: '#fff', fontFamily: F.b, fontSize: 21 },
  heroMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: K.hi },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  mgGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mgTile: { width: '31.9%', backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, alignItems: 'center', gap: 6, paddingVertical: 14 },
  mgText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  awIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  ptHead: { backgroundColor: K.dark, borderRadius: 12, padding: 14, gap: 2, marginBottom: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: K.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line },
  name: { color: C.text, fontFamily: F.b, fontSize: 15 },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line },
  ko: { borderWidth: 2, borderColor: '#FECACA', backgroundColor: K.soft, borderRadius: 12, padding: 6 },
  gchip: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  th: { color: C.text, fontFamily: F.b, fontSize: 12, textAlign: 'center' },
  td: { color: C.text, fontFamily: F.r, fontSize: 14, textAlign: 'center' },
});
