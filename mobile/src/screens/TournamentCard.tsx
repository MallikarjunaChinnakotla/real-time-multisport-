import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { same, today } from '../api';
import { registrationState } from '../tournament';
import { C, F, TIGHT } from '../ui';
import { Icon } from './cricket/parts';

export type TStatus = 'Ongoing' | 'Upcoming' | 'Completed';

/** From the tournament dates (YYYY-MM-DD compares correctly as text). */
export function tournamentStatus(t: any, now = today()): TStatus {
  const start = String(t.start_date ?? ''), end = String(t.end_date ?? '');
  if (start && now < start) return 'Upcoming';
  if (end && now > end) return 'Completed';
  return 'Ongoing';
}

const STATUS_COLOR: Record<TStatus, string> = { Ongoing: C.success, Upcoming: '#60A5FA', Completed: C.sub };

/** Option for SearchSelect: name, with city and dates underneath (both searchable). */
export const tournamentOption = (t: any) => ({
  value: String(t.tournament_id),
  label: String(t.tournament_name ?? ''),
  sub: [t.location, t.start_date ? `${longDate(t.start_date)} – ${longDate(t.end_date)}` : null].filter(Boolean).join(' · '),
});

/**
 * Every tournament for the "register this team" picker (open ones first), each with its registration status,
 * so a closed or finished tournament is still listed and explains why instead of silently disappearing.
 */
export function registerOptions(d: any, isOrganiser: (t: any) => boolean) {
  const rows = (d.tournaments ?? []).map((t: any) => ({ t, reg: registrationState(d, t), org: isOrganiser(t) }));
  rows.sort((a: any, b: any) => Number(b.reg.open) - Number(a.reg.open) || String(b.t.start_date ?? '').localeCompare(String(a.t.start_date ?? '')));
  return rows.map(({ t, reg, org }: any) => {
    const o = tournamentOption(t);
    return { ...o, sub: [reg.open ? 'Registration open' : `${reg.reason}${org ? ' (you are the organiser: you can still add it)' : ''}`, o.sub].filter(Boolean).join(' · ') };
  });
}

/** Can this team be registered for the tournament? Organisers may always add; others only while registration is open. */
export function canRegister(d: any, tournamentId: string, isOrganiser: (t: any) => boolean) {
  const t = (d.tournaments ?? []).find((x: any) => String(x.tournament_id) === String(tournamentId));
  if (!t) return true;
  const reg = registrationState(d, t);
  if (reg.open || isOrganiser(t)) return true;
  Alert.alert('Registration closed', `${t.tournament_name}: ${reg.reason} Ask the organiser to reopen registration (tournament → Settings) or extend the dates.`);
  return false;
}

/** "28 Nov 2026" */
export function longDate(v: any) {
  const d = new Date(String(v ?? ''));
  return isNaN(d.getTime()) ? String(v ?? '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

type Props = {
  t: any;
  teams: any[];
  matches: any[];
  showFormat: boolean; // cricket: "T20" from overs per innings
  onManage: () => void;
  onDelete: () => void;
};

export default function TournamentCard({ t, teams, matches, showFormat, onManage, onDelete }: Props) {
  const tMatches = matches.filter((m) => same(m.tournament_id, t.tournament_id));
  const nTeams = teams.filter((x) => same(x.tournament_id, t.tournament_id)).length;
  const ov = showFormat ? tMatches.map((m) => Number(m.overs_per_innings)).find((n) => n > 0) : undefined;
  const status = tournamentStatus(t);
  const when = t.created_at ? `Created ${longDate(t.created_at)}` : t.start_date ? `Starts ${longDate(t.start_date)}` : '';

  const menu = () =>
    Alert.alert(t.tournament_name, [t.location, `${longDate(t.start_date)} – ${longDate(t.end_date)}`].filter(Boolean).join('\n'), [
      { text: 'Manage', onPress: onManage },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View style={c.card}>
      <View style={c.top}>
        <View style={c.icon}><Icon name="mci:trophy-outline" size={28} color={C.primary} /></View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={c.name} numberOfLines={1}>{t.tournament_name}</Text>
          <Text style={c.sub} numberOfLines={1}>{[ov ? `T${ov}` : null, when].filter(Boolean).join(' · ')}</Text>
        </View>
        <Pressable onPress={menu} hitSlop={12} accessibilityLabel="More options" style={{ padding: 4 }}>
          <Icon name="more-vertical" size={20} color={C.sub} />
        </Pressable>
      </View>

      <View style={c.meta}>
        <View style={c.metaItem}>
          <Icon name="users" size={15} color={C.sub} />
          <Text maxFontSizeMultiplier={TIGHT} style={c.metaText}>{nTeams} team{nTeams === 1 ? '' : 's'}</Text>
        </View>
        <View style={c.metaItem}>
          <Icon name="calendar" size={15} color={C.sub} />
          <Text maxFontSizeMultiplier={TIGHT} style={c.metaText}>{tMatches.length} match{tMatches.length === 1 ? '' : 'es'}</Text>
        </View>
        <Text maxFontSizeMultiplier={TIGHT} style={[c.status, { color: STATUS_COLOR[status] }]}>{status}</Text>
      </View>

      <Pressable onPress={onManage} style={({ pressed }) => [c.manage, pressed && { opacity: 0.8 }]}>
        <Text style={c.manageText}>Manage tournament</Text>
        <Icon name="arrow-right" size={16} color={C.primary} />
      </Pressable>
    </View>
  );
}

const c = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontSize: 17, fontFamily: F.b },
  sub: { color: C.sub, fontSize: 14, fontFamily: F.r },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: C.sub, fontSize: 13, fontFamily: F.r },
  status: { marginLeft: 'auto', fontSize: 13, fontFamily: F.b },
  manage: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 13,
    backgroundColor: C.primarySoft,
  },
  manageText: { color: C.primary, fontSize: 15, fontFamily: F.b },
});
