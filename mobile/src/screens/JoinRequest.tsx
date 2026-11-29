import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../api';
import { useAuth, last10 } from '../auth';
import type { JoinTarget } from '../invite';
import { getMe } from '../storage';
import { BRAND, Btn, C, F, Field, Muted, Select, Status, useLoader } from '../ui';
import AccountCard from './cricket/Account';
import { Icon, Panel } from './cricket/parts';

const SPORT_NAME: Record<string, string> = { cricket: 'Cricket', kabaddi: 'Kabaddi', badminton: 'Badminton', football: 'Football', hockey: 'Hockey', handball: 'Handball', basketball: 'Basketball', volleyball: 'Volleyball', softball: 'Softball' };

/**
 * Opened from an invite link (all sports). kind 'player': ask to join a team (the team owner approves).
 * kind 'team': ask to register a team for a tournament (the organiser approves) — bring one of your teams (with its squad) or a new one.
 */
export default function JoinRequest({ target, onClose }: { target: JoinTarget; onClose: () => void }) {
  const { sport, kind, id } = target;
  const auth = useAuth();
  const data = useLoader(async () => ({
    teams: await api.list(sport, 'teams'), tournaments: await api.list(sport, 'tournaments'), players: await api.list(sport, 'players'),
  }), [sport]);
  const [f, setF] = useState<Record<string, string>>({ mode: 'new' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<any>(null);
  useEffect(() => { getMe().then((me) => { setF((x) => ({ ...x, player_name: x.player_name || me.name || '' })); }); }, []);

  const d = data.data;
  const team = d?.teams.find((t) => same(t.team_id, id));
  const tour = d?.tournaments.find((t) => same(t.tournament_id, id));
  const name = kind === 'player' ? team?.team_name : tour?.tournament_name;
  const myPhone = last10(auth.me?.phone);
  const mine = (v: any) => !!myPhone && String(v ?? '').split(',').map(last10).includes(myPhone);
  const myTeams = (d?.teams ?? []).filter((t) => (mine(t.managers) || mine(t.created_by)) && !same(t.tournament_id, id));

  const send = async () => {
    setBusy(true);
    try {
      let payload: Record<string, any>;
      if (kind === 'player') {
        if (!String(f.player_name ?? '').trim()) return Alert.alert('Your name', 'Enter your name.');
        payload = { player_name: f.player_name.trim(), gender: f.gender ?? '', role: f.role ?? '', position: f.role ?? '' };
      } else if (f.mode === 'mine') {
        if (!f.copy_from) return Alert.alert('Team', 'Pick one of your teams.');
        payload = { copy_from: f.copy_from };
      } else {
        if (!String(f.team_name ?? '').trim()) return Alert.alert('Team name', 'Enter the team name.');
        payload = { team_name: f.team_name.trim(), short_name: (f.short_name ?? '').trim(), city: (f.city ?? '').trim(), ...(sport === 'badminton' ? { entry_type: 'singles', event: f.event ?? '' } : {}) };
      }
      setSent(await api.requestJoin(sport, kind, id, payload));
    } catch (e: any) {
      Alert.alert('Could not send the request', e?.message ?? String(e));
    } finally { setBusy(false); }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={x.head}>
          <Pressable onPress={onClose} hitSlop={10}><Icon name="x" size={24} color="#fff" /></Pressable>
          <Text style={x.headTitle}>Invite · {SPORT_NAME[sport] ?? sport}</Text>
        </View>
        <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
          {!d && <Status loading={data.loading} error={data.error} onRetry={data.reload} />}
          {d && !name && <Panel><Muted>This invite is no longer valid (the {kind === 'player' ? 'team' : 'tournament'} was removed).</Muted></Panel>}
          {d && name && (
            <>
              <Panel style={{ gap: 6 }}>
                <Text style={x.h}>{kind === 'player' ? `Join ${name}` : `Register a team for ${name}`}</Text>
                <Muted>{kind === 'player' ? "Send a request: the team owner approves it, then you're in the squad." : 'Send a request: the organiser approves it, then your team is in the tournament.'}</Muted>
              </Panel>
              {sent ? (
                <Panel style={{ gap: 8 }}>
                  <Text style={[x.h, { color: C.success }]}>Request sent ✓</Text>
                  <Muted>{kind === 'player' ? 'The team owner' : 'The organiser'} has been notified. You'll get a notification when it's approved; you can also check it under Requests on the home screen.</Muted>
                  <Btn title="Done" onPress={onClose} />
                </Panel>
              ) : !auth.me ? (
                <><Muted>Sign in first, so the owner knows who is asking.</Muted><AccountCard data={null} /></>
              ) : kind === 'player' ? (
                <Panel style={{ gap: 10 }}>
                  <Field label="Your name *" value={f.player_name ?? ''} onChangeText={(v) => setF({ ...f, player_name: v })} />
                  <Select label="Gender" value={f.gender ?? ''} onChange={(v) => setF({ ...f, gender: v ?? '' })} options={['Male', 'Female', 'Other'].map((g) => ({ value: g, label: g }))} />
                  <Field label={sport === 'cricket' ? 'Role (batter, bowler, all-rounder, keeper)' : 'Position (optional)'} value={f.role ?? ''} onChangeText={(v) => setF({ ...f, role: v })} />
                  <Muted>Mobile: {auth.me.phone} (signed in)</Muted>
                  <Btn title={busy ? 'Sending…' : 'Send join request'} disabled={busy} onPress={send} />
                </Panel>
              ) : (
                <Panel style={{ gap: 10 }}>
                  <Select label="Team" value={f.mode} onChange={(v) => v && setF({ ...f, mode: v })} options={[{ value: 'mine', label: myTeams.length ? `Bring one of my ${sport === 'badminton' ? 'entries' : 'teams'} (${myTeams.length})` : 'Bring one of my teams (none yet)' }, { value: 'new', label: sport === 'badminton' ? 'New singles entry (me)' : 'New team' }]} />
                  {f.mode === 'mine' ? (
                    myTeams.length ? <Select label={sport === 'badminton' ? 'Entry' : 'Team'} value={f.copy_from ?? ''} onChange={(v) => setF({ ...f, copy_from: v ?? '' })} options={myTeams.map((t) => ({ value: String(t.team_id), label: `${t.team_name} · ${sport === 'badminton' ? t.entry_type ?? '' : `${d.players.filter((p) => same(p.team_id, t.team_id)).length} players`}` }))} />
                      : <Muted>You don't manage a team in {SPORT_NAME[sport] ?? sport} yet: choose "New team".</Muted>
                  ) : (<>
                    <Field label={sport === 'badminton' ? 'Entry name *' : 'Team name *'} value={f.team_name ?? ''} onChangeText={(v) => setF({ ...f, team_name: v })} placeholder={sport === 'badminton' ? auth.me.name : 'Bangalore Warriors'} />
                    {sport !== 'badminton' && <Field label="Short name" value={f.short_name ?? ''} onChangeText={(v) => setF({ ...f, short_name: v.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() })} />}
                    <Field label="City" value={f.city ?? ''} onChangeText={(v) => setF({ ...f, city: v })} />
                  </>)}
                  <Muted>{f.mode === 'mine' && sport !== 'badminton' ? 'Your squad comes with the team. ' : ''}You stay the team's manager.</Muted>
                  <Btn title={busy ? 'Sending…' : 'Send registration request'} disabled={busy} onPress={send} />
                </Panel>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const x = StyleSheet.create({
  head: { backgroundColor: BRAND.navy, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 48, paddingBottom: 16 },
  headTitle: { color: '#fff', fontFamily: F.b, fontSize: 18 },
  page: { padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: 700, alignSelf: 'center' },
  h: { color: C.text, fontFamily: F.b, fontSize: 18 },
});
