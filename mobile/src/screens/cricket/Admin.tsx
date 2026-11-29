import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { teamNameOf } from '../../cricketData';
import { attempt, Btn, C, F, Field, Muted, Sheet, Status, useAccent, useLoader } from '../../ui';
import { loadKabaddi } from '../../kabaddiData';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { Panel } from './parts';

const KIND_LABEL: Record<string, string> = { score: 'Wrong score', player: 'Wrong player details', fraud: 'Fraud / fake match', conduct: 'Conduct', other: 'Other' };

/** Platform admin: disputes (fraud, wrong scores, conduct) and user accounts (block / admin). */
export default function Admin({ go, sport = 'cricket' }: { go: (r: Route) => void; sport?: 'cricket' | 'kabaddi' | 'badminton' }) {
  const A = useAccent();
  const cricket = useLoader(loadCricket, []);
  const kabaddi = useLoader(loadKabaddi, []);
  const perms = usePerms(cricket.data ?? null);
  const disputes = useLoader(() => api.disputes(), []);
  const users = useLoader(() => (perms.admin ? api.users() : Promise.resolve([])), [perms.admin]);
  const [tab, setTab] = useState<'disputes' | 'users'>('disputes');
  const [open, setOpen] = useState<any>(null);
  const [note, setNote] = useState('');

  if (!perms.admin) {
    return <ScrollView contentContainerStyle={x.page}><Panel><Muted>Platform admins only. Sign in with an admin account (Profile → Account).</Muted></Panel></ScrollView>;
  }
  // Each dispute belongs to one sport: look its match up in that sport's data (ids repeat across sports).
  const dataOf = (r: any): any => ((r?.sport ?? 'cricket') === 'kabaddi' ? kabaddi.data : (r?.sport ?? 'cricket') === 'cricket' ? cricket.data : null);
  const matchOf = (r: any) => dataOf(r)?.matches.find((y: any) => same(y.match_id, r.match_id));
  const matchLabel = (r: any) => {
    const dd = dataOf(r), m = matchOf(r), sp = String(r.sport ?? 'cricket'), tag = sp.charAt(0).toUpperCase() + sp.slice(1);
    return m && dd ? `${tag} · ${teamNameOf(dd, m.team1_id)} v ${teamNameOf(dd, m.team2_id)} · #${m.match_id}` : r.match_id ? `${tag} · match #${r.match_id}` : 'General';
  };
  const decide = async (status: 'resolved' | 'rejected') => {
    if (await attempt(() => api.setDispute(open.id, { status, resolution: note.trim() }))) { setOpen(null); disputes.reload(); }
  };
  const review = async (mid: { sport?: string; match_id: any }, on: boolean) => {
    if (await attempt(() => api.update(mid.sport ?? 'cricket', 'matches', Number(mid.match_id), { under_review: on ? 'Yes' : '' }))) { cricket.reload(); kabaddi.reload(); }
  };
  const list = disputes.data ?? [];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        <View style={x.tabs}>
          {([['disputes', `Disputes (${list.filter((r) => r.status === 'open').length} open)`], ['users', `Users (${users.data?.length ?? 0})`]] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn, tab === k && { borderBottomColor: A.primary }]}><Text style={[x.tabText, tab === k && { color: A.primary }]}>{l}</Text></Pressable>
          ))}
        </View>

        {tab === 'disputes' && (
          <>
            <Status loading={disputes.loading} error={disputes.error} onRetry={disputes.reload} />
            {list.length === 0 && !disputes.loading && <Muted>No disputes reported.</Muted>}
            {list.map((r) => {
              const m = matchOf(r), here = (r.sport ?? 'cricket') === sport;
              return (
                <Panel key={r.id} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={x.title}>{KIND_LABEL[r.kind] ?? r.kind}</Text>
                    <Text style={[x.status, { color: r.status === 'open' ? C.warn : r.status === 'resolved' ? C.success : C.sub }]}>{String(r.status).toUpperCase()}</Text>
                  </View>
                  <Pressable disabled={!m || !here} onPress={() => go({ name: 'summary', matchId: r.match_id })}><Text style={[x.link, { color: A.primary }, !here && { color: C.sub }]}>{matchLabel(r)}{m && !here ? ' (open it from that sport)' : ''}</Text></Pressable>
                  <Text style={x.body}>{r.text || '—'}</Text>
                  <Muted>By {r.by_name} · {new Date(r.created_at * 1000).toLocaleDateString()}{r.resolution ? ` · ${r.handled_by}: ${r.resolution}` : ''}</Muted>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {r.status === 'open' && <Btn title="Decide" onPress={() => { setOpen(r); setNote(''); }} style={{ flex: 1 }} />}
                    {m && <Btn title={m.under_review === 'Yes' ? 'Clear review flag' : 'Flag match under review'} variant="secondary" onPress={() => review({ sport: r.sport, match_id: m.match_id }, m.under_review !== 'Yes')} style={{ flex: 1 }} />}
                  </View>
                </Panel>
              );
            })}
          </>
        )}

        {tab === 'users' && (
          <>
            <Status loading={users.loading} error={users.error} onRetry={users.reload} />
            {(users.data ?? []).map((u) => (
              <Panel key={u.phone} style={{ gap: 6 }}>
                <Text style={x.title}>{u.name}{u.admin ? '  · admin' : ''}{u.blocked ? '  · BLOCKED' : ''}</Text>
                <Muted>{u.phone}</Muted>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn title={u.blocked ? 'Unblock' : 'Block'} variant={u.blocked ? 'secondary' : 'danger'} style={{ flex: 1 }}
                    onPress={() => Alert.alert(u.blocked ? 'Unblock?' : 'Block this account?', u.blocked ? '' : 'They are signed out and can no longer make changes.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: u.blocked ? 'Unblock' : 'Block', style: 'destructive', onPress: () => attempt(() => api.setUser(u.phone, { blocked: !u.blocked })).then(users.reload) },
                    ])} />
                  <Btn title={u.admin ? 'Remove admin' : 'Make admin'} variant="secondary" style={{ flex: 1 }} onPress={() => attempt(() => api.setUser(u.phone, { admin: !u.admin })).then(users.reload)} />
                </View>
              </Panel>
            ))}
          </>
        )}
      </ScrollView>

      <Sheet visible={!!open} onClose={() => setOpen(null)} title="Decide dispute">
        {open && <Text style={x.body}>{open.text}</Text>}
        <Field label="Note to the reporter" value={note} onChangeText={setNote} multiline placeholder="What was checked / changed" />
        <Btn title="Resolve" onPress={() => decide('resolved')} />
        <Btn title="Reject" variant="secondary" onPress={() => decide('rejected')} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  title: { color: C.text, fontFamily: F.b, fontSize: 16 },
  status: { fontFamily: F.xb, fontSize: 12, letterSpacing: 0.8 },
  link: { color: C.primary, fontFamily: F.sb },
  body: { color: C.text, fontFamily: F.r, fontSize: 14 },
});
