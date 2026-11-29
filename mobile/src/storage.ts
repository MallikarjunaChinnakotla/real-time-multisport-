import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Small per-device preferences. Failures are ignored: the app works without them.
export async function getPref(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(`sportshub.${key}`);
  } catch {
    return null;
  }
}

/** The team picked under Profile → My team (null until loaded / if never picked). */
export function useMyTeamPref() {
  const [pref, setPrefState] = useState<string | null>(null);
  useEffect(() => { getPref('cricket.myTeam').then(setPrefState); }, []);
  return pref;
}

export async function setPref(key: string, value: string) {
  try {
    await AsyncStorage.setItem(`sportshub.${key}`, value);
  } catch {
    // not critical
  }
}

/** "Me" on this phone (no accounts): name and mobile, used as organiser name and to find teams I've joined. */
export async function getMe(): Promise<{ name: string; phone: string }> {
  return { name: (await getPref('me.name')) ?? '', phone: (await getPref('me.phone')) ?? '' };
}
export async function setMe(name: string, phone: string) {
  await setPref('me.name', name.trim());
  await setPref('me.phone', phone.trim());
}

/** Ids saved in a JSON list preference (e.g. teams / tournaments created on this phone). */
export async function getIdList(key: string): Promise<string[]> {
  try { const v = await getPref(key); return v ? JSON.parse(v) : []; } catch { return []; }
}
export async function addToIdList(key: string, id: any) {
  const list = await getIdList(key);
  const next = [String(id), ...list.filter((x) => x !== String(id))].slice(0, 100);
  await setPref(key, JSON.stringify(next));
  return next;
}
