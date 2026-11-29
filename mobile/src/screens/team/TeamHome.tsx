import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { same } from '../../api';
import { getMe } from '../../storage';
import { byRecent, loadTeamSport, resultText, standings, summarize, teamName, type TData, type TSummary } from '../../team/core';
import { Btn, C, F, Muted, Status, TIGHT, useLoader } from '../../ui';
import { tournamentStatus } from '../TournamentCard';
import { Carousel, Icon, ListRow, Panel, SectionTitle } from '../cricket/parts';
import { samePhone } from '../cricket/PlayerForm';
import type { Ctx } from './TeamHub';

export const SPORT_ICON: Record<string, string> = { football: 'mci:soccer', hockey: 'mci:hockey-sticks', handball: 'mci:handball', basketball: 'mci:basketball', volleyball: 'mci:volleyball', softball: 'mci:baseball-bat' };
const shortDate = (v: any) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? '')); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; };

export default function TeamHome({ ctx }: { ctx: Ctx }) {
  const { R, K, go } = ctx;
  const { data, loading, error, reload } = useLoader(() => loadTeamSport(R.id), []);
  const [q, setQ] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => { getMe().then((m) => setPhone(m.phone)); }, []);
  const view = useMemo(() => {
    if (!data) return null;
    const sums = data.matches.map((m) => summarize(R, data, m)).sort(byRecent);
    const myTeams = new Set(data.players.filter((p) => phone && samePhone(p.phone_number, phone)).map((p) => String(p.team_id)));
    const mine = (id: any) => myTeams.has(String(id));
    const visible = data.tournaments.filter((t) => t.visibility !== 'private' || data.teams.some((x) => mine(x.team_id) && same(x.tournament_id, t.tournament_id)));
    const playing = (t: any) => data.teams.some((x) => mine(x.team_id) && same(x.tournament_id, t.tournament_id));
    const ongoing = visible.filter((t) => tournamentStatus(t) === 'Ongoing');
    const tour = ongoing.find(playing) ?? visible.find(playing) ?? ongoing[0] ?? [...visible].sort((a, b) => Number(b.tournament_id) - Number(a.tournament_id))[0];
    let card: { team: string; played: number; won: number; lost: number; rank: string; label: string } | null = null, stage = '';
    if (tour) {
      const groups = standings(R, data, tour, sums);
      const rows = groups.flatMap((g: any) => g.rows.map((r: any, i: number) => ({ ...r, rank: i + 1, group: groups.length > 1 ? g.label : '' })));
      const r = rows.find((x: any) => mine(x.id)) ?? rows.find((x: any) => x.rank === 1);
      if (r) card = { team: r.name, played: r.played, won: r.won, lost: r.lost, rank: `#${r.rank}`, label: mine(r.id) ? r.group : `Top of the table${r.group ? ` · ${r.group}` : ''}` };
      const st = tournamentStatus(tour), ko = data.matches.some((m) => same(m.tournament_id, tour.tournament_id) && String(m.stage ?? '').startsWith('KO'));
      stage = [String(tour.start_date ?? '').slice(0, 4) && `Season ${String(tour.start_date).slice(0, 4)}`, st === 'Upcoming' ? `Starts ${shortDate(tour.start_date)}` : st === 'Completed' ? 'Completed' : ko ? 'Knockout stage' : 'League stage'].filter(Boolean).join(' · ');
    }
    const live = sums.filter((s) => s.status === 'live');
    return { live: [...live.filter((s) => mine(s.first.id) || mine(s.second.id)), ...live.filter((s) => !mine(s.first.id) && !mine(s.second.id))], previous: sums.filter((s) => s.status === 'finished').slice(0, 10), tour, card, stage, mine };
  }, [data, phone]);
  const term = q.trim().toLowerCase();
  const found = data && term ? {
    tournaments: data.tournaments.filter((t) => String(t.tournament_name).toLowerCase().includes(term) && t.visibility !== 'private'),
    teams: data.teams.filter((t) => String(t.team_name).toLowerCase().includes(term)),
    players: data.players.filter((p) => String(p.player_name).toLowerCase().includes(term)),
  } : null;
  const TILES: { icon: string; label: string; on: () => void; hot?: boolean }[] = [
    { icon: 'user', label: 'Players', on: () => go({ name: 'players' }) },
    { icon: 'users', label: 'Teams', on: () => go({ name: 'teams' }) },
    { icon: 'mci:trophy-outline', label: 'Tournaments', on: () => go({ name: 'tournaments' }) },
    { icon: 'calendar', label: 'Matches', on: () => go({ name: 'matches' }) },
    { icon: SPORT_ICON[R.id] ?? 'play-circle', label: 'Live Scoring', hot: true, on: () => (view?.live.length === 1 ? go({ name: 'live', matchId: view.live[0].match.match_id }) : view?.live.length ? go({ name: 'matches', tab: 'live' }) : go({ name: 'setup' })) },
    { icon: 'mci:clipboard-check-outline', label: 'Results', on: () => go({ name: 'matches', tab: 'finished' }) },
    { icon: 'mci:format-list-numbered', label: 'Points Table', on: () => go({ name: 'points', tournamentId: view?.tour?.tournament_id }) },
    { icon: 'mci:medal-outline', label: 'Leaderboard', on: () => go({ name: 'leaderboard' }) },
    { icon: 'plus-circle', label: 'New match', on: () => go({ name: 'setup' }) },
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
          {[...found.tournaments.map((t) => ({ k: `t${t.tournament_id}`, icon: 'mci:trophy-outline', title: t.tournament_name, sub: 'Tournament', r: { name: 'tournament', tournamentId: t.tournament_id } as const })),
            ...found.teams.map((t) => ({ k: `m${t.team_id}`, icon: 'mci:shield-outline', title: t.team_name, sub: 'Team', r: { name: 'team', teamId: t.team_id } as const })),
            ...found.players.slice(0, 15).map((p) => ({ k: `p${p.player_id}`, icon: 'mci:account', title: p.player_name, sub: `Player · ${teamName(data!, p.team_id)}`, r: { name: 'player', playerId: p.player_id } as const }))]
            .map((it, i) => <ListRow key={it.k} first={i === 0} icon={it.icon} title={it.title} subtitle={it.sub} onPress={() => go(it.r as any)} />)}
          {!found.tournaments.length && !found.teams.length && !found.players.length && <View style={{ padding: 12 }}><Muted>Nothing matches “{q.trim()}”.</Muted></View>}
        </Panel>
      )}
      {data && view && !found && (
        <>
          <Panel style={h.grid}>
            {TILES.map((t) => (
              <Pressable key={t.label} onPress={t.on} style={({ pressed }) => [h.tile, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                <View style={[h.tileIcon, { backgroundColor: t.hot ? K.primary : K.soft }]}><Icon name={t.icon} size={24} color={t.hot ? '#fff' : K.primary} /></View>
                <Text maxFontSizeMultiplier={TIGHT} style={h.tileText} numberOfLines={1}>{t.label}</Text>
              </Pressable>
            ))}
          </Panel>
          <SectionTitle title="My tournament" action="View all" onAction={() => go({ name: 'tournaments' })} />
          {view.tour ? (
            <Pressable onPress={() => go({ name: 'tournament', tournamentId: view.tour.tournament_id })} style={[h.tour, { backgroundColor: K.dark }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name="mci:trophy-outline" size={26} color={K.darkSub} />
                <View style={{ flex: 1 }}><Text style={h.tourName} numberOfLines={1}>{view.tour.tournament_name}</Text>{!!view.stage && <Text style={[h.tourMeta, { color: K.darkSub }]}>{view.stage}</Text>}</View>
                <Icon name="chevron-right" size={20} color="#fff" />
              </View>
              {view.card && (
                <>
                  <View style={h.divider} />
                  <Text style={h.tourTeam} numberOfLines={1}>{view.card.team}{view.card.label ? <Text style={[h.tourMeta, { color: K.darkSub }]}>  {view.card.label}</Text> : null}</Text>
                  <View style={{ flexDirection: 'row' }}>
                    {[[view.card.played, 'Played'], [view.card.won, 'Won'], [view.card.lost, 'Lost'], [view.card.rank, 'Rank']].map(([v, l]) => (
                      <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2 }}><Text maxFontSizeMultiplier={TIGHT} style={h.tourNum}>{v}</Text><Text style={[h.tourMeta, { color: K.darkSub }]}>{l}</Text></View>
                    ))}
                  </View>
                </>
              )}
            </Pressable>
          ) : <Panel><Muted>No tournament yet.</Muted><Btn title="Create tournament" onPress={() => go({ name: 'tournaments', create: true })} style={{ marginTop: 10 }} /></Panel>}
          <SectionTitle title="Current matches" right={view.live.length ? <View style={[h.pill, { backgroundColor: K.soft }]}><Text style={[h.pillText, { color: K.primary }]}>{view.live.length} Live</Text></View> : undefined} />
          {view.live.length ? <Carousel items={view.live} keyOf={(s) => String(s.match.match_id)} render={(s) => <LiveCard s={s} ctx={ctx} />} />
            : <Panel><Muted>No matches are live right now.</Muted><Btn title="New match" onPress={() => go({ name: 'setup' })} style={{ marginTop: 10 }} /></Panel>}
          <SectionTitle title="Previous matches" action="View all" onAction={() => go({ name: 'matches', tab: 'finished' })} />
          {view.previous.length === 0 ? <Panel><Muted>No completed matches yet (up to 10 are shown here).</Muted></Panel>
            : <Carousel items={view.previous} keyOf={(s) => String(s.match.match_id)} render={(s) => <PrevCard s={s} data={data} ctx={ctx} mine={view.mine} />} />}
        </>
      )}
    </ScrollView>
  );
}

