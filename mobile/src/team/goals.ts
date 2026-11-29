/**
 * Shared bits for the team sports: match status from the match row, player names, and the common shape of the
 * goal sports (football, hockey, handball). Each sport's own file (src/football.ts …) has its engine, stats and texts.
 */
import { same } from '../api';
import { yes, type RuleField, type SportRules } from './core';

export const base = (match: any) => ({
  finished: yes(match?.finished) || yes(match?.abandoned) || (yes(match?.walkover) && match?.walkover_winner != null),
  abandoned: yes(match?.abandoned), walkover: yes(match?.walkover) && match?.walkover_winner != null,
});
export const pname = (d: { players: any[] }, id: any) => d.players.find((p) => same(p.player_id, id))?.player_name ?? '';

export type GoalCfg = {
  id: string; name: string; periods: number; periodName: string; minutesDef: string; etDef: string; etMinutes: string; soName: string;
  positions: string[]; onField: number; squadMin: number; squadMax: number; win: number; draw: number;
};

/** Period length and "if level in a knockout" settings shared by the goal sports. */
export const goalRules = (c: GoalCfg): RuleField[] => [
  { key: 'period_minutes', label: `Minutes per ${c.periodName}`, def: c.minutesDef, numeric: true },
  { key: 'extra_time', label: 'If level in a knockout', def: c.etDef, options: [['none', 'Draw stands (league)'], ['et_so', `Extra time (${c.etMinutes}), then ${c.soName.toLowerCase()}`], ['so', `${c.soName} straight away`]] },
];

/** A goal sport: the shared settings (rules, win / draw points, goals for and against) plus the sport's own engine and texts. */
export function goalSport(c: GoalCfg, own: Pick<SportRules, 'state' | 'rulesSummary' | 'tableNote' | 'stats'> & Partial<SportRules>): SportRules {
  return {
    id: c.id, name: c.name, unit: 'goals', positions: c.positions, onField: c.onField, squadMin: c.squadMin, squadMax: c.squadMax,
    rules: goalRules(c), draws: true,
    tablePoints: (s, side) => (s.winnerId == null ? c.draw : same(s.winnerId, side === 'a' ? s.first.id : s.second.id) ? c.win : 0),
    forAgainst: (s, side) => (side === 'a' ? [s.first.score, s.second.score] : [s.second.score, s.first.score]),
    ...own,
  };
}
