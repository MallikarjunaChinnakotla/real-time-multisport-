/** Registry of the team sports. Each sport's rules live in its own file (src/football.ts, src/basketball.ts …). */
import { BASKETBALL } from '../basketball';
import { FOOTBALL } from '../football';
import { HANDBALL } from '../handball';
import { HOCKEY } from '../hockey';
import { SOFTBALL } from '../softball';
import { VOLLEYBALL } from '../volleyball';
import type { SportRules } from './core';

export { BASKETBALL, FOOTBALL, HANDBALL, HOCKEY, SOFTBALL, VOLLEYBALL };
export { PA_RESULTS } from '../softball';
export const TEAM_SPORTS: Record<string, SportRules> = { football: FOOTBALL, hockey: HOCKEY, handball: HANDBALL, basketball: BASKETBALL, volleyball: VOLLEYBALL, softball: SOFTBALL };
