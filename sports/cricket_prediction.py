"""
Cricket projected score & win probability - plain maths, no ML model or training data.
(TypeScript twin: mobile/src/prediction.ts - keep the constants in sync.)

Idea (the same one behind Duckworth-Lewis): a batting side has two resources,
OVERS LEFT and WICKETS IN HAND. How many runs can still come depends on both:

    Z(u, w) = g(w) * (1 - exp(-K * u / g(w)))      u = overs left, w = wickets lost

    g(w) = share of scoring capacity left with w wickets down (1 -> 0 as wickets fall).
    Few overs left -> overs are the limit:   Z ~ K * u   (wickets hardly matter)
    Lots of overs  -> wickets are the limit: Z -> g(w)   (losing wickets hurts a lot)

Dividing by Z(full innings, 0 wickets) gives "resources left" as a fraction 0..1.
"""
import math

K = 0.035          # resource used per over with all 10 wickets in hand
WICKET_CURVE = 1.2  # >1: the last few wickets add little
PRIOR = 0.15       # weight of "average team" pace, in resource units (~first 3 overs of a T20)
SPREAD = 0.18      # typical +/- of a full innings total, as a share of it (~+/-29 on 160)


def _g(wickets_lost):
    return (max(0, 10 - wickets_lost) / 10) ** WICKET_CURVE


def _z(overs_left, wickets_lost):
    cap = _g(wickets_lost)
    return 0.0 if cap == 0 else cap * (1 - math.exp(-K * overs_left / cap))


def resource_left(overs_left, wickets_lost, total_overs):
    """Fraction (0..1) of a full innings' scoring resources still available."""
    if wickets_lost >= 10 or overs_left <= 0:
        return 0.0
    return min(1.0, _z(overs_left, wickets_lost) / _z(total_overs, 0))


def par_total(total_overs):
    """Typical first-innings total for the format."""
    rate = 9.5 if total_overs <= 10 else 8 if total_overs <= 20 else 5.6
    return total_overs * rate


def _full_innings_pace(runs, resource_used, baseline):
    """Runs for a full innings at the current pace, blended with `baseline` while the sample is small."""
    return (runs + baseline * PRIOR) / (resource_used + PRIOR)


def _phi(x):
    """Standard normal CDF."""
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def project_score(runs, wickets, balls, total_overs, baseline=None):
    """Projected final total with a likely range (+/- 1 standard deviation)."""
    baseline = par_total(total_overs) if baseline is None else baseline
    left = resource_left((total_overs * 6 - balls) / 6, wickets, total_overs)
    pace = _full_innings_pace(runs, 1 - left, baseline)
    more = pace * left
    sd = SPREAD * pace * math.sqrt(left)
    return {
        "projected": round(runs + more),
        "low": round(runs + max(0, more - sd)),
        "high": round(runs + more + sd),
        "sd": sd,
        "resource_left": left,
    }


def win_probability_first_innings(runs, wickets, balls, total_overs):
    """First innings: chance (0..1) that the team batting first wins."""
    par = par_total(total_overs)
    p = project_score(runs, wickets, balls, total_overs, par)
    chase_mean = 0.7 * par + 0.3 * p["projected"]  # par, nudged by how the pitch is playing
    chase_sd = SPREAD * chase_mean
    return _phi((p["projected"] - chase_mean) / math.sqrt(p["sd"] ** 2 + chase_sd ** 2))


def win_probability_chase(runs, wickets, balls, total_overs, target, first_innings_total):
    """Second innings: chance (0..1) that the chasing team reaches the target."""
    need = target - runs
    if need <= 0:
        return 1.0
    left = resource_left((total_overs * 6 - balls) / 6, wickets, total_overs)
    if left == 0:
        return 0.0
    baseline = 0.5 * par_total(total_overs) + 0.5 * first_innings_total
    pace = _full_innings_pace(runs, 1 - left, baseline)
    mean = pace * left
    sd = max(1.0, SPREAD * pace * math.sqrt(left))
    return 1 - _phi((need - 0.5 - mean) / sd)
