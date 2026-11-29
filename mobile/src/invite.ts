/**
 * Invite links (all sports). The shared link is an http(s) page on the backend (chat apps only make web links tappable);
 * that page opens the app at sportshub://join?sport=…&kind=…&id=… (exp://… in Expo Go), where the person sends a request.
 *   kind 'player' — join a team (the team owner approves)
 *   kind 'team'   — register a team for a tournament (the organiser approves)
 */
import * as Linking from 'expo-linking';
import { Share } from 'react-native';
import { API_URL } from './api';

export type JoinTarget = { sport: string; kind: 'player' | 'team'; id: string };

export function joinLink(sport: string, kind: 'player' | 'team', id: any) {
  const app = Linking.createURL('join', { queryParams: { sport, kind, id: String(id) } });
  const web = API_URL.replace(/\/api\/?$/, '');
  return `${web}/join/${sport}/${kind}/${encodeURIComponent(String(id))}?app=${encodeURIComponent(app)}`;
}

/** Share sheet with the invite link (and the team code, when there is one). */
export function shareJoinLink(sport: string, kind: 'player' | 'team', id: any, name: string, code?: string) {
  const what = kind === 'player' ? `join ${name}` : `register your team for ${name}`;
  const message = `You're invited to ${what} on SportsHub (${sport.replace('_', ' ')}). Tap to send a request, the ${kind === 'player' ? 'team owner' : 'organiser'} approves it:\n${joinLink(sport, kind, id)}${code ? `\nTeam code: ${code}` : ''}`;
  return Share.share({ message });
}

/** sportshub://join?… (or exp://…/--/join?…) → the target, else null. */
export function parseJoinUrl(url: string | null | undefined): JoinTarget | null {
  if (!url) return null;
  try {
    const { path, queryParams } = Linking.parse(url);
    const pth = String(path ?? '').replace(/^\/+|\/+$/g, '');
    if (pth !== 'join' && !pth.endsWith('/join') && !pth.endsWith('--/join')) return null;
    if (!/^[a-z_]{3,20}$/.test(String((queryParams as any)?.sport ?? ''))) return null;
    const q = (queryParams ?? {}) as Record<string, any>;
    const kind = q.kind === 'team' ? 'team' : q.kind === 'player' ? 'player' : null;
    if (!q.sport || !kind || q.id == null) return null;
    return { sport: String(q.sport), kind, id: String(q.id) };
  } catch {
    return null;
  }
}

// a tiny event bus so any screen can open the requests inbox (App.tsx shows it)
type Listener = () => void;
const listeners = new Set<Listener>();
export const onOpenInbox = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const openInbox = () => listeners.forEach((l) => l());
