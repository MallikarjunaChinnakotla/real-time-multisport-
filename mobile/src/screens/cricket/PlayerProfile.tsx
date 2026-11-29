import { useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, OfflineError, same } from '../../api';
import {
  ageOf, bowlingText, playerAchievements, playerCode, playerProfile, roleLabel, shortDate, summarize,
} from '../../cricketData';
import { attempt, Btn, C, F, Muted, SearchSelect, Sheet, Status, TIGHT, useLoader } from '../../ui';
import { loadCricket } from './CricketHome';
import type { Route } from './CricketHub';
import { BarChart, Icon, Panel } from './parts';
import PlayerForm, { batLabel, draftError, draftFrom, draftToRecord, pickPhoto, type PlayerDraft } from './PlayerForm';
import { Avatar } from './TeamDetails';
import WagonWheel, { runsByZone, shotsOf } from './WagonWheel';
import { batterAnalytics, bowlerAnalytics, NA } from '../../analytics';
import { usePerms } from '../../auth';
import { Donut, LineChart, MiniTable } from './charts';

type Tab = 'overview' | 'batting' | 'bowling' | 'fielding' | 'analytics';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['batting', 'Batting'], ['bowling', 'Bowling'], ['fielding', 'Fielding'], ['analytics', 'Analytics']];

/** "••••••3210": enough to recognise a number without showing it in full. */
const maskPhone = (v: any) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length >= 4 ? `${'•'.repeat(Math.max(0, d.length - 4))}${d.slice(-4)}` : '';
};

