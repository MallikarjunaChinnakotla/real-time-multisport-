/**
 * Roles on the phone, mirroring backend/perms.py, so screens can hide what you can't do.
 * (The server still checks every change; this only decides what to show.)
 */
import { useEffect, useState } from 'react';
import { authState, onAuth, same, type User } from './api';
import type { CricketData } from './cricketData';

/** Last 10 digits of a phone number (how the server compares numbers). */
export const last10 = (v: any) => String(v ?? '').replace(/\D/g, '').slice(-10);
const phones = (v: any) => new Set(String(v ?? '').split(',').map(last10).filter(Boolean));

/** Current account (re-renders on sign in / out). */
export function useAuth() {
  const [s, setS] = useState(authState());
  useEffect(() => onAuth(() => setS(authState())), []);
  return s;
}


export function permsFor(state: { me: User | null; mode: string }, d: CricketData | null) {
  const me = state.me;
  const open = state.mode === 'open';
  const ph = me ? last10(me.phone) : '';
  const admin = open || !!me?.admin;
  const signedIn = open || !!me;
  const tournamentOf = (id: any) => d?.tournaments.find((t) => same(t.tournament_id, id));
  const teamOf = (id: any) => d?.teams.find((t) => same(t.team_id, id));
  const playerPhone = (pid: any) => last10(d?.players.find((p) => same(p.player_id, pid))?.phone_number);

  const isOrganiser = (t: any) => {
    if (!signedIn || !t) return false;
    if (admin) return true;
    const owners = new Set([...phones(t.organizers), ...phones(t.created_by)]);
    return owners.has(ph); // records with no owner: admin only (as on the server)
  };
  const isManager = (team: any) => {
    if (!signedIn || !team) return false;
    if (admin) return true;
    const owners = new Set([...phones(team.managers), ...phones(team.created_by)]);
    if (owners.has(ph)) return true;
    const t = tournamentOf(team.tournament_id);
    return !!t && (phones(t.organizers).size + phones(t.created_by).size > 0) && isOrganiser(t);
  };
  const isCaptain = (team: any) => !!team && !!ph && playerPhone(team.captain_id) === ph;
  const matchOwner = (m: any) => {
    if (!signedIn || !m) return false;
    if (admin) return true;
    const t = tournamentOf(m.tournament_id);
    if (t) return isOrganiser(t);
    const owners = phones(m.created_by);
    return owners.has(ph);
  };
  const isScorer = (m: any) => !!m && !!ph && phones(m.scorer_phone).has(ph);
  const isUmpire = (m: any) => !!m && !!ph && (phones(m.umpire1_phone).has(ph) || phones(m.umpire2_phone).has(ph));

  return {
    me, signedIn, admin, open,
    isOrganiser, isManager, isCaptain, isScorer, isUmpire, matchOwner,
    /** Squad & Playing XI: manager or captain. */
    canManageSquad: (team: any) => isManager(team) || (signedIn && isCaptain(team)),
    canEditPlayer: (p: any) => !!p && signedIn && (admin || (!!ph && last10(p.phone_number) === ph) || isManager(teamOf(p.team_id)) || isCaptain(teamOf(p.team_id))),
    /** Scoring without a scorer code: organiser / match creator or the assigned scorer (approved results are locked). */
    canScore: (m: any) => !!m && signedIn && (matchOwner(m) || (isScorer(m) && m.umpire_approved !== 'Yes')),
    canPickPotm: (m: any) => matchOwner(m) || isUmpire(m),
    /** Plain-language list of my roles (Profile). */
    roles: (): string[] => {
      if (!d || !me) return [];
      const out: string[] = [];
      if (me.admin) out.push('Platform admin');
      const mine = d.players.filter((p) => last10(p.phone_number) === ph);
      if (mine.length) out.push(`Player: ${mine.map((p) => teamOf(p.team_id)?.team_name ?? 'no team').join(', ')}`);
      const caps = d.teams.filter((t) => isCaptain(t));
      if (caps.length) out.push(`Captain: ${caps.map((t) => t.team_name).join(', ')}`);
      const mgr = d.teams.filter((t) => phones(t.managers).has(ph) || phones(t.created_by).has(ph));
      if (mgr.length) out.push(`Team manager: ${mgr.map((t) => t.team_name).join(', ')}`);
      const org = d.tournaments.filter((t) => phones(t.organizers).has(ph) || phones(t.created_by).has(ph));
      if (org.length) out.push(`Organiser: ${org.map((t) => t.tournament_name).join(', ')}`);
      const sc = d.matches.filter((m) => isScorer(m));
      if (sc.length) out.push(`Scorer: ${sc.length} match${sc.length === 1 ? '' : 'es'}`);
      const um = d.matches.filter((m) => isUmpire(m));
      if (um.length) out.push(`Umpire: ${um.length} match${um.length === 1 ? '' : 'es'}`);
      if (!out.length) out.push('Spectator (no roles yet)');
      return out;
    },
  };
}

/** Roles for the current account against loaded data. */
export function usePerms(d: CricketData | null) {
  const s = useAuth();
  return permsFor(s, d);
}
