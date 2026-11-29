import { useEffect, useState } from 'react';
import { highlights } from './cricketData';
import { loadCricket } from './screens/cricket/CricketHome';
import { api } from './api';
import { getPref, setPref } from './storage';

const PUSH = 'push.token';
/**
 * Background push (works when the app is closed): needs a development / store build with an EAS projectId
 * in app.json (extra.eas.projectId). In Expo Go this quietly does nothing and in-app alerts still work.
 */
async function registerPush(N: any) {
  try {
    const Constants = (await import('expo-constants')).default as any;
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    if (!projectId) return false;
    const { data: token } = await N.getExpoPushTokenAsync({ projectId });
    if (!token) return false;
    await registerAllSports(token);
    await setPref(PUSH, token);
    return true;
  } catch {
    return false;
  }
}
const PUSH_SPORTS = ['cricket', 'kabaddi', 'badminton', 'football', 'hockey', 'handball', 'basketball', 'volleyball', 'softball'];
/** One row per sport (in turn, so none overwrites another), tagged with whoever is signed in now. */
async function registerAllSports(token: string) {
  for (const sp of PUSH_SPORTS) await api.pushRegister(token, sp).catch(() => undefined);
}
/** After sign in / out: move this phone's notifications to the current person (join requests, approvals). */
export async function relinkPush() {
  const token = await getPref(PUSH);
  if (token) await registerAllSports(token);
}

const ON = 'cricket.alertsOn'; // one switch for all sports
/** A feed of highlights for one sport (cricket by default). */
export type FeedItem = { id: string; ts: string; kind: string; title: string; body: string; matchId: any; finished: boolean };
export type FeedSource = { key: string; load: () => Promise<FeedItem[]> };
const cricketSource: FeedSource = { key: 'cricket', load: async () => highlights(await loadCricket()) };

export const alertsEnabled = async () => (await getPref(ON)) === '1';

/**
 * Turn phone notifications on/off. The notifications module is only loaded when needed, so Expo Go
 * never warns about it unless alerts are switched on. Returns false if permission was refused.
 * Note: in Expo Go these arrive while the app is open; background push needs a development build.
 */
export async function setAlertsEnabled(on: boolean) {
  if (!on) {
    await setPref(ON, '0');
    const t = await getPref(PUSH);
    if (t) { await api.pushUnregister(t).catch(() => undefined); await setPref(PUSH, ''); }
    return true;
  }
  try {
    const N = await import('expo-notifications');
    const p = await N.requestPermissionsAsync();
    if (!p.granted) return false;
    await setPref(ON, '1');
    await registerPush(N);
    return true;
  } catch {
    return false;
  }
}

let handlerReady = false;
async function notify(items: FeedItem[]) {
  if (!(await alertsEnabled()) || items.length === 0) return;
  try {
    const N = await import('expo-notifications');
    if (!handlerReady) {
      N.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
      });
      handlerReady = true;
    }
    for (const h of items.slice(0, 3)) await N.scheduleNotificationAsync({ content: { title: h.title, body: h.body }, trigger: null });
  } catch {
    // notifications unavailable — the in-app bell still works
  }
}

/** Highlights feed for the bell: refreshed every 20 s while cricket is open; new ones become notifications. */
export function useHighlights(source: FeedSource = cricketSource) {
  const SEEN = `${source.key}.alertsSeen`; // newest highlight the user has looked at (bell badge)
  const NOTIFIED = `${source.key}.alertsNotified`; // newest highlight already sent as a phone notification
  const [items, setItems] = useState<FeedItem[]>([]);
  const [seen, setSeen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const h = await source.load();
        if (!alive) return;
        setItems(h);
        const newest = h[0]?.ts ?? '';
        // First run: nothing counts as new, so the badge doesn't start at 60.
        const lastSeen = await getPref(SEEN);
        if (lastSeen == null) { await setPref(SEEN, newest); if (alive) setSeen(newest); }
        const lastSent = await getPref(NOTIFIED);
        if (lastSent == null) await setPref(NOTIFIED, newest);
        else {
          const fresh = h.filter((x) => x.ts > lastSent);
          if (fresh.length) { await setPref(NOTIFIED, fresh[0].ts); notify(fresh); }
        }
      } catch {
        // offline — try again next tick
      }
    };
    getPref(SEEN).then((v) => alive && setSeen(v));
    tick();
    const t = setInterval(tick, 20000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const unread = seen == null ? 0 : items.filter((i) => i.ts > seen).length;
  const markSeen = () => {
    const top = items[0]?.ts ?? '';
    setSeen(top);
    setPref(SEEN, top);
  };
  return { items, unread, markSeen };
}