/** Player profile: header, Overview / Batting / Bowling / Fielding tabs, achievements, compare, invite, edit. */
export default function PlayerProfile({ playerId, go }: { playerId: any; go: (r: Route) => void }) {
  const { data, loading, error, reload } = useLoader(loadCricket, []);
  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PlayerDraft>(draftFrom(null));
  const [inviting, setInviting] = useState(false);
  const [inviteTeam, setInviteTeam] = useState('');
  const [inviteMatch, setInviteMatch] = useState('');
  const [saving, setSaving] = useState(false);
  const { width: ww } = useWindowDimensions();
  const perms = usePerms(data ?? null);

  const view = useMemo(() => {
    if (!data) return null;
    const p = data.players.find((x) => same(x.player_id, playerId));
    if (!p) return null;
    const team = data.teams.find((t) => same(t.team_id, p.team_id));
    // Upcoming matches (for invitations): this player's team first.
    const upcoming = data.matches.map((m) => summarize(data, m)).filter((s) => s.status === 'upcoming')
      .sort((a, b) => Number(same(b.match.team1_id, p.team_id) || same(b.match.team2_id, p.team_id)) - Number(same(a.match.team1_id, p.team_id) || same(a.match.team2_id, p.team_id))
        || String(a.match.match_date ?? '').localeCompare(String(b.match.match_date ?? '')));
    return { p, team, career: playerProfile(data, playerId), awards: playerAchievements(data, playerId), upcoming, bat: batterAnalytics(data, playerId), bowl: bowlerAnalytics(data, playerId) };
  }, [data, playerId]);

  if (!data) return <ScrollView contentContainerStyle={x.page}><Status loading={loading} error={error} onRetry={reload} /></ScrollView>;
  if (!view) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This player no longer exists.</Muted></Panel></ScrollView>;
  const { p, team, career: c, awards, bat: A, bowl: B } = view;
  const captain = team && same(team.captain_id, p.player_id);

  const save = async (patch: Record<string, any>) => {
    setSaving(true);
    const ok = await attempt(() => api.update('cricket', 'players', Number(p.player_id), patch));
    setSaving(false);
    if (ok) reload();
    return ok;
  };

  /** Editing is for organisers: when the backend has an organiser PIN, this phone must have the right one. */
  const canEdit = async () => {
    // You (same mobile), your team's manager / captain, or an admin.
    if (!perms.canEditPlayer(p)) {
      Alert.alert(perms.signedIn ? 'Not allowed' : 'Sign in first', perms.signedIn ? 'Only the player, their captain or team manager can edit this profile.' : 'Sign in (Profile → Account) to edit profiles.');
      return false;
    }
    try {
      const a = await api.authCheck();
      if (a.mode === 'open' && a.protected && !a.ok) {
        Alert.alert('Organisers only', 'Editing players needs the organiser PIN. Enter it in Profile → Organiser PIN.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Profile', onPress: () => go({ name: 'profile' }) },
        ]);
        return false;
      }
    } catch (e) {
      if (e instanceof OfflineError) { Alert.alert('Offline', 'Connect to the backend to edit a profile.'); return false; }
    }
    return true;
  };

  const changePhoto = async () => {
    if (!(await canEdit())) return;
    const uri = await pickPhoto();
    if (uri) save({ profile_image: uri });
  };
  const openEdit = async () => {
    if (!(await canEdit())) return;
    setForm(draftFrom(p));
    setEditing(true);
  };
  const submitEdit = async () => {
    const err = draftError(form, data.players, p.player_id, p.team_id);
    if (err) return Alert.alert('Check the details', err);
    if (await save(draftToRecord(form))) setEditing(false);
  };

  // ---------- Invitations ----------
  const inviteText = () => {
    const first = String(p.player_name).split(' ')[0];
    const m = view.upcoming.find((s) => same(s.match.match_id, inviteMatch));
    if (m) {
      return `Hi ${first}! You're invited to play ${m.first.name} vs ${m.second.name}` +
        `${m.match.match_date ? ` on ${shortDate(m.match.match_date)}` : ''}${m.match.venue ? ` at ${m.match.venue}` : ''}.\n` +
        `Your SportsHub Player ID: ${playerCode(p.player_id)}. Reply to confirm you're available.`;
    }
    const t = data.teams.find((x) => same(x.team_id, inviteTeam)) ?? team;
    return `Hi ${first}! You're invited to join ${t ? t.team_name : 'our team'} on SportsHub.\n` +
      `Your Player ID: ${playerCode(p.player_id)}. Reply to confirm and we'll add you to the squad.`;
  };
  const shareInvite = () => Share.share({ message: inviteText() });
  const smsInvite = () => {
    const sep = Platform.OS === 'ios' ? '&' : '?';
    Linking.openURL(`sms:${String(p.phone_number).replace(/[^\d+]/g, '')}${sep}body=${encodeURIComponent(inviteText())}`)
      .catch(() => Alert.alert('No SMS app', 'Use Share instead.'));
  };

  // ---------- Pieces ----------
  const batted = c.history.filter((r) => r.runs != null).slice(0, 5).reverse(); // oldest -> newest, like M1..M5
  const bowled = c.history.filter((r) => r.wkts != null).slice(0, 5).reverse();
  const roleCity = [roleLabel(p.role), p.city].filter(Boolean).join(' · ');
  const details: [string, string][] = ([
    ['Date of birth', p.dob ? `${shortDate(p.dob)} ${String(p.dob).slice(0, 4)}${ageOf(p.dob) != null ? ` (${ageOf(p.dob)} yrs)` : ''}` : ''],
    ['Gender', p.gender ?? ''],
    ['City and state', p.city ?? ''],
    ['Playing role', roleLabel(p.role)],
    ['Batting style', batLabel(p.batting_style)],
    ['Bowling style', bowlingText(p)],
    ['Jersey number', p.jersey_number != null && p.jersey_number !== '' ? `#${p.jersey_number}` : ''],
    ['Mobile', maskPhone(p.phone_number)],
  ] as [string, string][]).filter(([, v]) => v);

  const kinds = [['award', 'Awards'], ['milestone', 'Milestones'], ['record', 'Records']] as const;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page}>
        {/* Header */}
        <View style={x.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pressable onPress={changePhoto} accessibilityLabel="Change photo">
              <Avatar name={p.player_name} uri={p.profile_image} size={80} />
              <View style={x.camera}><Icon name="camera" size={13} color={C.onPrimary} /></View>
            </Pressable>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={x.name} numberOfLines={2}>{p.player_name}{captain ? '  (C)' : ''}</Text>
              {roleCity ? <Text style={x.meta}>{roleCity}</Text> : null}
              <Text style={x.pid}>Player ID: {playerCode(p.player_id)}</Text>
              {team && (
                <Pressable onPress={() => go({ name: 'team', teamId: team.team_id })} hitSlop={6}>
                  <Text style={x.team}>{team.team_name} ›</Text>
                </Pressable>
              )}
            </View>
          </View>
          <View style={x.heroStats}>
            {[[c.matches, 'Matches'], [c.runs.toLocaleString('en-IN'), 'Runs'], [c.wickets, 'Wickets']].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Text maxFontSizeMultiplier={TIGHT} style={x.heroNum}>{v}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={x.heroLabel}>{l}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn title="Edit" variant="secondary" onPress={openEdit} style={{ flex: 1 }} />
          <Btn title="Compare" variant="secondary" onPress={() => go({ name: 'compare', a: p.player_id })} style={{ flex: 1 }} />
          <Btn title="Invite" variant="secondary" onPress={() => { setInviteTeam(''); setInviteMatch(''); setInviting(true); }} style={{ flex: 1 }} />
        </View>

        {/* Tabs */}
        <Panel style={{ paddingVertical: 0 }}>
          <View style={x.tabs}>
            {TABS.map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} style={[x.tab, tab === k && x.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
                <Text maxFontSizeMultiplier={TIGHT} style={[x.tabText, tab === k && { color: C.primary }]}>{l}</Text>
              </Pressable>
            ))}
          </View>

          <View style={{ paddingVertical: 14, gap: 4 }}>
            {tab === 'overview' && (
              <>
                <Text style={x.cardTitle}>Career performance</Text>
                <Stats items={[['Batting avg.', c.average], ['Strike rate', c.strikeRate], ['Highest score', c.highest], ['Economy', c.economy], ['Best bowling', c.best], ['Catches', c.catches]]} />
              </>
            )}
            {tab === 'batting' && (
              <>
                <Text style={x.cardTitle}>Batting</Text>
                <Stats items={[
                  ['Matches', c.matches], ['Innings', c.innings], ['Runs', c.runs], ['Highest', c.highest], ['Average', c.average], ['Strike rate', c.strikeRate],
                  ['50s', c.fifties], ['100s', c.hundreds], ['4s', c.fours], ['6s', c.sixes], ['Not outs', c.innings - c.outs], ['Ducks', c.ducks],
                  ['Boundary %', A.overall.boundaryPct], ['Dot ball %', A.overall.dotPct], ['Balls faced', c.balls],
                ]} />
                <Muted>Average = runs ÷ dismissals · strike rate = runs ÷ balls × 100 · boundary % = runs in 4s and 6s ÷ runs · dot % = balls with no run off the bat ÷ balls faced. "–" = not enough data.</Muted>
              </>
            )}
            {tab === 'bowling' && (
              <>
                <Text style={x.cardTitle}>Bowling</Text>
                <Stats items={[
                  ['Wickets', c.wickets], ['Overs', `${Math.floor(c.bowlBalls / 6)}.${c.bowlBalls % 6}`], ['Runs conceded', c.conceded], ['Economy', c.economy],
                  ['Best', B.overall.best], ['Average', B.overall.avg], ['Strike rate', B.overall.sr], ['Maidens', B.overall.maidens],
                  ['Dot balls', B.overall.dots], ['Dot ball %', B.overall.dotPct], ['3W hauls', B.overall.threeW], ['5W hauls', B.overall.fiveW],
                ]} />
                <Muted>Economy = runs conceded × 6 ÷ legal balls · average = runs ÷ wickets · strike rate = balls ÷ wickets. Only the bowler's dismissals count. "–" = not enough data.</Muted>
              </>
            )}
            {tab === 'fielding' && (
              <>
                <Text style={x.cardTitle}>Fielding</Text>
                <Stats items={[['Catches', c.catches], ['Run outs', c.runOuts], ['Stumpings', c.stumpings], ['Dismissals', c.catches + c.runOuts + c.stumpings]]} />
              </>
            )}
          </View>
        </Panel>

        {/* Charts */}
        {tab === 'batting' && (
          <>
            <Panel style={{ gap: 12 }}>
              <Text style={x.cardTitle}>Runs in last 10 matches</Text>
              {A.innings.length ? (
                <BarChart values={A.innings.slice(-10).map((i) => i.runs)} notOut={A.innings.slice(-10).map((i) => !i.out)} labels={A.innings.slice(-10).map((_, i) => String(i + 1))} />
              ) : <Muted>No innings yet.</Muted>}
            </Panel>
            <Panel style={{ gap: 12 }}>
              <Text style={x.cardTitle}>Scoring distribution</Text>
              <Donut center={`${c.runs}`} parts={[
                { label: 'Singles', value: A.dist.ones, color: '#2A5599' }, { label: 'Doubles', value: A.dist.twos, color: '#2E8B57' },
                { label: 'Triples', value: A.dist.threes, color: '#B8541B' }, { label: 'Fours', value: A.dist.fours, color: '#D9A23A' },
                { label: 'Sixes', value: A.dist.sixes, color: '#7C3AED' },
              ]} />
              <Muted>Number of scoring shots of each kind.</Muted>
            </Panel>
          </>
        )}
        {tab === 'overview' && (
          <Panel style={{ gap: 12 }}>
            <Text style={x.cardTitle}>Recent batting performance</Text>
            {batted.length ? (
              <BarChart values={batted.map((r) => r.runs!)} notOut={batted.map((r) => r.notOut)} labels={batted.map((_, i) => `M${i + 1}`)} />
            ) : <Muted>No innings yet.</Muted>}
          </Panel>
        )}
        {tab === 'batting' && (() => {
          // Career wagon wheel: every shot with a recorded direction (Super Overs excluded).
          const mine = data.scores.filter((b) => (b.innings == null || b.innings === '' || Number(b.innings) < 3) && String(b.striker) === String(p.player_id));
          const shots = shotsOf(mine);
          const lefty = p.batting_style === 'Left-hand bat';
          return (
            <Panel style={{ gap: 10 }}>
              <Text style={x.cardTitle}>Batting wagon wheel</Text>
              {shots.length ? (
                <>
                  <WagonWheel size={Math.min(340, ww - 64)} shots={shots} leftHanded={lefty} />
                  <Muted>{Object.entries(runsByZone(mine, undefined, lefty)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([z, r]) => `${z} ${r}`).join('  ·  ')}</Muted>
                  <Muted>Green = four · orange = six · grey = 1-3 runs · {shots.length} shots</Muted>
                </>
              ) : <Muted>No shot directions recorded yet. Scorers tap where each shot went while scoring.</Muted>}
            </Panel>
          );
        })()}
        {tab === 'bowling' && (
          <Panel style={{ gap: 12 }}>
            <Text style={x.cardTitle}>Bowling economy trend</Text>
            {B.spells.filter((s) => s.econ != null).length >= 2 ? (
              <LineChart
                series={[{ name: 'Economy', values: B.spells.filter((s) => s.econ != null).slice(-10).map((s) => s.econ) }]}
                labels={B.spells.filter((s) => s.econ != null).slice(-10).map((_, i) => `M${i + 1}`)}
                decimals={1}
              />
            ) : <Muted>Needs at least two matches of bowling.</Muted>}
          </Panel>
        )}
        {tab === 'bowling' && (
          <Panel style={{ gap: 12 }}>
            <Text style={x.cardTitle}>Recent bowling performance</Text>
            {bowled.length ? (
              <BarChart values={bowled.map((r) => r.wkts!)} labels={bowled.map((_, i) => `M${i + 1}`)} color={C.primary} step={1} />
            ) : <Muted>Hasn't bowled yet.</Muted>}
          </Panel>
        )}

        {/* Professional analytics */}
        {tab === 'analytics' && (
          <>
            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Recent form & consistency</Text>
              {A.form.last.length ? (
                <>
                  <Text style={x.formLine}>{A.form.last.map((i) => `${i.runs}${i.notOut ? '*' : ''}`).join('  ')}</Text>
                  <Stats items={[
                    ['Avg (last 10)', A.form.avg], ['20+ scores', `${A.form.twentyPlus}/${A.form.last.length}`],
                    ['Consistency', A.form.consistency != null ? `${A.form.consistency}/100` : NA],
                  ]} />
                  <Muted>{A.form.trend === 'up' ? 'In form: the last 3 innings beat the earlier ones.' : A.form.trend === 'down' ? 'Form dipping: the last 3 innings are below the earlier ones.' : A.form.trend === 'steady' ? 'Steady form.' : 'Oldest → newest. Consistency 100 = scores close to the average every time.'}</Muted>
                </>
              ) : <Muted>No innings yet.</Muted>}
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Powerplay, middle & death overs</Text>
              <Text style={x.subTitle}>Batting</Text>
              <MiniTable head={['Phase', 'Runs', 'Balls', 'SR', 'Outs']} rows={A.byPhase.map((r) => [r.label, r.runs, r.balls, r.sr, r.outs])} />
              <Text style={x.subTitle}>Bowling</Text>
              <MiniTable head={['Phase', 'Overs', 'Runs', 'Wkts', 'Econ']} rows={B.byPhase.map((r) => [r.label, r.overs, r.runs, r.wickets, r.econ])} />
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Against pace and spin</Text>
              <MiniTable head={['', 'Runs', 'Balls', 'SR', 'Outs', 'Avg']} rows={A.byStyle.map((r) => [r.label, r.runs, r.balls, r.sr, r.outs, r.avg])} />
              {A.unknownStyle > 0 && <Muted>{A.unknownStyle} balls were from bowlers without a bowling style on their profile.</Muted>}
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>First innings vs chasing</Text>
              <MiniTable head={['Batting', 'Inns', 'Runs', 'Avg', 'SR']} rows={A.byInnings.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr])} />
              <MiniTable head={['Bowling', 'Wkts', 'Econ', 'Avg', 'SR']} rows={B.byInnings.map((r) => [r.label, r.wickets, r.econ, r.avg, r.sr])} />
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Batting position</Text>
              {A.byPosition.length ? <MiniTable head={['Position', 'Inns', 'Runs', 'Avg', 'SR']} rows={A.byPosition.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr])} /> : <Muted>No innings yet.</Muted>}
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Against each opponent</Text>
              {A.byOpponent.length ? <MiniTable head={['Batting vs', 'Inns', 'Runs', 'Avg', 'SR']} rows={A.byOpponent.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr])} /> : <Muted>No innings yet.</Muted>}
              {B.byOpponent.length ? <MiniTable head={['Bowling vs', 'Wkts', 'Runs', 'Econ', 'Avg']} rows={B.byOpponent.map((r) => [r.label, r.wickets, r.runs, r.econ, r.avg])} /> : null}
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Ground-wise</Text>
              {A.byGround.length || B.byGround.length ? (
                <>
                  {A.byGround.length ? <MiniTable head={['Batting at', 'Inns', 'Runs', 'Avg', 'SR']} rows={A.byGround.map((r) => [r.label, r.innings, r.runs, r.avg, r.sr])} /> : null}
                  {B.byGround.length ? <MiniTable head={['Bowling at', 'Wkts', 'Econ', 'Avg', 'SR']} rows={B.byGround.map((r) => [r.label, r.wickets, r.econ, r.avg, r.sr])} /> : null}
                </>
              ) : <Muted>Matches need a ground recorded.</Muted>}
            </Panel>

            <Panel style={{ gap: 8 }}>
              <Text style={x.cardTitle}>Partnerships</Text>
              {A.partnerships.count ? (
                <>
                  <Stats items={[['Partnerships', A.partnerships.count], ['Runs together', A.partnerships.total], ['Average', A.partnerships.avg], ['50+ stands', A.partnerships.fifties]]} />
                  {A.partnerships.best && <Muted>Best: {A.partnerships.best.runs} ({A.partnerships.best.balls} balls) with {A.partnerships.best.name}</Muted>}
                  <MiniTable head={['Partner', 'Stands', 'Runs']} rows={A.partnerships.partners.map((q) => [q.name, q.count, q.runs])} />
                </>
              ) : <Muted>No partnerships yet.</Muted>}
            </Panel>

            <Btn title="Player-to-player head-to-head" variant="secondary" onPress={() => go({ name: 'compare', a: p.player_id })} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Career report" variant="secondary" onPress={() => go({ name: 'reports', kind: 'career', id: p.player_id })} style={{ flex: 1 }} />
              <Btn title="Improvement" variant="secondary" onPress={() => go({ name: 'reports', kind: 'improve', id: p.player_id })} style={{ flex: 1 }} />
              <Btn title="Scouting" variant="secondary" onPress={() => go({ name: 'reports', kind: 'scout', id: p.player_id })} style={{ flex: 1 }} />
            </View>
          </>
        )}

        {/* Achievements */}
        {tab === 'overview' && (
          <Panel style={{ gap: 10 }}>
            <Text style={x.cardTitle}>Achievements</Text>
            {awards.length === 0 && <Muted>Awards, milestones and records will appear here as they play.</Muted>}
            {kinds.map(([k, label]) => {
              const list = awards.filter((a) => a.kind === k);
              if (!list.length) return null;
              return (
                <View key={k} style={{ gap: 6 }}>
                  <Text style={x.kind}>{label}</Text>
                  {list.map((a) => (
                    <View key={a.title} style={x.award}>
                      <View style={x.awardIcon}><Icon name={a.icon} size={18} color={k === 'record' ? '#B7791F' : C.primary} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={x.awardTitle}>{a.title}</Text>
                        <Muted>{a.detail}</Muted>
                      </View>
                    </View>
                  ))}
                </View>
              );
            })}
          </Panel>
        )}

        {/* Recent matches */}
        {tab === 'overview' && (
          <>
            <Text style={x.section}>Recent matches</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {c.recent.length === 0 && <View style={{ paddingVertical: 12 }}><Muted>No matches played yet.</Muted></View>}
              {c.recent.map((r, i) => (
                <Pressable key={String(r.matchId)} onPress={() => go({ name: 'summary', matchId: r.matchId })} style={[x.recent, i > 0 && x.line]}>
                  <View style={{ flex: 1 }}>
                    <Text style={x.recentTitle}>vs {r.opponent}</Text>
                    <Muted>{shortDate(r.date)} · Match {r.matchId}</Muted>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {r.bat && <Text style={x.recentStat}>{r.bat}</Text>}
                    {r.bowl && <Text style={[x.recentStat, { color: C.sub }]}>{r.bowl}</Text>}
                  </View>
                  <Icon name="chevron-right" size={18} color={C.sub} />
                </Pressable>
              ))}
            </Panel>

            <Text style={x.section}>Player details</Text>
            <Panel style={{ paddingVertical: 4 }}>
              {details.length === 0 && <View style={{ paddingVertical: 12 }}><Muted>No details yet. Tap Edit to add them.</Muted></View>}
              {details.map(([l, v], i) => (
                <View key={l} style={[x.detail, i > 0 && x.line]}>
                  <Text style={x.detailLabel}>{l}</Text>
                  <Text style={x.detailValue}>{v}</Text>
                </View>
              ))}
            </Panel>
          </>
        )}
      </ScrollView>

      <Sheet visible={editing} onClose={() => setEditing(false)} title="Edit profile">
        <PlayerForm value={form} onChange={setForm} players={data.players} selfId={p.player_id} existingId={p.player_id} />
        <Btn title={saving ? 'Saving…' : 'Save'} disabled={saving} onPress={submitEdit} />
      </Sheet>

      <Sheet visible={inviting} onClose={() => setInviting(false)} title={`Invite ${String(p.player_name).split(' ')[0]}`}>
        <Muted>Invite to a team or to a match. The message goes by SMS or any app you pick.</Muted>
        <SearchSelect
          label="Team"
          placeholder="Search team"
          value={inviteTeam}
          onChange={(v) => { setInviteTeam(v); if (v) setInviteMatch(''); }}
          options={data.teams.map((t) => ({ value: String(t.team_id), label: t.team_name, sub: same(t.team_id, p.team_id) ? 'Current team' : undefined }))}
          empty="No teams yet."
        />
        <SearchSelect
          label="…or an upcoming match"
          placeholder="Search match"
          value={inviteMatch}
          onChange={(v) => { setInviteMatch(v); if (v) setInviteTeam(''); }}
          options={view.upcoming.map((s) => ({ value: String(s.match.match_id), label: `${s.first.name} vs ${s.second.name}`, sub: [shortDate(s.match.match_date), s.match.venue].filter(Boolean).join(' · ') || undefined }))}
          empty="No upcoming matches."
        />
        <View style={x.preview}><Text style={{ color: C.text, fontFamily: F.r }}>{inviteText()}</Text></View>
        <Btn title="Share invite" onPress={shareInvite} />
        {p.phone_number ? <Btn title={`Send SMS to ${maskPhone(p.phone_number)}`} variant="secondary" onPress={smsInvite} /> : null}
      </Sheet>
    </View>
  );
}

