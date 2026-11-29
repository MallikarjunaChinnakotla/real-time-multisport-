import { Text, View } from 'react-native';
import { api, same } from '../api';
import { cricketFigures, cricketState, normalizeBalls } from '../scoring';
import { teamScore } from '../scoring';
import { isOwnGoal, Sport } from '../sports';
import { C, Card, F, Muted, Page, s, Status, TIGHT, useLayout, useLoader } from '../ui';
import CricketStats from './cricket/CricketStats';

type Row = { id: any; name: string; p: number; w: number; d: number; l: number; pf: number; pa: number };

type Section = 'standings' | 'leaders' | 'results';

/** Cricket gets its own stats (points table with Net Run Rate); the other sports use the generic one below. */
export default function Stats(props: { sport: Sport; only?: Section; tournamentId?: any }) {
  return props.sport.id === 'cricket' ? <CricketStats only={props.only} tournamentId={props.tournamentId} /> : <GenericStats {...props} />;
}

/** `only` shows a single section; `tournamentId` narrows to one tournament. */
function GenericStats({ sport, only, tournamentId }: { sport: Sport; only?: Section; tournamentId?: any }) {
  const narrow = useLayout().small;
  const { data, loading, error, reload } = useLoader(
    async () => ({
      teams: await api.list(sport.id, 'teams'),
      players: await api.list(sport.id, 'players'),
      matches: await api.list(sport.id, 'matches'),
      scores: await api.list(sport.id, 'scores'),
    }),
    [sport.id],
  );

  if (!data) return <Page><Status loading={loading} error={error} onRetry={reload} /></Page>;
  if (sport.id === 'cricket') data.scores = normalizeBalls(data.scores, data.matches, data.teams); // read old Streamlit-era rows

  const teamName = (id: any) => data.teams.find((t) => same(t.team_id, id))?.team_name ?? `Team ${id}`;
  const playerName = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  const table: Record<string, Row> = {};
  const row = (id: any) => (table[String(Number(id))] ??= { id, name: teamName(id), p: 0, w: 0, d: 0, l: 0, pf: 0, pa: 0 });

  const results: { title: string; line: string }[] = [];
  const playerPts: Record<string, number> = {};
  const runs: Record<string, number> = {};
  const wkts: Record<string, number> = {};

  const show = (k: Section) => !only || only === k;
  for (const m of data.matches.filter((x) => tournamentId == null || same(x.tournament_id, tournamentId))) {
    const ev = data.scores.filter((e) => same(e.match_id, m.match_id));
    if (!ev.length) continue;
    let a: number, b: number;
    if (sport.id === 'cricket') {
      const g = cricketState(ev, m, ev[0].batting_team);
      a = same(g.firstBatId, m.team1_id) ? g.s1.runs : g.s2.runs;
      b = same(g.firstBatId, m.team1_id) ? g.s2.runs : g.s1.runs;
      const f = cricketFigures(ev);
      Object.entries(f.bat).forEach(([k, v]) => (runs[k] = (runs[k] ?? 0) + v.runs));
      Object.entries(f.bowl).forEach(([k, v]) => (wkts[k] = (wkts[k] ?? 0) + v.wickets));
      if (g.innings !== 3) continue; // live matches count for the leaderboard, not the table/results
    } else {
      a = teamScore(ev, m.team1_id, m.team2_id);
      b = teamScore(ev, m.team2_id, m.team1_id);
      ev.forEach((e) => {
        if (e.player_id != null && e.player_id !== '' && !isOwnGoal(e) && Number(e.points) > 0)
          playerPts[e.player_id] = (playerPts[e.player_id] ?? 0) + Number(e.points);
      });
    }
    const r1 = row(m.team1_id), r2 = row(m.team2_id);
    r1.p++; r2.p++;
    r1.pf += a; r1.pa += b; r2.pf += b; r2.pa += a;
    if (a > b) { r1.w++; r2.l++; } else if (b > a) { r2.w++; r1.l++; } else { r1.d++; r2.d++; }
    results.push({ title: `${teamName(m.team1_id)} ${a} – ${b} ${teamName(m.team2_id)}`, line: `#${m.match_id} · ${m.match_date ?? ''}` });
  }

  const standings = Object.values(table).sort((x, y) => y.w * 2 + y.d - (x.w * 2 + x.d) || y.pf - y.pa - (x.pf - x.pa));
  const top = (rec: Record<string, number>) => Object.entries(rec).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).slice(0, 5);
  const leaders =
    sport.id === 'cricket'
      ? [{ title: 'Top run scorers', list: top(runs), unit: 'runs' }, { title: 'Top wicket takers', list: top(wkts), unit: 'wkts' }]
      : [{ title: 'Top scorers', list: top(playerPts), unit: 'pts' }];

  const cw = narrow ? 29 : 34;
  const Cell = ({ v, w = cw, bold }: { v: any; w?: number; bold?: boolean }) => (
    <Text maxFontSizeMultiplier={TIGHT} style={{ width: w, textAlign: 'center', fontFamily: bold ? F.xb : F.m, color: C.text }}>{v}</Text>
  );

  return (
    <Page>
      <Status loading={loading} error={error} onRetry={reload} />
      {show('standings') && <Card title={sport.id === 'cricket' ? 'Points table' : 'Standings'}>
        {standings.length === 0 ? (
          <Muted>No matches have been scored yet.</Muted>
        ) : (
          <>
            <View style={s.row}>
              <Text style={[s.label, { flex: 1 }]}>Team</Text>
              {['P', 'W', 'D', 'L', '+/-', 'Pts'].map((h) => <Text key={h} maxFontSizeMultiplier={TIGHT} style={[s.label, { width: cw, textAlign: 'center' }]}>{h}</Text>)}
            </View>
            {standings.map((r) => (
              <View key={r.name} style={[s.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={{ flex: 1, fontFamily: F.sb, color: C.text }} numberOfLines={1}>{r.name}</Text>
                <Cell v={r.p} /><Cell v={r.w} /><Cell v={r.d} /><Cell v={r.l} /><Cell v={r.pf - r.pa} /><Cell v={r.w * 2 + r.d} bold />
              </View>
            ))}
            <Muted>2 points for a win, 1 for a draw.</Muted>
          </>
        )}
      </Card>}

      {show('leaders') && leaders.map((l) => (
        <Card key={l.title} title={l.title}>
          {l.list.length === 0 && <Muted>Nothing recorded yet.</Muted>}
          {l.list.map(([id, v], i) => (
            <View key={id} style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: C.text, fontFamily: i === 0 ? F.xb : F.m }}>{i + 1}. {playerName(id)}</Text>
              <Text style={{ color: C.sub, fontFamily: F.r }}>{v} {l.unit}</Text>
            </View>
          ))}
        </Card>
      ))}

      {show('results') && <Card title="Results">
        {results.length === 0 && <Muted>No results yet.</Muted>}
        {results.map((r, i) => (
          <View key={i} style={s.item}>
            <View style={{ flex: 1 }}>
              <Text style={s.itemTitle}>{r.title}</Text>
              <Muted>{r.line}</Muted>
            </View>
          </View>
        ))}
      </Card>}
    </Page>
  );
}
