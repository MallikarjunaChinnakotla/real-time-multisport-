import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { same } from '../../api';
import { kResultText, kTeamName, periodLabel, playerStats, totalPts, type KSummary } from '../../kabaddi';
import { allSummaries, byRecentK, kStandings, loadKabaddi } from '../../kabaddiData';
import { getIdList, getMe } from '../../storage';
import { Btn, C, F, Muted, RED as K, Status, TIGHT, useLoader, mmss } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { Carousel, Icon, ListRow, Panel, SectionTitle } from '../cricket/parts';
import { samePhone } from '../cricket/PlayerForm';
import type { KRoute } from './KabaddiHub';

const SECOND = '#1D4ED8'; // second team's shield (first uses the kabaddi red)
const shortDate = (v: any) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
};

export default function KabaddiHome({ go }: { go: (r: KRoute) => void }) {
  const { data, loading, error, reload } = useLoader(loadKabaddi, []);
  const [q, setQ] = useState('');
  const [me, setMe] = useState<{ phone: string; teams: string[] }>({ phone: '', teams: [] });
  useEffect(() => { Promise.all([getMe(), getIdList('kabaddi.myTeams')]).then(([m, t]) => setMe({ phone: m.phone, teams: t })); }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const sums = allSummaries(data).sort(byRecentK);
    // "My team": a team I play for (my mobile number), else one I created / follow on this phone
    const myTeamIds = new Set<string>([
      ...data.players.filter((p) => me.phone && samePhone(p.phone_number, me.phone)).map((p) => String(p.team_id)),
      ...me.teams.map(String),
    ]);
    const mine = (id: any) => myTeamIds.has(String(id));
    const playing = (t: any) => sums.some((s) => same(s.match.tournament_id, t.tournament_id) && (mine(s.first.id) || mine(s.second.id))) || data.teams.some((x) => mine(x.team_id) && same(x.tournament_id, t.tournament_id));
    const visible = data.tournaments.filter((t) => t.visibility !== 'private' || playing(t));
    const ongoing = visible.filter((t) => tournamentStatus(t) === 'Ongoing');
    const tour = ongoing.find(playing) ?? visible.find(playing) ?? ongoing[0] ?? [...visible].sort((a, b) => Number(b.tournament_id) - Number(a.tournament_id))[0];
    let card: { team: string; played: number; won: number; lost: number; rank: string; label: string } | null = null;
    let stage = '';
    if (tour) {
      const groups = kStandings(data, tour, sums);
      const rows = groups.flatMap((g: any) => g.rows.map((r: any, i: number) => ({ ...r, rank: i + 1, group: groups.length > 1 ? g.label : '' })));
      const r = rows.find((x: any) => mine(x.id)) ?? rows.find((x: any) => x.rank === 1);
      if (r) card = { team: r.name, played: r.played, won: r.won, lost: r.lost, rank: `#${r.rank}`, label: mine(r.id) ? r.group : `Top of the table${r.group ? ` · ${r.group}` : ''}` };
      const st = tournamentStatus(tour);
      const ko = data.matches.some((m) => same(m.tournament_id, tour.tournament_id) && m.stage === 'KO');
      const year = String(tour.season ?? tour.start_date ?? '').slice(0, 4);
      stage = [year && `Season ${year}`, st === 'Upcoming' ? `Starts ${shortDate(tour.start_date)}` : st === 'Completed' ? 'Completed' : ko ? 'Knockout stage' : 'League stage'].filter(Boolean).join(' · ');
    }
    const st = playerStats(data);
    const rank = (f: (s: any) => number) => Object.entries(st).filter(([, s]) => f(s) > 0).sort((a, b) => f(b[1]) - f(a[1])).slice(0, 3);
    // Current = started but not ended (any date); previous = ended. Not-started fixtures stay on the Matches tab.
    const live = sums.filter((s) => s.status === 'live');
    return {
      live: [...live.filter((s) => mine(s.first.id) || mine(s.second.id)), ...live.filter((s) => !mine(s.first.id) && !mine(s.second.id))],
      previous: sums.filter((s) => s.status === 'finished').slice(0, 10), // newest first, at most 10
      tour, card, stage, mine,
      raiders: rank((s) => s.raidPts), defenders: rank((s) => s.tacklePts),
    };
  }, [data, me]);

  const term = q.trim().toLowerCase();
  const found = data && term ? {
    tournaments: data.tournaments.filter((t) => String(t.tournament_name).toLowerCase().includes(term) && t.visibility !== 'private'),
    teams: data.teams.filter((t) => String(t.team_name).toLowerCase().includes(term) && t.visibility !== 'private'),
    players: data.players.filter((p) => String(p.player_name).toLowerCase().includes(term) || `kb-p-${String(p.player_id).padStart(5, '0')}`.includes(term)),
  } : null;
  const pname = (id: string) => data?.players.find((p) => same(p.player_id, id))?.player_name ?? id;

  const TILES: { icon: string; label: string; on: () => void; hot?: boolean }[] = [
    { icon: 'user', label: 'Players', on: () => go({ name: 'players' }) },
    { icon: 'users', label: 'Teams', on: () => go({ name: 'teams' }) },
    { icon: 'mci:trophy-outline', label: 'Tournaments', on: () => go({ name: 'tournaments' }) },
    { icon: 'calendar', label: 'Matches', on: () => go({ name: 'matches' }) },
    { icon: 'mci:clipboard-edit-outline', label: 'Live Scoring', hot: true, on: () => (view?.live.length === 1 ? go({ name: 'live', matchId: view.live[0].match.match_id }) : view?.live.length ? go({ name: 'matches', tab: 'live' }) : go({ name: 'setup' })) },
    { icon: 'mci:clipboard-check-outline', label: 'Results', on: () => go({ name: 'matches', tab: 'finished' }) },
    { icon: 'mci:format-list-numbered', label: 'Points Table', on: () => go({ name: 'points', tournamentId: view?.tour?.tournament_id }) },
    { icon: 'mci:medal-outline', label: 'Leaderboard', on: () => go({ name: 'leaderboard' }) },
    { icon: 'file-text', label: 'Reports', on: () => go({ name: 'reports' }) },
  ];

  return (
    <ScrollView contentContainerStyle={h.page} keyboardShouldPersistTaps="handled">
      <View style={h.search}>
        <Icon name="search" size={20} color={C.sub} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search tournaments, teams, players" placeholderTextColor={C.faint} style={h.searchInput} />
        {q ? <Pressable onPress={() => setQ('')} hitSlop={10}><Icon name="x" size={20} /></Pressable> : null}
      </View>
      {!data && <Status loading={loading} error={error} onRetry={reload} />}

      {found && (
        <Panel style={{ paddingVertical: 4 }}>
          {[...found.tournaments.map((t) => ({ k: `t${t.tournament_id}`, icon: 'mci:trophy-outline', title: t.tournament_name, sub: 'Tournament', r: { name: 'tournament', tournamentId: t.tournament_id } as KRoute })),
            ...found.teams.map((t) => ({ k: `m${t.team_id}`, icon: 'mci:shield-outline', title: t.team_name, sub: 'Team', r: { name: 'team', teamId: t.team_id } as KRoute })),
            ...found.players.slice(0, 15).map((p) => ({ k: `p${p.player_id}`, icon: 'mci:account', title: p.player_name, sub: `Player · ${kTeamName(data!, p.team_id)}`, r: { name: 'player', playerId: p.player_id } as KRoute }))]
            .map((it, i) => <ListRow key={it.k} first={i === 0} icon={it.icon} title={it.title} subtitle={it.sub} onPress={() => go(it.r)} />)}
          {!found.tournaments.length && !found.teams.length && !found.players.length && <View style={{ padding: 12 }}><Muted>Nothing matches “{q.trim()}”.</Muted></View>}
        </Panel>
      )}

      {data && view && !found && (
        <>
          <Panel style={h.grid}>
            {TILES.map((t) => (
              <Pressable key={t.label} onPress={t.on} style={({ pressed }) => [h.tile, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                <View style={[h.tileIcon, t.hot && { backgroundColor: K.primary }]}><Icon name={t.icon} size={24} color={t.hot ? '#fff' : K.primary} /></View>
                <Text maxFontSizeMultiplier={TIGHT} style={h.tileText} numberOfLines={1}>{t.label}</Text>
              </Pressable>
            ))}
          </Panel>

          <SectionTitle title="My tournament" action="View all" onAction={() => go({ name: 'tournaments' })} />
          {view.tour ? (
            <Pressable onPress={() => go({ name: 'tournament', tournamentId: view.tour.tournament_id })} style={({ pressed }) => [h.tour, pressed && { opacity: 0.9 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name="mci:trophy-outline" size={26} color={K.darkSub} />
                <View style={{ flex: 1 }}>
                  <Text style={h.tourName} numberOfLines={1}>{view.tour.tournament_name}</Text>
                  {!!view.stage && <Text style={h.tourMeta}>{view.stage}</Text>}
                </View>
                <Icon name="chevron-right" size={20} color="#fff" />
              </View>
              {view.card && (
                <>
                  <View style={h.divider} />
                  <Text style={h.tourTeam} numberOfLines={1}>{view.card.team}{view.card.label ? <Text style={h.tourMeta}>  {view.card.label}</Text> : null}</Text>
                  <View style={{ flexDirection: 'row' }}>
                    {[[view.card.played, 'Played'], [view.card.won, 'Won'], [view.card.lost, 'Lost'], [view.card.rank, 'Rank']].map(([v, l]) => (
                      <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                        <Text maxFontSizeMultiplier={TIGHT} style={h.tourNum}>{v}</Text>
                        <Text style={h.tourLbl}>{l}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </Pressable>
          ) : (
            <Panel><Muted>No tournament yet.</Muted><Btn title="Create tournament" onPress={() => go({ name: 'tournaments', create: true })} style={{ marginTop: 10 }} /></Panel>
          )}

          <SectionTitle
            title="Current matches"
            right={view.live.length ? <View style={h.pill}><Text style={h.pillText}>{view.live.length} Live</Text></View> : undefined}
          />
          {/* live matches only; swipe left for more */}
          {view.live.length ? (
            <Carousel items={view.live} keyOf={(s) => String(s.match.match_id)} render={(s) => <MatchCard s={s} go={go} mine={view.mine} />} />
          ) : (
            <Panel><Muted>No matches are live right now.</Muted><Btn title="New match" onPress={() => go({ name: 'setup' })} style={{ marginTop: 10 }} /></Panel>
          )}

          <SectionTitle title="Previous matches" action="View all" onAction={() => go({ name: 'matches', tab: 'finished' })} />
          {view.previous.length === 0
            ? <Panel><Muted>No completed matches yet. A match moves here once the scorer taps End match (up to 10 shown).</Muted></Panel>
            : <Carousel items={view.previous} keyOf={(s) => String(s.match.match_id)} render={(s) => <PrevCard s={s} data={data} mine={view.mine} go={go} />} />}

          {(view.raiders.length > 0 || view.defenders.length > 0) && (
            <>
              <SectionTitle title="Top players" action="Leaderboard" onAction={() => go({ name: 'leaderboard' })} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {([['Raiders', view.raiders, (s: any) => `${s.raidPts} raid pts`], ['Defenders', view.defenders, (s: any) => `${s.tacklePts} tackle pts`]] as const).map(([title, rows, sub]) => (
                  <Panel key={title} style={{ flex: 1, gap: 6 }}>
                    <Text style={h.title}>{title}</Text>
                    {rows.map(([id, s]) => (
                      <Pressable key={id} onPress={() => go({ name: 'player', playerId: id })}>
                        <Text style={{ color: C.text, fontFamily: F.sb }} numberOfLines={1}>{pname(id)}</Text>
                        <Muted>{sub(s)} · {totalPts(s)} total</Muted>
                      </Pressable>
                    ))}
                  </Panel>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** Live (or next) match: two teams side by side with big scores and a "View live scorecard" button. */
function MatchCard({ s, go, mine }: { s: KSummary; go: (r: KRoute) => void; mine: (id: any) => boolean }) {
  const live = s.status === 'live';
  // put my team on the left when I'm playing
  const [L, R] = mine(s.second.id) && !mine(s.first.id) ? [s.second, s.first] : [s.first, s.second];
  const g = s.state;
  const lastClock = live ? [...(g?.log ?? [])].reverse().find((l) => l.period === g.period && l.event?.clock !== '' && l.event?.clock != null && !isNaN(Number(l.event.clock))) : null;
  const meta = live
    ? [`Match ${s.match.match_no ?? s.match.match_id}`, periodLabel(g?.period ?? 1), lastClock ? `${mmss(Number(lastClock.event.clock))} remaining` : ''].filter(Boolean).join(' · ')
    : [`Match ${s.match.match_no ?? s.match.match_id}`, [shortDate(s.match.match_date), s.match.match_time].filter(Boolean).join(' '), s.match.venue].filter(Boolean).join(' · ');
  return (
    <Panel style={{ gap: 12 }}>
      <Text style={h.meta} numberOfLines={1}>{meta}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {[L, R].map((t, i) => (
          <React.Fragment key={String(t.id)}>
            {i === 1 && <Text style={h.vs}>VS</Text>}
            <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <Icon name="mci:shield-outline" size={34} color={i === 0 ? K.primary : SECOND} />
              <Text style={h.team} numberOfLines={1}>{t.name}</Text>
              {live && <Text maxFontSizeMultiplier={TIGHT} style={h.score}>{t.score}</Text>}
            </View>
          </React.Fragment>
        ))}
      </View>
      <Btn title={live ? 'View live scorecard' : 'Open match'} onPress={() => go({ name: 'live', matchId: s.match.match_id })} />
    </Panel>
  );
}

/** Finished match row: "A vs B", date, score, and the result in green/red from my team's side. */
function PrevCard({ s, data, mine, go }: { s: KSummary; data: any; mine: (id: any) => boolean; go: (r: KRoute) => void }) {
  const flip = mine(s.second.id) && !mine(s.first.id);
  const [L, R] = flip ? [s.second, s.first] : [s.first, s.second];
  const me = mine(L.id) ? L : null;
  let text = kResultText(data, s), color: string = C.sub;
  if (s.status !== 'finished') {
    text = s.status === 'live' ? 'Not completed: the match was never ended' : 'Not played';
    color = C.warn;
  } else if (me && s.winnerId != null && s.margin) {
    const won = same(s.winnerId, me.id);
    text = `${won ? 'Won' : 'Lost'} by ${s.margin}`;
    color = won ? C.success : C.danger;
  } else if (s.winnerId != null) color = C.success;
  return (
    <Panel onPress={() => go({ name: 'summary', matchId: s.match.match_id })} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[h.title, { flex: 1 }]} numberOfLines={1}>{L.name} vs {R.name}</Text>
        <Text style={h.meta}>{shortDate(s.match.match_date)}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text maxFontSizeMultiplier={TIGHT} style={[h.prevScore, { flex: 1 }]}>{L.score} — {R.score}</Text>
        <Icon name="chevron-right" size={20} color={C.sub} />
      </View>
      <Text style={{ color, fontFamily: F.sb, fontSize: 14 }}>{text}</Text>
    </Panel>
  );
}

const h = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: C.text, fontSize: 16, fontFamily: F.r, paddingVertical: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8, paddingHorizontal: 4, borderWidth: 0 },
  tile: { width: '33.33%', alignItems: 'center', gap: 8, paddingVertical: 10 },
  tileIcon: { width: 56, height: 56, borderRadius: 14, backgroundColor: K.soft, alignItems: 'center', justifyContent: 'center' },
  tileText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  tour: { backgroundColor: K.dark, borderRadius: 18, padding: 16, gap: 12 },
  tourName: { color: '#fff', fontFamily: F.b, fontSize: 17 },
  tourMeta: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.18)', marginVertical: 2 },
  tourTeam: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  tourNum: { color: '#fff', fontFamily: F.xb, fontSize: 22 },
  tourLbl: { color: K.darkSub, fontFamily: F.r, fontSize: 13 },
  pill: { backgroundColor: '#FDE2E2', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { color: K.primary, fontFamily: F.sb, fontSize: 13 },
  meta: { color: C.sub, fontFamily: F.r, fontSize: 14 },
  vs: { color: C.sub, fontFamily: F.m, fontSize: 14, paddingHorizontal: 8 },
  team: { color: C.text, fontFamily: F.sb, fontSize: 14 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 46, fontVariant: ['tabular-nums'] },
  title: { color: C.text, fontFamily: F.b, fontSize: 16 },
  prevScore: { color: C.text, fontFamily: F.m, fontSize: 22, fontVariant: ['tabular-nums'] },
});
