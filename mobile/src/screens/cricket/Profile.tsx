import { useEffect, useMemo, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { api, API_URL, loadOrganiserPin, same, saveOrganiserPin, today } from '../../api';
import { alertsEnabled, setAlertsEnabled } from '../../alerts';
import { summarize } from '../../cricketData';
import { getMe, getPref, setMe, setPref } from '../../storage';
import { phoneError, samePhone } from './PlayerForm';
import AccountCard from './Account';
import type { Route } from './CricketHub';
import { Btn, C, Card, F, Field, Muted, Page, SearchSelect, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';

/** No accounts — "Profile" holds this device's settings: my team, organiser PIN, alerts, connection, data clean-up. */
export default function Profile({ go }: { go?: (r: Route) => void }) {
  const { data, error, loading, reload } = useLoader(loadCricket, []);
  const auth = useLoader(() => api.authCheck(), []);
  const [myTeam, setMyTeam] = useState('');
  const [pin, setPin] = useState('');
  const [alerts, setAlerts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [me, setMeState] = useState({ name: '', phone: '' });

  useEffect(() => {
    getPref('cricket.myTeam').then((v) => v && setMyTeam(v));
    loadOrganiserPin().then(setPin);
    alertsEnabled().then(setAlerts);
    getMe().then(setMeState);
  }, []);

  const pick = (v: string) => { setMyTeam(v); setPref('cricket.myTeam', v); };
  const tName = (id: any) => data?.tournaments.find((t) => same(t.tournament_id, id))?.tournament_name;

  // ---------- Data clean-up candidates ----------
  const cleanup = useMemo(() => {
    if (!data) return null;
    const tIds = new Set(data.tournaments.map((t) => String(Number(t.tournament_id))));
    const orphans = data.matches.filter((m) => !tIds.has(String(Number(m.tournament_id))));
    const now = today();
    const stale = data.matches
      .map((m) => summarize(data, m))
      .filter((s) => s.status === 'live' && s.match.match_date && String(s.match.match_date) < now)
      .map((s) => s.match);
    return { orphans, stale };
  }, [data]);

  const savePin = async () => {
    await saveOrganiserPin(pin);
    await auth.reload();
  };

  const toggleAlerts = async (on: boolean) => {
    const ok = await setAlertsEnabled(on);
    if (!ok) Alert.alert('Notifications are off', 'Allow notifications for Expo Go in your phone settings, then try again.');
    setAlerts(ok ? on : false);
  };

  const runBatch = async (label: string, items: any[], fn: (m: any) => Promise<any>) => {
    setBusy(true);
    let done = 0;
    for (const m of items) {
      try { await fn(m); done++; } catch { /* keep going; report count */ }
    }
    setBusy(false);
    Alert.alert(label, `${done} of ${items.length} done.`);
    reload();
  };

  const abandonStale = () =>
    cleanup && Alert.alert(
      `Mark ${cleanup.stale.length} unfinished matches as abandoned?`,
      'They will show as "No result" (1 point each) instead of staying live forever. Their balls are kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark abandoned', onPress: () => runBatch('Marked abandoned', cleanup.stale, (m) => api.update('cricket', 'matches', Number(m.match_id), { abandoned: 'Yes' })) },
      ],
    );

  const deleteOrphans = () =>
    cleanup && Alert.alert(
      `Delete ${cleanup.orphans.length} matches with no tournament?`,
      'Their tournament was deleted earlier. This removes the matches from every list and leaderboard. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => runBatch('Deleted', cleanup.orphans, (m) => api.remove('cricket', 'matches', Number(m.match_id))) },
      ],
    );

  const pinState = auth.error ? 'unknown' : !auth.data ? 'checking' : !auth.data.protected ? 'open' : auth.data.ok ? 'ok' : 'needed';

  return (
    <Page>
      <AccountCard data={data ?? null} go={go} />
      {(() => {
        // My player record(s): the ones with my mobile number.
        const mine = me.phone && data ? data.players.filter((p) => samePhone(p.phone_number, me.phone)) : [];
        return mine.length > 0 && go ? (
          <Card title="My statistics">
            <Muted>Your batting, bowling, fielding and analytics.</Muted>
            {mine.map((p) => (
              <Btn key={p.player_id} title={mine.length > 1 ? `${p.player_name} · ${data!.teams.find((t) => same(t.team_id, p.team_id))?.team_name ?? ''}` : 'Open my statistics'} onPress={() => go({ name: 'player', playerId: p.player_id })} />
            ))}
          </Card>
        ) : null;
      })()}

      <Card title="My details">
        <Muted>Used as the organiser name on tournaments you create, and to find teams you've joined (by mobile number).</Muted>
        <Field label="Name" value={me.name} onChangeText={(v) => setMeState({ ...me, name: v })} />
        <Field label="Mobile number" value={me.phone} onChangeText={(v) => setMeState({ ...me, phone: v })} keyboardType="phone-pad" />
        <Btn title="Save my details" variant="secondary" onPress={async () => {
          if (me.phone && phoneError(me.phone)) return Alert.alert('Mobile number', phoneError(me.phone));
          await setMe(me.name, me.phone);
          Alert.alert('Saved', 'Your details are saved on this phone.');
        }} />
      </Card>

      <Card title="My team">
        <Muted>Your team's tournament, record and matches show first on the cricket home screen.</Muted>
        <SearchSelect
          label="Pick your team"
          placeholder="Search team"
          value={myTeam}
          onChange={pick}
          options={(data?.teams ?? []).map((t) => ({ value: String(t.team_id), label: t.team_name, sub: tName(t.tournament_id) }))}
          empty={loading ? 'Loading…' : 'No teams yet — add one first.'}
        />
      </Card>

      <Card title="Organiser PIN (legacy admin access)">
        <Text style={{ color: pinState === 'ok' || pinState === 'open' ? C.success : pinState === 'needed' ? C.danger : C.sub, fontFamily: F.sb }}>
          {pinState === 'open' && 'No PIN set on the backend: anyone on the Wi-Fi can edit.'}
          {pinState === 'ok' && 'PIN accepted. This phone can add, edit and score.'}
          {pinState === 'needed' && 'This phone can only view. Enter the organiser PIN to edit and score.'}
          {pinState === 'checking' && 'Checking…'}
          {pinState === 'unknown' && "Can't reach the backend to check."}
        </Text>
        <Field label="PIN" value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" placeholder="Organiser PIN" />
        <Btn title="Save PIN" variant="secondary" onPress={savePin} />
        <Muted>To require a PIN, put ORGANISER_PIN=1234 (your own number) in backend/.env and restart the backend.</Muted>
      </Card>

      <Card title="Live alerts">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.sb }}>Phone notifications</Text>
            <Muted>Wickets, fifties, hundreds and results while the app is open. The bell keeps the full list.</Muted>
          </View>
          <Switch value={alerts} onValueChange={toggleAlerts} trackColor={{ true: C.primary, false: C.line }} thumbColor="#fff" />
        </View>
      </Card>

      <Card title="Data clean-up">
        {!cleanup ? (
          <Muted>{error ? 'Connect to the backend to check your data.' : 'Checking…'}</Muted>
        ) : (
          <>
            <Muted>
              {cleanup.stale.length} unfinished match{cleanup.stale.length === 1 ? '' : 'es'} from past dates · {cleanup.orphans.length} match{cleanup.orphans.length === 1 ? '' : 'es'} whose tournament was deleted
            </Muted>
            <Btn title={`Mark ${cleanup.stale.length} unfinished as abandoned`} variant="secondary" disabled={busy || cleanup.stale.length === 0} onPress={abandonStale} />
            <Btn title={`Delete ${cleanup.orphans.length} matches with no tournament`} variant="danger" disabled={busy || cleanup.orphans.length === 0} onPress={deleteOrphans} />
          </>
        )}
      </Card>

      <Card title="Connection">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: error ? C.danger : loading ? C.faint : C.success }} />
          <Text style={{ color: C.text, fontFamily: F.sb }}>{error ? 'Backend not reachable' : loading ? 'Checking…' : 'Connected'}</Text>
        </View>
        <Muted>{API_URL}</Muted>
        <Btn title="Check again" variant="secondary" onPress={() => { reload(); auth.reload(); }} />
      </Card>

      <Card title="About SportsHub">
        <Muted>One platform. Nine sports. Sports photos from Wikimedia Commons — see assets/sports/CREDITS.md.</Muted>
      </Card>
    </Page>
  );
}
