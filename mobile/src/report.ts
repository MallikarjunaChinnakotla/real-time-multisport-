/** Printable match report (HTML → PDF with expo-print): result, full scorecards, fall of wickets, partnerships, overs, awards. */
import { matchGraphs } from './analytics';
import type { CricketData, MatchSummary } from './cricketData';
import { dismissalOf, firstBattingId, matchAwards, playerNameOf, resultText, scoreText, teamNameOf } from './cricketData';
import { cricketFigures, econ, matchRules, overs, partnerships } from './scoring';
import { same } from './api';

const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const sr = (r: number, b: number) => (b ? ((r / b) * 100).toFixed(1) : '–');

export function matchReportHtml(d: CricketData, s: MatchSummary) {
  const m = s.match;
  const balls = d.scores.filter((b) => same(b.match_id, m.match_id));
  const R = matchRules(m);
  const name = (id: any) => playerNameOf(d, id);
  const first = firstBattingId(balls, m);
  const aw = matchAwards(d, s);
  const tour = d.tournaments.find((t) => same(t.tournament_id, m.tournament_id));

  const inningsBlocks: { title: string; list: any[] }[] = [
    { title: `${teamNameOf(d, s.first.id)} innings`, list: balls.filter((b) => Number(b.innings) < 3 && same(b.batting_team, s.first.id)) },
    { title: `${teamNameOf(d, s.second.id)} innings`, list: balls.filter((b) => Number(b.innings) < 3 && same(b.batting_team, s.second.id)) },
  ];
  const soInns = [...new Set(balls.filter((b) => Number(b.innings) >= 3).map((b) => Number(b.innings)))].sort((a, b) => a - b);
  soInns.forEach((n) => {
    const list = balls.filter((b) => Number(b.innings) === n);
    inningsBlocks.push({ title: `Super Over ${Math.floor((n - 1) / 2)} · ${teamNameOf(d, list.find((b) => b.extra_type !== 'penalty_field')?.batting_team ?? list[0]?.batting_team)}`, list });
  });

  const card = ({ title, list }: { title: string; list: any[] }) => {
    if (!list.length) return '';
    const f = cricketFigures(list);
    const { fow, parts } = partnerships(list, R.bpo);
    let runs = 0, wk = 0, legal = 0;
    list.forEach((b) => { runs += (Number(b.runs_bat) || 0) + (Number(b.extra_runs) || 0); if (String(b.wicket) === 'Yes') wk++; if (String(b.counts_as_ball) === 'Yes') legal++; });
    const ex = f.extrasBy;
    return `
      <h2>${esc(title)} <span class="tot">${runs}/${wk} (${overs(legal, R.bpo)} ov)</span></h2>
      <table><tr><th class="l">Batter</th><th class="l">Dismissal</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>
      ${f.batOrder.map((id) => { const b = f.bat[id]; return `<tr><td class="l"><b>${esc(name(id))}</b></td><td class="l muted">${esc(dismissalOf(list, id, name))}</td><td>${b.runs}</td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td><td>${sr(b.runs, b.balls)}</td></tr>`; }).join('')}
      <tr><td class="l" colspan="2">Extras (b ${ex.b}, lb ${ex.lb}, w ${ex.w}, nb ${ex.nb}, p ${ex.p})</td><td>${f.extras}</td><td colspan="4"></td></tr>
      </table>
      ${fow.length ? `<p class="muted"><b>Fall of wickets:</b> ${fow.map((w) => `${w.wicket}-${w.score} (${esc(name(w.out))}, ${w.over})`).join(', ')}</p>` : ''}
      ${parts.length ? `<p class="muted"><b>Partnerships:</b> ${parts.map((p, i) => `${i + 1}) ${esc(name(p.a))} & ${esc(name(p.b))} ${p.runs} (${p.balls})`).join(' · ')}</p>` : ''}
      <table><tr><th class="l">Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr>
      ${f.bowlOrder.map((id) => { const b = f.bowl[id]; return `<tr><td class="l">${esc(name(id))}</td><td>${overs(b.balls, R.bpo)}</td><td>${b.maidens}</td><td>${b.runs}</td><td>${b.wickets}</td><td>${econ(b.runs, b.balls, R.bpo)}</td></tr>`; }).join('')}
      </table>
      ${Object.keys(f.field).length ? `<table><tr><th class="l">Fielding</th><th>Catches</th><th>Stumpings</th><th>Run outs</th></tr>${Object.entries(f.field).map(([id, x]) => `<tr><td class="l">${esc(name(id))}</td><td>${x.catches}</td><td>${x.stumpings}</td><td>${x.runOuts}</td></tr>`).join('')}</table>` : ''}`;
  };

  const graphs = matchGraphs(balls, m, first);
  const oversTable = graphs.some((g) => g.perOver.length)
    ? `<h2>Over by over</h2><table><tr><th class="l">Over</th>${graphs.map((g) => `<th>${esc(teamNameOf(d, g.team))}</th>`).join('')}</tr>
       ${Array.from({ length: Math.max(...graphs.map((g) => g.perOver.length)) }, (_, i) => `<tr><td class="l">${i + 1}</td>${graphs.map((g) => { const o = g.perOver[i]; return `<td>${o ? `${o.runs}${o.wkts ? ` (${o.wkts}w)` : ''} · ${g.cumulative[i + 1]}` : ''}</td>`; }).join('')}</tr>`).join('')}</table>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#0F172A;padding:24px;font-size:12px}
    h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #16784A;padding-bottom:4px}
    .tot{float:right;color:#16784A}.muted{color:#475569}.res{background:#E8F3EC;color:#16784A;font-weight:bold;padding:10px 12px;border-radius:8px;font-size:15px;margin:10px 0}
    table{width:100%;border-collapse:collapse;margin:6px 0}th,td{padding:5px 6px;border-bottom:1px solid #E2E8F0;text-align:right}th{background:#F1F5F9;font-size:11px}.l{text-align:left}
    .row{display:flex;gap:24px}.brand{margin-top:28px;color:#94A3B8;font-size:10px;text-align:right;letter-spacing:1px}
  </style></head><body>
    <h1>${esc(s.first.name)} vs ${esc(s.second.name)}</h1>
    <div class="muted">${esc([tour?.tournament_name, m.ko_name, `Match ${m.match_id}`, m.match_date, m.match_time, m.venue].filter(Boolean).join(' · '))}</div>
    <div class="res">${esc(resultText(d, s))}</div>
    <div class="row"><div><b>${esc(s.first.name)}</b> ${scoreText(s.first)} (${overs(s.first.balls, R.bpo)} ov)</div><div><b>${esc(s.second.name)}</b> ${scoreText(s.second)} (${overs(s.second.balls, R.bpo)} ov)</div></div>
    ${s.toss ? `<p class="muted">${esc(s.toss)}</p>` : ''}
    ${aw.potm ? `<p><b>Player of the Match:</b> ${esc(aw.potm.name)}${aw.potmOfficial ? '' : ' (suggested)'}</p>` : ''}
    ${m.umpire1 || m.umpire2 || m.scorer ? `<p class="muted">${esc([m.umpire1 || m.umpire2 ? `Umpires: ${[m.umpire1, m.umpire2].filter(Boolean).join(', ')}` : '', m.scorer ? `Scorer: ${m.scorer}` : ''].filter(Boolean).join(' · '))}</p>` : ''}
    ${inningsBlocks.map(card).join('')}
    ${oversTable}
    <div class="brand">SPORTSHUB · generated ${esc(new Date().toLocaleString())}</div>
  </body></html>`;
}

