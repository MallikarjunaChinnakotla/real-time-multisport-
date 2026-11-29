import Feather from '@expo/vector-icons/Feather';
import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { API_URL } from './api';

/** SportsHub palette — premium dark mode. */
export const C = {
  bg: '#FFFFFF', // app background (white)
  card: '#FFFFFF', // cards / panels (separated by borders)
  raised: '#F1F5F3', // chips, keys, secondary buttons
  input: '#F8FAF9',
  line: '#E2E8E5', // card borders
  text: '#0F172A', // primary text
  sub: '#5B6472', // secondary text
  faint: '#94A3B8',
  primary: '#16784A', // primary accent (green — readable on white)
  onPrimary: '#FFFFFF', // text on the accent
  primarySoft: '#E7F4EC',
  lime: '#B8F34A', // accent on the dark-green highlight cards only
  onLime: '#0B101B',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warn: '#D97706',
};

/** Sport accent: cricket is green (default), kabaddi red. Shared components read it via useAccent(). */
export type Accent = { primary: string; onPrimary: string; soft: string; dark: string; darkSub: string; hi: string; bg: string };
export const GREEN: Accent = { primary: C.primary, onPrimary: C.onPrimary, soft: C.primarySoft, dark: '#123D2C', darkSub: '#B6CFC2', hi: C.lime, bg: C.bg };
export const RED: Accent = { primary: '#B91C1C', onPrimary: '#FFFFFF', soft: '#FEF2F2', dark: '#7F1D1D', darkSub: '#FECACA', hi: '#FFFFFF', bg: '#F5F7F9' };
/** Badminton: teal. */
export const TEAL: Accent = { primary: '#0E7490', onPrimary: '#FFFFFF', soft: '#ECFEFF', dark: '#164E63', darkSub: '#A5F3FC', hi: '#FFFFFF', bg: '#F5F7F9' };
export const AccentContext = React.createContext<Accent>(GREEN);
export const useAccent = () => React.useContext(AccentContext);

/** SPORTSHUB brand: Midnight Navy background, Electric Lime primary, Pure White. */
export const BRAND = { navy: '#0C1422', lime: '#C4F354', white: '#FFFFFF' };

/** Inter weights (custom fonts need a family per weight; fontWeight alone won't switch them on Android). */
export const F = {
  r: 'Inter_400Regular',
  m: 'Inter_500Medium',
  sb: 'Inter_600SemiBold',
  b: 'Inter_700Bold',
  xb: 'Inter_800ExtraBold',
  k: 'Inter_900Black',
  /** headings: Barlow Condensed Bold */
  h: 'BarlowCondensed_700Bold',
};

/** Loads data with loading/error state; call reload() after a write. */
export function useLoader<T>(fn: () => Promise<T>, deps: any[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, loading, error, reload };
}

/** Wraps a write so failures show an alert instead of crashing silently. */
export async function attempt(fn: () => Promise<any>) {
  try {
    await fn();
    return true;
  } catch (e: any) {
    Alert.alert('Something went wrong', e?.message ?? String(e));
    return false;
  }
}

export const confirmDelete = (what: string, onYes: () => void) =>
  Alert.alert(`Delete ${what}?`, 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onYes },
  ]);

// ---------- Responsive layout ----------

/** Breakpoints: small phones (< 360 px), wide = tablets & phones in landscape (≥ 720 px). */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  return { width, height, fontScale, small: width < 360, wide: width >= 720, landscape: width > height };
}

/** Readable content widths: forms/lists stay narrow on tablets, scoring screens may use two columns. */
export const MAX_W = { form: 760, wide: 1180 };

