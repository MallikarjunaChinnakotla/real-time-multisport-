/**
 * Cricket projected score & win probability — plain maths, no ML model or training data.
 * (Python twin: sports/cricket_prediction.py — keep the constants in sync.)
 *
 * Idea (the same one behind Duckworth–Lewis): a batting side has two resources,
 * OVERS LEFT and WICKETS IN HAND. How many runs can still come depends on both:
 *
 *   Z(u, w) = g(w) · (1 − e^(−K·u / g(w)))       u = overs left, w = wickets lost
 *
 *   g(w) = share of scoring capacity left with w wickets down (1 → 0 as wickets fall).
 *   Few overs left  → overs are the limit:   Z ≈ K·u   (wickets hardly matter)
 *   Lots of overs   → wickets are the limit: Z → g(w)  (losing wickets hurts a lot)
 *
 * Dividing by Z(full innings, 0 wickets) gives "resources left" as a fraction 0..1.
 */

const K = 0.035; // resource used per over with all 10 wickets in hand
const WICKET_CURVE = 1.2; // >1: the last few wickets add little
const PRIOR = 0.15; // weight of "average team" pace, in resource units (~first 3 overs of a T20)
const SPREAD = 0.18; // typical ± of a full innings total, as a share of it (~±29 on 160)

const g = (wicketsLost: number) => Math.pow(Math.max(0, 10 - wicketsLost) / 10, WICKET_CURVE);
const z = (oversLeft: number, wicketsLost: number) => {
  const cap = g(wicketsLost);
  return cap === 0 ? 0 : cap * (1 - Math.exp((-K * oversLeft) / cap));
};

/** Fraction (0..1) of a full innings' scoring resources still available. */
export function resourceLeft(oversLeft: number, wicketsLost: number, totalOvers: number) {
  if (wicketsLost >= 10 || oversLeft <= 0) return 0;
  return Math.min(1, z(oversLeft, wicketsLost) / z(totalOvers, 0));
}

/** Typical first-innings total for the format (used before a team has shown its own pace). */
export const parTotal = (totalOvers: number) =>
  totalOvers * (totalOvers <= 10 ? 9.5 : totalOvers <= 20 ? 8 : 5.6);

/**
 * Runs this team would make in a full innings at its current pace.
 * Early on, few balls = noisy, so it's blended with `baseline`; the blend fades as the innings goes on.
 */
const fullInningsPace = (runs: number, resourceUsed: number, baseline: number) =>
  (runs + baseline * PRIOR) / (resourceUsed + PRIOR);

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, error < 1e-7). */
function phi(x: number) {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

export type InningsNow = { runs: number; wickets: number; balls: number; totalOvers: number };

/** Projected final total for the side batting now, with a likely range (±1 standard deviation). */
export function projectScore(now: InningsNow, baseline = parTotal(now.totalOvers)) {
  const left = resourceLeft((now.totalOvers * 6 - now.balls) / 6, now.wickets, now.totalOvers);
  const pace = fullInningsPace(now.runs, 1 - left, baseline);
  const more = pace * left;
  const sd = SPREAD * pace * Math.sqrt(left);
  return {
    projected: Math.round(now.runs + more),
    low: Math.round(now.runs + Math.max(0, more - sd)),
    high: Math.round(now.runs + more + sd),
    expectedMore: more,
    sd,
    resourceLeft: left,
  };
}

/** First innings: chance (0..1) that the team batting first wins. */
export function winProbabilityFirstInnings(now: InningsNow) {
  const par = parTotal(now.totalOvers);
  const p = projectScore(now, par);
  // Chasing side's expected total: format par, nudged by how the pitch is playing so far.
  const chaseMean = 0.7 * par + 0.3 * p.projected;
  const chaseSd = SPREAD * chaseMean;
  return phi((p.projected - chaseMean) / Math.sqrt(p.sd * p.sd + chaseSd * chaseSd));
}

/** Second innings: chance (0..1) that the chasing team reaches the target. */
export function winProbabilityChase(now: InningsNow, target: number, firstInningsTotal: number) {
  const need = target - now.runs;
  if (need <= 0) return 1;
  const left = resourceLeft((now.totalOvers * 6 - now.balls) / 6, now.wickets, now.totalOvers);
  if (left === 0) return 0;
  // The first-innings score tells us how the pitch plays; blend it with format par.
  const baseline = 0.5 * parTotal(now.totalOvers) + 0.5 * firstInningsTotal;
  const pace = fullInningsPace(now.runs, 1 - left, baseline);
  const mean = pace * left;
  const sd = Math.max(1, SPREAD * pace * Math.sqrt(left));
  return 1 - phi((need - 0.5 - mean) / sd); // P(runs still to come ≥ need)
}
