export type ScoreEvent = {
  type: string;
  label: string;
  points: number;
  /** false = no player picker (e.g. timeout, table-tennis point) */
  player?: boolean;
  /** points go to the other team (own goal) */
  toOpponent?: boolean;
  big?: boolean;
};

export type Sport = {
  id: string;
  name: string;
  icon: string;
  period: string;
  periods: number;
  clock: boolean;
  /** 'plain' stores event_type as the type; 'labelled' as "Label - Player" (matches the web app) */
  format: 'plain' | 'labelled';
  events: ScoreEvent[];
};

const cards: ScoreEvent[] = [
  { type: 'yellow_card', label: 'Yellow Card', points: 0 },
  { type: 'red_card', label: 'Red Card', points: 0 },
];

export const SPORTS: Sport[] = [
  { id: 'cricket', name: 'Cricket', icon: '🏏', period: 'Innings', periods: 2, clock: false, format: 'plain', events: [] },
  {
    id: 'football', name: 'Football', icon: '⚽', period: 'Half', periods: 2, clock: true, format: 'plain',
    events: [
      { type: 'goal', label: 'Goal', points: 1, big: true },
      { type: 'own_goal', label: 'Own Goal', points: 1, toOpponent: true },
      ...cards,
    ],
  },
  {
    id: 'basketball', name: 'Basketball', icon: '🏀', period: 'Quarter', periods: 4, clock: true, format: 'labelled',
    events: [
      { type: 'free_throw', label: '1 PT', points: 1, big: true },
      { type: 'field_goal', label: '2 PT', points: 2, big: true },
      { type: 'three_pointer', label: '3 PT', points: 3, big: true },
      { type: 'foul', label: 'Foul', points: 0 },
      { type: 'timeout', label: 'Timeout', points: 0, player: false },
    ],
  },
  {
    id: 'volleyball', name: 'Volleyball', icon: '🏐', period: 'Set', periods: 5, clock: false, format: 'labelled',
    events: [
      { type: 'point', label: 'Point', points: 1, big: true },
      { type: 'spike', label: 'Spike Kill', points: 1 },
      { type: 'block', label: 'Block', points: 1 },
      { type: 'ace', label: 'Service Ace', points: 1 },
    ],
  },
  {
    id: 'kabaddi', name: 'Kabaddi', icon: '🤼', period: 'Half', periods: 2, clock: true, format: 'labelled',
    events: [
      { type: 'raid_1', label: 'Raid Point', points: 1, big: true },
      { type: 'raid_2', label: 'Raid Point x2', points: 2 },
      { type: 'raid_3', label: 'Raid Point x3', points: 3 },
      { type: 'tackle', label: 'Tackle Point', points: 1, big: true },
      { type: 'super_tackle', label: 'Super Tackle', points: 2 },
      { type: 'bonus', label: 'Bonus Point', points: 1 },
      { type: 'all_out', label: 'All Out', points: 2, player: false },
      { type: 'empty_raid', label: 'Empty Raid', points: 0 },
      { type: 'green_card', label: 'Green Card', points: 0 },
      ...cards,
    ],
  },
  {
    id: 'handball', name: 'Handball', icon: '🤾', period: 'Half', periods: 2, clock: true, format: 'labelled',
    events: [
      { type: 'goal', label: 'Goal', points: 1, big: true },
      { type: 'save', label: 'Save', points: 0 },
      { type: 'turnover', label: 'Turnover', points: 0 },
      { type: 'two_min_suspension', label: '2 Min', points: 0 },
      ...cards,
      { type: 'timeout', label: 'Timeout', points: 0, player: false },
    ],
  },
  {
    id: 'badminton', name: 'Badminton', icon: '🏸', period: 'Game', periods: 3, clock: false, format: 'plain',
    events: [{ type: 'point', label: 'Point', points: 1, player: false, big: true }],
  },
  {
    id: 'hockey', name: 'Hockey', icon: '🏑', period: 'Period', periods: 3, clock: true, format: 'labelled',
    events: [
      { type: 'goal', label: 'Goal', points: 1, big: true },
      { type: 'penalty_minor', label: 'Minor (2 min)', points: 0 },
      { type: 'penalty_major', label: 'Major (5 min)', points: 0 },
      { type: 'penalty_misconduct', label: 'Misconduct (10 min)', points: 0 },
    ],
  },
  {
    id: 'softball', name: 'Softball', icon: '🥎', period: 'Inning', periods: 7, clock: false, format: 'labelled',
    events: [
      { type: 'run', label: 'Run', points: 1, big: true },
      { type: 'home_run', label: 'Home Run', points: 1, big: true },
      { type: 'single', label: 'Single', points: 0 },
      { type: 'double', label: 'Double', points: 0 },
      { type: 'triple', label: 'Triple', points: 0 },
      { type: 'walk', label: 'Walk', points: 0 },
      { type: 'strikeout', label: 'Strikeout', points: 0 },
      { type: 'out', label: 'Out', points: 0, player: false },
    ],
  },
];

export const isOwnGoal = (e: any) => String(e.event_type ?? '').toLowerCase().startsWith('own');
