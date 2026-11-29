import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BRAND, F } from '../ui';
import { BoltLogo } from './Splash';

const DURATION = 3000;
const HOLD = 1500; // the finished title card stays up this long before the dashboard opens
const s = (sec: number) => sec / 3; // seconds → share of the 3-second timeline

type Look = {
  name: string; tagline: string;
  primary: string; deep: string; accent: string; // reveal background (primary → deep) and energy colour
  field: string; fieldLine: string; strip?: string; // stadium floor
  ball: (size: number) => React.ReactNode; // the object that flies at the camera
  striker: { icon: string; color: string }; // what strikes it
};

// ---------- equipment drawn in SVG (shaded, with seams and stitching) ----------
const CricketBall = (n: number) => (
  <Svg width={n} height={n} viewBox="0 0 100 100">
    <Defs>
      <RadialGradient id="cb" cx="35%" cy="30%" r="75%"><Stop offset="0" stopColor="#E0473F" /><Stop offset="0.55" stopColor="#A3191B" /><Stop offset="1" stopColor="#4A0709" /></RadialGradient>
    </Defs>
    <Circle cx="50" cy="50" r="46" fill="url(#cb)" />
    <Path d="M28 12 C44 34 44 66 28 88" stroke="#F3E6C8" strokeWidth="2.2" fill="none" strokeDasharray="3 3" />
    <Path d="M34 10 C50 34 50 66 34 90" stroke="#F3E6C8" strokeWidth="2.2" fill="none" strokeDasharray="3 3" />
    <Path d="M31 11 C47 34 47 66 31 89" stroke="#7A0E10" strokeWidth="1.2" fill="none" />
    <Ellipse cx="36" cy="30" rx="14" ry="8" fill="#FFFFFF" opacity="0.18" transform="rotate(-30 36 30)" />
  </Svg>
);
const Shuttle = (n: number) => (
  <Svg width={n} height={n} viewBox="0 0 100 100">
    <Defs><LinearGradient id="fe" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#CBD5E1" /></LinearGradient></Defs>
    <Polygon points="20,8 80,8 60,62 40,62" fill="url(#fe)" stroke="#94A3B8" strokeWidth="1.5" />
    {[28, 38, 50, 62, 72].map((x) => <Path key={x} d={`M${x} 8 L${45 + (x - 50) * 0.25} 62`} stroke="#94A3B8" strokeWidth="1" />)}
    <Rect x="38" y="60" width="24" height="7" rx="2" fill="#0F766E" />
    <Path d="M38 66 Q50 98 62 66 Z" fill="#E7D3B0" stroke="#B8986A" strokeWidth="1.5" />
  </Svg>
);
const StitchedBall = (fill: string, shade: string, stitch: string) => (n: number) => (
  <Svg width={n} height={n} viewBox="0 0 100 100">
    <Defs><RadialGradient id={`sb${fill}`} cx="35%" cy="30%" r="75%"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.9" /><Stop offset="0.25" stopColor={fill} /><Stop offset="1" stopColor={shade} /></RadialGradient></Defs>
    <Circle cx="50" cy="50" r="46" fill={`url(#sb${fill})`} />
    <Path d="M18 22 C40 40 40 60 18 78" stroke={stitch} strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
    <Path d="M82 22 C60 40 60 60 82 78" stroke={stitch} strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
  </Svg>
);
const IconBall = (icon: string, color: string, glow: string) => (n: number) => (
  <View style={{ width: n, height: n, alignItems: 'center', justifyContent: 'center' }}>
    <MaterialCommunityIcons name={icon as any} size={n} color={color} style={{ textShadowColor: glow, textShadowRadius: n * 0.12 }} />
  </View>
);

