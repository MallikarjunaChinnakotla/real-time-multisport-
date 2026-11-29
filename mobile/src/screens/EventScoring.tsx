import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../api';
import { periodOf, teamScore } from '../scoring';
import { isOwnGoal, ScoreEvent, Sport } from '../sports';
import { attempt, Btn, C, Card, Columns, F, Muted, Page, SearchSelect, s, TIGHT, useLayout, mmss } from '../ui';
import { MatchCtx, useLiveScores, useMatchPicker } from './MatchPicker';

const pretty = (t: string) => t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export default function EventScoring({ sport }: { sport: Sport }) {
  const { ctx, picker } = useMatchPicker(sport);
  return (
    <Page wide>
      {picker}
      {ctx && <Board key={ctx.match.match_id} sport={sport} ctx={ctx} />}
    </Page>
  );
}

function Board({ sport, ctx }: { sport: Sport; ctx: MatchCtx }) {
  const { team1, team2, players, teamName, playerName } = ctx;
  const { scores, loaded, refresh } = useLiveScores(sport.id, ctx.match.match_id);

  const [period, setPeriod] = useState(1);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<{ teamId: any; ev: ScoreEvent } | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [saving, setSaving] = useState(false);
  const { wide, small } = useLayout();

  // Resume at the latest period already recorded for this match.
  useEffect(() => {
    if (loaded && scores.length) setPeriod((p) => Math.max(p, ...scores.map(periodOf)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  const total1 = teamScore(scores, team1.id, team2.id);
  const total2 = teamScore(scores, team2.id, team1.id);
  const periods = useMemo(() => {
    const max = Math.max(period, ...scores.map(periodOf));
    return Array.from({ length: max }, (_, i) => {
      const evs = scores.filter((e) => periodOf(e) === i + 1);
      return [teamScore(evs, team1.id, team2.id), teamScore(evs, team2.id, team1.id)];
    });
  }, [scores, period, team1.id, team2.id]);

  const record = async (teamId: any, ev: ScoreEvent, pid: string) => {
    const name = playerName(pid);
    const eventType =
      sport.format === 'plain' || ev.player === false ? (sport.format === 'plain' ? ev.type : ev.label) : `${ev.label} - ${name || 'Player'}`;
    setSaving(true);
    const ok = await attempt(() =>
      api.addScore(sport.id, {
        match_id: Number(ctx.match.match_id),
        minute: sport.clock ? Math.floor(seconds / 60) + 1 : 1,
        quarter: period,
        team_id: teamId,
        player_id: pid,
        event_type: eventType,
        points: ev.points,
        timestamp: new Date().toISOString(),
      }),
    );
    setSaving(false);
    if (ok) {
      setPending(null);
      refresh();
    }
  };

  const tap = (teamId: any, ev: ScoreEvent) => {
    if (ev.player === false) return record(teamId, ev, '');
    setPlayerId('');
    setPending({ teamId, ev });
  };

  const leader = total1 === total2 ? null : total1 > total2 ? team1.name : team2.name;
  const topPlayer = useMemo(() => {
    const pts: Record<string, number> = {};
    scores.forEach((e) => {
      if (e.player_id != null && e.player_id !== '' && !isOwnGoal(e) && Number(e.points) > 0) pts[e.player_id] = (pts[e.player_id] ?? 0) + Number(e.points);
    });
    const best = Object.entries(pts).sort((a, b) => b[1] - a[1])[0];
    return best ? `${playerName(best[0]) || 'Player'} (${best[1]})` : null;
  }, [scores, playerName]);

  const board = (
    <>
      <View style={st.board}>
        <View style={st.side}>
          <Text style={st.team} numberOfLines={2}>{team1.name}</Text>
          <Text maxFontSizeMultiplier={TIGHT} style={[st.score, small && { fontSize: 42 }]}>{total1}</Text>
        </View>
        <Text style={st.dash}>–</Text>
        <View style={st.side}>
          <Text style={st.team} numberOfLines={2}>{team2.name}</Text>
          <Text maxFontSizeMultiplier={TIGHT} style={[st.score, small && { fontSize: 42 }]}>{total2}</Text>
        </View>
      </View>
    </>
  );
  const periodCard = (
    <>
      <Card>
        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
          <Text style={s.cardTitle}>{sport.period} {period}</Text>
          {sport.clock && <Text style={st.clock}>{mmss(seconds)}</Text>}
        </View>
        <View style={s.row}>
          {sport.clock && (
            <Btn title={running ? 'Pause' : 'Start clock'} variant={running ? 'danger' : 'success'} onPress={() => setRunning(!running)} style={{ flex: 1 }} />
          )}
          <Btn
            title={`Next ${sport.period.toLowerCase()}`}
            variant="secondary"
            onPress={() => { setPeriod((p) => p + 1); setRunning(false); }}
            style={{ flex: 1 }}
          />
        </View>
        {periods.length > 1 && (
          <Muted>{periods.map(([a, b], i) => `${sport.period[0]}${i + 1}: ${a}-${b}`).join('   ')}</Muted>
        )}
      </Card>
    </>
  );
  const controls = (
    <>
      {pending ? (
        <Card title={`${pending.ev.label} · ${teamName(pending.teamId)}`}>
          <SearchSelect
            placeholder="Search player"
            label={pending.ev.toOpponent ? 'Who scored the own goal?' : 'Player'}
            value={playerId}
            onChange={setPlayerId}
            options={players.filter((p) => same(p.team_id, pending.teamId)).map((p) => ({ value: String(p.player_id), label: p.player_name, sub: p.role || undefined }))}
            empty="No players in this team. You can still save without one."
          />
          <View style={s.row}>
            <Btn title={saving ? 'Saving…' : 'Confirm'} disabled={saving} onPress={() => record(pending.teamId, pending.ev, playerId)} style={{ flex: 1 }} />
            <Btn title="Cancel" variant="secondary" onPress={() => setPending(null)} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <View style={s.row}>
          {[team1, team2].map((t) => (
            <View key={String(t.id)} style={[s.card, { flex: 1, padding: 12, gap: 8 }]}>
              <Text style={[s.itemTitle, { textAlign: 'center' }]} numberOfLines={1}>{t.name}</Text>
              {sport.events.map((ev) => (
                <Pressable
                  key={ev.type}
                  disabled={saving}
                  onPress={() => tap(t.id, ev)}
                  style={({ pressed }) => [st.ev, ev.big && st.evBig, { opacity: pressed || saving ? 0.6 : 1 }]}
                >
                  <Text maxFontSizeMultiplier={TIGHT} style={[st.evText, small && { fontSize: 13 }, ev.big && { color: C.onPrimary }]}>
                    {ev.points > 0 && !ev.label.includes('PT') ? `+${ev.points} ` : ''}{ev.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      )}
    </>
  );
  const info = (
    <>
      <Card title="Summary">
        <Muted>{leader ? `${leader} leading by ${Math.abs(total1 - total2)}` : 'Scores level'}</Muted>
        {topPlayer && <Muted>Top scorer: {topPlayer}</Muted>}
      </Card>
      <Card title="Match log">
        {scores.length === 0 && <Muted>No events recorded yet.</Muted>}
        {[...scores].reverse().slice(0, 20).map((e, i) => {
          const name = playerName(e.player_id);
          const label = String(e.event_type ?? '');
          return (
            <View key={i} style={s.item}>
              <Text style={st.min}>{sport.clock ? `${e.minute ?? ''}'` : `${sport.period[0]}${periodOf(e)}`}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{pretty(label)}</Text>
                <Muted>{[sport.format === 'plain' && name ? name : '', teamName(e.team_id)].filter(Boolean).join(' · ')}</Muted>
              </View>
              {Number(e.points) > 0 && <Text style={{ color: C.success, fontFamily: F.b }}>+{e.points}</Text>}
            </View>
          );
        })}
      </Card>
    </>
  );

  // Tablets / landscape: scoreboard + log on the left, scoring buttons on the right.
  // Phones: one column with the buttons right under the clock.
  return wide ? (
    <Columns wide left={<>{board}{periodCard}{info}</>} right={controls} />
  ) : (
    <>
      {board}
      {periodCard}
      {controls}
      {info}
    </>
  );
}

const st = StyleSheet.create({
  board: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 20, flexDirection: 'row', alignItems: 'center' },
  side: { flex: 1, alignItems: 'center', gap: 4 },
  team: { color: C.sub, fontSize: 15, fontFamily: F.sb, textAlign: 'center' },
  score: { color: C.text, fontSize: 52, fontFamily: F.xb, fontVariant: ['tabular-nums'] },
  dash: { color: C.faint, fontSize: 32, fontFamily: F.b },
  clock: { fontSize: 24, fontFamily: F.xb, color: C.text, fontVariant: ['tabular-nums'] },
  ev: { borderRadius: 10, paddingVertical: 11, paddingHorizontal: 6, backgroundColor: C.raised, alignItems: 'center' },
  evBig: { backgroundColor: C.primary, paddingVertical: 14 },
  evText: { fontSize: 14, fontFamily: F.b, color: C.text, textAlign: 'center' },
  min: { width: 36, fontFamily: F.b, color: C.sub },
});
