import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import {
  byRecent, CricketData, MatchSummary, oversText, pointsTable, scoreText, shortDate, summarize, teamNameOf, tournamentMeta,
} from '../../cricketData';
import { normalizeBalls } from '../../scoring';
import { useAuth, last10 } from '../../auth';
import { getIdList, getPref } from '../../storage';
import { tournamentStatus } from '../TournamentCard';
import { Btn, C, Columns, F, MAX_W, Status, TIGHT, useLayout, useLoader } from '../../ui';
import { Badge, Carousel, Icon, Panel, SectionTitle, teamColor } from './parts';
import type { Route } from './CricketHub';

export const loadCricket = async (): Promise<CricketData> => {
  const [tournaments, teams, players, matches, scores] = await Promise.all([
    api.list('cricket', 'tournaments'), api.list('cricket', 'teams'), api.list('cricket', 'players'),
    api.list('cricket', 'matches'), api.list('cricket', 'scores'),
  ]);
  // Balls of matches that were deleted are ignored, so they can't count in leaderboards.
  const live = new Set(matches.map((m) => String(Number(m.match_id))));
  return { tournaments, teams, players, matches, scores: normalizeBalls(scores.filter((s) => live.has(String(Number(s.match_id)))), matches, teams) };
};

/** How many recent results the home screen swipes through (the rest are under "View all"). */
const PREVIOUS_COUNT = 10;

const EXPLORE: { icon: string; label: string; route: Route }[] = [
  { icon: 'user', label: 'Players', route: { name: 'players' } },
  { icon: 'users', label: 'Teams', route: { name: 'teams' } },
  { icon: 'mci:trophy-outline', label: 'Tournaments', route: { name: 'tournaments' } },
  { icon: 'calendar', label: 'Matches', route: { name: 'matches' } },
  { icon: 'edit-3', label: 'Live Scoring', route: { name: 'live' } },
  { icon: 'clipboard', label: 'Results', route: { name: 'results' } },
  { icon: 'list', label: 'Points Table', route: { name: 'stats', only: 'standings', title: 'Points table' } },
  { icon: 'mci:medal-outline', label: 'Leaderboard', route: { name: 'leaderboard' } },
  { icon: 'bar-chart-2', label: 'Statistics', route: { name: 'stats', title: 'Statistics' } },
];

