/**
 * Kabaddi analytics (same purpose as cricket's analytics.ts): win probability, player analytics,
 * head-to-head, team strengths & weaknesses, achievements, highlights, improvement and scouting inputs.
 */
import { same } from './api';
import { kabaddiState, kAwards, kSummary, kTeamName, milestones, playerStats, totalPts, type KData, type KStat } from './kabaddi';

const NA = '–';
const pctS = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : NA);
const ids = (v: any) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

// ---------- live win probability ----------

/**
 * Chance the given team wins, from the lead, players on the mat and how much of the match is left
 * (estimated from raids played: a full match is about 2 raids a minute). An estimate, shown as such.
 */
export function kWinProbability(g: ReturnType<typeof kabaddiState>, teamId: any) {
  const me = g.sides[String(teamId)], opp = same(teamId, g.a.id) ? g.b : g.a;
  if (!me || !opp) return 0.5;
  if (g.finished) return g.winnerId == null ? 0.5 : same(g.winnerId, teamId) ? 1 : 0;
  const expectedRaids = Math.max(20, g.rules.halfMinutes * 2 * 2);
  const left = g.period >= 3 ? 0.08 : Math.max(0.03, 1 - g.raids.length / expectedRaids);
  const edge = me.score - opp.score + 0.5 * (me.onMat.length - opp.onMat.length);
  return 1 / (1 + Math.exp(-edge / (1.5 + 9 * left)));
}

// ---------- player analytics ----------

type Agg = { m: Set<string>; raids: number; succ: number; raid: number; tackle: number; tackles: number };
const newAgg = (): Agg => ({ m: new Set(), raids: 0, succ: 0, raid: 0, tackle: 0, tackles: 0 });
const line = (a: Agg) => ({ matches: a.m.size, raids: a.raids, success: pctS(a.succ, a.raids), raid: a.raid, tackle: a.tackle, total: a.raid + a.tackle, perMatch: a.m.size ? ((a.raid + a.tackle) / a.m.size).toFixed(1) : NA });