/** Plain-text scorecard (for sharing as a message). */
export function matchReportText(d: CricketData, s: MatchSummary) {
  const balls = d.scores.filter((b) => same(b.match_id, s.match.match_id) && Number(b.innings) < 3);
  const name = (id: any) => playerNameOf(d, id);
  const L = [`${s.first.name} ${scoreText(s.first)} vs ${s.second.name} ${scoreText(s.second)}`, resultText(d, s)];
  for (const side of [s.first, s.second]) {
    const list = balls.filter((b) => same(b.batting_team, side.id));
    if (!list.length) continue;
    const f = cricketFigures(list);
    L.push('', `${side.name} ${scoreText(side)}`);
    f.batOrder.forEach((id) => L.push(`${name(id)} ${f.bat[id].runs} (${f.bat[id].balls}) — ${dismissalOf(list, id, name)}`));
    const top = f.bowlOrder.map((id) => ({ id, ...f.bowl[id] })).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3);
    if (top.length) L.push(`Bowling: ${top.map((b) => `${name(b.id)} ${b.wickets}/${b.runs}`).join(', ')}`);
  }
  const aw = matchAwards(d, s);
  if (aw.potm) L.push('', `Player of the Match: ${aw.potm.name}`);
  L.push('', 'Shared from SportsHub');
  return L.join('\n');
}
