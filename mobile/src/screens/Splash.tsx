import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BRAND, F } from '../ui';

const DURATION = 5000;
const HOLD = 1200; // the finished logo stays up this long before the home screen opens
// The nine sports converging on the logo (MaterialCommunityIcons glyphs).
const SPORTS = ['cricket', 'soccer', 'basketball', 'badminton', 'volleyball', 'tennis', 'kabaddi', 'table-tennis', 'hockey-sticks'] as const;
// The storyboard is written in 3 'beats' (the original 3-second plan) and stretched over 5 seconds:
// beat 0–0.5 → 0–0.8 s · 0.5–1.5 → 0.8–2.5 s · 1.5–2.0 → 2.5–3.3 s · 2.0–2.5 → 3.3–4.2 s · 2.5–3.0 → 4.2–5.0 s
const s = (beat: number) => beat / 3;

/** The SPORTSHUB bolt mark (also used for the native launch screen image). */
export function BoltLogo({ size = 96, color = BRAND.lime }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M60 6 L26 54 H47 L38 94 L74 42 H53 L64 6 Z" fill={color} />
      <Line x1="8" y1="22" x2="34" y2="22" stroke={color} strokeWidth={5} strokeLinecap="round" />
      <Line x1="16" y1="32" x2="36" y2="32" stroke={color} strokeWidth={5} strokeLinecap="round" />
      <Line x1="66" y1="88" x2="92" y2="88" stroke={color} strokeWidth={5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 5-second launch animation (runs natively at the screen's refresh rate):
 * 0–0.8 s navy + lime light streaks and particles · 0.8–2.5 s nine sports fly to the centre with trails ·
 * 2.5–3.3 s lime energy burst forms the bolt logo · 3.3–4.2 s SPORTSHUB · 4.2–5.0 s tagline, then a soft glow · held 1.2 s.
 */
export default function Splash({ onDone }: { onDone: () => void }) {
  const { width: W, height: H } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;
  const cx = W / 2, cy = H * 0.44;
  const R = Math.max(W, H) * 0.72; // where the sports start (off screen)
  const icon = Math.round(Math.min(W, H) * 0.12);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => Animated.timing(out, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => alive && onDone());
    const hold = () => { if (alive) timer = setTimeout(finish, HOLD); }; // wait 1.2 s on the final logo, then open the app
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!alive) return;
      if (reduce) { t.setValue(1); hold(); return; } // reduced motion: the final logo only
      Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true }).start(hold);
    }).catch(() => Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true }).start(hold));
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, []);

  // fixed random field of particles and streaks (stable across renders)
  const particles = useMemo(() => Array.from({ length: 34 }, (_, i) => {
    const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
    return { x: r(1) * W, y: r(2) * H, size: 1.5 + r(3) * 3, drift: 20 + r(4) * 60, delay: r(5) * 0.4, lime: r(6) > 0.55 };
  }), [W, H]);
  const streaks = useMemo(() => Array.from({ length: 6 }, (_, i) => ({ y: H * (0.12 + i * 0.15), len: W * (0.35 + (i % 3) * 0.15), delay: (i % 3) * 0.03 + i * 0.01, thick: i % 2 ? 2 : 3 })), [W, H]);

  const fade = (a: number, b: number) => t.interpolate({ inputRange: [a, b], outputRange: [0, 1], extrapolate: 'clamp' });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: BRAND.navy, opacity: out }]} accessibilityLabel="SportsHub. Every sport, one platform." accessible>
      {/* atmosphere: soft vignette + centre glow */}
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="44%" r="60%">
            <Stop offset="0" stopColor={BRAND.lime} stopOpacity="0.10" />
            <Stop offset="0.45" stopColor="#13213A" stopOpacity="0.55" />
            <Stop offset="1" stopColor={BRAND.navy} stopOpacity="1" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={W} height={H} fill="url(#glow)" />
      </Svg>

      {/* electric lime light streaks sweeping across (0–0.7 s, fading out as the sports arrive) */}
      {streaks.map((st, i) => (
        <Animated.View key={`s${i}`} style={{
          position: 'absolute', left: 0, top: st.y, width: st.len, height: st.thick, borderRadius: 2, backgroundColor: BRAND.lime,
          opacity: t.interpolate({ inputRange: [0, s(0.15) + st.delay, s(0.55), s(0.8)], outputRange: [0, 0.75, 0.35, 0], extrapolate: 'clamp' }),
          transform: [{ rotate: '-18deg' }, { translateX: t.interpolate({ inputRange: [st.delay, s(0.8) + st.delay], outputRange: [-st.len, W + st.len], extrapolate: 'clamp' }) }],
        }} />
      ))}

      {/* atmospheric particles drifting upwards */}
      {particles.map((p, i) => (
        <Animated.View key={`p${i}`} style={{
          position: 'absolute', left: p.x, top: p.y, width: p.size, height: p.size, borderRadius: p.size, backgroundColor: p.lime ? BRAND.lime : '#FFFFFF',
          opacity: t.interpolate({ inputRange: [0, s(0.3) + p.delay, s(2.4), 1], outputRange: [0, p.lime ? 0.8 : 0.45, 0.35, 0.15], extrapolate: 'clamp' }),
          transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -p.drift] }) }],
        }} />
      ))}

      {/* nine sports converge on the centre with motion trails (0.5–1.5 s) */}
      {SPORTS.map((name, i) => {
        const a = (i / SPORTS.length) * Math.PI * 2 - Math.PI / 2;
        const sx = Math.cos(a) * R, sy = Math.sin(a) * R;
        return [3, 2, 1, 0].map((ghost) => {
          const lag = ghost * 0.018; // trail copies follow slightly behind
          const path = (v: number) => t.interpolate({ inputRange: [s(0.5) + lag, s(0.95) + lag, s(1.5) + lag], outputRange: [v, v * 0.38, 0], extrapolate: 'clamp' });
          const lead = ghost === 0;
          return (
            <Animated.View key={`${name}-${ghost}`} pointerEvents="none" style={{
              position: 'absolute', left: cx - icon / 2, top: cy - icon / 2, width: icon, height: icon, alignItems: 'center', justifyContent: 'center',
              opacity: t.interpolate({ inputRange: [s(0.45), s(0.6), s(1.4), s(1.55)], outputRange: [0, lead ? 1 : 0.42 - ghost * 0.12, lead ? 1 : 0.3 - ghost * 0.08, 0], extrapolate: 'clamp' }),
              transform: [
                { translateX: path(sx) }, { translateY: path(sy) },
                { rotate: t.interpolate({ inputRange: [s(0.5), s(1.5)], outputRange: [`${i % 2 ? -200 : 200}deg`, '0deg'], extrapolate: 'clamp' }) },
                { scale: t.interpolate({ inputRange: [s(0.5), s(1.3), s(1.5)], outputRange: [1.35, 1, 0.4], extrapolate: 'clamp' }) },
              ],
            }}>
              <MaterialCommunityIcons name={name as any} size={icon} color={lead ? '#FFFFFF' : BRAND.lime} style={lead ? { textShadowColor: BRAND.lime, textShadowRadius: 12 } : undefined} />
            </Animated.View>
          );
        });
      })}

      {/* energy burst (1.5–2.0 s): flash, expanding lime core and shock ring */}
      <Animated.View pointerEvents="none" style={[st.burst, { left: cx - 60, top: cy - 60, width: 120, height: 120, borderRadius: 60,
        opacity: t.interpolate({ inputRange: [s(1.45), s(1.55), s(2.0)], outputRange: [0, 0.95, 0], extrapolate: 'clamp' }),
        transform: [{ scale: t.interpolate({ inputRange: [s(1.45), s(2.0)], outputRange: [0.2, 3.2], extrapolate: 'clamp' }) }] }]} />
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: cx - 70, top: cy - 70, width: 140, height: 140, borderRadius: 70, borderWidth: 3, borderColor: BRAND.lime,
        opacity: t.interpolate({ inputRange: [s(1.5), s(1.6), s(2.1)], outputRange: [0, 0.9, 0], extrapolate: 'clamp' }),
        transform: [{ scale: t.interpolate({ inputRange: [s(1.5), s(2.1)], outputRange: [0.3, 4.5], extrapolate: 'clamp' }) }] }} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: t.interpolate({ inputRange: [s(1.48), s(1.53), s(1.68)], outputRange: [0, 0.35, 0], extrapolate: 'clamp' }) }]} />

      {/* final glow behind the logo (2.5–3.0 s) */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: cx - icon * 2.2, top: cy - icon * 2.2 - icon * 0.4, width: icon * 4.4, height: icon * 4.4, borderRadius: icon * 2.2, backgroundColor: BRAND.lime,
        opacity: t.interpolate({ inputRange: [s(1.6), s(2.0), s(2.5), 1], outputRange: [0, 0.10, 0.08, 0.16], extrapolate: 'clamp' }),
        transform: [{ scale: t.interpolate({ inputRange: [s(1.6), 1], outputRange: [0.6, 1.05], extrapolate: 'clamp' }) }] }} />

      {/* logo + wordmark + tagline, perfectly centred */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingBottom: H * 0.12 }]}>
        <Animated.View style={{
          opacity: fade(s(1.5), s(1.62)),
          transform: [{ scale: t.interpolate({ inputRange: [s(1.5), s(1.75), s(2.0)], outputRange: [0.2, 1.18, 1], extrapolate: 'clamp' }) }],
        }}>
          <BoltLogo size={icon * 2.1} />
        </Animated.View>
        <Animated.View style={{ flexDirection: 'row', marginTop: icon * 0.25, opacity: fade(s(2.0), s(2.3)),
          transform: [{ translateY: t.interpolate({ inputRange: [s(2.0), s(2.5)], outputRange: [24, 0], extrapolate: 'clamp' }) }, { scale: t.interpolate({ inputRange: [s(2.0), s(2.5)], outputRange: [0.92, 1], extrapolate: 'clamp' }) }] }}>
          <Text allowFontScaling={false} style={[st.word, { fontSize: Math.min(W * 0.16, 76), color: '#FFFFFF' }]}>SPORTS</Text>
          <Text allowFontScaling={false} style={[st.word, { fontSize: Math.min(W * 0.16, 76), color: BRAND.lime }]}>HUB</Text>
        </Animated.View>
        <Animated.Text allowFontScaling={false} style={[st.tag, { opacity: fade(s(2.5), s(2.85)),
          transform: [{ translateY: t.interpolate({ inputRange: [s(2.5), s(2.9)], outputRange: [10, 0], extrapolate: 'clamp' }) }] }]}>
          EVERY SPORT. ONE PLATFORM.
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  burst: { position: 'absolute', backgroundColor: BRAND.lime },
  word: { fontFamily: F.h, letterSpacing: 2, includeFontPadding: false },
  tag: { marginTop: 8, color: '#A9B8CF', fontFamily: F.m, fontSize: 13, letterSpacing: 3 },
});