export function kPlayerAnalytics(d: KData, playerId: any, keep?: (m: any) => boolean) {
  const k = String(playerId);
  const g = { half: {} as Record<string, Agg>, opp: {} as Record<string, Agg>, venue: {} as Record<string, Agg>, result: {} as Record<string, Agg>, pressure: {} as Record<string, Agg> };
  const bump = (map: Record<string, Agg>, key: string) => (map[key] ??= newAgg());
  const games: { matchId: any; date: string; raid: number; tackle: number; raids: number; succ: number }[] = [];
  const me = d.players.find((p) => same(p.player_id, k));
  for (const m of d.matches) {
    if (keep && !keep(m)) continue;
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    if (!evs.length) continue;
    const st = kabaddiState(evs, m, d.players);
    const myTeam = me?.team_id;
    const opp = same(myTeam, m.team1_id) ? m.team2_id : m.team1_id;
    const res = st.finished ? (st.winnerId == null ? 'Tied' : same(st.winnerId, myTeam) ? 'Won' : 'Lost') : 'Live';
    let any = false, raid = 0, tackle = 0, raids = 0, succ = 0;
    // Score before each raid (for "under pressure").
    for (let i = 0; i < st.raids.length; i++) {
      const r = st.raids[i];
      const before = kabaddiState(evs.slice(0, evs.indexOf(r.event)), m, d.players);
      const half = String(Math.min(Number(r.event.period ?? r.event.half ?? 1) || 1, 3));
      const lead = myTeam != null ? (before.sides[String(myTeam)]?.score ?? 0) - (before.sides[String(opp)]?.score ?? 0) : 0;
      const pk = lead <= -5 ? 'Trailing by 5+' : lead >= 5 ? 'Leading by 5+' : 'Close game';
      const tackler = String(r.event.tackler ?? '');
      if (r.raider === k) {
        any = true; raids++; raid += r.raidPts; if (r.raidPts > 0) succ++;
        for (const a of [bump(g.half, half), bump(g.opp, String(opp)), bump(g.pressure, pk)]) { a.raids++; a.raid += r.raidPts; if (r.raidPts > 0) a.succ++; a.m.add(String(m.match_id)); }
      }
      if (r.tackled && tackler === k) {
        any = true; const p = r.superTackle ? 2 : 1; tackle += p;
        for (const a of [bump(g.half, half), bump(g.opp, String(opp))]) { a.tackle += p; a.tackles++; a.m.add(String(m.match_id)); }
      }
    }
    if (!any) continue;
    const vAgg = m.venue ? bump(g.venue, String(m.venue)) : null, rAgg = bump(g.result, res);
    for (const a of [vAgg, rAgg].filter(Boolean) as Agg[]) { a.m.add(String(m.match_id)); a.raids += raids; a.succ += succ; a.raid += raid; a.tackle += tackle; }
    games.push({ matchId: m.match_id, date: String(m.match_date ?? ''), raid, tackle, raids, succ });
  }
  games.sort((a, b) => a.date.localeCompare(b.date) || Number(a.matchId) - Number(b.matchId));
  const last = games.slice(-10).map((x) => x.raid + x.tackle);
  const mean = last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0;
  const sd = last.length > 1 ? Math.sqrt(last.reduce((s, v) => s + (v - mean) ** 2, 0) / last.length) : 0;
  const avg3 = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const rows = (map: Record<string, Agg>, label: (k: string) => string) => Object.entries(map).map(([key, a]) => ({ key, label: label(key), ...line(a) })).sort((x, y) => y.total - x.total);
  return {
    byHalf: rows(g.half, (h) => (h === '1' ? '1st half' : h === '2' ? '2nd half' : 'Extra time / golden raid')).sort((a, b) => a.key.localeCompare(b.key)),
    byOpponent: rows(g.opp, (id) => kTeamName(d, id)),
    byVenue: rows(g.venue, (v) => v),
    byResult: rows(g.result, (r) => r),
    pressure: rows(g.pressure, (p) => p),
    games,
    form: {
      last,
      avg: last.length ? mean.toFixed(1) : NA,
      consistency: last.length >= 3 && mean > 0 ? Math.max(0, Math.round(100 - (sd / mean) * 50)) : null,
      trend: last.length >= 6 ? (avg3(last.slice(-3)) > avg3(last.slice(0, 3)) * 1.15 ? 'up' : avg3(last.slice(-3)) < avg3(last.slice(0, 3)) * 0.85 ? 'down' : 'steady') : null,
    },
  };
}

/** One raider against one defender: defender put out by the raider's touches, and times the defender tackled him. */
export function kHeadToHead(d: KData, raider: any, defender: any) {
  let touches = 0, tackled = 0, raids = 0;
  for (const m of d.matches) {
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    if (!evs.length) continue;
    const st = kabaddiState(evs, m, d.players);
    for (const r of st.raids) {
      if (r.raider !== String(raider)) continue;
      if (ids(r.event.touches).includes(String(defender)) && r.touchPts > 0) touches++;
      if (r.tackled && String(r.event.tackler) === String(defender)) tackled++;
      raids++;
    }
  }
  return { raids, touches, tackled };
}

// ---------- team ----------