function LiveCard({ s, ctx }: { s: TSummary; ctx: Ctx }) {
  return (
    <Panel style={{ gap: 12 }}>
      <Text style={h.meta} numberOfLines={1}>{s.state.periodLabel}{s.state.detail ? ` · ${s.state.detail}` : ''}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {[s.first, s.second].map((t, i) => (
          <React.Fragment key={String(t.id)}>
            {i === 1 && <Text style={h.vs}>VS</Text>}
            <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <Icon name="mci:shield-outline" size={30} color={i === 0 ? ctx.K.primary : '#EA580C'} />
              <Text style={h.team} numberOfLines={1}>{t.name}</Text>
              <Text maxFontSizeMultiplier={TIGHT} style={h.score}>{t.score}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      <Btn title="View live score" onPress={() => ctx.go({ name: 'live', matchId: s.match.match_id })} />
    </Panel>
  );
}

function PrevCard({ s, data, ctx, mine }: { s: TSummary; data: TData; ctx: Ctx; mine: (id: any) => boolean }) {
  const flip = mine(s.second.id) && !mine(s.first.id);
  const [L, Rt] = flip ? [s.second, s.first] : [s.first, s.second];
  let text = resultText(ctx.R, data, s), color: string = s.winnerId != null ? C.success : C.sub;
  if (mine(L.id) && s.winnerId != null) { const won = same(s.winnerId, L.id); text = `${won ? 'Won' : 'Lost'} ${s.state.detail}`; color = won ? C.success : C.danger; }
  return (
    <Panel onPress={() => ctx.go({ name: 'summary', matchId: s.match.match_id })} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={[h.title, { flex: 1 }]} numberOfLines={1}>{L.name} vs {Rt.name}</Text><Text style={h.meta}>{shortDate(s.match.match_date)}</Text></View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text maxFontSizeMultiplier={TIGHT} style={[h.prevScore, { flex: 1 }]}>{L.score} — {Rt.score}</Text><Icon name="chevron-right" size={20} color={C.sub} /></View>
      <Text style={{ color, fontFamily: F.sb, fontSize: 14 }} numberOfLines={1}>{text}</Text>
    </Panel>
  );
}

const h = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: C.text, fontSize: 16, fontFamily: F.r, paddingVertical: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8, paddingHorizontal: 4, borderWidth: 0 },
  tile: { width: '33.33%', alignItems: 'center', gap: 8, paddingVertical: 10 },
  tileIcon: { width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tileText: { color: C.text, fontFamily: F.sb, fontSize: 13 },
  tour: { borderRadius: 18, padding: 16, gap: 12 },
  tourName: { color: '#fff', fontFamily: F.b, fontSize: 17 },
  tourMeta: { fontFamily: F.r, fontSize: 13 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.18)', marginVertical: 2 },
  tourTeam: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  tourNum: { color: '#fff', fontFamily: F.xb, fontSize: 22 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontFamily: F.sb, fontSize: 13 },
  meta: { color: C.sub, fontFamily: F.r, fontSize: 14 },
  vs: { color: C.sub, fontFamily: F.m, fontSize: 14, paddingHorizontal: 8 },
  team: { color: C.text, fontFamily: F.sb, fontSize: 14 },
  score: { color: C.text, fontFamily: F.xb, fontSize: 44, fontVariant: ['tabular-nums'] },
  title: { color: C.text, fontFamily: F.b, fontSize: 16 },
  prevScore: { color: C.text, fontFamily: F.m, fontSize: 22, fontVariant: ['tabular-nums'] },
});
