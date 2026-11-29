import { useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { C, F } from '../../ui';

export const SERIES = ['#2A5599', '#2E8B57', '#E07B00', '#7C3AED', '#C0392B'];

/** Width of the parent, measured once laid out. */
function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  return { w, onLayout: (e: LayoutChangeEvent) => setW(Math.max(160, Math.round(e.nativeEvent.layout.width))) };
}

/** Rounded-up axis maximum and 4 tick steps (e.g. 0, 55, 110, 165, 220). */
function axis(minV: number, maxV: number, fromZero: boolean) {
  const lo = fromZero ? 0 : Math.floor(minV * 10) / 10;
  const span = Math.max(1e-6, maxV - lo);
  const raw = span / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? raw;
  const start = fromZero ? 0 : Math.floor(lo / step) * step;
  return { lo: start, hi: start + step * 4, ticks: [0, 1, 2, 3, 4].map((i) => start + step * i) };
}
const fmtTick = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1));

/**
 * Line chart with one or more series (e.g. economy trend, run progression). Tap to see the values at a point.
 * `null` values leave a gap.
 */
export function LineChart({ series, labels, height = 220, fromZero = false, decimals = 1, unit = '' }: {
  series: { name: string; color?: string; values: (number | null)[] }[]; labels: string[]; height?: number; fromZero?: boolean; decimals?: number; unit?: string;
}) {
  const { w, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null && isFinite(v));
  if (!all.length) return <Text style={{ color: C.sub, fontFamily: F.r }}>Not enough data yet.</Text>;
  const ax = axis(Math.min(...all), Math.max(...all), fromZero);
  const padL = 40, padR = 12, padT = 10, padB = 26;
  const iw = w - padL - padR, ih = height - padT - padB;
  const n = Math.max(1, labels.length - 1);
  const X = (i: number) => padL + (iw * i) / n;
  const Y = (v: number) => padT + ih - ((v - ax.lo) / (ax.hi - ax.lo)) * ih;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(iw / 44))));
  const tap = (e: GestureResponderEvent) => {
    const i = Math.round(((e.nativeEvent.locationX - padL) / iw) * n);
    setSel(i >= 0 && i < labels.length ? (sel === i ? null : i) : null);
  };
  return (
    <View onLayout={onLayout}>
      <Pressable onPress={tap} accessibilityLabel="Chart: tap for values">
        <View pointerEvents="none">
          <Svg width={w} height={height}>
            {ax.ticks.map((t) => (
              <G key={t}>
                <Line x1={padL} x2={w - padR} y1={Y(t)} y2={Y(t)} stroke={C.line} strokeDasharray="3 4" />
                <SvgText x={padL - 6} y={Y(t) + 4} fontSize={11} fill={C.sub} textAnchor="end">{fmtTick(t)}</SvgText>
              </G>
            ))}
            {labels.map((l, i) => (i % every === 0 || i === labels.length - 1 ? (
              <SvgText key={i} x={X(i)} y={height - 6} fontSize={11} fill={C.sub} textAnchor="middle">{l}</SvgText>
            ) : null))}
            {sel != null && <Line x1={X(sel)} x2={X(sel)} y1={padT} y2={padT + ih} stroke={C.line} strokeWidth={1.5} />}
            {series.map((s, si) => {
              const col = s.color ?? SERIES[si % SERIES.length];
              const pts = s.values.map((v, i) => (v != null && isFinite(v) ? `${X(i)},${Y(v)}` : null));
              const segs: string[][] = [[]];
              pts.forEach((p) => (p ? segs[segs.length - 1].push(p) : segs.push([])));
              return (
                <G key={s.name}>
                  {segs.filter((sg) => sg.length > 1).map((sg, k) => <Polyline key={k} points={sg.join(' ')} fill="none" stroke={col} strokeWidth={2.5} />)}
                  {s.values.map((v, i) => (v != null && isFinite(v) && (s.values.length <= 25 || i === sel) ? (
                    <Circle key={i} cx={X(i)} cy={Y(v)} r={i === sel ? 5.5 : 4} fill={col} stroke="#1E293B" strokeWidth={1} />
                  ) : null))}
                </G>
              );
            })}
          </Svg>
        </View>
      </Pressable>
      {sel != null && (
        <View style={{ position: 'absolute', top: 8, left: Math.min(Math.max(padL, X(sel) - 70), w - 150), backgroundColor: '#1F2937', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 130 }}>
          <Text style={{ color: '#fff', fontFamily: F.b, fontSize: 12, marginBottom: 4 }}>{labels[sel]}</Text>
          {series.map((s, si) => (
            <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: s.color ?? SERIES[si % SERIES.length] }} />
              <Text style={{ color: '#E5E7EB', fontFamily: F.r, fontSize: 12, flex: 1 }} numberOfLines={1}>{s.name}</Text>
              <Text style={{ color: '#fff', fontFamily: F.b, fontSize: 12 }}>{s.values[sel] != null ? `${Number(s.values[sel]).toFixed(decimals)}${unit}` : '–'}</Text>
            </View>
          ))}
        </View>
      )}
      {series.length > 1 && <Legend items={series.map((s, i) => ({ label: s.name, color: s.color ?? SERIES[i % SERIES.length] }))} />}
    </View>
  );
}

export function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 8 }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: it.color }} />
          <Text style={{ color: C.sub, fontFamily: F.r, fontSize: 12 }}>{it.label}{it.value ? ` ${it.value}` : ''}</Text>
        </View>
      ))}
    </View>
  );
}

