import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api, resetPinAndSignIn, signIn, signOut } from '../../api';
import { usePerms } from '../../auth';
import type { CricketData } from '../../cricketData';
import { setMe } from '../../storage';
import { Btn, C, Card, F, Field, Muted } from '../../ui';
import type { Route } from './CricketHub';
import { phoneError } from './PlayerForm';

/** Sign in / create account (mobile + personal PIN), and the roles that come with it. */
export default function AccountCard({ data, go }: { data: CricketData | null; go?: (r: Route) => void }) {
  const perms = usePerms(data);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  // SMS code step: 'verify' (new account must prove the number) or 'reset' (forgot PIN)
  const [otp, setOtp] = useState<{ stage: 'verify' | 'reset'; code: string; note: string } | null>(null);
  const askCode = async (stage: 'verify' | 'reset') => {
    const pe = phoneError(phone);
    if (pe) return Alert.alert('Mobile number', pe);
    try { const r = await api.otpRequest(phone); setOtp({ stage, code: r.dev_code ?? '', note: r.sent ? 'We sent a 6-digit code by SMS.' : 'No SMS service is set up: the code is shown in the backend window.' }); }
    catch (e: any) { Alert.alert('Could not send the code', e?.message ?? String(e)); }
  };

  const submit = async () => {
    const pe = phoneError(phone);
    if (pe) return Alert.alert('Mobile number', pe);
    if (!/^\d{4,6}$/.test(pin)) return Alert.alert('PIN', 'Use 4 to 6 digits.');
    if (isNew && !name.trim()) return Alert.alert('Your name', 'Enter your name to create the account.');
    setBusy(true);
    try {
      const u = await signIn(phone, pin, isNew ? name : '');
      await setMe(u.name, phone); // also used for "Joined teams" and "My statistics"
      setPin('');
    } catch (e: any) {
      if (/No account/i.test(e?.message ?? '')) { setIsNew(true); Alert.alert('New here?', 'No account for this number yet: add your name to create one.'); }
      else if (/Verify your mobile/i.test(e?.message ?? '')) { await askCode('verify'); }
      else Alert.alert('Could not sign in', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  if (perms.me) {
    return (
      <Card title="Account">
        <Text style={{ color: C.text, fontFamily: F.b, fontSize: 17 }}>{perms.me.name}</Text>
        <Muted>Signed in as ••••••{perms.me.phone.slice(-4)}</Muted>
        <Text style={{ color: C.sub, fontFamily: F.b, fontSize: 12, marginTop: 6, letterSpacing: 0.6 }}>YOUR ROLES</Text>
        {perms.roles().map((r) => <Text key={r} style={{ color: C.text, fontFamily: F.r }}>• {r}</Text>)}
        <Muted>Roles come from what you do: create a tournament → organiser; create a team → manager; captain, scorer and umpire are assigned by the team / organiser.</Muted>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {go && <Btn title="Reports" variant="secondary" onPress={() => go({ name: 'reports' })} style={{ flex: 1 }} />}
          {go && perms.me.admin && <Btn title="Admin" variant="secondary" onPress={() => go({ name: 'admin' })} style={{ flex: 1 }} />}
        </View>
        <Btn title="Sign out" variant="secondary" onPress={() => signOut()} />
      </Card>
    );
  }
  return (
    <Card title="Account">
      <Muted>{perms.open ? 'This server lets everyone edit (AUTH_MODE=open). Sign in anyway to have roles.' : 'Without signing in you are a spectator: you can view scores, results and statistics. Sign in to create, manage or score.'}</Muted>
      <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98765 43210" />
      {isNew && <Field label="Your name" value={name} onChangeText={setName} placeholder="Arjun Reddy" />}
      <Field label={isNew ? 'Choose a PIN (4-6 digits)' : 'PIN'} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry />
      {otp ? (
        <View style={{ gap: 8 }}>
          <Muted>{otp.note}</Muted>
          <Field label="6-digit code" value={otp.code} onChangeText={(v) => setOtp({ ...otp, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
          {otp.stage === 'reset' && <Muted>Enter your new PIN above, then confirm.</Muted>}
          <Btn title={busy ? 'Please wait…' : otp.stage === 'verify' ? 'Verify and create account' : 'Set new PIN and sign in'} disabled={busy || otp.code.length !== 6 || !/^\d{4,6}$/.test(pin)} onPress={async () => {
            setBusy(true);
            try {
              if (otp.stage === 'verify') { await api.otpVerify(phone, otp.code); const u = await signIn(phone, pin, name); await setMe(u.name, phone); }
              else { const u = await resetPinAndSignIn(phone, otp.code, pin); await setMe(u.name, phone); }
              setOtp(null); setPin('');
            } catch (e: any) { Alert.alert('Could not continue', e?.message ?? String(e)); } finally { setBusy(false); }
          }} />
          <Btn title="Cancel" variant="secondary" onPress={() => setOtp(null)} />
        </View>
      ) : <Btn title={busy ? 'Please wait…' : isNew ? 'Create account' : 'Sign in'} disabled={busy} onPress={submit} />}
      {!isNew && !otp && <Btn title="Forgot PIN?" variant="secondary" onPress={() => askCode('reset')} />}
      <Btn title={isNew ? 'I already have an account' : 'New here? Create an account'} variant="secondary" onPress={() => setIsNew(!isNew)} />
      <Muted>Platform admins are set on the server (ADMIN_PHONES); without that, the first account becomes admin.</Muted>
    </Card>
  );
}
