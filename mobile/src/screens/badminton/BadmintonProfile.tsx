import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { alertsEnabled, setAlertsEnabled } from '../../alerts';
import { usePerms } from '../../auth';
import { bid } from '../../badminton';
import { loadBadminton } from '../../badmintonData';
import { getMe, setMe } from '../../storage';
import { Btn, C, Card, F, Field, Muted, TEAL as K, useLoader } from '../../ui';
import AccountCard from '../cricket/Account';
import { phoneError, samePhone } from '../cricket/PlayerForm';
import type { BRoute } from './BadmintonHub';

/** Account (roles work across sports), my details, alerts and shortcuts to my badminton player pages. */
export default function BadmintonProfile({ go }: { go: (r: BRoute) => void }) {
  const { data } = useLoader(loadBadminton, []);
  const [me, setMeState] = useState({ name: '', phone: '' });
  const [alerts, setAlerts] = useState(false);
  const perms = usePerms((data as any) ?? null);
  useEffect(() => { getMe().then(setMeState); alertsEnabled().then(setAlerts); }, []);
  const mine = data && me.phone ? data.players.filter((p) => samePhone(p.phone_number, me.phone)) : [];
  return (
    <ScrollView contentContainerStyle={x.page}>
      <AccountCard data={(data as any) ?? null} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title="Players" variant="secondary" onPress={() => go({ name: 'players' })} style={{ flex: 1 }} />
        <Btn title="Teams & pairs" variant="secondary" onPress={() => go({ name: 'entries' })} style={{ flex: 1 }} />
        {perms.admin && perms.me && <Btn title="Admin" variant="secondary" onPress={() => go({ name: 'admin' })} style={{ flex: 1 }} />}
      </View>
      <Card title="My details">
        <Field label="Name" value={me.name} onChangeText={(v) => setMeState({ ...me, name: v })} />
        <Field label="Mobile number" value={me.phone} onChangeText={(v) => setMeState({ ...me, phone: v })} keyboardType="phone-pad" />
        <Btn title="Save" variant="secondary" onPress={async () => { if (me.phone && phoneError(me.phone)) return Alert.alert('Mobile', phoneError(me.phone)); await setMe(me.name, me.phone); }} />
      </Card>
      <Card title="Live alerts">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><Text style={{ color: C.text, fontFamily: F.sb }}>Phone notifications</Text><Muted>Match start, games won and results. While the app is open; when closed too in an installed build.</Muted></View>
          <Switch value={alerts} onValueChange={async (on) => { const ok = await setAlertsEnabled(on); if (!ok) Alert.alert('Notifications are off', 'Allow notifications for the app in phone settings.'); setAlerts(ok ? on : false); }} trackColor={{ true: K.primary, false: C.line }} thumbColor="#fff" />
        </View>
      </Card>
      {mine.length > 0 && (
        <Card title="My badminton statistics">
          {mine.map((p) => <Btn key={p.player_id} title={`${p.player_name} · ${bid(p.player_id)}`} onPress={() => go({ name: 'player', playerId: p.player_id })} />)}
        </Card>
      )}
      <Card title="About badminton scoring">
        <Muted>Rally scoring: every rally wins a point. A game goes to 21 with a 2-point lead; at 29-all the next point wins (30). Best of 3 games, or one game if the organiser chooses. Serve from the right court on an even score, left on odd. In doubles the serving pair switches courts only when they win a point on their own serve. Interval at 11, ends change after each game and at 11 in the deciding game.</Muted>
      </Card>
    </ScrollView>
  );
}

const x = StyleSheet.create({ page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' } });