/** Team strengths & weaknesses against the SportsHub average (±10%), plus split by half. */
export function kTeamAnalytics(d: KData, teamId: any) {
  const T = { m: 0, raids: 0, succ: 0, empty: 0, raid: 0, tackle: 0, oppRaids: 0, tackles: 0, allOutFor: 0, allOutAgainst: 0, superT: 0, dd: 0, ddWon: 0, h1: 0, h2: 0, won: 0, played: 0 };
  const L = { raids: 0, succ: 0, empty: 0, oppRaids: 0, tackles: 0, matches: 0 };
  for (const m of d.matches) {
    const evs = d.scores.filter((e) => same(e.match_id, m.match_id));
    if (!evs.length) continue;
    const st = kabaddiState(evs, m, d.players);
    L.matches++;
    for (const r of st.raids) { L.raids++; if (r.raidPts > 0) L.succ++; if (r.empty) L.empty++; if (r.tackled) L.tackles++; }
    if (!same(m.team1_id, teamId) && !same(m.team2_id, teamId)) continue;
    T.m++;
    const me = st.sides[String(teamId)], opp = same(teamId, m.team1_id) ? st.b : st.a;
    T.allOutFor += opp.allOutsSuffered; T.allOutAgainst += me.allOutsSuffered;
    for (const r of st.raids) {
      const mine = same(r.raidingTeam, teamId);
      const pts = mine ? r.raidPts : r.defPts;
      if (mine) { T.raids++; T.raid += r.raidPts; if (r.raidPts > 0) T.succ++; if (r.empty) T.empty++; if (r.doOrDie) { T.dd++; if (r.raidPts > 0) T.ddWon++; } }
      else { T.oppRaids++; if (r.tackled) { T.tackles++; T.tackle += r.defPts; if (r.superTackle) T.superT++; } }
      const half = Number(r.event.period ?? r.event.half ?? 1);
      if (half === 1) T.h1 += pts; else T.h2 += pts;
    }
    if (st.finished && !st.noResult) { T.played++; if (same(st.winnerId, teamId)) T.won++; }
  }
  const rate = (a: number, b: number) => (b ? a / b : null);
  const mine = { raidSuccess: rate(T.succ, T.raids), tackleSuccess: rate(T.tackles, T.oppRaids), emptyRate: rate(T.empty, T.raids) };
  const avg = { raidSuccess: rate(L.succ, L.raids), tackleSuccess: rate(L.tackles, L.raids), emptyRate: rate(L.empty, L.raids) };
  const S: string[] = [], W: string[] = [];
  const pc = (v: number | null) => (v == null ? NA : `${Math.round(v * 100)}%`);
  if (T.m >= 2) {
    const cmp = (v: number | null, a: number | null, higherGood: boolean, good: string, bad: string) => {
      if (v == null || a == null || a === 0) return;
      if ((higherGood ? v >= a * 1.1 : v <= a * 0.9)) S.push(`${good} (${pc(v)} vs ${pc(a)} average)`);
      else if ((higherGood ? v <= a * 0.9 : v >= a * 1.1)) W.push(`${bad} (${pc(v)} vs ${pc(a)} average)`);
    };
    cmp(mine.raidSuccess, avg.raidSuccess, true, 'Strong raiding', 'Weak raiding success');
    cmp(mine.tackleSuccess, avg.tackleSuccess, true, 'Solid defence', 'Defence lets raiders escape');
    cmp(mine.emptyRate, avg.emptyRate, false, 'Few empty raids', 'Too many empty raids');
    if (T.allOutFor > T.allOutAgainst + 1) S.push(`Inflicts all outs (${T.allOutFor} for, ${T.allOutAgainst} against)`);
    if (T.allOutAgainst > T.allOutFor + 1) W.push(`Concedes all outs (${T.allOutAgainst} against, ${T.allOutFor} for)`);
    if (T.dd >= 3 && T.ddWon / T.dd < 0.4) W.push(`Struggles in do-or-die raids (${T.ddWon}/${T.dd})`);
    if (T.dd >= 3 && T.ddWon / T.dd >= 0.6) S.push(`Reliable in do-or-die raids (${T.ddWon}/${T.dd})`);
    if (T.h1 + T.h2 > 20 && T.h2 < T.h1 * 0.75) W.push('Fades in the 2nd half');
    if (T.h1 + T.h2 > 20 && T.h2 > T.h1 * 1.25) S.push('Strong finishers (2nd half)');
  }
  return {
    matches: T.m, won: T.won, played: T.played, raidSuccess: pc(mine.raidSuccess), tackleSuccess: pc(mine.tackleSuccess), emptyRate: pc(mine.emptyRate),
    avgRaid: T.m ? (T.raid / T.m).toFixed(1) : NA, avgTackle: T.m ? (T.tackle / T.m).toFixed(1) : NA, allOutFor: T.allOutFor, allOutAgainst: T.allOutAgainst,
    superTackles: T.superT, doOrDie: `${T.ddWon}/${T.dd}`, firstHalf: T.h1, secondHalf: T.h2, league: { raidSuccess: pc(avg.raidSuccess), tackleSuccess: pc(avg.tackleSuccess) },
    strengths: S, weaknesses: W,
  };
}

