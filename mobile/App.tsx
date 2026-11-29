// Import each weight on its own so only these 6 font files are bundled (not all 18).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Inter_900Black } from '@expo-google-fonts/inter/900Black';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Home from './src/screens/Home';
import JoinInbox from './src/screens/JoinInbox';
import JoinRequest from './src/screens/JoinRequest';
import { onOpenInbox, parseJoinUrl, type JoinTarget } from './src/invite';
import { onAuth } from './src/api';
import { relinkPush } from './src/alerts';
import SportScreen from './src/screens/SportScreen';
import Splash from './src/screens/Splash';
import SportIntro, { hasIntro } from './src/screens/SportIntro';
import { Sport } from './src/sports';
import { BRAND, C } from './src/ui';

// Keep the native launch screen (navy + bolt) up until the animated splash is ready to take over.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App() {
  const [sport, setSport] = useState<Sport | null>(null);
  const [sportIntro, setSportIntro] = useState<string | null>(null); // 3-second intro of the sport just picked
  const [intro, setIntro] = useState(true); // the 5-second SPORTSHUB animation, once per launch
  const [join, setJoin] = useState<JoinTarget | null>(null); // opened from an invite link
  const [inbox, setInbox] = useState(false); // join requests to approve

  // invite links: when the app is opened by one, or receives one while running
  useEffect(() => {
    Linking.getInitialURL().then((u) => { const t = parseJoinUrl(u); if (t) setJoin(t); }).catch(() => undefined);
    const sub = Linking.addEventListener('url', ({ url }) => { const t = parseJoinUrl(url); if (t) setJoin(t); });
    return () => sub.remove();
  }, []);
  useEffect(() => onOpenInbox(() => setInbox(true)), []);
  // notifications follow the signed-in person (join requests go to the owner's phone)
  useEffect(() => onAuth(() => { relinkPush().catch(() => undefined); }), []);
  // tapping a "join request" / "request approved" notification opens the requests
  useEffect(() => {
    let sub: any;
    import('expo-notifications').then((N) => {
      sub = N.addNotificationResponseReceivedListener((r: any) => {
        const t = r?.notification?.request?.content?.data?.type;
        if (t === 'join_request' || t === 'join_result') setInbox(true);
      });
    }).catch(() => undefined);
    return () => sub?.remove?.();
  }, []);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, Inter_900Black, BarlowCondensed_700Bold,
  });
  const ready = fontsLoaded || !!fontError;
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => undefined); }, [ready]);

  // Android back button returns to the sport list instead of closing the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Cricket manages its own page history (CricketHub), so let it handle back.
      if (!sport || sport.id === 'cricket') return false;
      setSport(null);
      return true;
    });
    return () => sub.remove();
  }, [sport]);

  // Keep the app background while Inter loads (if it fails, we fall back to the system font).
  if (!ready) return <View style={{ flex: 1, backgroundColor: BRAND.navy }} />;
  if (intro) return (
    <View style={{ flex: 1, backgroundColor: BRAND.navy }}>
      <StatusBar style="light" />
      <Splash onDone={() => setIntro(false)} />
    </View>
  );

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {sport ? <SportScreen sport={sport} onBack={() => setSport(null)} /> : <Home onPick={(sp) => { setSport(sp); if (hasIntro(sp.id)) setSportIntro(sp.id); }} />}
        </KeyboardAvoidingView>
      </SafeAreaView>
      {sportIntro && <><StatusBar style="light" /><SportIntro sport={sportIntro} onDone={() => setSportIntro(null)} /></>}
      {join && <JoinRequest target={join} onClose={() => setJoin(null)} />}
      {inbox && <JoinInbox onClose={() => setInbox(false)} />}
    </SafeAreaProvider>
  );
}
