import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, TIGHT, useAccent } from '../../ui';

/** One icon component for both sets: "mci:trophy-outline" uses MaterialCommunityIcons, anything else Feather. */
export function Icon({ name, size = 22, color = C.text }: { name: string; size?: number; color?: string }) {
  if (name.startsWith('mci:')) return <MaterialCommunityIcons name={name.slice(4) as any} size={size} color={color} />;
  return <Feather name={name as any} size={size} color={color} />;
}

export function Header({ title, onBack, onProfile, onAlerts, alerts = 0 }: { title: string; onBack: () => void; onProfile?: () => void; onAlerts?: () => void; alerts?: number }) {
  const A = useAccent();
  const tinted = A.primary !== C.primary; // sport accent → coloured header icons
  return (
    <View style={st.header}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityLabel="Back">
        <Icon name="arrow-left" size={24} />
      </Pressable>
      <Text style={st.headerTitle} numberOfLines={1}>{title}</Text>
      {onAlerts ? (
        <Pressable onPress={onAlerts} hitSlop={8} style={st.bell} accessibilityLabel={`Alerts${alerts ? `, ${alerts} new` : ''}`}>
          <Icon name="bell" size={22} color={tinted ? A.primary : C.text} />
          {alerts > 0 && (
            <View style={st.bellBadge}><Text style={st.badgeText}>{alerts > 99 ? '99+' : alerts}</Text></View>
          )}
        </Pressable>
      ) : null}
      {onProfile ? (
        <Pressable onPress={onProfile} style={[st.avatar, tinted && { backgroundColor: 'transparent', borderColor: 'transparent', width: 36 }]} accessibilityLabel="Profile">
          <Icon name={tinted ? 'mci:account-circle-outline' : 'user'} size={tinted ? 26 : 20} color={tinted ? A.primary : C.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTitle({ title, action, onAction, right }: { title: string; action?: string; onAction?: () => void; right?: React.ReactNode }) {
  const A = useAccent();
  return (
    <View style={st.section}>
      <Text style={st.sectionTitle}>{title}</Text>
      {right}
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={[st.action, { color: A.primary }]}>{action}</Text>
          <Icon name="chevron-right" size={18} color={A.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const TEAM_COLORS = ['#16A34A', '#D97706', '#0284C7', '#DB2777', '#7C3AED', '#EA580C', '#0D9488'];
export const teamColor = (id: any) => TEAM_COLORS[Math.abs(Number(id) || 0) % TEAM_COLORS.length];

/** Round tinted badge with an icon — used for teams (shield), tournaments (trophy), players (person). */
export function Badge({ icon, color: given, size = 46 }: { icon: string; color?: string; size?: number }) {
  const A = useAccent();
  const color = given ?? A.primary;
  return (
    <View style={[st.badge, { width: size, height: size, borderRadius: size / 2, backgroundColor: color + '26', borderColor: color + '55' }]}>
      <Icon name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

/**
 * Simple bar chart (plain Views, works in Expo Go): y-axis gridlines at quarters of a rounded-up max,
 * value above each bar, label under it. `notOut` adds a "*" to that bar's value.
 */
export function BarChart({ values, labels, color = '#2A5599', notOut = [], height = 180, step = 25 }: {
  values: number[]; labels: string[]; color?: string; notOut?: boolean[]; height?: number; step?: number;
}) {
  const top = Math.max(step * 4, Math.ceil(Math.max(0, ...values) / (step * 4)) * step * 4);
  const ticks = [4, 3, 2, 1, 0].map((i) => (top / 4) * i);
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ height, justifyContent: 'space-between', alignItems: 'flex-end', marginTop: -7, marginBottom: 7 }}>
        {ticks.map((t) => <Text key={t} maxFontSizeMultiplier={TIGHT} style={st.chartTick}>{Math.round(t)}</Text>)}
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ height, borderBottomWidth: 1, borderBottomColor: C.line }}>
          {ticks.slice(0, 4).map((t, i) => <View key={t} style={[st.chartGrid, { top: (height / 4) * i }]} />)}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 4 }}>
            {values.map((v, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <Text maxFontSizeMultiplier={TIGHT} style={st.chartVal}>{v}{notOut[i] ? '*' : ''}</Text>
                <View style={{ width: '100%', maxWidth: 64, height: Math.max(2, (v / top) * (height - 22)), backgroundColor: color, borderTopLeftRadius: 8, borderTopRightRadius: 8 }} />
              </View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 4, marginTop: 6 }}>
          {labels.map((l, i) => <Text key={i} maxFontSizeMultiplier={TIGHT} style={[st.chartTick, { flex: 1, textAlign: 'center' }]} numberOfLines={1}>{l}</Text>)}
        </View>
      </View>
    </View>
  );
}

export function Panel({ children, style, onPress }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [st.panel, style, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

/** Row inside a Panel: badge, two lines of text, chevron. */
export function ListRow({ icon, color, title, subtitle, onPress, first }: { icon: string; color?: string; title: string; subtitle?: string; onPress?: () => void; first?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [st.listRow, !first && st.listRowLine, pressed && { opacity: 0.7 }]}>
      <Badge icon={icon} color={color} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.rowTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={st.rowSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {onPress ? <Icon name="chevron-right" size={22} color={C.sub} /> : null}
    </Pressable>
  );
}

/**
 * Swipeable row of cards. One card fills the width; when there are more, the next one peeks in
 * from the right so it's obvious you can swipe, and dots show where you are.
 */
export function Carousel<T>({ items, keyOf, render }: { items: T[]; keyOf: (item: T) => string; render: (item: T) => React.ReactNode }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const A = useAccent();
  const GAP = 12;
  const PEEK = items.length > 1 ? 28 : 0;
  const cardW = Math.max(0, width - PEEK);
  const step = cardW + GAP;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (step || 1));
    if (i !== index) setIndex(Math.max(0, Math.min(items.length - 1, i)));
  };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: 10 }}>
      {width > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          scrollEnabled={items.length > 1}
          onScroll={onScroll}
          scrollEventThrottle={32}
          contentContainerStyle={{ gap: GAP }}
        >
          {items.map((it) => (
            <View key={keyOf(it)} style={{ width: cardW }}>{render(it)}</View>
          ))}
        </ScrollView>
      )}
      {items.length > 1 && (
        <View style={st.dots} accessibilityLabel={`${index + 1} of ${items.length}`}>
          {items.map((it, i) => (
            <View key={keyOf(it)} style={[st.dotItem, i === index && st.dotOn, i === index && { backgroundColor: A.primary }]} />
          ))}
        </View>
      )}
    </View>
  );
}