export const LOOKS: Record<string, Look> = {
  cricket: { name: 'CRICKET', tagline: 'PLAY. SCORE. DOMINATE.', primary: '#176B45', deep: '#123F30', accent: '#D5F477', field: '#1E7A43', fieldLine: '#2C9A57', strip: '#C9B27C', ball: CricketBall, striker: { icon: 'cricket', color: '#E2C08D' } },
  football: { name: 'FOOTBALL', tagline: 'KICK. SCORE. CELEBRATE.', primary: '#1D4ED8', deep: '#0B1F4D', accent: '#C4F354', field: '#1F7A3A', fieldLine: '#FFFFFF', ball: IconBall('soccer', '#FFFFFF', '#000000'), striker: { icon: 'shoe-cleat', color: '#F8FAFC' } },
  basketball: { name: 'BASKETBALL', tagline: 'SHOOT. SCORE. WIN.', primary: '#C2410C', deep: '#431407', accent: '#FDBA74', field: '#B7793F', fieldLine: '#F5E6CC', ball: IconBall('basketball', '#EA580C', '#7C2D12'), striker: { icon: 'basketball-hoop', color: '#F8FAFC' } },
  volleyball: { name: 'VOLLEYBALL', tagline: 'SERVE. SPIKE. SCORE.', primary: '#0369A1', deep: '#0C2A40', accent: '#FDE047', field: '#E0924A', fieldLine: '#FFFFFF', ball: IconBall('volleyball', '#FDE68A', '#1E3A8A'), striker: { icon: 'hand-back-right', color: '#F1C9A5' } },
  kabaddi: { name: 'KABADDI', tagline: 'RAID. TACKLE. CONQUER.', primary: '#B91C1C', deep: '#7F1D1D', accent: '#FDE68A', field: '#CD6155', fieldLine: '#FFFFFF', strip: '#E6B26F', ball: IconBall('kabaddi', '#FFFFFF', '#7F1D1D'), striker: { icon: 'hand-back-right', color: '#F1C9A5' } },
  handball: { name: 'HANDBALL', tagline: 'PASS. SHOOT. SCORE.', primary: '#7C3AED', deep: '#2E1065', accent: '#C4F354', field: '#2563EB', fieldLine: '#FFFFFF', ball: IconBall('handball', '#FFFFFF', '#2E1065'), striker: { icon: 'hand-back-right', color: '#F1C9A5' } },
  badminton: { name: 'BADMINTON', tagline: 'SERVE. SMASH. WIN.', primary: '#0E7490', deep: '#164E63', accent: '#A5F3FC', field: '#2F7D4F', fieldLine: '#FFFFFF', ball: Shuttle, striker: { icon: 'badminton', color: '#F8FAFC' } },
  hockey: { name: 'HOCKEY', tagline: 'DRIBBLE. STRIKE. SCORE.', primary: '#2563EB', deep: '#172554', accent: '#FACC15', field: '#1D4ED8', fieldLine: '#FFFFFF', ball: StitchedBall('#F8FAFC', '#94A3B8', '#CBD5E1'), striker: { icon: 'hockey-sticks', color: '#E2C08D' } },
  softball: { name: 'SOFTBALL', tagline: 'PITCH. HIT. RUN.', primary: '#A16207', deep: '#422006', accent: '#FDE047', field: '#B45309', fieldLine: '#FFFFFF', ball: StitchedBall('#FACC15', '#A16207', '#DC2626'), striker: { icon: 'baseball-bat', color: '#E2C08D' } },
};
export const hasIntro = (id: string) => !!LOOKS[id];

/**
 * 3-second sport intro shown when a sport is picked (tap to skip):
 * 0–0.9 s night stadium, floodlights, slow camera push-in; the ball flies at the camera, spinning ·
 * 0.9–1.2 s it is struck: electric ripple, flash and motion trails · 1.2–1.6 s cut to the sport's colour ·
 * 1.6–2.2 s sport name · 2.2–2.6 s SPORTSHUB logo · 2.6–3.0 s tagline · held for 1.5 s, then the dashboard opens.
 */
