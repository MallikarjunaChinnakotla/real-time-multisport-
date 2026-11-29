import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useAuth } from '../auth';
import { BRAND, Btn, C, F, Muted, Status, useLoader } from '../ui';
import { Icon, Panel } from './cricket/parts';

const SPORT_NAME: Record<string, string> = { cricket: 'Cricket', kabaddi: 'Kabaddi', badminton: 'Badminton', football: 'Football', hockey: 'Hockey', handball: 'Handball', basketball: 'Basketball', volleyball: 'Volleyball', softball: 'Softball' };
const when = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Join requests (all sports): approve / reject the ones for my teams and tournaments; see the ones I sent. */
export default function JoinInbox({ onClose }: { onClose: () => void }) {
  const auth = useAuth();
  const [tab, setTab] = useState<'inbox' | 'mine'>('inbox');
  const list = useLoader(() => (auth.me ? api.requests(tab) : Promise.resolve([])), [tab, auth.me?.phone]);
  const [busy, setBusy] = useState<any>(null);
  const act = async (id: any, fn: () => Promise<any>) => {
    setBusy(id);
    try { await fn(); list.reload(); } catch (e: any) { Alert.alert('Could not update', e?.message ?? String(e)); } finally { setBusy(null); }
  };
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={x.head}>
          <Pressable onPress={onClose} hitSlop={10}><Icon name="x" size={24} color="#fff" /></Pressable>
          <Text style={x.headTitle}>Requests</Text>
        </View>
        <ScrollView contentContainerStyle={x.page}>
          {!auth.me && <Panel><Muted>Sign in (any sport → Profile → Account) to see join requests.</Muted></Panel>}
          {auth.me && (<>
            <View style={x.seg}>
              {([['inbox', 'To approve'], ['mine', 'My requests']] as const).map(([k, l]) => (
                <Pressable key={k} onPress={() => setTab(k)} style={[x.segBtn, tab === k && { backgroundColor: BRAND.navy }]}><Text style={[x.segText, tab === k && { color: '#fff' }]}>{l}</Text></Pressable>
              ))}
            </View>
            {!list.data && <Status loading={list.loading} error={list.error} onRetry={list.reload} />}
            {list.data && list.data.length === 0 && <Muted>{tab === 'inbox' ? 'No requests waiting for you.' : "You haven't sent any requests."}</Muted>}
            {(list.data ?? []).map((r: any) => (
              <Panel key={r.id} style={{ gap: 6 }}>
                <Text style={x.tag}>{SPORT_NAME[r.sport] ?? r.sport} · {r.kind === 'player' ? 'Player wants to join' : 'Team registration'} · {when(r.created_at)}</Text>
                <Text style={x.h}>{r.kind === 'player' ? r.payload.player_name : r.payload.team_name} → {r.target_name ?? '(removed)'}</Text>
                <Muted>{[r.requester_name, r.requester_phone, r.payload.gender, r.payload.role || r.payload.position, r.payload.copy_from ? 'brings their squad' : '', r.payload.city].filter(Boolean).join(' · ')}</Muted>
                {tab === 'inbox' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn title="Approve" disabled={busy === r.id} onPress={() => act(r.id, () => api.approveRequest(r.id))} style={{ flex: 1 }} />
                    <Btn title="Reject" variant="secondary" disabled={busy === r.id} onPress={() => Alert.alert('Reject this request?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Reject', style: 'destructive', onPress: () => act(r.id, () => api.rejectRequest(r.id)) }])} style={{ flex: 1 }} />
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ flex: 1, fontFamily: F.b, color: r.status === 'approved' ? C.success : r.status === 'pending' ? C.warn : C.sub }}>{r.status === 'pending' ? 'Waiting for approval' : r.status[0].toUpperCase() + r.status.slice(1)}{r.note ? ` · ${r.note}` : ''}</Text>
                    {r.status === 'pending' && <Btn title="Cancel" variant="secondary" disabled={busy === r.id} onPress={() => act(r.id, () => api.cancelRequest(r.id))} />}
                  </View>
                )}
              </Panel>
            ))}
          </>)}
        </ScrollView>
      </View>
    </Modal>
  );
}

const x = StyleSheet.create({
  head: { backgroundColor: BRAND.navy, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 48, paddingBottom: 16 },
  headTitle: { color: '#fff', fontFamily: F.b, fontSize: 18 },
  page: { padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: 700, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 16 },
  tag: { color: C.sub, fontFamily: F.sb, fontSize: 12 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub },
});