function Stats({ items }: { items: [string, string | number][] }) {
  return (
    <View style={x.stats}>
      {items.map(([l, v]) => (
        <View key={l} style={x.stat}>
          <Text maxFontSizeMultiplier={TIGHT} style={x.statNum}>{v}</Text>
          <Text maxFontSizeMultiplier={TIGHT} style={x.statLabel} numberOfLines={1}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hero: { backgroundColor: '#123D2C', borderRadius: 18, padding: 18, gap: 16, borderWidth: 1, borderColor: '#1F5A40' },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 26, height: 26, borderRadius: 13, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#123D2C' },
  name: { color: '#fff', fontSize: 22, fontFamily: F.b },
  meta: { color: '#B6CFC2', fontSize: 13, fontFamily: F.r },
  pid: { color: C.lime, fontSize: 13, fontFamily: F.sb },
  team: { color: '#fff', fontSize: 13, fontFamily: F.sb, opacity: 0.85 },
  heroStats: { flexDirection: 'row', paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  heroNum: { color: C.lime, fontSize: 26, fontFamily: F.xb },
  heroLabel: { color: '#D5E5DC', fontSize: 13, fontFamily: F.r },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.primary },
  tabText: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  cardTitle: { color: C.text, fontSize: 17, fontFamily: F.b },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 10 },
  stat: { width: '33.33%', gap: 2 },
  statNum: { color: C.primary, fontSize: 20, fontFamily: F.b },
  statLabel: { color: C.sub, fontSize: 13, fontFamily: F.r },
  section: { color: C.text, fontSize: 18, fontFamily: F.b, marginTop: 6 },
  kind: { color: C.sub, fontSize: 12, fontFamily: F.b, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  award: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  awardIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  awardTitle: { color: C.text, fontFamily: F.sb, fontSize: 15 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  recentTitle: { color: C.text, fontSize: 15, fontFamily: F.b },
  recentStat: { color: C.text, fontSize: 15, fontFamily: F.xb },
  detail: { flexDirection: 'row', paddingVertical: 11, gap: 12 },
  detailLabel: { color: C.sub, fontFamily: F.r, fontSize: 14, width: 120 },
  detailValue: { color: C.text, fontFamily: F.m, fontSize: 14, flex: 1 },
  preview: { backgroundColor: C.raised, borderRadius: 12, padding: 12 },
  formLine: { color: C.text, fontFamily: F.b, fontSize: 16, letterSpacing: 0.5 },
  subTitle: { color: C.sub, fontFamily: F.b, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
});