// ---------- achievements & highlights ----------

export type KAchievement = { kind: 'award' | 'milestone' | 'record'; icon: string; title: string; detail: string };

export function kAchievements(d: KData, playerId: any): KAchievement[] {
  const k = String(playerId);
  const out: KAchievement[] = [];
  const all = playerStats(d);
  const s = all[k];
  if (!s) return out;
  let mvp = 0, raider = 0, defender = 0;
  for (const m of d.matches) {
    const sm = kSummary(d, m);
    if (sm.status !== 'finished' || sm.noResult) continue;
    const a = kAwards(d, m);
    if (a.mvp?.id === k) mvp++; if (a.raider?.id === k) raider++; if (a.defender?.id === k) defender++;
  }
  const n = (x: number, w: string) => `${x} ${w}${x === 1 ? '' : 's'}`;
  if (mvp) out.push({ kind: 'award', icon: 'award', title: 'Most valuable player', detail: n(mvp, 'time') });
  if (raider) out.push({ kind: 'award', icon: 'zap', title: 'Best raider', detail: n(raider, 'match') });
  if (defender) out.push({ kind: 'award', icon: 'shield', title: 'Best defender', detail: n(defender, 'match') });
  const ms = milestones(d, k);
  if (ms.super10) out.push({ kind: 'milestone', icon: 'star', title: 'Super 10s', detail: n(ms.super10, 'match') + ' with 10+ raid points' });
  if (ms.high5) out.push({ kind: 'milestone', icon: 'star', title: 'High 5s', detail: n(ms.high5, 'match') + ' with 5+ tackle points' });
  if (s.superRaids) out.push({ kind: 'milestone', icon: 'trending-up', title: 'Super raids', detail: n(s.superRaids, 'raid') + ' of 3+ points' });
  if (s.superTackles) out.push({ kind: 'milestone', icon: 'trending-up', title: 'Super tackles', detail: n(s.superTackles, 'tackle') });
  const step = (v: number, steps: number[], what: string) => { const h = steps.filter((x) => v >= x).pop(); if (h) out.push({ kind: 'milestone', icon: 'bar-chart-2', title: `${h}+ ${what}`, detail: `${v} so far` }); };
  step(totalPts(s), [50, 100, 250, 500, 1000], 'career points');
  step(s.raidPts, [50, 100, 250, 500, 1000], 'raid points');
  step(s.tacklePts, [25, 50, 100, 200, 300], 'tackle points');
  // Records on SportsHub
  let bestRaid = { id: '', v: 0 }, bestTackle = { id: '', v: 0 };
  for (const m of d.matches) for (const [id, x] of Object.entries(playerStats({ ...d, matches: [m] }))) {
    if (x.raidPts > bestRaid.v) bestRaid = { id, v: x.raidPts };
    if (x.tacklePts > bestTackle.v) bestTackle = { id, v: x.tacklePts };
  }
  const top = (f: (x: KStat) => number) => Object.entries(all).sort((a, b) => f(b[1]) - f(a[1]))[0];
  if (bestRaid.id === k) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most raid points in a match', detail: `${bestRaid.v} — best on SportsHub` });
  if (bestTackle.id === k) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most tackle points in a match', detail: `${bestTackle.v} — best on SportsHub` });
  if (top((x) => x.raidPts)?.[0] === k) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most raid points on SportsHub', detail: `${s.raidPts}` });
  if (top((x) => x.tacklePts)?.[0] === k && s.tacklePts) out.push({ kind: 'record', icon: 'mci:trophy-outline', title: 'Most tackle points on SportsHub', detail: `${s.tacklePts}` });
  return out;
}

