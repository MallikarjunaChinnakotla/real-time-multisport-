import { useCallback, useEffect, useRef, useState } from 'react';
import { api, flushQueue, pendingScores, syncProblem, same } from '../api';
import { Sport } from '../sports';
import { Card, Muted, SearchSelect, Select, Status, useLoader } from '../ui';
import { tournamentOption } from './TournamentCard';

export type MatchCtx = {
  match: any;
  teams: any[];
  players: any[];
  team1: { id: any; name: string };
  team2: { id: any; name: string };
  teamName: (id: any) => string;
  playerName: (id: any) => string;
  tournaments: any[];
};

/** Loads everything a scoring screen needs and lets the user pick tournament → match. */
export function useMatchPicker(sport: Sport, initialMatchId?: any) {
  const { data, loading, error, reload } = useLoader(
    async () => ({
      tournaments: await api.list(sport.id, 'tournaments'),
      matches: await api.list(sport.id, 'matches'),
      teams: await api.list(sport.id, 'teams'),
      players: await api.list(sport.id, 'players'),
    }),
    [sport.id],
  );
  const [tid, setTid] = useState('');
  const [mid, setMid] = useState('');

  // Opened from "View live scorecard": jump straight to that match once data is in.
  useEffect(() => {
    const m = initialMatchId != null ? data?.matches.find((x) => same(x.match_id, initialMatchId)) : null;
    if (m) {
      setTid(String(m.tournament_id));
      setMid(String(m.match_id));
    }
  }, [data, initialMatchId]);

  const teams = data?.teams ?? [];
  const players = data?.players ?? [];
  const teamName = (id: any) => teams.find((t) => same(t.team_id, id))?.team_name ?? `Team ${id}`;
  const playerName = (id: any) => players.find((p) => same(p.player_id, id))?.player_name ?? '';
  const match = data?.matches.find((m) => same(m.match_id, mid));

  const ctx: MatchCtx | null = match
    ? {
        match, teams, players, teamName, playerName, tournaments: data?.tournaments ?? [],
        team1: { id: match.team1_id, name: teamName(match.team1_id) },
        team2: { id: match.team2_id, name: teamName(match.team2_id) },
      }
    : null;

  const picker = (
    <>
      <Status loading={loading} error={error} onRetry={reload} />
      {/* Opened for one specific match ("View live scorecard"): show only that match, no pickers. */}
      {data && initialMatchId != null && !match && (
        <Card><Muted>This match no longer exists. It may have been deleted.</Muted></Card>
      )}
      {data && initialMatchId == null && (
        <Card title={`Live ${sport.name} scoring`}>
          <SearchSelect
            label="Tournament"
            placeholder="Search tournament name or city"
            value={tid}
            onChange={(v) => { setTid(v); setMid(''); }}
            options={data.tournaments.map(tournamentOption)}
            empty="Add a tournament first."
          />
          {tid ? (
            <Select
              label="Match"
              value={mid}
              onChange={setMid}
              options={data.matches
                .filter((m) => same(m.tournament_id, tid))
                .map((m) => ({ value: String(m.match_id), label: `#${m.match_id} ${teamName(m.team1_id)} vs ${teamName(m.team2_id)}` }))}
              empty="No matches in this tournament. Schedule one first."
            />
          ) : null}
        </Card>
      )}
    </>
  );
  return { ctx, picker };
}

/** Score events for a match, refreshed every 5s so several devices stay in sync. */
/**
 * Score events for a match, refreshed every 5s so several devices stay in sync.
 * Also: balls saved offline on this phone are merged in (and synced when the backend is back),
 * and the match row itself is re-read so toss / End innings / Abandon from another phone show up.
 */
export function useLiveScores(sportId: string, matchId: any) {
  const [scores, setScores] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [problem, setProblem] = useState('');
  const [matchRow, setMatchRow] = useState<any>(null);
  const seq = useRef(0);
  const lastServer = useRef<any[]>([]);

  const refresh = useCallback(async () => {
    if (matchId == null) return;
    const mine = ++seq.current; // only the newest request may update state
    await flushQueue().catch(() => undefined);
    let ok = true;
    try {
      const [server, matches] = await Promise.all([api.scores(sportId, Number(matchId)), api.list(sportId, 'matches')]);
      lastServer.current = server;
      if (mine === seq.current) setMatchRow(matches.find((m) => same(m.match_id, matchId)) ?? null);
    } catch {
      ok = false; // keep the last known scores; the next poll retries
    }
    const waiting = await pendingScores(sportId, matchId);
    const why = waiting.length ? await syncProblem() : '';
    const sent = new Set(lastServer.current.map((s) => s.ball_uid).filter(Boolean));
    const merged = [...lastServer.current, ...waiting.filter((p) => !sent.has(p.ball_uid))];
    if (mine === seq.current) {
      setScores(merged);
      setPending(waiting.length);
      setProblem(why);
      setOnline(ok);
      setLoaded(true);
    }
  }, [sportId, matchId]);

  useEffect(() => {
    setScores([]);
    setLoaded(false);
    setMatchRow(null);
    lastServer.current = [];
    if (matchId == null) return;
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [matchId, refresh]);

  return { scores, loaded, refresh, pending, online, matchRow, setMatchRow, problem };
}
