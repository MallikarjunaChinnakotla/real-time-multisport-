/** Kabaddi reports & insights (career, team, tournament, monthly / annual, comparison, improvement, scouting) → PDF. */
import { same } from './api';
import { esc, kv, list, page, table, type Report } from './insights';
import { kResultText, kSummary, kTeamName, milestones, pct, playerStats, totalPts, type KData } from './kabaddi';
import { kAchievements, kHeadToHead, kImprovement, kPlayerAnalytics, kRatings, kTeamAnalytics } from './kabaddiAnalytics';
import { allSummaries, byRecentK, kStandings } from './kabaddiData';
import { bracket, tournamentProgress, tourFormatLabel } from './tournament';

const nm = (d: KData, id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? String(id);
const kid = (id: any) => `KB-P-${String(Number(id) || id).padStart(5, '0')}`;
const zero = () => ({ raids: 0, successful: 0, empty: 0, unsuccessful: 0, raidPts: 0, touchPts: 0, bonusPts: 0, superRaids: 0, doOrDie: 0, doOrDieWon: 0, tacklePts: 0, tackles: 0, superTackles: 0, assists: 0, tackleFails: 0, timesOut: 0, greens: 0, yellows: 0, reds: 0, matches: new Set<string>() });

export function kCareerReport(d: KData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id));
  const s = playerStats(d)[String(id)] ?? zero(), ms = milestones(d, id), A = kPlayerAnalytics(d, id);
  const name = p?.player_name ?? String(id), m = s.matches.size;
  const body = `<h2>Profile</h2>${kv([['Player ID', kid(id)], ['Team', p ? kTeamName(d, p.team_id) : '–'], ['Role', p?.position || '–'], ['Mat position', p?.spot || '–']])}
    <h2>Career</h2>${kv([['Matches', m], ['Total points', totalPts(s)], ['Raid points', s.raidPts], ['Tackle points', s.tacklePts], ['Super 10s', ms.super10], ['High 5s', ms.high5]])}
    <h2>Raiding</h2>${kv([['Raids', s.raids], ['Successful', s.successful], ['Success %', pct(s.successful, s.raids)], ['Touch points', s.touchPts], ['Bonus points', s.bonusPts], ['Super raids', s.superRaids], ['Empty raids', s.empty], ['Caught', s.unsuccessful], ['Do-or-die', `${s.doOrDieWon}/${s.doOrDie}`]])}
    <h2>Defending</h2>${kv([['Tackle points', s.tacklePts], ['Successful tackles', s.tackles], ['Super tackles', s.superTackles], ['Assists', s.assists]])}
    <h3>By half</h3>${table(['', 'Raids', 'Success', 'Raid', 'Tackle'], A.byHalf.map((r) => [r.label, r.raids, r.success, r.raid, r.tackle]))}
    <h3>Against each opponent</h3>${table(['Opponent', 'Matches', 'Raid', 'Tackle', 'Per match'], A.byOpponent.map((r) => [r.label, r.matches, r.raid, r.tackle, r.perMatch]))}
    <h2>Achievements</h2>${list(kAchievements(d, id).map((a) => `${a.title}: ${a.detail}`))}
    <h2>Match by match</h2>${table(['Date', 'Raid pts', 'Tackle pts', 'Raids'], [...ms.games].reverse().map((g) => [g.date, g.raid, g.tackle, '']))}`;
  return { title: `${name} — career report`, summary: [`${m} matches · ${totalPts(s)} points (${s.raidPts} raid, ${s.tacklePts} tackle)`, `Raid success ${pct(s.successful, s.raids)} · ${ms.super10} Super 10s · ${ms.high5} High 5s`], html: page(`${name} — career report`, kid(id), body) };
}

export function kMatchReport(d: KData, matchId: any, html: (d: KData, s: any) => string): Report {
  const m = d.matches.find((x) => same(x.match_id, matchId));
  if (!m) return { title: 'Match report', summary: ['Match not found.'], html: '' };
  const s = kSummary(d, m);
  return { title: `${s.first.name} v ${s.second.name}`, summary: [`${s.first.score} – ${s.second.score} · ${kResultText(d, s)}`], html: html(d, s) };
}