export type KHighlight = { id: string; ts: string; kind: 'raid' | 'tackle' | 'allout' | 'super10' | 'high5' | 'result'; title: string; body: string; matchId: any; finished: boolean };

/** Bell feed: super raids, super tackles, all outs, Super 10s, High 5s and results. Newest first. */
export function kHighlights(d: KData, limit = 60): KHighlight[] {
  const out: KHighlight[] = [];
  const recent = d.matches.map((m) => kSummary(d, m)).filter((s) => s.status !== 'upcoming')
    .sort((a, b) => String(b.match.match_date ?? '').localeCompare(String(a.match.match_date ?? '')) || Number(b.match.match_id) - Number(a.match.match_id)).slice(0, 15);
  const nm = (id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
  for (const s of recent) {
    const label = `${s.first.name} v ${s.second.name}`, mid = s.match.match_id, fin = s.status === 'finished';
    const raidPts: Record<string, number> = {}, tklPts: Record<string, number> = {};
    s.state.raids.forEach((r, i) => {
      const ts = String(r.event.timestamp ?? ''), key = `${mid}|${r.event.ball_uid ?? i}`;
      if (r.raidPts >= 3) out.push({ id: `${key}|sr`, ts, kind: 'raid', matchId: mid, finished: fin, title: `SUPER RAID: ${nm(r.raider)} (${r.raidPts})`, body: label });
      if (r.superTackle) out.push({ id: `${key}|st`, ts, kind: 'tackle', matchId: mid, finished: fin, title: `SUPER TACKLE${r.event.tackler ? `: ${nm(r.event.tackler)}` : ''}`, body: label });
      if (r.allOut != null) out.push({ id: `${key}|ao`, ts, kind: 'allout', matchId: mid, finished: fin, title: `ALL OUT: ${kTeamName(d, r.allOut)}`, body: `${s.first.name} ${s.state.a.score} – ${s.state.b.score} ${s.second.name}` });
      const before = raidPts[r.raider] ?? 0; raidPts[r.raider] = before + r.raidPts;
      if (before < 10 && raidPts[r.raider] >= 10) out.push({ id: `${key}|s10`, ts, kind: 'super10', matchId: mid, finished: fin, title: `SUPER 10: ${nm(r.raider)}`, body: label });
      const t = String(r.event.tackler ?? '');
      if (r.tackled && t) { const b0 = tklPts[t] ?? 0; tklPts[t] = b0 + (r.superTackle ? 2 : 1); if (b0 < 5 && tklPts[t] >= 5) out.push({ id: `${key}|h5`, ts, kind: 'high5', matchId: mid, finished: fin, title: `HIGH 5: ${nm(t)}`, body: label }); }
    });
    if (fin) {
      const lastTs = String([...d.scores].reverse().find((e) => same(e.match_id, mid))?.timestamp ?? s.match.match_date ?? '');
      out.push({ id: `${mid}|result`, ts: lastTs, kind: 'result', matchId: mid, finished: true, title: `RESULT: ${s.noResult ? 'No result' : s.winnerId == null ? 'Match tied' : `${kTeamName(d, s.winnerId)} won`}`, body: `${s.first.name} ${s.first.score} – ${s.second.score} ${s.second.name}` });
    }
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit);
}

// ---------- improvement & scouting ----------

const TIPS: Record<string, string> = {
  raid: 'Raiding: work on footwork and feints, pick the corner defenders’ gaps, practise toe and hand touches.',
  empty: 'Too many empty raids: go in with a plan (bonus attempt or a target defender) instead of just touching the line.',
  caught: 'Caught often: practise escapes (dubki, lion jump) and turn back before the defenders close the chain.',
  dd: 'Do-or-die raids: practise high-percentage bonus and running hand-touch attempts under pressure.',
  tackle: 'Tackling: work on ankle holds, thigh holds and chain tackles with the covers.',
  discipline: 'Cards: keep calm under pressure; suspensions leave the team short on the mat.',
  halves: 'Fitness: points drop in the 2nd half — add endurance and recovery work.',
};

export function kImprovement(d: KData, playerId: any) {
  const s = playerStats(d)[String(playerId)];
  const A = kPlayerAnalytics(d, playerId);
  const S: string[] = [], W: string[] = [], T = new Set<string>();
  const weak = (m: string, t: string) => { W.push(m); T.add(TIPS[t]); };
  if (s && s.raids >= 15) {
    const sr = s.successful / s.raids;
    if (sr >= 0.55) S.push(`High raid success (${Math.round(sr * 100)}%)`); else if (sr < 0.4) weak(`Low raid success (${Math.round(sr * 100)}%)`, 'raid');
    if (s.empty / s.raids >= 0.45) weak(`Many empty raids (${Math.round((s.empty / s.raids) * 100)}%)`, 'empty');
    if (s.unsuccessful / s.raids >= 0.3) weak(`Caught in ${Math.round((s.unsuccessful / s.raids) * 100)}% of raids`, 'caught');
    if (s.doOrDie >= 3) { if (s.doOrDieWon / s.doOrDie >= 0.6) S.push(`Clutch in do-or-die raids (${s.doOrDieWon}/${s.doOrDie})`); else if (s.doOrDieWon / s.doOrDie < 0.4) weak(`Struggles in do-or-die raids (${s.doOrDieWon}/${s.doOrDie})`, 'dd'); }
    if (s.superRaids >= 2) S.push(`Match-winner: ${s.superRaids} super raids`);
    if (s.bonusPts >= s.raids * 0.2) S.push(`Bonus specialist (${s.bonusPts} bonus points)`);
  }
  if (s && s.tackles + s.assists >= 8) {
    if (s.superTackles >= 2) S.push(`Super tackles: ${s.superTackles}`);
    if (s.tacklePts / Math.max(1, s.matches.size) >= 3) S.push(`Strong defender (${(s.tacklePts / s.matches.size).toFixed(1)} tackle points a match)`);
    else if (s.tacklePts / Math.max(1, s.matches.size) < 1) weak('Few tackle points per match', 'tackle');
  }
  if (s && s.yellows + s.reds >= 2) weak(`${s.yellows + s.reds} yellow / red cards`, 'discipline');
  const h1 = A.byHalf.find((h) => h.key === '1'), h2 = A.byHalf.find((h) => h.key === '2');
  if (h1 && h2 && h1.total >= 10 && h2.total < h1.total * 0.7) weak('Scores much less in the 2nd half', 'halves');
  const pressure = A.pressure.find((p) => p.key === 'Trailing by 5+');
  if (pressure && pressure.raids >= 5) (Number(String(pressure.success).replace('%', '')) >= 50 ? S : W).push(`When the team trails by 5+: ${pressure.success} raid success`);
  if (A.form.consistency != null && A.form.consistency >= 75) S.push(`Consistent (${A.form.consistency}/100)`);
  if (A.form.trend === 'down') W.push('Form dipping in recent matches');
  return { strengths: S, weaknesses: W, tips: [...T].filter(Boolean) };
}

/** Percentile ratings (raider: raid points a match × success; defender: tackle points a match) among players with 3+ matches. */
export function kRatings(d: KData, playerId: any) {
  const all = Object.entries(playerStats(d)).filter(([, s]) => s.matches.size >= 3);
  const rIdx = (s: KStat) => (s.raids ? (s.raidPts / s.matches.size) * (0.5 + s.successful / s.raids) : 0);
  const dIdx = (s: KStat) => s.tacklePts / s.matches.size;
  const me = all.find(([id]) => id === String(playerId))?.[1];
  const p = (f: (s: KStat) => number, pool: [string, KStat][]) => (me && pool.length > 1 && pool.some(([id]) => id === String(playerId)) ? Math.round((pool.filter(([, s]) => f(s) < f(me)).length / (pool.length - 1)) * 100) : null);
  return { raider: p(rIdx, all.filter(([, s]) => s.raids >= 10)), defender: p(dIdx, all.filter(([, s]) => s.tackles + s.assists >= 5)) };
}
