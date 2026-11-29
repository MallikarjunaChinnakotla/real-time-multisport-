import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { alertsEnabled, setAlertsEnabled } from '../../alerts';
import { usePerms } from '../../auth';
import { same } from '../../api';
import { loadKabaddi } from '../../kabaddiData';
import { getMe, setMe } from '../../storage';
import { Btn, C, Card, F, Field, Muted, useLoader } from '../../ui';
import AccountCard from '../cricket/Account';
import { phoneError, samePhone } from '../cricket/PlayerForm';
import type { KRoute } from './KabaddiHub';
import { RED as K } from '../../ui';

/** Account (roles work across sports) and shortcuts to my kabaddi player pages. */
export default function KabaddiProfile({ go }: { go: (r: KRoute) => void }) {
  const { data } = useLoader(loadKabaddi, []);
  const [phone, setPhone] = useState('');
  const [me, setMeState] = useState({ name: '', phone: '' });
  const [alerts, setAlerts] = useState(false);
  const perms = usePerms((data as any) ?? null);
  useEffect(() => { getMe().then((m) => { setPhone(m.phone); setMeState(m); }); alertsEnabled().then(setAlerts); }, []);
  const mine = data && phone ? data.players.filter((p) => samePhone(p.phone_number, phone)) : [];
  return (
    <ScrollView contentContainerStyle={x.page}>
      <AccountCard data={(data as any) ?? null} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Reports" variant="secondary" onPress={() => go({ name: 'reports' })} style={{ flex: 1 }} />
        <Btn title="Players" variant="secondary" onPress={() => go({ name: 'players' })} style={{ flex: 1 }} />
        {perms.admin && perms.me && <Btn title="Admin" variant="secondary" onPress={() => go({ name: 'admin' })} style={{ flex: 1 }} />}
      </View>
      <Card title="My details">
        <Field label="Name" value={me.name} onChangeText={(v) => setMeState({ ...me, name: v })} />
        <Field label="Mobile number" value={me.phone} onChangeText={(v) => setMeState({ ...me, phone: v })} keyboardType="phone-pad" />
        <Btn title="Save" variant="secondary" onPress={async () => { if (me.phone && phoneError(me.phone)) return Alert.alert('Mobile', phoneError(me.phone)); await setMe(me.name, me.phone); setPhone(me.phone); }} />
      </Card>
      <Card title="Live alerts">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><Text style={{ color: C.text, fontFamily: F.sb }}>Phone notifications</Text><Muted>Super raids, super tackles, all outs, match start and results. While the app is open on any phone; when it's closed too in an installed build (not Expo Go).</Muted></View>
          <Switch value={alerts} onValueChange={async (on) => { const ok = await setAlertsEnabled(on); if (!ok) Alert.alert('Notifications are off', 'Allow notifications for Expo Go in phone settings.'); setAlerts(ok ? on : false); }} trackColor={{ true: K.primary, false: C.line }} thumbColor="#fff" />
        </View>
      </Card>
      {mine.length > 0 && (
        <Card title="My kabaddi statistics">
          {mine.map((p) => <Btn key={p.player_id} title={`${p.player_name} · ${data!.teams.find((t) => same(t.team_id, p.team_id))?.team_name ?? ''}`} onPress={() => go({ name: 'player', playerId: p.player_id })} />)}
        </Card>
      )}
      <Card title="About kabaddi scoring">
        <Muted>Raids alternate between teams. Touch points put defenders out; the bonus line counts with 6+ defenders; tackles with 3 or fewer defenders are super tackles (2 points). Every opponent you put out revives one of your players; losing everyone (all out) gives the other side 2 extra points. After two empty raids in a row the next raid is do-or-die.</Muted>
      </Card>
    </ScrollView>
  );
}

const x = StyleSheet.create({ page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' } });