export function kTeamReport(d: KData, id: any): Report {
  const t = d.teams.find((x) => same(x.team_id, id)), an = kTeamAnalytics(d, id);
  const sums = allSummaries(d).filter((s) => same(s.first.id, id) || same(s.second.id, id)).sort(byRecentK);
  const st = playerStats(d);
  const squad = d.players.filter((p) => same(p.team_id, id));
  const body = `<h2>Record</h2>${kv([['Matches', an.matches], ['Won', an.won], ['Raid success', an.raidSuccess], ['Tackle success', an.tackleSuccess], ['Avg raid pts', an.avgRaid], ['Avg tackle pts', an.avgTackle], ['All outs for / against', `${an.allOutFor} / ${an.allOutAgainst}`], ['Do-or-die', an.doOrDie]])}
    <h2>Strengths</h2>${list(an.strengths, 'good')}<h2>Weaknesses</h2>${list(an.weaknesses, 'bad')}
    <h2>Squad</h2>${table(['Player', 'Role', 'Matches', 'Raid', 'Tackle', 'Total'], squad.map((p) => { const x = st[String(p.player_id)] ?? zero(); return [p.player_name, p.position ?? '', x.matches.size, x.raidPts, x.tacklePts, totalPts(x)]; }).sort((a, b) => Number(b[5]) - Number(a[5])))}
    <h2>Matches</h2>${table(['Date', 'Match', 'Result'], sums.map((s) => [String(s.match.match_date ?? ''), `${s.first.name} ${s.first.score} – ${s.second.score} ${s.second.name}`, kResultText(d, s)]))}`;
  return { title: `${t?.team_name ?? 'Team'} — team report`, summary: [`${an.matches} matches · raid success ${an.raidSuccess} · tackle success ${an.tackleSuccess}`, an.strengths[0] ? `Strength: ${an.strengths[0]}` : '', an.weaknesses[0] ? `Weakness: ${an.weaknesses[0]}` : ''].filter(Boolean), html: page(`${t?.team_name ?? 'Team'} — team report`, 'Kabaddi', body) };
}

