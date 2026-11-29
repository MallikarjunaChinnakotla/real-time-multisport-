import { openInbox, shareJoinLink } from '../../invite';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { api, same, today } from '../../api';
import { nrrText, resultText, scoreText, shortDate, summarize, teamNameOf } from '../../cricketData';
import {
  autoGroups, bracket, formatOfTournament, groundsOf, groupCount, groupsOf, leagueFixtures, nextKnockoutMatches, registrationState,
  standings, tournamentAwards, tournamentProgress, tournamentReport, tournamentTeams, tourFormatLabel,
} from '../../tournament';
import { usePerms } from '../../auth';
import { attempt, Btn, C, DateField, F, Field, Muted, Select, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { longDate, tournamentStatus } from '../TournamentCard';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { rulesSummary } from './MatchRulesForm';
import { Icon, Panel } from './parts';
import { Avatar } from './TeamDetails';
import TournamentForm, { tourError, tourFrom, tourPayload, type TourDraft } from './TournamentForm';

type Tab = 'overview' | 'fixtures' | 'teams' | 'table';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['fixtures', 'Fixtures'], ['teams', 'Teams'], ['table', 'Points Table']];

/** One tournament: progress header and Overview / Fixtures / Teams / Points Table tabs. */
export default function TournamentManage({ tournamentId, go }: { tournamentId: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<TourDraft | null>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [gen, setGen] = useState({ start: today(), perDay: '2', times: '09:30, 14:00' });
  const [alloc, setAlloc] = useState<any>(null); // match being allocated (ground, time, scorer, umpires)
  const perms = usePerms(data ?? null);

  const view = useMemo(() => {
    if (!data) return null;
    const t = data.tournaments.find((x) => same(x.tournament_id, tournamentId));
    if (!t) return null;
    const sums = data.matches.map((m) => summarize(data, m));
    const mine = sums.filter((s) => same(s.match.tournament_id, tournamentId));
    return {
      t, sums, mine,
      all: tournamentTeams(data, t, true),
      approved: tournamentTeams(data, t),
      tables: standings(data, t, sums),
      br: bracket(data, t, sums),
      progress: tournamentProgress(data, t, sums),
      awards: tournamentAwards(data, t, sums),
      reg: registrationState(data, t),
      nextKo: nextKnockoutMatches(data, t, sums),
    };
  }, [data, tournamentId]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This tournament no longer exists.</Muted></Panel></ScrollView>;
  const { t, mine, tables, br, progress, awards } = view;
  const org = perms.isOrganiser(t); // tournament organiser (or platform admin)
  const fmt = formatOfTournament(t);
  const G = groupCount(t);
  const pct = progress.total ? progress.done / progress.total : 0;

  const updateTeam = (id: any, patch: any) => attempt(() => api.update('cricket', 'teams', Number(id), patch)).then((ok) => { if (ok) reload(); });
  const runAll = async (label: string, items: any[], fn: (x: any) => Promise<any>) => {
    setBusy(true);
    let done = 0;
    for (const it of items) { try { await fn(it); done++; } catch { /* count only */ } }
    setBusy(false);
    reload();
    Alert.alert(label, `${done} of ${items.length} done.`);
  };

  // ---------- Teams ----------
  const pending = view.all.filter((x) => x.status === 'pending');
  const rejected = view.all.filter((x) => x.status === 'rejected');
  const assignGroups = () => runAll('Groups created', autoGroups(view.approved, G), (a) => api.update('cricket', 'teams', Number(a.teamId), { group: a.group }));

  // ---------- Fixtures ----------
  const league = mine.filter((s) => s.match.stage !== 'KO');
  const generate = () => {
    const groups = groupsOf(data, t);
    const unassigned = groups.find((g) => !g.name)?.teams.length ?? 0;
    if (G > 1 && unassigned) return Alert.alert('Teams without a group', `${unassigned} team(s) aren't in a group. Use "Auto-assign groups" on the Teams tab first.`);
    if (groups.filter((g) => g.name).some((g) => g.teams.length < 2)) return Alert.alert('Not enough teams', 'Each group needs at least 2 approved teams.');
    const times = gen.times.split(',').map((s) => s.trim()).filter((s) => /^\d{1,2}:\d{2}$/.test(s));
    const list = leagueFixtures(data, t, { start: gen.start, perDay: Number(gen.perDay) || 2, times: times.length ? times : [''], legs: Number(t.legs) === 2 ? 2 : 1 });
    Alert.alert('Generate fixtures?', `${list.length} league matches from ${gen.start}, ${gen.perDay} a day${groundsOf(t).length ? `, across ${groundsOf(t).length} ground(s)` : ''}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Generate', onPress: () => { setGenOpen(false); runAll('Fixtures created', list, (m) => api.add('cricket', 'matches', m)); } },
    ]);
  };
  const createKnockouts = () => {
    const go2 = () => runAll('Knockout matches created', view.nextKo, (m) => api.add('cricket', 'matches', m));
    const firstRound = view.nextKo.some((m) => m.ko_round === 1);
    if (fmt === 'league_knockout' && firstRound && !br.seeded) {
      Alert.alert('League not finished', 'Some league matches are still to play. Create the knockouts from the current table anyway?', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Create anyway', onPress: go2 },
      ]);
    } else go2();
  };
  const saveAlloc = async () => {
    const { match_id, venue, match_date, match_time, scorer, scorer_pin, umpire1, umpire2, scorer_phone, umpire1_phone, umpire2_phone } = alloc;
    if (match_time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(match_time).trim())) return Alert.alert('Check the time', 'Use HH:MM, e.g. 16:30.');
    if (scorer_pin && !/^\d{4,6}$/.test(String(scorer_pin))) return Alert.alert('Scorer code', '4 to 6 digits.');
    const ph = (v: any) => String(v ?? '').replace(/[^\d+]/g, '');
    const patch: any = { venue, match_date, match_time, scorer, umpire1, umpire2, scorer_phone: ph(scorer_phone), umpire1_phone: ph(umpire1_phone), umpire2_phone: ph(umpire2_phone) };
    if (scorer_pin) patch.scorer_pin = scorer_pin; // left blank = keep the current code
    if (await attempt(() => api.update('cricket', 'matches', Number(match_id), patch))) { setAlloc(null); reload(); }
  };

  const openMatch = (s: (typeof mine)[number]) => go(s.status === 'finished' ? { name: 'summary', matchId: s.match.match_id } : { name: 'live', matchId: s.match.match_id });
  const share = () => Share.share({ message: tournamentReport(data, t, view.sums) });
  const saveEdit = async () => {
    if (!form) return;
    const err = tourError(form);
    if (err) return Alert.alert('Check the details', err);
    if (await attempt(() => api.update('cricket', 'tournaments', Number(t.tournament_id), tourPayload(form)))) { setEditing(false); reload(); }
  };

  const stageOrder = (s: any) => (s.match.stage === 'KO' ? 100 + Number(s.match.ko_round || 0) : 0);
  const fixtures = [...mine].sort((a, b) => stageOrder(a) - stageOrder(b) || String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')) || String(a.match.match_time ?? '').localeCompare(String(b.match.match_time ?? '')) || Number(a.match.match_id) - Number(b.match.match_id));
  const sections: { title: string; items: typeof fixtures }[] = [];
  fixtures.forEach((s) => {
    const title = s.match.stage === 'KO' ? (s.match.ko_name?.replace(/ \d+$/, '') || 'Knockout') : 'League';
    const sec = sections.find((x) => x.title === title) ?? (sections.push({ title, items: [] }), sections[sections.length - 1]);
    sec.items.push(s);
  });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        {/* Header */}
        <View style={x.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {t.logo ? <Avatar name={t.tournament_name} uri={t.logo} size={48} /> : null}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={x.heroName} numberOfLines={2}>{t.tournament_name}</Text>
              <Text style={x.heroMeta}>{[`${view.approved.length} teams`, t.match_format === 'ODI' ? '50 overs' : t.match_format || `T${t.overs_per_innings ?? 20}`, tourFormatLabel(t)].join(' · ')}</Text>
            </View>
          </View>
          <View style={x.bar}><View style={[x.barFill, { width: `${Math.round(pct * 100)}%` }]} /></View>
          <Text style={x.heroSub}>{progress.done} of {progress.total} matches completed</Text>
        </View>

        <View style={x.tabs}>
          {TABS.map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text maxFontSizeMultiplier={TIGHT} style={[x.tabText, tab === k && { color: C.primary }]} numberOfLines={1}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {/* ---------- Overview ---------- */}
        {tab === 'overview' && (
          <>
            {br.champion != null && (
              <Panel style={x.champ}>
                <Icon name="mci:trophy" size={34} color="#B7791F" />
                <View style={{ flex: 1 }}>
                  <Text style={x.champLabel}>CHAMPIONS</Text>
                  <Text style={x.champName}>{teamNameOf(data, br.champion)}</Text>
                </View>
              </Panel>
            )}
            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Details</Text>
              <Row icon="activity" text={`${tournamentStatus(t)} · ${longDate(t.start_date)} – ${longDate(t.end_date)}`} />
              <Row icon="map-pin" text={[t.location, groundsOf(t).join(', ')].filter(Boolean).join(' · ') || '—'} />
              <Row icon="sliders" text={rulesSummary(t)} />
              {t.organizer ? <Row icon="user" text={`Organised by ${t.organizer}`} /> : null}
              <Row icon="users" text={`${view.approved.length}${t.team_count ? ` of ${t.team_count}` : ''} teams${t.players_per_team ? ` · up to ${t.players_per_team} players each` : ''}`} />
              <Row icon="clipboard" text={view.reg.open ? `Registration open${t.reg_deadline ? ` until ${longDate(t.reg_deadline)}` : ''}${t.reg_fee ? ` · fee ₹${t.reg_fee}` : ''}` : view.reg.reason} />
              <Row icon={t.visibility === 'private' ? 'lock' : 'globe'} text={t.visibility === 'private' ? 'Private' : 'Public'} />
              {t.rules_text ? <Row icon="book-open" text={t.rules_text} /> : null}
            </Panel>

            <Panel style={{ gap: 10 }}>
              <Text style={x.cardTitle}>Awards</Text>
              {[['award', 'Player of the tournament', awards.pot, awards.pot ? `${awards.pot.runs} runs · ${awards.pot.wickets} wkts` : ''],
                ['mci:cricket', 'Best batter', awards.bestBat, awards.bestBat ? `${awards.bestBat.runs} runs · SR ${awards.bestBat.sr.toFixed(1)}` : ''],
                ['target', 'Best bowler', awards.bestBowl, awards.bestBowl ? `${awards.bestBowl.wickets} wickets · econ ${awards.bestBowl.econ.toFixed(2)}` : ''],
                ['zap', 'Most sixes', awards.sixes, awards.sixes ? `${awards.sixes.sixes} sixes` : ''],
              ].map(([icon, label, p, sub]: any) => (
                <Pressable key={label} disabled={!p} onPress={() => p && go({ name: 'player', playerId: p.id })} style={x.award}>
                  <View style={x.awardIcon}><Icon name={icon} size={18} color={C.primary} /></View>
                  <View style={{ flex: 1 }}>
                    <Muted>{label}</Muted>
                    <Text style={x.awardName}>{p ? p.name : '—'}</Text>
                  </View>
                  {p ? <Text style={x.awardSub}>{sub}</Text> : null}
                </Pressable>
              ))}
              {!awards.bestBat && <Muted>Awards appear once matches are played.</Muted>}
            </Panel>

<View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Invite teams (link)" variant="secondary" onPress={() => shareJoinLink('cricket', 'team', tournamentId, t.tournament_name)} style={{ flex: 1 }} />
              <Btn title="Requests" variant="secondary" onPress={openInbox} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Share as text" onPress={share} style={{ flex: 1 }} />
              <Btn title="PDF report" onPress={() => go({ name: 'reports', kind: 'tournament', id: tournamentId })} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Leaderboard" variant="secondary" onPress={() => go({ name: 'leaderboard', tournamentId })} style={{ flex: 1 }} />
              {org && <Btn title="Edit tournament" variant="secondary" onPress={() => { setForm(tourFrom(t)); setEditing(true); }} style={{ flex: 1 }} />}
            </View>
          </>
        )}

        {/* ---------- Teams ---------- */}
        {tab === 'teams' && (
          <>
            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Registration</Text>
              <Muted>{view.reg.open ? `Open${t.reg_deadline ? ` until ${longDate(t.reg_deadline)}` : ''}` : view.reg.reason} · {view.approved.length} approved{t.team_count ? ` of ${t.team_count}` : ''}{pending.length ? ` · ${pending.length} waiting` : ''}</Muted>
              <Btn title="Register a team" variant="secondary" disabled={!view.reg.open} onPress={() => go({ name: 'teams', tournamentId })} />
            </Panel>

            {!org && <Muted>Only the organiser{t.organizer ? ` (${t.organizer})` : ''} can approve teams, set groups and manage fixtures.</Muted>}
            {org && pending.length > 0 && (
              <Panel style={{ gap: 4 }}>
                <Text style={x.cardTitle}>Waiting for approval</Text>
                {pending.map((tm) => (
                  <View key={tm.team_id} style={x.teamRow}>
                    <Text style={[x.teamName, { flex: 1 }]} numberOfLines={1}>{tm.team_name}</Text>
                    <Pressable onPress={() => updateTeam(tm.team_id, { status: 'approved' })} style={[x.pill, { backgroundColor: C.primary }]}><Text style={[x.pillText, { color: C.onPrimary }]}>Approve</Text></Pressable>
                    <Pressable onPress={() => updateTeam(tm.team_id, { status: 'rejected' })} style={x.pill}><Text style={[x.pillText, { color: C.danger }]}>Reject</Text></Pressable>
                  </View>
                ))}
              </Panel>
            )}

            <Panel style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={x.cardTitle}>Teams ({view.approved.length})</Text>
                {org && G > 1 && view.approved.length > 1 && <Pressable onPress={assignGroups} disabled={busy}><Text style={x.link}>Auto-assign groups</Text></Pressable>}
              </View>
              {view.approved.length === 0 && <Muted>No approved teams yet.</Muted>}
              {view.approved.map((tm) => {
                const n = data.players.filter((p) => same(p.team_id, tm.team_id)).length;
                return (
                  <View key={tm.team_id} style={[x.teamRow, { flexWrap: 'wrap' }]}>
                    <Pressable style={{ flex: 1, minWidth: 140 }} onPress={() => go({ name: 'team', teamId: tm.team_id })}>
                      <Text style={x.teamName} numberOfLines={1}>{tm.team_name}</Text>
                      <Muted>{n} players{t.reg_fee ? ` · fee ${tm.fee_paid === 'Yes' ? 'paid' : 'due'}` : ''}</Muted>
                    </Pressable>
                    {t.reg_fee && org ? (
                      <Pressable onPress={() => updateTeam(tm.team_id, { fee_paid: tm.fee_paid === 'Yes' ? 'No' : 'Yes' })} style={[x.pill, tm.fee_paid === 'Yes' && { backgroundColor: C.primarySoft }]}>
                        <Text style={x.pillText}>{tm.fee_paid === 'Yes' ? '₹ Paid' : '₹ Due'}</Text>
                      </Pressable>
                    ) : null}
                    {G > 1 && !org && tm.group ? <Text style={x.pillText}>Group {tm.group}</Text> : null}
                    {G > 1 && org && 'ABCDEFGH'.slice(0, G).split('').map((g) => (
                      <Pressable key={g} onPress={() => updateTeam(tm.team_id, { group: g })} style={[x.gchip, tm.group === g && x.gchipOn]}>
                        <Text style={[x.gchipText, tm.group === g && { color: C.onPrimary }]}>{g}</Text>
                      </Pressable>
                    ))}
                  </View>
                );
              })}
            </Panel>

            {org && rejected.length > 0 && (
              <Panel style={{ gap: 4 }}>
                <Text style={x.cardTitle}>Rejected</Text>
                {rejected.map((tm) => (
                  <View key={tm.team_id} style={x.teamRow}>
                    <Text style={[x.teamName, { flex: 1, color: C.sub }]}>{tm.team_name}</Text>
                    <Pressable onPress={() => updateTeam(tm.team_id, { status: 'pending' })}><Text style={x.link}>Restore</Text></Pressable>
                  </View>
                ))}
              </Panel>
            )}
          </>
        )}

        {/* ---------- Fixtures ---------- */}
        {tab === 'fixtures' && (
          <>
            {org && fmt !== 'knockout' && league.length === 0 && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.cardTitle}>Generate fixtures</Text>
                <Muted>Every team plays every other team in its group{Number(t.legs) === 2 ? ' twice' : ' once'}. Dates, times and grounds are filled in automatically; you can change each match afterwards.</Muted>
                <Btn title="Set up fixtures" onPress={() => { setGen({ ...gen, start: t.start_date && t.start_date > today() ? t.start_date : today() }); setGenOpen(true); }} disabled={busy} />
              </Panel>
            )}
            {org && fmt !== 'league' && view.nextKo.length > 0 && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.cardTitle}>Knockouts</Text>
                <Muted>{view.nextKo.length} match{view.nextKo.length === 1 ? '' : 'es'} ready: {view.nextKo.map((m) => `${teamNameOf(data, m.team1_id)} v ${teamNameOf(data, m.team2_id)}`).join(', ')}.</Muted>
                <Btn title={`Create ${view.nextKo[0].ko_name.replace(/ \d+$/, '')}${view.nextKo.length > 1 ? 's' : ''}`} onPress={createKnockouts} disabled={busy} />
              </Panel>
            )}
            {org && <Btn title="Schedule a match" variant="secondary" onPress={() => go({ name: 'schedule', tournamentId })} />}
            {sections.length === 0 && <Muted>No fixtures yet.</Muted>}
            {sections.map((sec) => (
              <View key={sec.title} style={{ gap: 8 }}>
                <Text style={x.section}>{sec.title}</Text>
                <Panel style={{ paddingVertical: 4 }}>
                  {sec.items.map((s, i) => (
                    <View key={s.match.match_id} style={[x.fix, i > 0 && x.line]}>
                      <Pressable style={{ flex: 1, gap: 2 }} onPress={() => openMatch(s)}>
                        <Text style={x.fixTeams} numberOfLines={1}>{s.match.ko_name ? `${s.match.ko_name}: ` : ''}{teamNameOf(data, s.match.team1_id)} v {teamNameOf(data, s.match.team2_id)}</Text>
                        <Muted>{[shortDate(s.match.match_date), s.match.match_time, s.match.venue, s.match.group ? `Group ${s.match.group}` : ''].filter(Boolean).join(' · ')}</Muted>
                        <Text style={[x.fixStatus, s.status === 'live' && { color: C.danger }]} numberOfLines={2}>
                          {s.status === 'finished' ? `${scoreText(s.first)} v ${scoreText(s.second)} · ${resultText(data, s)}` : s.status === 'live' ? 'LIVE' : [s.match.scorer && `Scorer: ${s.match.scorer}`, (s.match.umpire1 || s.match.umpire2) && `Umpires: ${[s.match.umpire1, s.match.umpire2].filter(Boolean).join(', ')}`].filter(Boolean).join(' · ') || 'Not started'}
                        </Text>
                      </Pressable>
                      {org && s.status !== 'finished' && (
                        <Pressable onPress={() => setAlloc({ ...s.match, scorer_pin: '' })} hitSlop={10} accessibilityLabel="Assign ground, scorer and umpires">
                          <Icon name="edit-2" size={18} color={C.primary} />
                        </Pressable>
                      )}
                    </View>
                  ))}
                </Panel>
              </View>
            ))}
          </>
        )}

        {/* ---------- Points table ---------- */}
        {tab === 'table' && (
          <>
            {fmt === 'knockout' && <Muted>Knockout tournament: no points table.</Muted>}
            {fmt !== 'knockout' && tables.map((g) => (
              <Panel key={g.name} style={{ gap: 2 }}>
                <Text style={x.cardTitle}>{g.label}</Text>
                <View style={x.tr}>
                  <Text style={[x.th, { flex: 1, textAlign: 'left' }]}>Team</Text>
                  {['P', 'W', 'L', 'T/NR'].map((h) => <Text key={h} style={[x.th, { width: h === 'T/NR' ? 40 : 30 }]}>{h}</Text>)}
                  <Text style={[x.th, { width: 64 }]}>NRR</Text>
                  <Text style={[x.th, { width: 36 }]}>Pts</Text>
                </View>
                {g.rows.length === 0 && <Muted>No teams in this group yet.</Muted>}
                {g.rows.map((r, i) => {
                  const q = i < g.qualify && r.played > 0;
                  return (
                    <Pressable key={r.id} style={[x.tr, x.line]} onPress={() => go({ name: 'team', teamId: r.id })}>
                      <Text maxFontSizeMultiplier={TIGHT} style={[x.td, { flex: 1, textAlign: 'left' }, q && { color: C.primary, fontFamily: F.b }]} numberOfLines={1}>{r.name}</Text>
                      {[r.played, r.won, r.lost, r.tied + r.nr].map((v, j) => <Text key={j} maxFontSizeMultiplier={TIGHT} style={[x.td, { width: j === 3 ? 40 : 30 }]}>{v}</Text>)}
                      <Text maxFontSizeMultiplier={TIGHT} style={[x.td, { width: 64 }]}>{r.played - r.nr > 0 ? nrrText(r.nrr) : '–'}</Text>
                      <Text maxFontSizeMultiplier={TIGHT} style={[x.td, { width: 36, fontFamily: F.xb }]}>{r.points}</Text>
                    </Pressable>
                  );
                })}
                {g.qualify > 0 && g.rows.length > 0 && <Muted>{fmt === 'league' ? 'Green = current leader.' : `Green = current qualification positions (top ${g.qualify}).`}</Muted>}
              </Panel>
            ))}

            {br.rounds.length > 0 && (
              <Panel style={{ gap: 10 }}>
                <Text style={x.cardTitle}>Knockout stage</Text>
                {fmt === 'league_knockout' && !br.seeded && <Muted>Provisional: based on the current table.</Muted>}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
                  {br.rounds.map((R) => (
                    <View key={R.round} style={{ width: 200, justifyContent: 'space-around', gap: 14 }}>
                      {R.matches.map((m) => {
                        const isFinal = m.name === 'Final';
                        const nameOf = (s: { label: string; teamId: any }) => (s.teamId != null ? teamNameOf(data, s.teamId) : s.label);
                        return (
                          <Pressable key={m.slot} disabled={!m.summary} onPress={() => m.summary && openMatch(m.summary)} style={[x.koBox, isFinal && x.koFinal]}>
                            {isFinal && <Text style={x.koFinalTitle}>FINAL</Text>}
                            {[m.a, m.b].map((s, i) => {
                              const won = m.winnerId != null && same(m.winnerId, s.teamId);
                              return (
                                <View key={i} style={[x.koTeam, i === 1 && { borderTopWidth: 1, borderTopColor: isFinal ? 'rgba(255,255,255,0.18)' : C.line }]}>
                                  <Text style={[x.koName, isFinal && { color: '#fff' }, won && { fontFamily: F.xb, color: isFinal ? C.lime : C.primary }]} numberOfLines={1}>{nameOf(s)}</Text>
                                  {s.teamId != null && s.label !== nameOf(s) && !s.label.startsWith('Winner') ? <Text style={[x.koSeed, isFinal && { color: '#B6CFC2' }]}>{s.label}</Text> : null}
                                </View>
                              );
                            })}
                            {!isFinal && <Text style={x.koLabel}>{m.bye ? `${m.name} · bye` : m.name}</Text>}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </ScrollView>
                {br.champion != null && <Text style={x.champInline}>🏆 {teamNameOf(data, br.champion)}</Text>}
              </Panel>
            )}
          </>
        )}
      </ScrollView>

      {/* Fixture generation */}
      <Sheet visible={genOpen} onClose={() => setGenOpen(false)} title="Generate fixtures">
        <DateField label="First match day" value={gen.start} onChange={(v) => setGen({ ...gen, start: v })} />
        <Select label="Matches per day" value={gen.perDay} onChange={(v) => v && setGen({ ...gen, perDay: v })} options={['1', '2', '3', '4'].map((n) => ({ value: n, label: n }))} />
        <Field label="Start times (comma separated)" value={gen.times} onChangeText={(v) => setGen({ ...gen, times: v })} placeholder="09:30, 14:00" />
        <Muted>Grounds: {groundsOf(t).join(', ') || t.location || 'add grounds in Edit tournament'} (used in turn).</Muted>
        <Btn title={busy ? 'Working…' : 'Generate'} disabled={busy} onPress={generate} />
      </Sheet>

      {/* Ground / scorer / umpire allocation */}
      <Sheet visible={!!alloc} onClose={() => setAlloc(null)} title="Ground, time & officials">
        {alloc && (
          <>
            <Text style={x.teamName}>{teamNameOf(data, alloc.team1_id)} v {teamNameOf(data, alloc.team2_id)}</Text>
            {groundsOf(t).length > 0 && <Select label="Ground" value={alloc.venue ?? ''} onChange={(v) => v && setAlloc({ ...alloc, venue: v })} options={groundsOf(t).map((g) => ({ value: g, label: g }))} />}
            <Field label="Ground / venue" value={alloc.venue ?? ''} onChangeText={(v) => setAlloc({ ...alloc, venue: v })} />
            <DateField label="Date" value={alloc.match_date ?? ''} onChange={(v) => setAlloc({ ...alloc, match_date: v })} />
            <Field label="Start time (HH:MM)" value={alloc.match_time ?? ''} onChangeText={(v) => setAlloc({ ...alloc, match_time: v })} placeholder="16:30" />
            <Field label="Scorer name" value={alloc.scorer ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer: v })} />
            <Field label="Scorer mobile (their account can score)" value={alloc.scorer_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, scorer_phone: v })} keyboardType="phone-pad" />
            <Field label={alloc.scorer_code_set ? 'New scorer code (blank = keep current)' : 'Scorer code (4-6 digits, optional)'} value={String(alloc.scorer_pin ?? '')} onChangeText={(v) => setAlloc({ ...alloc, scorer_pin: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            <Field label="Umpire 1" value={alloc.umpire1 ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1: v })} />
            <Field label="Umpire 1 mobile (can approve the result)" value={alloc.umpire1_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire1_phone: v })} keyboardType="phone-pad" />
            <Field label="Umpire 2" value={alloc.umpire2 ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire2: v })} />
            <Field label="Umpire 2 mobile" value={alloc.umpire2_phone ?? ''} onChangeText={(v) => setAlloc({ ...alloc, umpire2_phone: v })} keyboardType="phone-pad" />
            <Btn title="Save" onPress={saveAlloc} />
          </>
        )}
      </Sheet>

      <Sheet visible={editing} onClose={() => setEditing(false)} title="Edit tournament">
        {form && <TournamentForm value={form} onChange={setForm} />}
        <Btn title="Save changes" onPress={saveEdit} />
      </Sheet>
    </View>
  );
}

const Row = ({ icon, text }: { icon: string; text: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
    <Icon name={icon} size={15} color={C.sub} />
    <Text style={{ color: C.text, fontSize: 14, fontFamily: F.r, flex: 1 }}>{text}</Text>
  </View>
);

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { backgroundColor: '#123D2C', borderRadius: 18, padding: 18, gap: 10 },
  heroName: { color: '#fff', fontSize: 21, fontFamily: F.b },
  heroMeta: { color: '#D5E5DC', fontSize: 13, fontFamily: F.r },
  heroSub: { color: '#D5E5DC', fontSize: 13, fontFamily: F.r },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: C.lime },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  cardTitle: { color: C.text, fontSize: 17, fontFamily: F.b, marginBottom: 2 },
  section: { color: C.text, fontSize: 17, fontFamily: F.b, marginTop: 4 },
  champ: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFF8E6', borderColor: '#F3D58A' },
  champLabel: { color: '#B7791F', fontFamily: F.xb, fontSize: 12, letterSpacing: 1 },
  champName: { color: C.text, fontFamily: F.xb, fontSize: 20 },
  champInline: { color: C.text, fontFamily: F.b, fontSize: 16 },
  award: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  awardIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  awardName: { color: C.text, fontFamily: F.b, fontSize: 15 },
  awardSub: { color: C.sub, fontFamily: F.m, fontSize: 12, maxWidth: 130, textAlign: 'right' },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.line },
  teamName: { color: C.text, fontFamily: F.b, fontSize: 15 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.line },
  pillText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  gchip: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  gchipOn: { backgroundColor: C.primary, borderColor: C.primary },
  gchipText: { color: C.text, fontFamily: F.b, fontSize: 13 },
  link: { color: C.primary, fontFamily: F.b, fontSize: 14 },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  fixTeams: { color: C.text, fontFamily: F.b, fontSize: 15 },
  fixStatus: { color: C.sub, fontFamily: F.m, fontSize: 13 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9 },
  th: { color: C.text, fontFamily: F.b, fontSize: 13, textAlign: 'center' },
  td: { color: C.text, fontFamily: F.r, fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'] },
  koBox: { borderWidth: 2, borderColor: '#B9D7C5', backgroundColor: '#E8F3EC', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  koFinal: { backgroundColor: '#123D2C', borderColor: '#123D2C' },
  koFinalTitle: { color: C.lime, fontFamily: F.xb, fontSize: 16, textAlign: 'center', paddingVertical: 4, letterSpacing: 1 },
  koTeam: { paddingVertical: 7 },
  koName: { color: '#123D2C', fontFamily: F.sb, fontSize: 15, textAlign: 'center' },
  koSeed: { color: C.sub, fontFamily: F.r, fontSize: 11, textAlign: 'center' },
  koLabel: { color: C.sub, fontFamily: F.r, fontSize: 12, textAlign: 'center', paddingBottom: 4 },
});