/** Cap for system font scaling on dense UI (keypads, tables, tab labels) so big-text settings don't break layouts. */
export const TIGHT = 1.3;
/** Seconds → "MM:SS" (clocks, suspensions, breaks). */
export const mmss = (sec: number) => `${String(Math.floor(Math.max(0, sec) / 60)).padStart(2, '0')}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;
/** [value, label] pairs → Select options. */
export const toOptions = (l: [string, string][]) => l.map(([value, label]) => ({ value, label }));

/** Two columns side by side on wide screens; stacked (left, then right) on phones. */
export function Columns({ wide, left, right, leftFlex = 1.15 }: { wide: boolean; left: React.ReactNode; right?: React.ReactNode; leftFlex?: number }) {
  if (!wide || !right) return <>{left}{right}</>;
  return (
    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
      <View style={{ flex: leftFlex, gap: 12, minWidth: 0 }}>{left}</View>
      <View style={{ flex: 1, gap: 12, minWidth: 0 }}>{right}</View>
    </View>
  );
}

export function Page({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { small } = useLayout();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{
        padding: small ? 12 : 16, gap: 12, paddingBottom: 48,
        width: '100%', maxWidth: wide ? MAX_W.wide : MAX_W.form, alignSelf: 'center',
      }}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Card({ title, children, style }: { title?: string; children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[s.card, style]}>
      {title ? <Text style={s.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

type BtnProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  disabled?: boolean;
  big?: boolean;
  style?: ViewStyle;
};

export function Btn({ title, onPress, variant = 'primary', disabled, big, style }: BtnProps) {
  const A = useAccent();
  const palette = {
    primary: [A.primary, A.onPrimary],
    secondary: [C.raised, C.text],
    danger: [C.dangerSoft, C.danger],
    success: [C.successSoft, C.success],
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        big && { paddingVertical: 16 },
        { backgroundColor: palette[0], opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <Text style={[s.btnText, { color: palette[1] }, big && { fontSize: 18 }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.faint} selectionColor={C.primary} style={s.input} {...props} />
    </View>
  );
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/** Date input with the phone's calendar picker. Value is "YYYY-MM-DD". */
export function DateField({ label, value, onChange, minimumDate }: { label: string; value: string; onChange: (v: string) => void; minimumDate?: string }) {
  const [open, setOpen] = useState(false);
  const A = useAccent();
  const date = parseYmd(value) ?? new Date();
  const min = minimumDate ? parseYmd(minimumDate) ?? undefined : undefined;
  const pretty = parseYmd(value)?.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) ?? 'Pick a date';
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable onPress={() => setOpen(true)} style={[s.input, { flexDirection: 'row', alignItems: 'center', gap: 10 }]} accessibilityRole="button">
        <Feather name="calendar" size={18} color={A.primary} />
        <Text style={{ color: value ? C.text : C.faint, fontFamily: F.r, fontSize: 16 }}>{pretty}</Text>
      </Pressable>
      {open && Platform.OS === 'android' && (
        <DateTimePicker
          value={date}
          mode="date"
          minimumDate={min}
          onChange={(e, picked) => { setOpen(false); if (e.type === 'set' && picked) onChange(ymd(picked)); }}
        />
      )}
      {Platform.OS !== 'android' && (
        <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
          <DateTimePicker value={date} mode="date" display="inline" themeVariant="dark" minimumDate={min} onChange={(_, picked) => picked && onChange(ymd(picked))} />
          <Btn title="Done" onPress={() => setOpen(false)} />
        </Sheet>
      )}
    </View>
  );
}

export type Option = { value: string; label: string };

/** Horizontal chip picker — easier to tap than a dropdown on a phone. */
export function Select({
  label,
  value,
  options,
  onChange,
  empty = 'Nothing to choose yet',
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (v: string) => void;
  empty?: string;
}) {
  const A = useAccent();
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      {options.length === 0 ? (
        <Text style={s.muted}>{empty}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {options.map((o) => {
            const on = o.value === value;
            return (
              <Pressable key={o.value} onPress={() => onChange(on ? '' : o.value)} style={[s.chip, on && s.chipOn, on && { backgroundColor: A.primary, borderColor: A.primary }]}>
                <Text style={[s.chipText, on && { color: A.onPrimary }]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

/** Search box for filtering a list on screen. */
export function SearchBar({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <View style={s.searchBox}>
      <Feather name="search" size={18} color={C.sub} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        selectionColor={C.primary}
        style={s.searchInput}
        returnKeyType="search"
      />
      {value ? <Pressable onPress={() => onChange('')} hitSlop={10}><Feather name="x" size={18} color={C.text} /></Pressable> : null}
    </View>
  );
}

/** Case-insensitive "does any of these fields contain the search text". Empty search matches everything. */
export const matches = (term: string, ...fields: any[]) => {
  const t = term.trim().toLowerCase();
  return !t || fields.some((f) => String(f ?? '').toLowerCase().includes(t));
};

export type SearchOption ={ value: string; label: string; sub?: string };

/**
 * Picker with a search box — for lists that can get long (tournaments, teams).
 * Type to filter by name (or the sub line, e.g. city); once picked it collapses to the choice with a "Change" link.
 */
export function SearchSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Search…',
  empty = 'Nothing to choose yet',
  limit = 8,
  listWhenEmpty = true,
}: {
  label: string;
  value: string;
  options: SearchOption[];
  onChange: (v: string) => void;
  placeholder?: string;
  empty?: string;
  limit?: number;
  /** false = show nothing until the user types (for long lists like all teams) */
  listWhenEmpty?: boolean;
}) {
  const [q, setQ] = useState('');
  const A = useAccent();
  const picked = options.find((o) => o.value === value);
  const term = q.trim().toLowerCase();
  const found = term ? options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(term)) : listWhenEmpty ? options : [];

  if (picked)
    return (
      <View style={{ gap: 6 }}>
        <Text style={s.label}>{label}</Text>
        <View style={[s.pickRow, s.pickOn, { borderColor: A.primary, backgroundColor: A.soft }]}>
          <Feather name="check-circle" size={20} color={A.primary} />
          <View style={{ flex: 1 }}>
            <Text style={s.itemTitle} numberOfLines={1}>{picked.label}</Text>
            {picked.sub ? <Text style={s.muted} numberOfLines={1}>{picked.sub}</Text> : null}
          </View>
          <Pressable onPress={() => { setQ(''); onChange(''); }} hitSlop={10}>
            <Text style={{ color: A.primary, fontFamily: F.sb }}>Change</Text>
          </Pressable>
        </View>
      </View>
    );

  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{label}</Text>
      {options.length === 0 ? (
        <Text style={s.muted}>{empty}</Text>
      ) : (
        <>
          <View style={s.searchBox}>
            <Feather name="search" size={18} color={C.sub} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={placeholder}
              placeholderTextColor={C.faint}
              selectionColor={C.primary}
              style={s.searchInput}
              returnKeyType="search"
            />
            {q ? (
              <Pressable onPress={() => setQ('')} hitSlop={10}><Feather name="x" size={18} color={C.text} /></Pressable>
            ) : null}
          </View>
          {found.slice(0, limit).map((o) => (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={({ pressed }) => [s.pickRow, pressed && { opacity: 0.7 }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle} numberOfLines={1}>{o.label}</Text>
                {o.sub ? <Text style={s.muted} numberOfLines={1}>{o.sub}</Text> : null}
              </View>
              <Feather name="chevron-right" size={18} color={C.sub} />
            </Pressable>
          ))}
          {found.length === 0 && term ? <Text style={s.muted}>No match for “{q.trim()}”.</Text> : null}
          {!term && !listWhenEmpty ? <Text style={s.muted}>Start typing to search {options.length} option{options.length === 1 ? '' : 's'}.</Text> : null}
          {found.length > limit && <Text style={s.muted}>Showing {limit} of {found.length} — keep typing to narrow down.</Text>}
        </>
      )}
    </View>
  );
}

export function Item({ title, subtitle, onDelete, onPress }: { title: string; subtitle?: string; onDelete?: () => void; onPress?: () => void }) {
  return (
    <View style={s.item}>
      <Pressable style={{ flex: 1 }} onPress={onPress} disabled={!onPress}>
        <Text style={s.itemTitle}>{title}</Text>
        {subtitle ? <Text style={s.muted}>{subtitle}</Text> : null}
      </Pressable>
      {onDelete ? (
        <Pressable onPress={onDelete} hitSlop={10}>
          <Text style={{ color: C.danger, fontFamily: F.sb }}>Delete</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Status({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  const A = useAccent();
  if (error)
    return (
      <Card style={{ borderColor: C.danger }}>
        <Text style={{ color: C.danger, fontFamily: F.b }}>{error}</Text>
        <Text style={s.muted}>
          Is the backend running on your PC, and is the phone on the same Wi-Fi? Backend: {API_URL}
        </Text>
        <Btn title="Retry" variant="secondary" onPress={onRetry} />
      </Card>
    );
  if (loading) return <ActivityIndicator color={A.primary} style={{ marginVertical: 24 }} />;
  return null;
}

/** Slide-up panel for quick choices (extras, wicket details). Tap outside to close. */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' }} onPress={onClose} />
      <View style={s.sheet}>
        <View style={s.grabber} />
        <Text style={[s.cardTitle, { fontSize: 19 }]}>{title}</Text>
        {/* scrolls when the screen is short (phones in landscape) */}
        <ScrollView contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled" bounces={false}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export const Muted = ({ children }: { children: React.ReactNode }) => <Text style={s.muted}>{children}</Text>;

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: C.line },
  cardTitle: { fontSize: 17, fontFamily: F.b, color: C.text },
  btn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15, fontFamily: F.b },
  label: { fontSize: 13, fontFamily: F.sb, color: C.sub },
  input: {
    borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11,
    fontSize: 16, fontFamily: F.r, color: C.text, backgroundColor: C.input,
  },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: C.raised, borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontSize: 14, fontFamily: F.sb, color: C.text },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, gap: 12 },
  itemTitle: { fontSize: 16, fontFamily: F.sb, color: C.text },
  muted: { fontSize: 13, fontFamily: F.r, color: C.sub },
  row: { flexDirection: 'row', gap: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.input, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: C.text, fontSize: 16, fontFamily: F.r, paddingVertical: 11 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.raised, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11 },
  pickOn: { borderColor: C.primary, backgroundColor: C.primarySoft },
  sheet: {
    backgroundColor: C.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 36, gap: 14,
    borderTopWidth: 1, borderColor: C.line, width: '100%', maxWidth: 560, alignSelf: 'center', maxHeight: '90%',
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.line },
});