export default function CricketHome({ go }: { go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [myTeamPref, setMyTeamPref] = useState<string | null>(null);
  const [madeHere, setMadeHere] = useState<string[]>([]);
  const auth = useAuth();
  const { width } = useLayout();
  const twoCol = width >= 900; // tablets in landscape: feed on the left, Explore on the right

  useEffect(() => { getPref('cricket.myTeam').then(setMyTeamPref); getIdList('cricket.myTournaments').then(setMadeHere); }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.matches.map((m) => summarize(data, m)).sort(byRecent);
    // My team: the one picked in Profile, else whoever played most recently.
    const myTeam =
      data.teams.find((t) => same(t.team_id, myTeamPref)) ??
      data.teams.find((t) => same(t.team_id, all.find((m) => m.status !== 'upcoming')?.first.id)) ??
      data.teams[0];
    const tournament = myTeam ? data.tournaments.find((t) => same(t.tournament_id, myTeam.tournament_id)) : undefined;
    const table = tournament ? pointsTable(data, all, tournament.tournament_id) : [];
    const pos = myTeam ? table.findIndex((r) => same(r.id, myTeam.team_id)) : -1;
    const mine = (m: MatchSummary) => !!myTeam && (same(m.first.id, myTeam.team_id) || same(m.second.id, myTeam.team_id));
    // Live matches, my team's first — swiped through on the home screen.
    const live = [...all.filter((m) => m.status === 'live' && mine(m)), ...all.filter((m) => m.status === 'live' && !mine(m))];
    const upcoming = all.filter((m) => m.status === 'upcoming').reverse();
    // My tournaments: created on this phone, organised by my signed-in number, or played by my team(s)
    const myPhone = last10(auth.me?.phone);
    const hasPhone = (v: any) => !!myPhone && String(v ?? '').split(',').map(last10).includes(myPhone);
    const myTeamIds = new Set([
      ...(myTeam ? [String(Number(myTeam.team_id))] : []),
      ...data.teams.filter((t) => hasPhone(t.managers) || hasPhone(t.created_by)).map((t) => String(Number(t.team_id))),
      ...data.players.filter((p) => hasPhone(p.phone_number)).map((p) => String(Number(p.team_id))),
    ]);
    const RANK: Record<string, number> = { Ongoing: 0, Upcoming: 1, Completed: 2 };
    const myTours = data.tournaments
      .filter((t) => madeHere.includes(String(t.tournament_id)) || hasPhone(t.organizers) || hasPhone(t.created_by)
        || data.teams.some((tm) => same(tm.tournament_id, t.tournament_id) && myTeamIds.has(String(Number(tm.team_id)))))
      .sort((a, b) => RANK[tournamentStatus(a)] - RANK[tournamentStatus(b)] || String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')))
      .map((t) => {
        const tm = data.teams.find((x) => same(x.tournament_id, t.tournament_id) && myTeamIds.has(String(Number(x.team_id))));
        const tbl = tm ? pointsTable(data, all, t.tournament_id) : [];
        const at = tm ? tbl.findIndex((r) => same(r.id, tm.team_id)) : -1;
        return { t, team: tm ?? null, row: at >= 0 ? tbl[at] : null, pos: at, organiser: madeHere.includes(String(t.tournament_id)) || hasPhone(t.organizers) || hasPhone(t.created_by) };
      });
    return {
      myTours,
      myTeam, tournament, row: pos >= 0 ? table[pos] : null, pos,
      live,
      next: upcoming.find(mine) ?? upcoming[0] ?? null,
      previous: all.filter((m) => m.status === 'finished').slice(0, PREVIOUS_COUNT),
      mine,
    };
  }, [data, myTeamPref, madeHere, auth.me?.phone]);

  // Keep the live cards fresh while matches are in progress.
  const liveCount = view?.live.length ?? 0;
  useEffect(() => {
    if (!liveCount) return;
    const t = setInterval(reload, 10000);
    return () => clearInterval(t);
  }, [liveCount, reload]);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[h.page, { maxWidth: twoCol ? MAX_W.wide : 700 }]} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => go({ name: 'search' })} style={h.search} accessibilityRole="search">
        <Icon name="search" size={22} color={C.sub} />
        <Text style={h.searchText}>Search tournaments, teams, players</Text>
      </Pressable>

      {!data && <Status loading={loading} error={error} onRetry={reload} />}

      {data && view && (
        <Columns wide={twoCol} leftFlex={1.4} left={<>
          {/* ---------- My tournament ---------- */}
          <SectionTitle
            title={`My tournaments${view.myTours.length ? ` (${view.myTours.length})` : ''}`}
            action="View all"
            onAction={() => go({ name: 'tournaments' })}
            right={
              <Pressable onPress={() => go({ name: 'tournaments', create: true })} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto', marginRight: 14 }} accessibilityRole="button">
                <Icon name="plus-circle" size={16} color={C.primary} />
                <Text style={{ color: C.primary, fontFamily: F.b, fontSize: 14 }}>Create</Text>
              </Pressable>
            }
          />
          {view.myTours.length ? (
            <Carousel
              items={view.myTours}
              keyOf={(m) => String(m.t.tournament_id)}
              render={(m) => (
                <Panel style={{ padding: 0 }}>
                  <Pressable onPress={() => go({ name: 'tournament', tournamentId: m.t.tournament_id })} style={h.tourTop}>
                    <View style={h.trophy}><Icon name="mci:trophy" size={30} color={C.primary} /></View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={h.tourName} numberOfLines={1}>{m.t.tournament_name}</Text>
                      <Text style={h.sub} numberOfLines={1}>{tournamentMeta(data, m.t)}</Text>
                      <Text style={[h.sub, { color: C.primary, fontFamily: F.sb }]}>{[tournamentStatus(m.t) === 'Completed' ? 'Past' : tournamentStatus(m.t), m.organiser ? 'Organiser' : ''].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <Icon name="chevron-right" size={24} color={C.sub} />
                  </Pressable>
                  {m.team ? (<>
                    <Pressable onPress={() => go({ name: 'team', teamId: m.team.team_id })} style={h.myTeam}>
                      <Text style={h.sub}>My team</Text>
                      <Text style={h.myTeamName} numberOfLines={1}>{m.team.team_name}</Text>
                    </Pressable>
                    <View style={h.stats}>
                      {[[m.row?.played ?? 0, 'Played'], [m.row?.won ?? 0, 'Won'], [m.row?.lost ?? 0, 'Lost'], [m.pos >= 0 ? `#${m.pos + 1}` : '-', 'Position']].map(([v, l], i) => (
                        <View key={String(l)} style={[h.stat, i > 0 && h.statLine]}>
                          <Text style={h.statNum}>{v}</Text>
                          <Text style={h.statLabel}>{l}</Text>
                        </View>
                      ))}
                    </View>
                  </>) : (
                    <View style={h.stats}>
                      {[[data.teams.filter((x) => same(x.tournament_id, m.t.tournament_id) && x.status !== 'rejected').length, 'Teams'], [data.matches.filter((x) => same(x.tournament_id, m.t.tournament_id)).length, 'Matches'], [data.teams.filter((x) => same(x.tournament_id, m.t.tournament_id) && x.status === 'pending').length, 'Pending']].map(([v, l], i) => (
                        <View key={String(l)} style={[h.stat, i > 0 && h.statLine]}>
                          <Text style={h.statNum}>{v}</Text>
                          <Text style={h.statLabel}>{l}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </Panel>
              )}
            />
          ) : (
            <Panel>
              <Text style={h.sub}>No tournament yet. Create one, add teams, and it will show here.</Text>
              <Btn title="Create tournament" onPress={() => go({ name: 'tournaments', create: true })} style={{ marginTop: 12 }} />
            </Panel>
          )}

          {/* ---------- Current match(es): swipe left for other live matches ---------- */}
          <SectionTitle
            title={view.live.length ? 'Current match' : 'Next match'}
            right={view.live.length ? (
              <View style={h.live}><View style={h.liveDot} /><Text style={h.liveText}>{view.live.length > 1 ? `${view.live.length} Live` : 'Live'}</Text></View>
            ) : null}
          />
          {view.live.length > 0 ? (
            <Carousel
              items={view.live}
              keyOf={(m) => String(m.match.match_id)}
              render={(m) => <MatchCard data={data} m={m} onOpen={(id) => go({ name: 'live', matchId: id })} />}
            />
          ) : view.next ? (
            <MatchCard data={data} m={view.next} onOpen={(id) => go({ name: 'live', matchId: id })} />
          ) : (
            <Panel>
              <Text style={h.sub}>No matches scheduled.</Text>
              <Btn title="Schedule a match" onPress={() => go({ name: 'schedule' })} style={{ marginTop: 12 }} />
            </Panel>
          )}

          {/* ---------- Previous matches: swipe left / right ---------- */}
          {view.previous.length > 0 && (
            <>
              <SectionTitle title="Previous matches" action="View all" onAction={() => go({ name: 'results' })} />
              <Carousel
                items={view.previous}
                keyOf={(m) => String(m.match.match_id)}
                render={(m) => {
                  const mineIn = view.mine(m);
                  const won = mineIn && same(m.winnerId, view.myTeam?.team_id);
                  const result =
                    m.noResult ? 'No result (abandoned)'
                      : m.winnerId == null ? (m.superOver ? 'Tied, Super Over tied too' : 'Match tied')
                      : mineIn ? `${won ? 'Won' : 'Lost'} by ${m.margin}`
                      : `${teamNameOf(data, m.winnerId)} won by ${m.margin}`;
                  return (
                    <Panel onPress={() => go({ name: 'summary', matchId: m.match.match_id })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                          <Text style={h.prevTitle} numberOfLines={1}>{m.first.name} vs {m.second.name}</Text>
                          <Text style={h.sub}>{shortDate(m.match.match_date)}</Text>
                        </View>
                        <Text style={h.prevScore} numberOfLines={1} adjustsFontSizeToFit>{scoreText(m.first)} — {scoreText(m.second)}</Text>
                        <Text style={[h.result, { color: m.winnerId == null || !mineIn ? C.sub : won ? C.success : C.danger }]} numberOfLines={1}>{result}</Text>
                      </View>
                      <Icon name="chevron-right" size={24} color={C.sub} />
                    </Panel>
                  );
                }}
              />
            </>
          )}

        </>} right={<>
          {/* ---------- Explore ---------- */}
          <SectionTitle title="Explore cricket" />
          <View style={h.grid}>
            {EXPLORE.map((e) => (
              <Pressable
                key={e.label}
                onPress={() => go(e.route)}
                style={({ pressed }) => [h.tile, pressed && { opacity: 0.75 }]}
                accessibilityRole="button"
              >
                <Icon name={e.icon} size={30} color={C.primary} />
                <Text style={h.tileText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={TIGHT}>{e.label}</Text>
              </Pressable>
            ))}
          </View>
        </>} />
      )}
    </ScrollView>
  );
}

function MatchCard({ data, m, onOpen }: { data: CricketData; m: MatchSummary; onOpen: (matchId: any) => void }) {
  const tName = data.tournaments.find((t) => same(t.tournament_id, m.match.tournament_id))?.tournament_name;
  const side = (s: MatchSummary['first']) => (
    <View style={h.side}>
      <Badge icon="mci:shield-outline" color={teamColor(s.id)} size={46} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={h.teamName} numberOfLines={1}>{s.name}</Text>
        {s.batted && <Text style={h.sub}>{oversText(s)}</Text>}
      </View>
      {s.batted ? <Text style={h.bigScore}>{scoreText(s)}</Text> : <Text style={h.sub}>{m.status === 'upcoming' ? '' : 'Yet to bat'}</Text>}
    </View>
  );
  return (
    <Panel style={{ gap: 12, flex: 1 }}>
      <Text style={h.sub}>
        Match {m.match.match_id}{tName ? ` · ${tName}` : ''}{m.status === 'upcoming' ? ` · ${shortDate(m.match.match_date)}` : ''}
      </Text>
      {side(m.first)}
      {side(m.second)}
      <Pressable onPress={() => onOpen(m.match.match_id)} style={({ pressed }) => [h.liveBtn, pressed && { opacity: 0.85 }]}>
        <Icon name={m.status === 'live' ? 'radio' : 'play'} size={20} color={C.onPrimary} />
        <Text style={h.liveBtnText}>{m.status === 'live' ? 'View live scorecard' : 'Start scoring'}</Text>
      </Pressable>
    </Panel>
  );
}

const h = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', alignSelf: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.input, borderWidth: 1, borderColor: C.line,
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14,
  },
  searchText: { color: C.sub, fontSize: 16, fontFamily: F.r },
  sub: { color: C.sub, fontSize: 14, fontFamily: F.r },
  tourTop: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  trophy: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  tourName: { color: C.text, fontSize: 18, fontFamily: F.b },
  myTeam: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  myTeamName: { color: C.text, fontSize: 15, fontFamily: F.b, flexShrink: 1 },
  stats: { flexDirection: 'row', paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  statNum: { color: C.primary, fontSize: 26, fontFamily: F.xb },
  statLabel: { color: C.sub, fontSize: 14, fontFamily: F.r },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#EF4444', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontFamily: F.b, fontSize: 14 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  teamName: { color: C.text, fontSize: 17, fontFamily: F.b },
  bigScore: { color: C.text, fontSize: 26, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  liveBtn: { marginTop: 'auto', flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, borderRadius: 12, paddingVertical: 14 },
  liveBtnText: { color: C.onPrimary, fontSize: 17, fontFamily: F.b },
  prevTitle: { color: C.text, fontSize: 17, fontFamily: F.b, flexShrink: 1 },
  prevScore: { color: C.text, fontSize: 24, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  result: { fontSize: 15, fontFamily: F.b },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  // ~3 per row at any width (30% + gaps), growing to fill the row
  tile: {
    width: '30%', flexGrow: 1, height: 92, backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 4,
  },
  tileText: { color: C.text, fontSize: 14, fontFamily: F.b },
});