export type Tab = 'home' | 'matches' | 'stats' | 'profile';

export function BottomBar({ active, onTab, onCreate }: { active: Tab | null; onTab: (t: Tab) => void; onCreate: () => void }) {
  const insets = useSafeAreaInsets();
  const A = useAccent();
  const item = (t: Tab, icon: string, label: string) => {
    const on = active === t;
    return (
      <Pressable key={t} onPress={() => onTab(t)} style={st.tab} accessibilityRole="tab" accessibilityState={{ selected: on }}>
        <Icon name={icon} size={23} color={on ? A.primary : C.sub} />
        <Text maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={[st.tabText, on && { color: A.primary }]}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {item('home', 'home', 'Home')}
      {item('matches', 'calendar', 'Matches')}
      <Pressable onPress={onCreate} style={st.tab} accessibilityLabel="Create">
        <View style={[st.plus, { backgroundColor: A.primary }]}><Icon name="plus" size={26} color={A.onPrimary} /></View>
        <Text maxFontSizeMultiplier={TIGHT} numberOfLines={1} style={st.tabText}>Create</Text>
      </Pressable>
      {item('stats', 'bar-chart-2', 'Stats')}
      {item('profile', 'user', 'Profile')}
    </View>
  );
}

export const st = StyleSheet.create({
  chartTick: { color: C.sub, fontSize: 12, fontFamily: F.r },
  chartGrid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.line, opacity: 0.6 },
  chartVal: { color: C.text, fontSize: 12, fontFamily: F.b, marginBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  headerTitle: { flex: 1, color: C.text, fontSize: 24, fontFamily: F.b },
  bell: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  bellBadge: { position: 'absolute', top: 4, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { color: '#fff', fontSize: 10, fontFamily: F.b },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.raised, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 },
  sectionTitle: { flex: 1, color: C.text, fontSize: 20, fontFamily: F.b },
  action: { color: C.primary, fontSize: 14, fontFamily: F.sb },
  badge: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  panel: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  listRowLine: { borderTopWidth: 1, borderTopColor: C.line },
  rowTitle: { color: C.text, fontSize: 16, fontFamily: F.b },
  rowSub: { color: C.sub, fontSize: 13, fontFamily: F.r },
  bar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 4 },
  tabText: { color: C.sub, fontSize: 12, fontFamily: F.m },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dotItem: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.line },
  dotOn: { width: 20, backgroundColor: C.primary },
  plus: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', marginTop: -14 },
});
