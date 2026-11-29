import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { same } from '../../api';
import { byRecent, leaderboard, nrrText, pointsTable, resultText, scoreText, shortDate, summarize } from '../../cricketData';
import { C, Card, F, Muted, Page, s, Status, TIGHT, useLayout, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';

type Section = 'standings' | 'leaders' | 'results';

/** Cricket statistics: points table (with Net Run Rate), leaders and results — optionally one tournament / one section. */
export default function CricketStats({ only, tournamentId }: { only?: Section; tournamentId?: any }) {
  const narrow = useLayout().small;
  const { data, loading, error, reload } = useLoader(loadCricket, []);

  const view = useMemo(() => {
    if (!data) return null;
    const keep = (m: any) => tournamentId == null || same(m.tournament_id, tournamentId);
    const sums = data.matches.filter(keep).map((m) => summarize(data, m)).sort(byRecent);
    const lb = leaderboard(data, keep);
    const top = (val: (r: (typeof lb)[number]) => number) => lb.filter((r) => val(r) > 0).sort((a, b) => val(b) - val(a)).slice(0, 5);
    return {
      table: pointsTable(data, sums, tournamentId),
      results: sums.filter((m) => m.status === 'finished'),
      runs: top((r) => r.runs),
      wkts: top((r) => r.wickets),
    };
  }, [data, tournamentId]);

  if (!data || !view) return <Page><Status loading={loading} error={error} onRetry={reload} /></Page>;
  const show = (k: Section) => !only || only === k;
  const cw = narrow ? 27 : 32;
  const H = ({ t, w = cw }: { t: string; w?: number }) => <Text maxFontSizeMultiplier={TIGHT} style={[s.label, { width: w, textAlign: 'center' }]}>{t}</Text>;
  const V = ({ v, w = cw, bold }: { v: any; w?: number; bold?: boolean }) => (
    <Text maxFontSizeMultiplier={TIGHT} style={{ width: w, textAlign: 'center', fontFamily: bold ? F.xb : F.m, color: C.text }}>{v}</Text>
  );

  return (
    <Page>
      {show('standings') && (
        <Card title="Points table">
          {view.table.length === 0 ? (
            <Muted>No finished matches yet.</Muted>
          ) : (
            <>
              <View style={s.row}>
                <Text style={[s.label, { flex: 1 }]}>Team</Text>
                <H t="P" /><H t="W" /><H t="L" /><H t="T/NR" w={cw + 10} /><H t="NRR" w={narrow ? 52 : 60} /><H t="Pts" />
              </View>
              {view.table.map((r, i) => (
                <View key={String(r.id)} style={[s.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line, alignItems: 'center' }]}>
                  <Text style={{ flex: 1, fontFamily: F.sb, color: i < 4 ? C.text : C.sub }} numberOfLines={1}>{i + 1}. {r.name}</Text>
                  <V v={r.played} /><V v={r.won} /><V v={r.lost} /><V v={r.tied + r.nr} w={cw + 10} />
                  <V v={r.played - r.nr > 0 ? nrrText(r.nrr) : '–'} w={narrow ? 52 : 60} />
                  <V v={r.points} bold />
                </View>
              ))}
              <Muted>2 points for a win, 1 for a tie or no result. Level on points? Higher Net Run Rate ranks first.</Muted>
            </>
          )}
        </Card>
      )}

      {show('leaders') && (
        <>
          {[{ title: 'Top run scorers', list: view.runs, val: (r: any) => `${r.runs} runs` }, { title: 'Top wicket takers', list: view.wkts, val: (r: any) => `${r.wickets} wkts` }].map((l) => (
            <Card key={l.title} title={l.title}>
              {l.list.length === 0 && <Muted>Nothing recorded yet.</Muted>}
              {l.list.map((r, i) => (
                <View key={r.id} style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={{ color: C.text, fontFamily: i === 0 ? F.xb : F.m, flex: 1 }} numberOfLines={1}>{i + 1}. {r.name}</Text>
                  <Text style={{ color: C.sub, fontFamily: F.r }}>{l.val(r)}</Text>
                </View>
              ))}
            </Card>
          ))}
        </>
      )}

      {show('results') && (
        <Card title="Results">
          {view.results.length === 0 && <Muted>No results yet.</Muted>}
          {view.results.map((m) => (
            <View key={m.match.match_id} style={s.item}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{m.first.name} {scoreText(m.first)} · {m.second.name} {scoreText(m.second)}</Text>
                <Muted>{resultText(data, m)} · #{m.match.match_id} · {shortDate(m.match.match_date)}</Muted>
              </View>
            </View>
          ))}
        </Card>
      )}
    </Page>
  );
}
