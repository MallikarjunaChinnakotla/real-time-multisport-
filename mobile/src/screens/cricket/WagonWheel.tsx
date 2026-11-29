import { useState } from 'react';
import { GestureResponderEvent, Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';

/**
 * Field zones, clockwise from straight down the ground, for a RIGHT-handed batter seen from behind
 * (bowler at the top, off side on the right). Left-handers are mirrored. 9 zones of 40°.
 */
export const ZONES = ['Straight', 'Mid-off', 'Cover', 'Point', 'Third man', 'Fine leg', 'Square leg', 'Mid-wicket', 'Mid-on'] as const;

/** Angle in degrees, 0 = straight, clockwise, from a point relative to the batter (x right, y down). */
const angleOf = (x: number, y: number) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

/** Zone name for a shot at (x, y); left-handers see the field mirrored. */
export function zoneOf(x: number, y: number, leftHanded = false) {
  let a = angleOf(x, y);
  if (leftHanded) a = (360 - a) % 360;
  return ZONES[Math.floor(((a + 20) % 360) / 40)];
}

export type Shot = { x: number; y: number; runs: number; boundary: boolean };

/** Shots (with a recorded direction) from a list of balls, optionally for one batter. Runs off the bat only. */
export function shotsOf(balls: any[], batterId?: string): Shot[] {
  return balls
    .filter((b) => b.shot_x != null && b.shot_x !== '' && (!batterId || String(b.striker) === batterId))
    .map((b) => {
      const runs = Number(b.runs_bat) || 0;
      return { x: Number(b.shot_x), y: Number(b.shot_y), runs, boundary: (runs === 4 || runs === 6) && b.boundary !== 'No' };
    })
    .filter((s) => s.runs > 0 && isFinite(s.x) && isFinite(s.y));
}

/** Runs per zone, for a small summary under the wheel. */
export function runsByZone(balls: any[], batterId?: string, leftHanded = false) {
  const out: Record<string, number> = {};
  for (const b of balls) {
    if (b.shot_x == null || b.shot_x === '' || (batterId && String(b.striker) !== batterId)) continue;
    const z = b.shot_zone || zoneOf(Number(b.shot_x), Number(b.shot_y), leftHanded);
    out[z] = (out[z] ?? 0) + (Number(b.runs_bat) || 0);
  }
  return out;
}

const COL = { field: '#DCEFDF', rim: '#1B6B47', grid: '#9CC7A8', four: '#1B6B47', six: '#E07B00', run: '#64748B', pitch: '#D8BC86' };

/**
 * Batting wagon wheel. Fours green, sixes orange, other scoring shots grey; boundaries reach the rope.
 * With `onPick`, tapping the field reports where the ball went (x, y in -1..1 from the batter) and its zone.
 */
export default function WagonWheel({
  shots = [], size = 300, leftHanded = false, onPick, pickRuns,
}: {
  shots?: Shot[]; size?: number; leftHanded?: boolean;
  onPick?: (p: { x: number; y: number; zone: string }) => void; pickRuns?: number;
}) {
  const [picked, setPicked] = useState<{ x: number; y: number } | null>(null);
  const c = size / 2, r = size * 0.36, labelR = size * 0.455;
  const end = (s: { x: number; y: number }, toRim: boolean) => {
    const len = Math.hypot(s.x, s.y) || 1;
    const k = toRim ? 1 / len : Math.min(1, Math.max(0.25, len)) / len;
    return { x: c + s.x * k * r, y: c + s.y * k * r };
  };
  // Zone boundary lines and label positions (mirrored for left-handers).
  const bounds = Array.from({ length: 9 }, (_, i) => 20 + i * 40);
  const labels = ZONES.map((z, i) => {
    const a = ((leftHanded ? 360 - i * 40 : i * 40) * Math.PI) / 180;
    return { z, x: c + Math.sin(a) * labelR, y: c - Math.cos(a) * labelR };
  });

  const tap = (e: GestureResponderEvent) => {
    if (!onPick) return;
    const { locationX, locationY } = e.nativeEvent;
    let x = (locationX - c) / r, y = (locationY - c) / r;
    const len = Math.hypot(x, y);
    if (len < 0.08) return; // too close to the batter to tell
    if (len > 1) { x /= len; y /= len; }
    const p = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    setPicked(p);
    onPick({ ...p, zone: zoneOf(p.x, p.y, leftHanded) });
  };

  const colour = (s: Shot) => (s.boundary && s.runs === 6 ? COL.six : s.boundary ? COL.four : COL.run);
  const fs = Math.max(10, size * 0.042);

  const svg = (
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} fill={COL.field} stroke={COL.rim} strokeWidth={4} />
      <Circle cx={c} cy={c} r={r * 0.62} fill="none" stroke={COL.grid} strokeWidth={1.5} strokeDasharray="6 6" />
      {bounds.map((deg) => {
        const a = (deg * Math.PI) / 180;
        return <Line key={deg} x1={c} y1={c} x2={c + Math.sin(a) * r} y2={c - Math.cos(a) * r} stroke={COL.grid} strokeWidth={1} />;
      })}
      <Rect x={c - r * 0.07} y={c - r * 0.42} width={r * 0.14} height={r * 0.46} rx={3} fill={COL.pitch} />
      <Line x1={c - r * 0.1} y1={c - r * 0.36} x2={c + r * 0.1} y2={c - r * 0.36} stroke="#fff" strokeWidth={2} />
      {labels.map((l) => (
        <SvgText key={l.z} x={l.x} y={l.y + fs * 0.35} fontSize={fs} fill="#475569" textAnchor="middle">{l.z}</SvgText>
      ))}
      {shots.map((s, i) => {
        const e = end(s, s.boundary);
        return (
          <G key={i}>
            <Line x1={c} y1={c} x2={e.x} y2={e.y} stroke={colour(s)} strokeWidth={3} strokeLinecap="round" />
            <Circle cx={e.x} cy={e.y} r={4.5} fill={colour(s)} />
          </G>
        );
      })}
      {picked && (() => {
        const boundary = pickRuns === 4 || pickRuns === 6;
        const e = end(picked, boundary);
        const col = pickRuns === 6 ? COL.six : pickRuns === 4 ? COL.four : COL.run;
        return (
          <G>
            <Line x1={c} y1={c} x2={e.x} y2={e.y} stroke={col} strokeWidth={4} strokeLinecap="round" />
            <Circle cx={e.x} cy={e.y} r={7} fill={col} stroke="#fff" strokeWidth={2} />
          </G>
        );
      })()}
      <Circle cx={c} cy={c} r={7} fill="#0F3D2A" />
    </Svg>
  );

  return onPick ? (
    <Pressable onPress={tap} accessibilityLabel="Tap where the ball went" style={{ width: size, height: size, alignSelf: 'center' }}>
      {/* Touches go to the Pressable, so locationX/Y are measured from the wheel's top-left corner. */}
      <View pointerEvents="none">{svg}</View>
    </Pressable>
  ) : (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>{svg}</View>
  );
}