/** Donut chart (e.g. scoring distribution). */
export function Donut({ parts, size = 220, center }: { parts: { label: string; value: number; color: string }[]; size?: number; center?: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <Text style={{ color: C.sub, fontFamily: F.r }}>Not enough data yet.</Text>;
  const r = size / 2 - 4, ri = r * 0.55, c = size / 2;
  let a0 = -Math.PI / 2;
  const arcs = parts.filter((p) => p.value > 0).map((p) => {
    const a1 = a0 + (p.value / total) * Math.PI * 2;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad: number, a: number) => `${c + rad * Math.cos(a)} ${c + rad * Math.sin(a)}`;
    const full = p.value === total;
    const d = full
      ? `M ${c - r} ${c} A ${r} ${r} 0 1 1 ${c + r} ${c} A ${r} ${r} 0 1 1 ${c - r} ${c} M ${c - ri} ${c} A ${ri} ${ri} 0 1 0 ${c + ri} ${c} A ${ri} ${ri} 0 1 0 ${c - ri} ${c} Z`
      : `M ${pt(r, a0)} A ${r} ${r} 0 ${big} 1 ${pt(r, a1)} L ${pt(ri, a1)} A ${ri} ${ri} 0 ${big} 0 ${pt(ri, a0)} Z`;
    a0 = a1;
    return { d, color: p.color, label: p.label };
  });
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={size} height={size}>
        {arcs.map((a) => <Path key={a.label} d={a.d} fill={a.color} stroke="#1E293B" strokeWidth={1.5} fillRule="evenodd" />)}
        {center ? <SvgText x={c} y={c + 6} fontSize={18} fontWeight="bold" fill={C.text} textAnchor="middle">{center}</SvgText> : null}
      </Svg>
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color, value: `${p.value} (${Math.round((p.value / total) * 100)}%)` }))} />
    </View>
  );
}

/** Runs per over (Manhattan) for one or two innings side by side; red dots mark wickets. */
export function OverBars({ series, height = 200 }: { series: { name: string; color?: string; overs: { runs: number; wkts: number }[] }[]; height?: number }) {
  const { w, onLayout } = useWidth();
  const n = Math.max(0, ...series.map((s) => s.overs.length));
  if (!n) return <Text style={{ color: C.sub, fontFamily: F.r }}>No overs bowled yet.</Text>;
  const maxRuns = Math.max(1, ...series.flatMap((s) => s.overs.map((o) => o.runs)));
  const ax = axis(0, maxRuns, true);
  const padL = 32, padR = 6, padT = 14, padB = 22;
  const iw = w - padL - padR, ih = height - padT - padB;
  const slot = iw / n, bw = Math.max(2, (slot * 0.8) / series.length);
  const Y = (v: number) => padT + ih - (v / ax.hi) * ih;
  const every = Math.max(1, Math.ceil(n / Math.floor(iw / 26)));
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        {ax.ticks.map((t) => (
          <G key={t}>
            <Line x1={padL} x2={w - padR} y1={Y(t)} y2={Y(t)} stroke={C.line} strokeDasharray="3 4" />
            <SvgText x={padL - 5} y={Y(t) + 4} fontSize={10} fill={C.sub} textAnchor="end">{fmtTick(t)}</SvgText>
          </G>
        ))}
        {Array.from({ length: n }, (_, i) => (
          <G key={i}>
            {series.map((s, si) => {
              const o = s.overs[i];
              if (!o) return null;
              const x = padL + slot * i + slot * 0.1 + bw * si;
              const col = s.color ?? SERIES[si % SERIES.length];
              return (
                <G key={si}>
                  <Rect x={x} y={Y(o.runs)} width={bw} height={Math.max(1, padT + ih - Y(o.runs))} fill={col} rx={2} />
                  {Array.from({ length: o.wkts }, (_, k) => <Circle key={k} cx={x + bw / 2} cy={Y(o.runs) - 5 - k * 8} r={3.5} fill="#DC2626" />)}
                </G>
              );
            })}
            {(i % every === 0) && <SvgText x={padL + slot * i + slot / 2} y={height - 6} fontSize={10} fill={C.sub} textAnchor="middle">{i + 1}</SvgText>}
          </G>
        ))}
      </Svg>
      <Legend items={[...series.map((s, i) => ({ label: s.name, color: s.color ?? SERIES[i % SERIES.length] })), { label: 'Wicket', color: '#DC2626' }]} />
    </View>
  );
}

/** Small table for analytics breakdowns. */
export function MiniTable({ head, rows, firstWide = 1.6 }: { head: string[]; rows: (string | number)[][]; firstWide?: number }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line }}>
        {head.map((h, i) => <Text key={h} style={{ flex: i === 0 ? firstWide : 1, color: C.sub, fontFamily: F.b, fontSize: 12, textAlign: i === 0 ? 'left' : 'right' }} numberOfLines={1}>{h}</Text>)}
      </View>
      {rows.map((r, ri) => (
        <View key={ri} style={{ flexDirection: 'row', paddingVertical: 8, borderBottomWidth: ri < rows.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
          {r.map((c, i) => <Text key={i} style={{ flex: i === 0 ? firstWide : 1, color: C.text, fontFamily: i === 0 ? F.sb : F.r, fontSize: 13, textAlign: i === 0 ? 'left' : 'right', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{c}</Text>)}
        </View>
      ))}
    </View>
  );
}
