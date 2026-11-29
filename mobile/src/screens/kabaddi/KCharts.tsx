import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, TIGHT } from '../../ui';

export const RAID_BLUE = '#1F4E99';
export const TACKLE_GREEN = '#2E7D32';

/**
 * Grouped bars (e.g. raid + tackle points per match). Tap a group to highlight it; the others fade.
 * `onSelect` reports the picked index so the screen can show details underneath.
 */
export function GroupedBars({ labels, series, height = 200, selected, onSelect }: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  height?: number;
  selected?: number | null;
  onSelect?: (i: number | null) => void;
}) {
  const [own, setOwn] = useState<number | null>(null);
  const sel = selected !== undefined ? selected : own;
  const pick = (i: number) => { const v = sel === i ? null : i; setOwn(v); onSelect?.(v); };
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * 4;
  const ticks = [4, 3, 2, 1, 0].map((i) => step * i);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ height, justifyContent: 'space-between', alignItems: 'flex-end', marginTop: -7, marginBottom: 7 }}>
          {ticks.map((t) => <Text key={t} maxFontSizeMultiplier={TIGHT} style={g.tick}>{t}</Text>)}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ height, borderBottomWidth: 1, borderBottomColor: C.line }}>
            {[0, 1, 2, 3].map((i) => <View key={i} style={[g.grid, { top: (height / 4) * i }]} />)}
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingHorizontal: 4 }}>
              {labels.map((_, i) => (
                <Pressable key={i} onPress={() => pick(i)} accessibilityLabel={`${labels[i]}: ${series.map((s) => `${s.values[i] ?? 0} ${s.name}`).join(', ')}`}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: '100%', opacity: sel == null || sel === i ? 1 : 0.45 }}>
                  {series.map((s) => {
                    const v = s.values[i] ?? 0;
                    return (
                      <View key={s.name} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                        {sel === i && <Text maxFontSizeMultiplier={TIGHT} style={g.val}>{v}</Text>}
                        <View style={{ width: '100%', maxWidth: 40, height: v > 0 ? Math.max(3, (v / top) * height) : 0, backgroundColor: s.color, borderTopLeftRadius: 6, borderTopRightRadius: 6 }} />
                      </View>
                    );
                  })}
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 4, marginTop: 6 }}>
            {labels.map((l, i) => <Text key={i} maxFontSizeMultiplier={TIGHT} style={[g.tick, { flex: 1 }, sel === i && { color: C.text, fontFamily: F.b }]} numberOfLines={1}>{l}</Text>)}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20 }}>
        {series.map((s) => (
          <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
            <Text style={g.tick}>{s.name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const g = StyleSheet.create({
  tick: { color: C.sub, fontSize: 12, fontFamily: F.r },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.line, opacity: 0.6 },
  val: { color: C.text, fontSize: 11, fontFamily: F.b, marginBottom: 2 },
});
