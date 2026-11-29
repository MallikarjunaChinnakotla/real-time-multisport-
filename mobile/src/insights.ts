/**
 * Reports & insights (Module 9). Each builder returns { title, summary, html }:
 * `summary` is a few lines shown in the app, `html` is printed to PDF with expo-print.
 */
import { same } from './api';
import { batterAnalytics, bowlerAnalytics, headToHead, NA, teamAnalytics } from './analytics';
import type { CricketData, MatchSummary } from './cricketData';
import {
  ageOf, bowlingText, byRecent, leaderboard, nrrText, playerAchievements, playerCode, playerNameOf, playerProfile, resultText, roleLabel,
  scoreText, summarize, teamCode, teamNameOf, teamRecord, teamStats,
} from './cricketData';
import { bracket, formatOfTournament, standings, tournamentAwards, tournamentProgress, tourFormatLabel } from './tournament';

export type Report = { title: string; summary: string[]; html: string };

export const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const table = (head: string[], rows: (string | number)[][]) =>
  rows.length ? `<table><tr>${head.map((h, i) => `<th class="${i ? '' : 'l'}">${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? '' : 'l'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table>` : '<p class="muted">No data yet.</p>';
export const kv = (pairs: [string, string | number][]) => `<div class="grid">${pairs.map(([k, v]) => `<div class="cell"><div class="v">${esc(v)}</div><div class="k">${esc(k)}</div></div>`).join('')}</div>`;
export const list = (items: string[], cls = '') => (items.length ? `<ul class="${cls}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="muted">Nothing to report yet.</p>');

export function page(title: string, sub: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#0F172A;padding:24px;font-size:12px}
  h1{font-size:22px;margin:0}h2{font-size:15px;margin:20px 0 6px;border-bottom:2px solid #16784A;padding-bottom:4px}h3{font-size:13px;margin:12px 0 4px}
  .sub{color:#475569;margin:4px 0 12px}.muted{color:#64748B}
  table{width:100%;border-collapse:collapse;margin:6px 0}th,td{padding:5px 6px;border-bottom:1px solid #E2E8F0;text-align:right}th{background:#F1F5F9;font-size:11px}.l{text-align:left}
  .grid{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}.cell{background:#F1F5F9;border-radius:8px;padding:8px 10px;min-width:90px}.v{font-size:16px;font-weight:bold;color:#16784A}.k{font-size:10px;color:#475569}
  ul{margin:4px 0 4px 18px;padding:0}li{margin:3px 0}.good li::marker{color:#16784A}.bad li::marker{color:#DC2626}
  .brand{margin-top:28px;color:#94A3B8;font-size:10px;text-align:right;letter-spacing:1px}
  </style></head><body><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div>${body}
  <div class="brand">SPORTSHUB · ${esc(new Date().toLocaleDateString())}</div></body></html>`;
}
const sumsOf = (d: CricketData) => d.matches.map((m) => summarize(d, m));
const year = (v: any) => String(v ?? '').slice(0, 4);
const num = (v: string) => (v === NA ? null : Number(v));

// ---------- player career ----------

export function playerCareerReport(d: CricketData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id));
  const c = playerProfile(d, id), A = batterAnalytics(d, id), B = bowlerAnalytics(d, id);
  const name = p?.player_name ?? String(id);
  const body = `
    <h2>Profile</h2>${kv([['Player ID', playerCode(id)], ['Team', p ? teamNameOf(d, p.team_id) : '–'], ['Role', roleLabel(p?.role) || '–'], ['Batting', p?.batting_style || '–'], ['Bowling', bowlingText(p) || '–'], ['Age', ageOf(p?.dob) ?? '–']])}
    <h2>Batting</h2>${kv([['Matches', c.matches], ['Innings', c.innings], ['Runs', c.runs], ['Highest', c.highest], ['Average', c.average], ['Strike rate', c.strikeRate], ['50s / 100s', `${c.fifties} / ${c.hundreds}`], ['4s / 6s', `${c.fours} / ${c.sixes}`], ['Not outs', c.innings - c.outs], ['Ducks', c.ducks], ['Boundary %', A.overall.boundaryPct], ['Dot ball %', A.overall.dotPct]])}
    <h3>By phase</h3>${table(['Phase', 'Runs', 'Balls', 'SR', 'Outs'], A.byPhase.map((r) => [r.label, r.runs, r.balls, r.sr, r.outs]))}
    <h3>Against pace and spin</h3>${table(['', 'Runs', 'Balls', 'SR', 'Avg'], A.byStyle.map((r) => [r.label, r.runs, r.balls, r.sr, r.avg]))}
    <h3>Batting first vs chasing</h3>${table(['', 'Inns', 'Runs', 'Avg', 'SR'], A.byInnings.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr]))}
    <h3>Batting position</h3>${table(['Position', 'Inns', 'Runs', 'Avg', 'SR'], A.byPosition.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr]))}
    <h2>Bowling</h2>${kv([['Wickets', B.overall.wickets], ['Overs', B.overall.overs], ['Economy', B.overall.econ], ['Average', B.overall.avg], ['Strike rate', B.overall.sr], ['Best', B.overall.best], ['Maidens', B.overall.maidens], ['Dot balls', B.overall.dots], ['5W hauls', B.overall.fiveW]])}
    ${B.overall.balls ? `<h3>By phase</h3>${table(['Phase', 'Overs', 'Runs', 'Wkts', 'Econ'], B.byPhase.map((r) => [r.label, r.overs, r.runs, r.wickets, r.econ]))}` : ''}
    <h2>Fielding</h2>${kv([['Catches', c.catches], ['Run outs', c.runOuts], ['Stumpings', c.stumpings]])}
    <h2>Achievements</h2>${list(playerAchievements(d, id).map((a) => `${a.title}: ${a.detail}`))}
    <h2>Recent matches</h2>${table(['Date', 'Opponent', 'Batting', 'Bowling'], c.recent.map((r) => [r.date, r.opponent, r.bat ?? '–', r.bowl ?? '–']))}`;
  return {
    title: `${name} — career report`,
    summary: [`${c.matches} matches · ${c.runs} runs at ${c.average} (SR ${c.strikeRate})`, `${B.overall.wickets} wickets · economy ${B.overall.econ} · best ${B.overall.best}`, `${c.catches} catches · ${c.runOuts} run outs · ${c.stumpings} stumpings`],
    html: page(`${name} — career report`, `${playerCode(id)} · ${p ? teamNameOf(d, p.team_id) : ''}`, body),
  };
}

// ---------- team ----------

export function teamReport(d: CricketData, id: any): Report {
  const t = d.teams.find((x) => same(x.team_id, id));
  const sums = sumsOf(d).sort(byRecent);
  const rec = teamRecord(sums, id), st = teamStats(d, sums, id), an = teamAnalytics(d, id, sums);
  const games = sums.filter((m) => same(m.first.id, id) || same(m.second.id, id));
  const squadIds = new Set(d.players.filter((p) => same(p.team_id, id)).map((p) => String(p.player_id)));
  const lb = leaderboard(d).filter((r) => squadIds.has(r.id));
  const body = `
    <h2>Record</h2>${kv([['Played', rec.played], ['Won', rec.won], ['Lost', rec.lost], ['Tied / NR', rec.tied + rec.nr], ['Win rate', `${rec.winRate}%`], ['Highest', st.highest ?? '–'], ['Lowest', st.lowest ?? '–'], ['Average', st.average ?? '–']])}
    <h2>Strengths</h2>${list(an.strengths, 'good')}<h2>Weaknesses</h2>${list(an.weaknesses, 'bad')}
    <h3>Phases (runs per over)</h3>${table(['Phase', 'Batting', 'Bowling', 'Average'], an.phases.map((p) => [p.label, p.batRR?.toFixed(2) ?? '–', p.bowlEcon?.toFixed(2) ?? '–', p.avgRR?.toFixed(2) ?? '–']))}
    <h3>Batting first vs chasing</h3>${table(['', 'Played', 'Won', 'Win %'], [['Batting first', an.batFirst.played, an.batFirst.won, an.batFirst.pct != null ? `${an.batFirst.pct}%` : '–'], ['Chasing', an.chasing.played, an.chasing.won, an.chasing.pct != null ? `${an.chasing.pct}%` : '–']])}
    <h2>Squad</h2>${table(['Player', 'Matches', 'Runs', 'SR', 'Wkts', 'Econ', 'Catches'], lb.sort((a, b) => b.runs + b.wickets * 20 - (a.runs + a.wickets * 20)).map((r) => [r.name, r.matches, r.runs, r.balls ? r.sr.toFixed(1) : '–', r.wickets, r.bowlBalls ? r.econ.toFixed(2) : '–', r.catches]))}
    <h2>Match history</h2>${table(['Date', 'Opponent', 'Score', 'Result'], games.map((m) => { const me = same(m.first.id, id) ? m.first : m.second, op = same(m.first.id, id) ? m.second : m.first; return [String(m.match.match_date ?? ''), op.name, me.batted ? scoreText(me) : '–', resultText(d, m, id)]; }))}`;
  return {
    title: `${t?.team_name ?? 'Team'} — team report`,
    summary: [`${rec.played} played · ${rec.won} won · ${rec.lost} lost · win rate ${rec.winRate}%`, an.strengths[0] ? `Strength: ${an.strengths[0]}` : 'Strengths appear after 2+ innings', an.weaknesses[0] ? `Weakness: ${an.weaknesses[0]}` : ''].filter(Boolean),
    html: page(`${t?.team_name ?? 'Team'} — team report`, `${teamCode(id)}${t?.city ? ` · ${t.city}` : ''}`, body),
  };
}

// ---------- tournament ----------

export function tournamentFullReport(d: CricketData, id: any): Report {
  const t = d.tournaments.find((x) => same(x.tournament_id, id));
  if (!t) return { title: 'Tournament report', summary: ['Tournament not found.'], html: page('Tournament report', '', '') };
  const sums = sumsOf(d);
  const mine = sums.filter((s) => same(s.match.tournament_id, id)).sort((a, b) => String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')));
  const tables = standings(d, t, sums), br = bracket(d, t, sums), aw = tournamentAwards(d, t, sums), pr = tournamentProgress(d, t, sums);
  const body = `
    ${kv([['Teams', d.teams.filter((x) => same(x.tournament_id, id)).length], ['Matches', `${pr.done}/${pr.total}`], ['Format', tourFormatLabel(t)], ['Champion', br.champion != null ? teamNameOf(d, br.champion) : '–']])}
    ${formatOfTournament(t) !== 'knockout' ? tables.map((g) => `<h2>${esc(g.label)}</h2>${table(['Team', 'P', 'W', 'L', 'T/NR', 'NRR', 'Pts'], g.rows.map((r) => [r.name, r.played, r.won, r.lost, r.tied + r.nr, r.played - r.nr > 0 ? nrrText(r.nrr) : '–', r.points]))}`).join('') : ''}
    ${br.rounds.length ? `<h2>Knockouts</h2>${br.rounds.map((R) => `<h3>${esc(R.name)}</h3>${list(R.matches.map((m) => `${m.name}: ${m.a.teamId != null ? teamNameOf(d, m.a.teamId) : m.a.label} v ${m.b.teamId != null ? teamNameOf(d, m.b.teamId) : m.b.label}${m.winnerId != null ? ` — ${teamNameOf(d, m.winnerId)} ${m.bye ? '(bye)' : 'won'}` : ''}`))}`).join('')}` : ''}
    <h2>Awards</h2>${list([aw.pot && `Player of the tournament: ${aw.pot.name}`, aw.bestBat && `Best batter: ${aw.bestBat.name} (${aw.bestBat.runs} runs)`, aw.bestBowl && `Best bowler: ${aw.bestBowl.name} (${aw.bestBowl.wickets} wickets)`, aw.sixes && `Most sixes: ${aw.sixes.name} (${aw.sixes.sixes})`].filter(Boolean) as string[])}
    <h2>Fixtures & results</h2>${table(['Date', 'Match', 'Ground', 'Result'], mine.map((s) => [`${s.match.match_date ?? ''} ${s.match.match_time ?? ''}`.trim(), `${s.match.ko_name ? `${s.match.ko_name}: ` : ''}${s.first.name} v ${s.second.name}`, String(s.match.venue ?? ''), s.status === 'finished' ? `${scoreText(s.first)} v ${scoreText(s.second)} · ${resultText(d, s)}` : s.status === 'live' ? 'Live' : 'Not played']))}`;
  return {
    title: `${t.tournament_name} — tournament report`,
    summary: [`${pr.done} of ${pr.total} matches played · ${tourFormatLabel(t)}`, br.champion != null ? `Champions: ${teamNameOf(d, br.champion)}` : tables[0]?.rows[0] ? `Top of the table: ${tables[0].rows[0].name}` : '', aw.pot ? `Player of the tournament: ${aw.pot.name}` : ''].filter(Boolean),
    html: page(`${t.tournament_name} — tournament report`, `${t.start_date ?? ''} – ${t.end_date ?? ''}${t.location ? ` · ${t.location}` : ''}`, body),
  };
}

// ---------- monthly / annual ----------

export type Scope = { kind: 'all' | 'team' | 'player'; id?: any };

/** Performance during a month ("2026-11") or a year ("2026"), for everyone, one team or one player. */
export function periodReport(d: CricketData, period: string, scope: Scope): Report {
  const inPeriod = (m: any) => String(m.match_date ?? '').startsWith(period);
  const label = period.length === 4 ? `Annual report ${period}` : `Monthly report ${new Date(`${period}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
  const sums = d.matches.filter(inPeriod).map((m) => summarize(d, m)).sort(byRecent);
  const done = sums.filter((s) => s.status === 'finished');
  let body = '', summary: string[] = [], who = 'All teams';
  if (scope.kind === 'player') {
    const A = batterAnalytics(d, scope.id, inPeriod), B = bowlerAnalytics(d, scope.id, inPeriod);
    who = playerNameOf(d, scope.id);
    body = `<h2>Batting</h2>${kv([['Innings', A.overall.innings], ['Runs', A.overall.runs], ['Average', A.overall.avg], ['Strike rate', A.overall.sr], ['4s / 6s', `${A.overall.fours} / ${A.overall.sixes}`], ['Dot %', A.overall.dotPct]])}
      <h2>Bowling</h2>${kv([['Wickets', B.overall.wickets], ['Overs', B.overall.overs], ['Economy', B.overall.econ], ['Best', B.overall.best]])}
      <h2>Innings</h2>${table(['Date', 'Opponent', 'Runs', 'Balls'], A.innings.map((i) => [i.date, teamNameOf(d, i.opp), `${i.runs}${i.out ? '' : '*'}`, i.balls]))}
      <h2>Spells</h2>${table(['Date', 'Figures', 'Economy'], B.spells.map((s) => [s.date, `${s.wkts}/${s.runs}`, s.econ != null ? s.econ.toFixed(2) : '–']))}`;
    summary = [`${A.overall.runs} runs in ${A.overall.innings} innings (avg ${A.overall.avg}, SR ${A.overall.sr})`, `${B.overall.wickets} wickets · economy ${B.overall.econ}`];
  } else {
    const teamId = scope.kind === 'team' ? scope.id : null;
    const games = teamId != null ? done.filter((s) => same(s.first.id, teamId) || same(s.second.id, teamId)) : done;
    if (teamId != null) who = teamNameOf(d, teamId);
    const ids = new Set(d.matches.filter(inPeriod).map((m) => String(Number(m.match_id))));
    const squad = teamId != null ? new Set(d.players.filter((p) => same(p.team_id, teamId)).map((p) => String(p.player_id))) : null;
    const lb = leaderboard(d, (m) => ids.has(String(Number(m.match_id)))).filter((r) => !squad || squad.has(r.id));
    const topRuns = [...lb].sort((a, b) => b.runs - a.runs).slice(0, 5), topWk = [...lb].filter((r) => r.wickets).sort((a, b) => b.wickets - a.wickets || a.econ - b.econ).slice(0, 5);
    const rec = teamId != null ? teamRecord(sums, teamId) : null;
    const wins: Record<string, number> = {};
    games.forEach((s) => { if (s.winnerId != null) wins[String(s.winnerId)] = (wins[String(s.winnerId)] ?? 0) + 1; });
    body = `${rec ? `<h2>Record</h2>${kv([['Played', rec.played], ['Won', rec.won], ['Lost', rec.lost], ['Win rate', `${rec.winRate}%`]])}` : `<h2>Overview</h2>${kv([['Matches', sums.length], ['Completed', done.length], ['Teams', new Set(sums.flatMap((s) => [String(s.first.id), String(s.second.id)])).size]])}`}
      ${!rec ? `<h3>Most wins</h3>${table(['Team', 'Wins'], Object.entries(wins).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, w]) => [teamNameOf(d, t), w]))}` : ''}
      <h2>Top run scorers</h2>${table(['Player', 'Team', 'Runs', 'SR'], topRuns.map((r) => [r.name, r.team, r.runs, r.balls ? r.sr.toFixed(1) : '–']))}
      <h2>Top wicket takers</h2>${table(['Player', 'Team', 'Wkts', 'Econ'], topWk.map((r) => [r.name, r.team, r.wickets, r.bowlBalls ? r.econ.toFixed(2) : '–']))}
      <h2>Results</h2>${table(['Date', 'Match', 'Result'], games.map((s) => [String(s.match.match_date ?? ''), `${s.first.name} ${scoreText(s.first)} v ${s.second.name} ${scoreText(s.second)}`, resultText(d, s)]))}`;
    summary = [rec ? `${rec.played} played · ${rec.won} won · ${rec.lost} lost` : `${done.length} completed matches`, topRuns[0] ? `Top scorer: ${topRuns[0].name} (${topRuns[0].runs})` : '', topWk[0] ? `Top wicket taker: ${topWk[0].name} (${topWk[0].wickets})` : ''].filter(Boolean);
  }
  if (!sums.length) summary = ['No matches in this period.'];
  return { title: `${label} — ${who}`, summary, html: page(label, who, body) };
}

/** Months ("2026-11") and years that have matches, newest first. */
export function periodsWithMatches(d: CricketData) {
  const dates = d.matches.map((m) => String(m.match_date ?? '')).filter((v) => /^\d{4}-\d{2}/.test(v));
  return {
    months: [...new Set(dates.map((v) => v.slice(0, 7)))].sort().reverse(),
    years: [...new Set(dates.map((v) => v.slice(0, 4)))].sort().reverse(),
  };
}

// ---------- comparison ----------

export function comparisonReport(d: CricketData, a: any, b: any): Report {
  const ca = playerProfile(d, a), cb = playerProfile(d, b), Ba = bowlerAnalytics(d, a), Bb = bowlerAnalytics(d, b), Aa = batterAnalytics(d, a), Ab = batterAnalytics(d, b);
  const na = playerNameOf(d, a), nb = playerNameOf(d, b);
  const rows: [string, any, any][] = [
    ['Matches', ca.matches, cb.matches], ['Runs', ca.runs, cb.runs], ['Highest', ca.highest, cb.highest], ['Average', ca.average, cb.average], ['Strike rate', ca.strikeRate, cb.strikeRate],
    ['50s / 100s', `${ca.fifties}/${ca.hundreds}`, `${cb.fifties}/${cb.hundreds}`], ['Boundary %', Aa.overall.boundaryPct, Ab.overall.boundaryPct], ['Dot %', Aa.overall.dotPct, Ab.overall.dotPct],
    ['Wickets', ca.wickets, cb.wickets], ['Economy', Ba.overall.econ, Bb.overall.econ], ['Bowling avg', Ba.overall.avg, Bb.overall.avg], ['Best', Ba.overall.best, Bb.overall.best],
    ['Catches', ca.catches, cb.catches], ['Run outs', ca.runOuts, cb.runOuts],
  ];
  const h1 = headToHead(d, a, b), h2 = headToHead(d, b, a);
  const body = `<h2>Career</h2>${table(['', na, nb], rows)}
    <h2>Head-to-head</h2>${table(['', 'Balls', 'Runs', 'Outs', 'SR'], [[`${na} batting v ${nb}`, h1.balls, h1.runs, h1.outs, h1.sr], [`${nb} batting v ${na}`, h2.balls, h2.runs, h2.outs, h2.sr]])}`;
  return { title: `${na} vs ${nb}`, summary: [`Runs: ${ca.runs} v ${cb.runs} · avg ${ca.average} v ${cb.average}`, `Wickets: ${ca.wickets} v ${cb.wickets} · econ ${Ba.overall.econ} v ${Bb.overall.econ}`], html: page(`${na} vs ${nb}`, 'Player comparison', body) };
}

// ---------- improvement (strengths & weaknesses for a player) ----------

const TIPS: Record<string, string> = {
  slowPP: 'Practise playing the new ball positively: drives through the off side and running hard early.',
  slowMiddle: 'Work on rotating strike against spin in the middle overs: singles into gaps, sweeps.',
  slowDeath: 'Range-hitting and power drills for the last overs; practise against yorkers and slower balls.',
  spin: 'Against spin: use your feet, sweep and reverse-sweep in the nets, read the bowler\'s hand.',
  pace: 'Against pace: short-ball and bowling-machine drills, a still head and a solid trigger movement.',
  dots: 'Too many dot balls: practise soft hands, dabs and quick singles to keep the scoreboard moving.',
  Caught: 'Often caught: pick the right ball to hit in the air and keep lofted shots along the ground when fielders are up.',
  Bowled: 'Often bowled: tighten defence on the stumps and play straighter.',
  LBW: 'Often LBW: watch the front-pad position and play straight balls with the bat, not the pad.',
  'Run Out': 'Often run out: call clearly and back up properly.',
  Stumped: 'Often stumped: be careful coming down the track against spin.',
  consistency: 'Big swings in scores: set a routine for the first 10 balls of each innings.',
  form: 'Form dipping: go back to basics in the nets and target time at the crease.',
  deathBowl: 'Expensive at the death: practise yorkers, wide yorkers and slower balls.',
  ppBowl: 'Expensive in the powerplay: hit a hard length and attack the stumps with the new ball.',
  dotsBowl: 'Few dot balls: bowl to your field and keep a tighter line and length.',
  boundaries: 'Too many boundaries conceded: vary pace and avoid length balls in the slot.',
};

export function improvementReport(d: CricketData, id: any): Report & { strengths: string[]; weaknesses: string[]; tips: string[] } {
  const A = batterAnalytics(d, id), B = bowlerAnalytics(d, id), c = playerProfile(d, id);
  const S: string[] = [], W: string[] = [], T = new Set<string>();
  const weak = (msg: string, tip: string) => { W.push(msg); if (TIPS[tip]) T.add(TIPS[tip]); };
  // Batting (needs 30+ balls)
  if (A.overall.balls >= 30) {
    const sr = num(A.overall.sr)!;
    for (const ph of A.byPhase) {
      const v = num(ph.sr);
      if (ph.balls < 18 || v == null) continue;
      if (v >= sr * 1.2) S.push(`Scores quickly in the ${ph.label.toLowerCase()} (SR ${ph.sr} vs ${A.overall.sr} overall)`);
      else if (v <= sr * 0.8) weak(`Slow in the ${ph.label.toLowerCase()} (SR ${ph.sr} vs ${A.overall.sr})`, ph.key === 'pp' ? 'slowPP' : ph.key === 'death' ? 'slowDeath' : 'slowMiddle');
    }
    const [pace, spin] = A.byStyle;
    const ps = num(pace.sr), ss = num(spin.sr);
    if (pace.balls >= 18 && spin.balls >= 18 && ps != null && ss != null) {
      if (ss < ps * 0.8) weak(`Less effective against spin (SR ${spin.sr} vs ${pace.sr} against pace)`, 'spin');
      else if (ps < ss * 0.8) weak(`Less effective against pace (SR ${pace.sr} vs ${spin.sr} against spin)`, 'pace');
      else S.push('Handles pace and spin equally well');
    }
    const dot = num(A.overall.dotPct);
    if (dot != null && dot >= 50) weak(`High dot-ball rate (${A.overall.dotPct}% of balls)`, 'dots');
    else if (dot != null && dot <= 30) S.push(`Rotates the strike well (only ${A.overall.dotPct}% dot balls)`);
    const bd = num(A.overall.boundaryPct);
    if (bd != null && bd >= 60) S.push(`Strong boundary hitter (${A.overall.boundaryPct}% of runs in 4s and 6s)`);
    const [first, chase] = A.byInnings;
    const fa = num(first.avg), ca = num(chase.avg);
    if (first.innings >= 3 && chase.innings >= 3 && fa != null && ca != null && Math.abs(fa - ca) >= Math.max(8, fa * 0.3)) {
      if (ca > fa) S.push(`Better when chasing (avg ${chase.avg} vs ${first.avg})`); else W.push(`Less effective when chasing (avg ${chase.avg} vs ${first.avg} batting first)`);
    }
    if (A.form.consistency != null && A.form.consistency < 45) weak(`Inconsistent scores (consistency ${A.form.consistency}/100)`, 'consistency');
    else if (A.form.consistency != null && A.form.consistency >= 75) S.push(`Very consistent (consistency ${A.form.consistency}/100)`);
    if (A.form.trend === 'down') weak('Form dipping over the last few innings', 'form');
    if (A.form.trend === 'up') S.push('In form: recent scores are rising');
  }
  // How they get out
  const outs: Record<string, number> = {};
  for (const b of d.scores) if (String(b.wicket) === 'Yes' && String(b.player_out || b.striker) === String(id) && Number(b.innings || 1) < 3) outs[String(b.wicket_type)] = (outs[String(b.wicket_type)] ?? 0) + 1;
  const totalOuts = Object.values(outs).reduce((a, b) => a + b, 0);
  const [topOut, topN] = Object.entries(outs).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (totalOuts >= 4 && topN / totalOuts >= 0.4) weak(`Usually out ${topOut.toLowerCase()} (${Math.round((topN / totalOuts) * 100)}% of dismissals)`, topOut);
  // Bowling (needs 60+ balls)
  if (B.overall.balls >= 60) {
    const ec = num(B.overall.econ)!;
    for (const ph of B.byPhase) {
      const v = num(ph.econ);
      if (ph.balls < 18 || v == null) continue;
      if (v <= ec * 0.85) S.push(`Economical in the ${ph.label.toLowerCase()} (econ ${ph.econ})`);
      else if (v >= ec * 1.15) weak(`Expensive in the ${ph.label.toLowerCase()} (econ ${ph.econ} vs ${B.overall.econ})`, ph.key === 'death' ? 'deathBowl' : 'ppBowl');
    }
    const dp = num(B.overall.dotPct);
    if (dp != null && dp >= 45) S.push(`Builds pressure (${B.overall.dotPct}% dot balls)`);
    else if (dp != null && dp <= 30) weak(`Few dot balls (${B.overall.dotPct}%)`, 'dotsBowl');
    const srb = num(B.overall.sr);
    if (srb != null && srb <= 18) S.push(`Wicket-taker: a wicket every ${B.overall.sr} balls`);
  }
  if (c.matches >= 5 && (c.catches + c.runOuts + c.stumpings) / c.matches >= 0.6) S.push('Valuable in the field');
  const tips = [...T];
  const body = `<h2>Strengths</h2>${list(S, 'good')}<h2>Areas to improve</h2>${list(W, 'bad')}<h2>Suggested practice</h2>${list(tips)}
    <p class="muted">Based on ${A.overall.balls} balls faced and ${B.overall.balls} balls bowled. Small samples are skipped (30 balls batting, 60 bowling).</p>`;
  const name = playerNameOf(d, id);
  return { title: `${name} — improvement report`, summary: [`${S.length} strengths · ${W.length} areas to improve`, W[0] ? `Top priority: ${W[0]}` : S[0] ? `Best: ${S[0]}` : 'Needs more matches'], html: page(`${name} — improvement report`, 'Strengths, weaknesses and what to practise', body), strengths: S, weaknesses: W, tips };
}

// ---------- scouting (long-term performance and consistency) ----------

export function scoutingReport(d: CricketData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id));
  const A = batterAnalytics(d, id), B = bowlerAnalytics(d, id), c = playerProfile(d, id);
  // Season by season
  const years = [...new Set([...A.innings.map((i) => year(i.date)), ...B.spells.map((s) => year(s.date))].filter((y) => /^\d{4}$/.test(y)))].sort();
  const seasons = years.map((y) => {
    const ai = A.innings.filter((i) => year(i.date) === y), bs = B.spells.filter((s) => year(s.date) === y);
    const runs = ai.reduce((s, i) => s + i.runs, 0), outs = ai.filter((i) => i.out).length, balls = ai.reduce((s, i) => s + i.balls, 0);
    const wk = bs.reduce((s, x) => s + x.wkts, 0), bb = bs.reduce((s, x) => s + x.balls, 0), rc = bs.reduce((s, x) => s + x.runs, 0);
    return [y, ai.length, runs, outs ? (runs / outs).toFixed(1) : NA, balls ? ((runs / balls) * 100).toFixed(1) : NA, wk, bb ? ((rc * 6) / bb).toFixed(2) : NA];
  });
  // Ratings: percentile among players with enough data
  const lb = leaderboard(d);
  const batIdx = (r: any) => (r.matches ? (r.runs / r.matches) * (r.balls ? r.runs / r.balls : 0) : 0);
  const bowlIdx = (r: any) => (r.matches && r.bowlBalls ? (r.wickets / r.matches) * (6 / Math.max(3, r.econ)) * 10 : 0);
  const pct = (pool: any[], f: (r: any) => number, me: any) => (pool.length > 1 && me ? Math.round((pool.filter((r) => f(r) < f(me)).length / (pool.length - 1)) * 100) : null);
  const meRow = lb.find((r) => r.id === String(id));
  const batPool = lb.filter((r) => r.balls >= 30 && r.matches >= 3), bowlPool = lb.filter((r) => r.bowlBalls >= 60 && r.matches >= 3);
  const batRating = meRow && batPool.includes(meRow) ? pct(batPool, batIdx, meRow) : null;
  const bowlRating = meRow && bowlPool.includes(meRow) ? pct(bowlPool, bowlIdx, meRow) : null;
  const grade = (v: number | null) => (v == null ? '–' : v >= 85 ? 'A' : v >= 65 ? 'B' : v >= 40 ? 'C' : 'D');
  // Role profile
  const bestPos = [...A.byPosition].sort((a, b) => b.innings - a.innings)[0];
  const pos = bestPos ? Number(bestPos.key) : 0;
  const role = pos ? (pos <= 2 ? 'Opener' : pos <= 4 ? 'Top order' : pos <= 7 ? 'Middle order / finisher' : 'Lower order') : '–';
  const bestPhase = [...A.byPhase].filter((r) => r.balls >= 18).sort((a, b) => Number(b.sr) - Number(a.sr))[0];
  const bowlPhase = [...B.byPhase].filter((r) => r.balls >= 18).sort((a, b) => Number(a.econ) - Number(b.econ))[0];
  const body = `
    ${kv([['Batting rating', batRating != null ? `${batRating}/100 (${grade(batRating)})` : 'Not enough data'], ['Bowling rating', bowlRating != null ? `${bowlRating}/100 (${grade(bowlRating)})` : 'Not enough data'], ['Consistency', A.form.consistency != null ? `${A.form.consistency}/100` : '–'], ['Form', A.form.trend ?? '–']])}
    <h2>Profile</h2>${list([`Role: ${roleLabel(p?.role) || '–'} · usually bats ${role}${pos ? ` (#${pos})` : ''}`, bestPhase ? `Most dangerous in the ${bestPhase.label.toLowerCase()} (SR ${bestPhase.sr})` : 'Phase strengths need more data', bowlPhase ? `Best bowling phase: ${bowlPhase.label.toLowerCase()} (econ ${bowlPhase.econ})` : '', `Batting style: ${p?.batting_style || '–'} · bowling: ${bowlingText(p) || '–'}`].filter(Boolean))}
    <h2>Career</h2>${kv([['Matches', c.matches], ['Runs', c.runs], ['Average', c.average], ['Strike rate', c.strikeRate], ['Wickets', c.wickets], ['Economy', c.economy], ['Catches', c.catches]])}
    <h2>Season by season</h2>${table(['Season', 'Inns', 'Runs', 'Avg', 'SR', 'Wkts', 'Econ'], seasons)}
    <h2>Recent form (last 10 innings)</h2><p>${esc(A.form.last.map((i) => `${i.runs}${i.notOut ? '*' : ''}`).join('  ') || '–')}</p>
    <p class="muted">Ratings are percentiles among SportsHub players with at least 3 matches (30 balls faced / 60 bowled): 100 = best.</p>`;
  const name = p?.player_name ?? String(id);
  return {
    title: `${name} — scouting report`,
    summary: [`Batting ${batRating != null ? `${batRating}/100 (${grade(batRating)})` : '–'} · bowling ${bowlRating != null ? `${bowlRating}/100 (${grade(bowlRating)})` : '–'}`, `${role}${bestPhase ? ` · best in the ${bestPhase.label.toLowerCase()}` : ''}`, `${years.length} season${years.length === 1 ? '' : 's'} of data`],
    html: page(`${name} — scouting report`, `${playerCode(id)} · long-term performance and consistency`, body),
  };
}

export type { MatchSummary };