export function kTournamentReport(d: KData, id: any): Report {
  const t = d.tournaments.find((x) => same(x.tournament_id, id));
  if (!t) return { title: 'Tournament report', summary: ['Not found.'], html: '' };
  const sums = allSummaries(d), tf = (dd: any, tt: any, ss: any[]) => kStandings(dd, tt, ss);
  const tables = kStandings(d, t, sums), br = bracket(d as any, t, sums, tf), pr = tournamentProgress(d as any, t, sums, tf);
  const ids = new Set(d.matches.filter((m) => same(m.tournament_id, id)).map((m) => String(m.match_id)));
  const st = Object.entries(playerStats(d, (m) => ids.has(String(m.match_id))));
  const top = (f: (s: any) => number) => st.filter(([, s]) => f(s) > 0).sort((a, b) => f(b[1]) - f(a[1])).slice(0, 5);
  const mine = sums.filter((s) => same(s.match.tournament_id, id)).sort((a, b) => String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')));
  const body = `${kv([['Matches', `${pr.done}/${pr.total}`], ['Format', tourFormatLabel(t)], ['Champion', br.champion != null ? kTeamName(d, br.champion) : '–']])}
    ${tables.map((g) => `<h2>${esc(g.label)}</h2>${table(['Team', 'P', 'W', 'L', 'T', '+/-', 'Pts'], g.rows.map((r: any) => [r.name, r.played, r.won, r.lost, r.tied + r.nr, r.diff, r.points]))}`).join('')}
    <h2>Top raiders</h2>${table(['Player', 'Raid pts'], top((s) => s.raidPts).map(([pid, s]) => [nm(d, pid), s.raidPts]))}
    <h2>Top defenders</h2>${table(['Player', 'Tackle pts'], top((s) => s.tacklePts).map(([pid, s]) => [nm(d, pid), s.tacklePts]))}
    <h2>Fixtures & results</h2>${table(['Date', 'Match', 'Result'], mine.map((s) => [String(s.match.match_date ?? ''), `${s.match.ko_name ? `${s.match.ko_name}: ` : ''}${s.first.name} v ${s.second.name}`, s.status === 'upcoming' ? 'Not played' : `${s.first.score}–${s.second.score} · ${kResultText(d, s)}`]))}`;
  return { title: `${t.tournament_name} — tournament report`, summary: [`${pr.done} of ${pr.total} matches`, br.champion != null ? `Champions: ${kTeamName(d, br.champion)}` : tables[0]?.rows[0] ? `Top: ${tables[0].rows[0].name}` : ''].filter(Boolean), html: page(`${t.tournament_name} — tournament report`, 'Kabaddi', body) };
}

export function kPeriodReport(d: KData, period: string, scope: { kind: 'all' | 'team' | 'player'; id?: any }): Report {
  const keep = (m: any) => String(m.match_date ?? '').startsWith(period);
  const label = period.length === 4 ? `Annual report ${period}` : `Monthly report ${period}`;
  const sums = d.matches.filter(keep).map((m) => kSummary(d, m)).filter((s) => s.status === 'finished');
  let who = 'Everyone', body = '', summary: string[] = [];
  if (scope.kind === 'player') {
    who = nm(d, scope.id);
    const s = playerStats(d, keep)[String(scope.id)] ?? zero();
    body = kv([['Matches', s.matches.size], ['Total points', totalPts(s)], ['Raid points', s.raidPts], ['Tackle points', s.tacklePts], ['Raid success', pct(s.successful, s.raids)], ['Super raids', s.superRaids]]);
    summary = [`${totalPts(s)} points in ${s.matches.size} matches`];
  } else {
    const games = scope.kind === 'team' ? sums.filter((s) => same(s.first.id, scope.id) || same(s.second.id, scope.id)) : sums;
    if (scope.kind === 'team') who = kTeamName(d, scope.id);
    const squad = scope.kind === 'team' ? new Set(d.players.filter((p) => same(p.team_id, scope.id)).map((p) => String(p.player_id))) : null;
    const st = Object.entries(playerStats(d, keep)).filter(([pid]) => !squad || squad.has(pid));
    const top = (f: (s: any) => number) => st.filter(([, s]) => f(s) > 0).sort((a, b) => f(b[1]) - f(a[1])).slice(0, 5);
    body = `${kv([['Matches', games.length], ['Won', scope.kind === 'team' ? games.filter((s) => same(s.winnerId, scope.id)).length : '–']])}
      <h2>Top raiders</h2>${table(['Player', 'Raid pts'], top((s) => s.raidPts).map(([pid, s]) => [nm(d, pid), s.raidPts]))}
      <h2>Top defenders</h2>${table(['Player', 'Tackle pts'], top((s) => s.tacklePts).map(([pid, s]) => [nm(d, pid), s.tacklePts]))}
      <h2>Results</h2>${table(['Date', 'Match', 'Result'], games.map((s) => [String(s.match.match_date ?? ''), `${s.first.name} ${s.first.score} – ${s.second.score} ${s.second.name}`, kResultText(d, s)]))}`;
    summary = [`${games.length} completed matches`, top((s) => s.raidPts)[0] ? `Top raider: ${nm(d, top((s) => s.raidPts)[0][0])}` : ''].filter(Boolean);
  }
  if (!d.matches.some(keep)) summary = ['No matches in this period.'];
  return { title: `${label} — ${who}`, summary, html: page(label, who, body) };
}

export function kComparisonReport(d: KData, a: any, b: any): Report {
  const all = playerStats(d), sa = all[String(a)] ?? zero(), sb = all[String(b)] ?? zero(), ma = milestones(d, a), mb = milestones(d, b);
  const na = nm(d, a), nb = nm(d, b);
  const h1 = kHeadToHead(d, a, b), h2 = kHeadToHead(d, b, a);
  const body = `<h2>Career</h2>${table(['', na, nb], [['Matches', sa.matches.size, sb.matches.size], ['Total points', totalPts(sa), totalPts(sb)], ['Raid points', sa.raidPts, sb.raidPts], ['Raid success', pct(sa.successful, sa.raids), pct(sb.successful, sb.raids)], ['Super raids', sa.superRaids, sb.superRaids], ['Super 10s', ma.super10, mb.super10], ['Tackle points', sa.tacklePts, sb.tacklePts], ['Super tackles', sa.superTackles, sb.superTackles], ['High 5s', ma.high5, mb.high5]])}
    <h2>Head-to-head</h2>${table(['', 'Raids', 'Put out', 'Tackled'], [[`${na} raiding v ${nb}`, h1.raids, h1.touches, h1.tackled], [`${nb} raiding v ${na}`, h2.raids, h2.touches, h2.tackled]])}`;
  return { title: `${na} vs ${nb}`, summary: [`Points: ${totalPts(sa)} v ${totalPts(sb)}`], html: page(`${na} vs ${nb}`, 'Kabaddi player comparison', body) };
}

export function kImprovementReport(d: KData, id: any): Report & { strengths: string[]; weaknesses: string[] } {
  const r = kImprovement(d, id), name = nm(d, id);
  const body = `<h2>Strengths</h2>${list(r.strengths, 'good')}<h2>Areas to improve</h2>${list(r.weaknesses, 'bad')}<h2>Suggested practice</h2>${list(r.tips)}<p class="muted">Needs 15+ raids or 8+ tackles for most insights.</p>`;
  return { title: `${name} — improvement report`, summary: [`${r.strengths.length} strengths · ${r.weaknesses.length} areas to improve`], html: page(`${name} — improvement report`, 'Kabaddi', body), strengths: r.strengths, weaknesses: r.weaknesses };
}

export function kScoutingReport(d: KData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id)), A = kPlayerAnalytics(d, id), R = kRatings(d, id), s = playerStats(d)[String(id)] ?? zero();
  const years = [...new Set(A.games.map((g) => g.date.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort();
  const seasons = years.map((y) => { const g = A.games.filter((x) => x.date.startsWith(y)); const raids = g.reduce((a, x) => a + x.raids, 0), succ = g.reduce((a, x) => a + x.succ, 0); return [y, g.length, g.reduce((a, x) => a + x.raid, 0), pct(succ, raids), g.reduce((a, x) => a + x.tackle, 0)]; });
  const grade = (v: number | null) => (v == null ? '–' : v >= 85 ? 'A' : v >= 65 ? 'B' : v >= 40 ? 'C' : 'D');
  const role = s.raidPts > s.tacklePts * 2 ? 'Raider' : s.tacklePts > s.raidPts * 2 ? 'Defender' : 'All-rounder';
  const body = `${kv([['Raider rating', R.raider != null ? `${R.raider}/100 (${grade(R.raider)})` : 'Not enough data'], ['Defender rating', R.defender != null ? `${R.defender}/100 (${grade(R.defender)})` : 'Not enough data'], ['Consistency', A.form.consistency != null ? `${A.form.consistency}/100` : '–'], ['Form', A.form.trend ?? '–'], ['Plays as', `${role}${p?.spot ? ` · ${p.spot}` : ''}`]])}
    <h2>Season by season</h2>${table(['Season', 'Matches', 'Raid pts', 'Raid success', 'Tackle pts'], seasons)}
    <h2>Under pressure</h2>${table(['Situation', 'Raids', 'Success'], A.pressure.map((r) => [r.label, r.raids, r.success]))}
    <h2>Recent form (points per match)</h2><p>${esc(A.form.last.join('  ') || '–')}</p><p class="muted">Ratings: percentiles among players with 3+ matches (100 = best).</p>`;
  const name = p?.player_name ?? String(id);
  return { title: `${name} — scouting report`, summary: [`Raider ${R.raider ?? '–'}/100 · defender ${R.defender ?? '–'}/100`, `${role} · ${years.length} season(s)`], html: page(`${name} — scouting report`, 'Kabaddi', body) };
}

/** Per-match rows for one player (oldest first). */
function perMatch(d: KData, id: any) {
  return [...d.matches].sort((a, b) => String(a.match_date ?? '').localeCompare(String(b.match_date ?? '')))
    .map((m) => ({ m, s: playerStats({ ...d, matches: [m] })[String(id)] })).filter((r) => r.s);
}

/** Raider report: raid success, touch points, bonus points, super raids, do-or-die, match by match. */
export function kRaiderReport(d: KData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id));
  const s = playerStats(d)[String(id)] ?? zero(), ms = milestones(d, id), name = p?.player_name ?? String(id);
  const rows = perMatch(d, id).filter((r) => r.s.raids > 0);
  const body = `<h2>Raiding</h2>${kv([['Total raids', s.raids], ['Successful', s.successful], ['Unsuccessful', s.unsuccessful], ['Empty', s.empty], ['Raid success', pct(s.successful, s.raids)], ['Raid points', s.raidPts], ['Touch points', s.touchPts], ['Bonus points', s.bonusPts], ['Super raids', s.superRaids], ['Super 10s', ms.super10], ['Avg raid points', s.raids ? (s.raidPts / s.raids).toFixed(2) : '–'], ['Do-or-die success', s.doOrDie ? `${pct(s.doOrDieWon, s.doOrDie)} (${s.doOrDieWon}/${s.doOrDie})` : '–']])}
    <h2>Match by match</h2>${table(['Date', 'Opponent', 'Raids', 'Successful', 'Touch', 'Bonus', 'Raid pts'], rows.map(({ m, s: x }) => [String(m.match_date ?? ''), kTeamName(d, same(m.team1_id, p?.team_id) ? m.team2_id : m.team1_id), x.raids, x.successful, x.touchPts, x.bonusPts, x.raidPts]))}`;
  return { title: `${name} — raider report`, summary: [`${s.raids} raids · ${pct(s.successful, s.raids)} success · ${s.raidPts} raid points`, `${s.touchPts} touch + ${s.bonusPts} bonus · ${s.superRaids} super raids · ${ms.super10} Super 10s`], html: page(`${name} — raider report`, kid(id), body) };
}