export default function SportIntro({ sport, onDone }: { sport: string; onDone: () => void }) {
  const L = LOOKS[sport];
  const { width: W, height: H } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;
  const done = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    Animated.timing(out, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => onDone());
  };
  useEffect(() => {
    if (!L) { onDone(); return; }
    const hold = () => { holdTimer.current = setTimeout(finish, HOLD); }; // wait 1.5 s on the final card, then open the dashboard
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) { t.setValue(1); hold(); return; }
      Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => finished && hold());
    }).catch(() => Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true }).start(hold));
    return () => { if (holdTimer.current) clearTimeout(holdTimer.current); };
  }, []);

  const lamps = useMemo(() => Array.from({ length: 7 }, (_, i) => i), []);
  const crowd = useMemo(() => Array.from({ length: 60 }, (_, i) => { const r = (n: number) => { const v = Math.sin(i * 91.7 + n * 13.1) * 9999; return v - Math.floor(v); }; return { x: r(1) * W, y: H * 0.36 + r(2) * H * 0.07, c: r(3) > 0.8 ? '#FDE68A' : r(3) > 0.5 ? '#F8FAFC' : '#94A3B8', o: 0.15 + r(4) * 0.4 }; }), [W, H]);
  if (!L) return null;
  const cx = W / 2, cy = H * 0.46, ball = Math.min(W, H) * 0.34;
  const fade = (a: number, b: number) => t.interpolate({ inputRange: [a, b], outputRange: [0, 1], extrapolate: 'clamp' });
  const hit = s(1.05); // moment of impact

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#05080D', opacity: out }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityRole="button" accessibilityLabel={`${L.name} intro. Tap to skip.`}>
        {/* ---------- stadium at night (slow camera push-in) ---------- */}
        <Animated.View style={[StyleSheet.absoluteFill, {
          opacity: t.interpolate({ inputRange: [0, s(0.15), s(1.25), s(1.55)], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
          transform: [{ scale: t.interpolate({ inputRange: [0, s(1.5)], outputRange: [1, 1.18], extrapolate: 'clamp' }) }, { translateY: t.interpolate({ inputRange: [0, s(1.5)], outputRange: [0, -H * 0.03], extrapolate: 'clamp' }) }],
        }]}>
          <Svg width={W} height={H}>
            <Defs>
              <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#020617" /><Stop offset="0.5" stopColor={L.deep} stopOpacity="0.9" /><Stop offset="1" stopColor="#020617" /></LinearGradient>
              <LinearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.32" /><Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" /></LinearGradient>
              <RadialGradient id="pitchGlow" cx="50%" cy="20%" r="80%"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" /><Stop offset="1" stopColor="#000000" stopOpacity="0.35" /></RadialGradient>
            </Defs>
            <Rect x="0" y="0" width={W} height={H} fill="url(#sky)" />
            {/* floodlight beams from both towers */}
            <Polygon points={`${W * 0.08},${H * 0.1} ${W * 0.62},${H} ${W * 0.05},${H}`} fill="url(#beam)" />
            <Polygon points={`${W * 0.92},${H * 0.1} ${W * 0.95},${H} ${W * 0.38},${H}`} fill="url(#beam)" />
            {/* stands and crowd */}
            <Path d={`M0 ${H * 0.33} Q${W / 2} ${H * 0.28} ${W} ${H * 0.33} L${W} ${H * 0.46} L0 ${H * 0.46} Z`} fill="#0B1220" />
            {crowd.map((c, i) => <Circle key={i} cx={c.x} cy={c.y} r={1.6} fill={c.c} opacity={c.o} />)}
            {/* playing surface in perspective */}
            <Path d={`M${-W * 0.3} ${H} L${W * 0.12} ${H * 0.45} L${W * 0.88} ${H * 0.45} L${W * 1.3} ${H} Z`} fill={L.field} />
            {[0.55, 0.68, 0.84].map((y, i) => <Path key={i} d={`M${W * (0.12 - (y - 0.45) * 0.8)} ${H * y} L${W * (0.88 + (y - 0.45) * 0.8)} ${H * y}`} stroke={L.fieldLine} strokeOpacity={0.35} strokeWidth={2} />)}
            {L.strip && <Path d={`M${W * 0.44} ${H * 0.45} L${W * 0.56} ${H * 0.45} L${W * 0.66} ${H} L${W * 0.34} ${H} Z`} fill={L.strip} opacity={0.9} />}
            <Rect x="0" y={H * 0.45} width={W} height={H * 0.55} fill="url(#pitchGlow)" />
          </Svg>
          {/* floodlight lamps flicker on */}
          {[0.08, 0.92].map((fx) => (
            <View key={fx} style={{ position: 'absolute', left: W * fx - 26, top: H * 0.085, flexDirection: 'row', flexWrap: 'wrap', width: 52, gap: 3 }}>
              {lamps.map((i) => <Animated.View key={i} style={{ width: 10, height: 6, borderRadius: 2, backgroundColor: '#FFFFFF', opacity: fade(s(0.05 + i * 0.03), s(0.12 + i * 0.03)), shadowColor: '#FFFFFF', shadowOpacity: 1, shadowRadius: 8 }} />)}
            </View>
          ))}
        </Animated.View>

        {/* ---------- motion trails behind the ball ---------- */}
        {[3, 2, 1].map((g) => (
          <Animated.View key={`tr${g}`} pointerEvents="none" style={{ position: 'absolute', left: cx - ball / 2, top: cy - ball / 2,
            opacity: t.interpolate({ inputRange: [s(0.2), s(0.5), hit, s(1.3)], outputRange: [0, 0.22 - g * 0.05, 0.3 - g * 0.06, 0], extrapolate: 'clamp' }),
            transform: [
              { translateX: t.interpolate({ inputRange: [s(0.15), hit, s(1.35)], outputRange: [W * 0.06, 0, W * 0.9], extrapolate: 'clamp' }) },
              { translateY: t.interpolate({ inputRange: [s(0.15), hit, s(1.35)], outputRange: [-H * 0.2 - g * 14, g * 10, -H * 0.55 + g * 30], extrapolate: 'clamp' }) },
              { scale: t.interpolate({ inputRange: [s(0.15), hit, s(1.35)], outputRange: [0.08, 0.95 - g * 0.12, 0.35], extrapolate: 'clamp' }) },
            ] }}>
            <View style={{ width: ball, height: ball, borderRadius: ball / 2, backgroundColor: L.accent }} />
          </Animated.View>
        ))}

        {/* ---------- the ball: flies at the camera in slow motion, spinning, then is struck away ---------- */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: cx - ball / 2, top: cy - ball / 2,
          opacity: t.interpolate({ inputRange: [s(0.12), s(0.25), s(1.25), s(1.4)], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
          transform: [
            { translateX: t.interpolate({ inputRange: [s(0.15), hit, s(1.35)], outputRange: [W * 0.06, 0, W * 0.9], extrapolate: 'clamp' }) },
            { translateY: t.interpolate({ inputRange: [s(0.15), s(0.6), hit, s(1.35)], outputRange: [-H * 0.2, -H * 0.06, 0, -H * 0.55], extrapolate: 'clamp' }) },
            { scale: t.interpolate({ inputRange: [s(0.15), s(0.7), hit, s(1.35)], outputRange: [0.08, 0.45, 1, 0.35], extrapolate: 'clamp' }) },
            { rotate: t.interpolate({ inputRange: [s(0.15), hit, s(1.35)], outputRange: ['0deg', '540deg', '1260deg'], extrapolate: 'clamp' }) },
          ] }}>
          {L.ball(ball)}
        </Animated.View>

        {/* ---------- the strike ---------- */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: cx - ball * 0.15, top: cy - ball * 0.05,
          opacity: t.interpolate({ inputRange: [s(0.8), s(0.92), s(1.2), s(1.32)], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
          transform: [
            { translateX: t.interpolate({ inputRange: [s(0.8), hit, s(1.3)], outputRange: [-W * 0.45, -ball * 0.25, W * 0.12], extrapolate: 'clamp' }) },
            { rotate: t.interpolate({ inputRange: [s(0.8), hit, s(1.3)], outputRange: ['-70deg', '-10deg', '35deg'], extrapolate: 'clamp' }) },
          ] }}>
          <MaterialCommunityIcons name={L.striker.icon as any} size={ball * 1.05} color={L.striker.color} style={{ textShadowColor: '#000', textShadowRadius: 14 }} />
        </Animated.View>
        {/* electric ripple + flash at impact */}
        {[0, 1, 2].map((k) => (
          <Animated.View key={`rp${k}`} pointerEvents="none" style={{ position: 'absolute', left: cx - 80, top: cy - 80, width: 160, height: 160, borderRadius: 80, borderWidth: 4 - k, borderColor: L.accent,
            opacity: t.interpolate({ inputRange: [hit + k * 0.012, hit + 0.03 + k * 0.012, s(1.6) + k * 0.02], outputRange: [0, 0.95, 0], extrapolate: 'clamp' }),
            transform: [{ scale: t.interpolate({ inputRange: [hit + k * 0.012, s(1.6) + k * 0.02], outputRange: [0.2, 4.2 + k], extrapolate: 'clamp' }) }] }} />
        ))}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: L.accent, opacity: t.interpolate({ inputRange: [hit - 0.005, hit + 0.01, hit + 0.06], outputRange: [0, 0.45, 0], extrapolate: 'clamp' }) }]} />

        {/* ---------- reveal on the sport's colour ---------- */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade(s(1.25), s(1.6)) }]}>
          <Svg width={W} height={H}>
            <Defs><RadialGradient id="rev" cx="50%" cy="42%" r="75%"><Stop offset="0" stopColor={L.primary} /><Stop offset="1" stopColor={L.deep} /></RadialGradient></Defs>
            <Rect x="0" y="0" width={W} height={H} fill="url(#rev)" />
            <G opacity={0.08}>{[0.15, 0.35, 0.55, 0.75, 0.95].map((y) => <Path key={y} d={`M${-W * 0.2} ${H * y} L${W * 1.2} ${H * (y - 0.18)}`} stroke={L.accent} strokeWidth={30} />)}</G>
          </Svg>
        </Animated.View>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingBottom: H * 0.06 }]}>
          <Animated.Text allowFontScaling={false} style={[st.sport, { fontSize: Math.min(W * (L.name.length > 8 ? 0.17 : 0.22), 110),
            opacity: fade(s(1.6), s(1.85)),
            transform: [{ translateY: t.interpolate({ inputRange: [s(1.6), s(2.15)], outputRange: [40, 0], extrapolate: 'clamp' }) }, { scale: t.interpolate({ inputRange: [s(1.6), s(1.95), s(2.2)], outputRange: [1.25, 0.97, 1], extrapolate: 'clamp' }) }] }]}>
            {L.name}
          </Animated.Text>
          <Animated.View style={{ height: 4, width: W * 0.22, borderRadius: 2, backgroundColor: L.accent, marginVertical: 14, transform: [{ scaleX: fade(s(1.85), s(2.2)) }] }} />
          <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: fade(s(2.2), s(2.45)),
            transform: [{ translateY: t.interpolate({ inputRange: [s(2.2), s(2.6)], outputRange: [16, 0], extrapolate: 'clamp' }) }] }}>
            <BoltLogo size={34} />
            <Text allowFontScaling={false} style={st.word}>SPORTS<Text style={{ color: BRAND.lime }}>HUB</Text></Text>
          </Animated.View>
          <Animated.Text allowFontScaling={false} style={[st.tag, { color: L.accent, opacity: fade(s(2.6), s(2.85)),
            transform: [{ translateY: t.interpolate({ inputRange: [s(2.6), s(2.95)], outputRange: [10, 0], extrapolate: 'clamp' }) }] }]}>
            {L.tagline}
          </Animated.Text>
        </View>
        <Animated.Text style={[st.skip, { opacity: t.interpolate({ inputRange: [0, s(0.4), s(2.6), 1], outputRange: [0, 0.6, 0.6, 0.6], extrapolate: 'clamp' }) }]}>Tap to skip</Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  sport: { color: '#FFFFFF', fontFamily: F.h, letterSpacing: 3, includeFontPadding: false, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 12 },
  word: { color: '#FFFFFF', fontFamily: F.h, fontSize: 34, letterSpacing: 1.5, includeFontPadding: false },
  tag: { marginTop: 12, fontFamily: F.sb, fontSize: 14, letterSpacing: 3 },
  skip: { position: 'absolute', bottom: 36, alignSelf: 'center', color: '#FFFFFF', fontFamily: F.m, fontSize: 12, letterSpacing: 1 },
});
