import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { F } from '../../ui';

export const TEAM_A = '#8B1A1A';
export const TEAM_B = '#1D4ED8';
// Defender spots on the left half (x, y as shares of the whole court); the right half mirrors them.
const SPOTS = [[0.11, 0.22], [0.11, 0.78], [0.26, 0.32], [0.26, 0.68], [0.38, 0.5], [0.18, 0.5], [0.4, 0.2]];
// Lines: end lines' lobby edge, baulk, mid line (as x shares)
const LINES = [0.09, 0.22, 0.5, 0.78, 0.91];

type Half = { name: string; color: string; ids: string[] };

/** Top-down court: both teams' players on the mat; the raider (yellow ring) is shown across the mid line. */
export function Court({ left, right, raider, raiderSide, names }: { left: Half; right: Half; raider?: string; raiderSide?: 'left' | 'right'; names?: (id: string) => string }) {
  const [w, setW] = useState(0);
  const pad = w * 0.04, cw = w - pad * 2, ch = cw * 0.5, dot = Math.max(22, Math.min(40, cw * 0.065));
  const place = (h: Half, side: 'left' | 'right') => {
    const keep = h.ids.filter((id) => !(raider && id === raider && raiderSide === side));
    return keep.slice(0, SPOTS.length).map((id, i) => {
      const [sx, sy] = SPOTS[i];
      return { id, x: side === 'left' ? sx : 1 - sx, y: sy, color: h.color };
    });
  };
  const dots = [...place(left, 'left'), ...place(right, 'right')];
  if (raider && raiderSide) dots.push({ id: raider, x: raiderSide === 'left' ? 0.56 : 0.44, y: 0.3, color: (raiderSide === 'left' ? left : right).color, raider: true } as any);
  return (
    <View style={{ gap: 8 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[c.frame, { padding: pad, borderRadius: Math.max(8, pad) }]} accessibilityLabel={`${left.name} ${left.ids.length} on the mat, ${right.name} ${right.ids.length} on the mat`}>
        {w > 0 && (
          <View style={[c.court, { width: cw, height: ch }]}>
            {LINES.map((lx) => <View key={lx} style={[c.vline, { left: lx * cw - 1.5 }]} />)}
            {dots.map((d: any) => (
              <View key={`${d.id}-${d.x}`} style={[c.dot, { width: dot, height: dot, borderRadius: dot / 2, left: d.x * cw - dot / 2, top: d.y * ch - dot / 2, backgroundColor: d.color }, d.raider && { borderColor: '#FACC15', borderWidth: 4 }]}>
                {names && dot >= 30 ? <Text style={c.ini} numberOfLines={1}>{(names(d.id) || '?').slice(0, 1).toUpperCase()}</Text> : null}
              </View>
            ))}
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[c.lbl, { color: left.color }]}>{left.name} · {left.ids.length} active</Text>
        <Text style={[c.lbl, { color: right.color }]}>{right.name} · {right.ids.length} active</Text>
      </View>
    </View>
  );
}

const c = StyleSheet.create({
  frame: { backgroundColor: '#E8B277', alignItems: 'center' },
  court: { backgroundColor: '#CD6155', borderWidth: 3, borderColor: '#fff' },
  vline: { position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: '#fff' },
  dot: { position: 'absolute', borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ini: { color: '#fff', fontFamily: F.b, fontSize: 12 },
  lbl: { fontFamily: F.sb, fontSize: 13 },
});