/** Defender report: tackles, super tackles, success rate, High 5s, match by match. */
export function kDefenderReport(d: KData, id: any): Report {
  const p = d.players.find((x) => same(x.player_id, id));
  const s = playerStats(d)[String(id)] ?? zero(), ms = milestones(d, id), name = p?.player_name ?? String(id);
  const att = s.tackles + s.tackleFails, m = s.matches.size;
  const rows = perMatch(d, id).filter((r) => r.s.tackles + r.s.tackleFails > 0);
  const body = `<h2>Defending</h2>${kv([['Tackle attempts', att], ['Successful tackles', s.tackles], ['Unsuccessful tackles', s.tackleFails], ['Tackle success', pct(s.tackles, att)], ['Tackle points', s.tacklePts], ['Super tackles', s.superTackles], ['High 5s', ms.high5], ['Avg tackle points', m ? (s.tacklePts / m).toFixed(2) : '–'], ['Assists', s.assists], ['Cards (G/Y/R)', `${s.greens}/${s.yellows}/${s.reds}`]])}
    <h2>Match by match</h2>${table(['Date', 'Opponent', 'Attempts', 'Successful', 'Super', 'Tackle pts'], rows.map(({ m, s: x }) => [String(m.match_date ?? ''), kTeamName(d, same(m.team1_id, p?.team_id) ? m.team2_id : m.team1_id), x.tackles + x.tackleFails, x.tackles, x.superTackles, x.tacklePts]))}`;
  return { title: `${name} — defender report`, summary: [`${att} tackle attempts · ${pct(s.tackles, att)} success · ${s.tacklePts} tackle points`, `${s.superTackles} super tackles · ${ms.high5} High 5s · ${s.assists} assists`], html: page(`${name} — defender report`, kid(id), body) };
}

/** Turn a report's HTML (headings, key-value grids and tables) into CSV that Excel opens. */
export function reportCsv(r: Report) {
  const cell = (v: string) => { const t = v.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim(); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const out: string[] = [cell(r.title), ...r.summary.map(cell), ''];
  const re = /<h[23]>(.*?)<\/h[23]>|<table>(.*?)<\/table>|<div class="grid">(.*?)<\/div><\/div><\/div>/gs;
  let m: RegExpExecArray | null;
  while ((m = re.exec(r.html))) {
    if (m[1] != null) { out.push('', cell(m[1])); continue; }
    if (m[2] != null) { for (const tr of m[2].match(/<tr>.*?<\/tr>/gs) ?? []) out.push((tr.match(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs) ?? []).map((c) => cell(c)).join(',')); continue; }
    const grid = m[3] + '</div></div>';
    for (const c of grid.match(/<div class="cell">.*?<\/div><\/div>/gs) ?? []) {
      const v = /<div class="v">(.*?)<\/div>/s.exec(c)?.[1] ?? '', k = /<div class="k">(.*?)<\/div>/s.exec(c)?.[1] ?? '';
      out.push(`${cell(k)},${cell(v)}`);
    }
  }
  return out.join('\r\n');
}
