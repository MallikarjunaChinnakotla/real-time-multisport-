import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { api, dropLastPending, rememberScorerCode, same } from '../../api';
import { permsFor, useAuth } from '../../auth';
import { badmintonState, bannedIn, bPlayerName, bRulesSummary, bStartProblem, bTeamName, ERRORS, rubbersOf, tournamentOfMatch, WINNERS } from '../../badminton';
import { loadBadminton } from '../../badmintonData';
import { getPref } from '../../storage';
import { Btn, C, F, Field, Muted, Select, Sheet, Status, TEAL as K, TIGHT, useLoader, mmss } from '../../ui';
import { useLiveScores } from '../MatchPicker';
import { Icon, Panel } from '../cricket/parts';
import type { BRoute } from './BadmintonHub';
import TieView from './BadmintonTie';

const SIDE_A = '#0E7490';
const SIDE_B = '#EA580C';

/** Live badminton scoring: rally by rally, service courts, intervals, change of ends, cards, lets, retirements. */
export default function BadmintonScoring({ matchId, go }: { matchId: any; go: (r: BRoute) => void }) {
  const base = useLoader(loadBadminton, []);
  const live = useLiveScores('badminton', matchId);
  const auth = useAuth();
  const [view, setView] = useState<'live' | 'log'>('live');
  const [form, setForm] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState<null | 'detail' | 'card' | 'more' | 'walkover' | 'rally' | 'challenge'>(null);
  const [fixServers, setFixServers] = useState(false);
  const [pickEv, setPickEv] = useState<any>(null);
  const [detailFor, setDetailFor] = useState<any>(null);
  const [details, setDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [breakLeft, setBreakLeft] = useState<{ secs: number; what: string } | null>(null);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [codeTry, setCodeTry] = useState('');
  const lastRallies = useRef(-1);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { getPref(`scorer.${matchId}`).then((v) => setSavedCode(v ?? '')); }, [matchId]);
  useEffect(() => {
    if (!breakLeft) return;
    if (breakLeft.secs <= 0) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); setBreakLeft(null); return; }
    const t = setTimeout(() => setBreakLeft((b) => (b ? { ...b, secs: b.secs - 1 } : b)), 1000);
    return () => clearTimeout(t);
  }, [breakLeft]);

  const d = base.data;
  const match = live.matchRow ?? d?.matches.find((m) => same(m.match_id, matchId));
  const g = useMemo(() => (match && d ? badmintonState(live.scores, match, d) : null), [live.scores, match, d]);
  // interval (60 s at 11) and between games (120 s) start automatically after the rally that causes them
  useEffect(() => {
    if (!g) return;
    const n = g.rallies.length;
    if (lastRallies.current >= 0 && n > lastRallies.current) {
      if (g.intervalNow) setBreakLeft({ secs: 60, what: g.log[g.log.length - 1].text });
      else if (g.betweenGames) setBreakLeft({ secs: 120, what: `Game ${g.game - 1} over · change ends` });
    }
    lastRallies.current = n;
  }, [g?.rallies.length]);

  if (!d || !live.loaded) return <ScrollView contentContainerStyle={x.page}><Status loading={base.loading || !live.loaded} error={base.error} onRetry={base.reload} /></ScrollView>;
  if (!match || !g) return <ScrollView contentContainerStyle={x.page}><Panel><Muted>This match no longer exists.</Muted></Panel></ScrollView>;
  if (match.tie === 'Yes') return <ScrollView contentContainerStyle={x.page}><TieView match={match} data={d} go={go} reload={base.reload} /></ScrollView>;
  const perms = permsFor(auth, d as any);
  const canScore = perms.canScore(match) || (!!match.scorer_code_set && !!savedCode);
  const tn = (id: any) => bTeamName(d, id);
  const pn = (id: any) => bPlayerName(d, id);
  const players = (id: any) => (g.lineups[String(id)] ?? []).map(pn).join(' / ');
  const colorOf = (id: any) => (same(id, match.team1_id) ? SIDE_A : SIDE_B);
  const scoreLine = `${tn(match.team1_id)} ${g.a.score}-${g.b.score} ${tn(match.team2_id)}${g.gameText && g.game > 1 ? ` (games ${g.a.games}-${g.b.games})` : ''}`;

  const patchMatch = async (data: Record<string, any>) => {
    try { const row = await api.update('badminton', 'matches', Number(match.match_id), data); live.setMatchRow(row); return true; }
    catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); return false; }
  };
  const push = (title: string, body: string) => { api.pushSend('badminton', match.match_id, title, body).catch(() => undefined); };
  const record = async (ev: Record<string, any>) => {
    setSaving(true);
    try {
      const row = { match_id: Number(match.match_id), game: g.game, timestamp: new Date().toISOString(), ...ev };
      await api.addScore('badminton', row);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // highlights by push: game won, match won
      const ng = badmintonState([...live.scores, row], match, d);
      if (ng.finished && !g.finished) push('Match over', `${ng.winnerId != null ? `${tn(ng.winnerId)} win` : 'No result'} · ${ng.gameText}`);
      else if (ng.game > g.game) push(`Game ${g.game} to ${tn(ng.games[g.game - 1].winner)}`, `${ng.games[g.game - 1].a}-${ng.games[g.game - 1].b} · ${tn(match.team1_id)} v ${tn(match.team2_id)}`);
      await live.refresh();
      return true;
    } catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); return false; } finally { setSaving(false); }
  };
  const rally = (winner: any, extra: Record<string, any> = {}) => record({ kind: 'rally', winner: Number(winner), ...extra });
  const tapPoint = (winner: any) => { if (details) { setDetailFor(winner); setForm({}); setSheet('detail'); } else rally(winner); };
  const undo = () => Alert.alert('Undo last rally / event?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Undo', style: 'destructive', onPress: async () => {
      try { (live.pending ? await dropLastPending('badminton', match.match_id) : null) ?? (await api.undo('badminton', Number(match.match_id))); await live.refresh(); }
      catch (e: any) { Alert.alert('Could not undo', e?.message ?? String(e)); }
    } },
  ]);
  const deleteEv = (ev: any) => {
    if (!canScore) return;
    if (!ev.ball_uid) return Alert.alert('Older event', 'Use Undo for the latest event.');
    Alert.alert('Delete this event?', 'The score after it is worked out again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api.deleteScore('badminton', Number(match.match_id), ev.ball_uid); await live.refresh(); } catch (e: any) { Alert.alert('Could not delete', e?.message ?? String(e)); } } }]);
  };

  // ---------- toss ----------
  if (!g.started && !g.finished) {
    const why = bStartProblem(match, d);
    const ids = [match.team1_id, match.team2_id];
    const rubber = !!match.parent_tie, need = g.rules.doubles ? 2 : 1;
    const squad = (tid: any) => String(d.teams.find((t) => same(t.team_id, tid))?.player_ids ?? '').split(',').map((v) => v.trim()).filter(Boolean);
    const picked = (k: 'team1_players' | 'team2_players') => String(match[k] ?? '').split(',').filter(Boolean);
    const banned = bannedIn(d, tournamentOfMatch(d, match));
    const bannedHere = [...(g.lineups[String(match.team1_id)] ?? []), ...(g.lineups[String(match.team2_id)] ?? [])].filter((p) => banned.has(String(p)));
    // team tie: a player may play one singles and one doubles rubber
    const tieRow = d.matches.find((m) => same(m.match_id, match.parent_tie));
    const tieFormat = tieRow?.tie_format || d.tournaments.find((t) => same(t.tournament_id, tournamentOfMatch(d, match)))?.tie_format;
    // Thomas / Uber Cup: one singles and one doubles per player; Sudirman Cup: no two singles, but a doubles player may also play the mixed (at most 2 rubbers)
    const others = rubber ? rubbersOf(d, { match_id: match.parent_tie }).filter((r) => !same(r.match_id, match.match_id)) : [];
    const sibling = tieFormat === 'bo5mixed' ? (match.match_type === 'singles' ? others.filter((r) => r.match_type === 'singles') : []) : others.filter((r) => r.match_type === match.match_type);
    const twoAlready = (pid: string) => tieFormat === 'bo5mixed' && others.filter((r) => [r.team1_players, r.team2_players].some((v) => String(v ?? '').split(',').includes(pid))).length >= 2;
    const usedElsewhere = (pid: string) => twoAlready(pid) || sibling.some((r) => [r.team1_players, r.team2_players].some((v) => String(v ?? '').split(',').includes(pid)));
    return (
      <ScrollView contentContainerStyle={x.page}>
        <Panel style={{ gap: 10 }}>
          <Text style={x.h}>{tn(match.team1_id)} v {tn(match.team2_id)}</Text>
          <Muted>{bRulesSummary(match)}</Muted>
          {rubber && ids.map((tid, k) => {
            const key = k === 0 ? 'team1_players' : 'team2_players', cur = picked(key);
            return (
              <View key={String(tid)} style={{ gap: 6 }}>
                <Text style={x.label}>{tn(tid)}: pick {need === 2 ? 'the doubles pair' : 'the singles player'} ({cur.length}/{need})</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {squad(tid).map((pid) => {
                    const on = cur.includes(pid), blocked = !on && (banned.has(pid) || usedElsewhere(pid));
                    return (
                      <Pressable key={pid} disabled={!canScore || blocked} onPress={() => patchMatch({ [key]: (on ? cur.filter((v) => v !== pid) : cur.length >= need ? [...cur.slice(1), pid] : [...cur, pid]).join(',') })} style={[x.chip, on && { backgroundColor: K.primary, borderColor: K.primary }, blocked && { opacity: 0.35 }]}>
                        <Text style={{ color: on ? '#fff' : C.text, fontFamily: F.sb }}>{pn(pid)}{banned.has(pid) ? ' (disqualified)' : usedElsewhere(pid) ? ` (already in a ${match.match_type})` : ''}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {squad(tid).length === 0 && <Muted>This team has no players yet.</Muted>}
              </View>
            );
          })}
          <Select label="Toss won by" value={form.tw ?? ''} onChange={(v) => setForm({ tw: v })} options={ids.map((id) => ({ value: String(id), label: tn(id) }))} />
          {form.tw ? <Select label="Chose to" value={form.tc ?? ''} onChange={(v) => setForm({ ...form, tc: v })} options={[{ value: 'serve', label: 'Serve first' }, { value: 'receive', label: 'Receive first' }, { value: 'end', label: 'Choose the end' }]} /> : null}
          {form.tc === 'end' && <Select label="Who serves first? (the other side decides)" value={form.fs ?? ''} onChange={(v) => setForm({ ...form, fs: v })} options={ids.map((id) => ({ value: String(id), label: tn(id) }))} />}
          {!!why && <Text style={{ color: C.danger, fontFamily: F.r }}>{why}</Text>}
          {bannedHere.length > 0 && <Text style={{ color: C.danger, fontFamily: F.r }}>{bannedHere.map(pn).join(', ')} {bannedHere.length === 1 ? 'was' : 'were'} disqualified from this tournament (black card). Record a walkover{rubber ? ' or pick another player' : ''}.</Text>}
          <Btn title="Start match" disabled={!canScore || !form.tw || !form.tc || (form.tc === 'end' && !form.fs) || !!why || bannedHere.length > 0} onPress={async () => {
            const fs = form.tc === 'serve' ? form.tw : form.tc === 'receive' ? String(ids.find((i) => String(i) !== form.tw)) : form.fs;
            if (await patchMatch({ toss_winner: Number(form.tw), toss_choice: form.tc, first_server: Number(fs) })) push('Match started', `${tn(match.team1_id)} v ${tn(match.team2_id)}`);
          }} />
          {!canScore && <Muted>Only the organiser or the assigned scorer can start this match.</Muted>}
          {canScore && <Btn title="Walkover (a side didn't turn up)" variant="secondary" onPress={() => { setForm({ ...form, absent: '' }); setSheet('walkover'); }} />}
          {perms.matchOwner(match) && !rubber && live.scores.length === 0 && <Btn title="Delete this match" variant="danger" onPress={() => Alert.alert('Delete match?', `${tn(match.team1_id)} v ${tn(match.team2_id)}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api.remove('badminton', 'matches', Number(match.match_id)); go({ name: 'matches' }); } catch (e: any) { Alert.alert('Could not delete', e?.message ?? String(e)); } } }])} />}
        </Panel>
        <Sheet visible={sheet === 'walkover'} onClose={() => setSheet(null)} title="Walkover">
          <Select label="Which side didn't turn up / withdrew?" value={form.absent ?? ''} onChange={(v) => setForm({ ...form, absent: v })} options={ids.map((id) => ({ value: String(id), label: tn(id) }))} />
          <Muted>The other side wins in straight games (counted as 21-0 for the points table).</Muted>
          <Btn title="Record walkover" disabled={!form.absent} onPress={async () => { const w = ids.find((i) => String(i) !== form.absent); if (await patchMatch({ walkover: 'Yes', walkover_winner: Number(w) })) { setSheet(null); push('Walkover', `${tn(w)} win by walkover`); } }} />
        </Sheet>
      </ScrollView>
    );
  }

  const left = g.endsSwapped ? g.b : g.a, right = g.endsSwapped ? g.a : g.b;
  const atStart = g.rules.doubles && !g.finished && g.a.score + g.b.score === 0;
  const needServers = (atStart && !live.scores.some((e) => e.kind === 'servers' && Number(e.game) === g.game)) || (atStart && fixServers);
  const gp = (id: any) => g.gamePoint?.[String(id)];

  /** Top-down court: each side's players in their service courts; server ringed, receiver diagonal. */
  const court = () => {
    const half = (s: typeof g.a, side: 'left' | 'right') => {
      const serving = same(s.id, g.serverTeam);
      // service courts from the player's view: their right court is at the top for the left end, bottom for the right end
      const slot = (c: 'right' | 'left') => (side === 'left' ? (c === 'right' ? 'top' : 'bottom') : (c === 'right' ? 'bottom' : 'top'));
      const placed: { id: string; at: 'top' | 'bottom' }[] = g.rules.doubles
        ? (['right', 'left'] as const).map((c) => ({ id: g.pos[String(s.id)]?.[c] ?? '', at: slot(c) as 'top' | 'bottom' }))
        : [{ id: (g.lineups[String(s.id)] ?? [])[0] ?? '', at: slot(g.serverCourt) as 'top' | 'bottom' }];
      return (
        <View style={[x.half, { flexDirection: 'column' }]}>
          {(['top', 'bottom'] as const).map((at) => {
            const p = placed.find((q) => q.at === at);
            const isServer = p && p.id === g.server && serving, isRecv = p && p.id === g.receiver && !serving;
            return (
              <View key={at} style={[x.box, at === 'top' && { borderBottomWidth: 2, borderBottomColor: '#fff' }]}>
                {p?.id ? (
                  <View style={{ alignItems: 'center', gap: 2 }}>
                    <View style={[x.dot, { backgroundColor: colorOf(s.id) }, isServer && { borderColor: '#FACC15', borderWidth: 4 }]}><Text style={x.ini}>{pn(p.id).slice(0, 1).toUpperCase()}</Text></View>
                    <Text style={x.cName} numberOfLines={1}>{pn(p.id).split(' ')[0]}{isServer ? ' · serve' : isRecv ? ' · receive' : ''}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      );
    };
    return (
      <View style={{ gap: 6 }}>
        <View style={x.courtWrap}>
          <View style={x.court}>
            {half(left, 'left')}
            <View style={x.net} />
            {half(right, 'right')}
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[x.cLbl, { color: colorOf(left.id) }]}>{tn(left.id)}</Text>
          <Text style={[x.cLbl, { color: colorOf(right.id) }]}>{tn(right.id)}</Text>
        </View>
        {!g.finished && <Muted>{pn(g.server)} serves from the {g.serverCourt} court to {pn(g.receiver)}.</Muted>}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={x.page} keyboardShouldPersistTaps="handled">
        {(live.pending > 0 || !live.online) && <Text style={{ color: C.warn, fontFamily: F.b }}>{live.online ? `Syncing ${live.pending}…` : `Offline · ${live.pending} saved on this phone`}</Text>}
        {!!live.problem && <Text style={{ color: '#DC2626', fontFamily: 'Inter_700Bold' }}>Scores not sent yet: {live.problem} (they stay on this phone)</Text>}
        {/* scoreboard */}
        <View style={x.board}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={x.cap}>{g.finished ? 'MATCH OVER' : `GAME ${g.game}${g.rules.games === 3 ? ' OF 3' : ''} · ${g.rules.points} POINTS`}</Text>
            {!g.finished && <View style={x.livePill}><Text style={x.livePillText}>Live</Text></View>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            {[g.a, g.b].map((s, i) => (
              <React.Fragment key={String(s.id)}>
                {i === 1 && <View style={{ alignItems: 'center', minWidth: 50 }}><Text style={x.games}>{g.a.games}-{g.b.games}</Text><Text style={x.cap}>games</Text></View>}
                <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                  <Text style={x.team} numberOfLines={1}>{tn(s.id)}</Text>
                  <Text style={x.pl} numberOfLines={1}>{players(s.id)}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {!g.finished && same(g.serverTeam, s.id) && <Icon name="mci:badminton" size={20} color="#FACC15" />}
                    <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{s.score}</Text>
                  </View>
                  {gp(s.id) && <Text style={x.gp}>{gp(s.id) === 'match' ? 'MATCH POINT' : 'GAME POINT'}</Text>}
                </View>
              </React.Fragment>
            ))}
          </View>
          {g.games.filter((x2, i) => x2.winner != null || i < g.game - 1).length > 0 && (
            <View style={x.history}>{g.games.filter((x2) => x2.winner != null).map((x2, i) => <Text key={i} style={x.histItem}>G{i + 1} {x2.a}-{x2.b}</Text>)}</View>
          )}
          {!g.finished && g.rules.challenges > 0 && <Text style={[x.cap, { textAlign: 'center', marginTop: 8 }]}>Challenges left: {tn(match.team1_id)} {g.challengesLeft[String(match.team1_id)]} · {tn(match.team2_id)} {g.challengesLeft[String(match.team2_id)]}</Text>}
          {g.finished && <Text style={x.result}>{g.winnerId != null ? `${tn(g.winnerId)} won ${Math.max(g.a.games, g.b.games)}-${Math.min(g.a.games, g.b.games)}${g.how === 'retired' ? ' (retired)' : g.how === 'disqualified' ? ' (disqualification)' : g.how === 'walkover' ? ' (walkover)' : ''}` : 'No result'}</Text>}
        </View>

        {!canScore && !g.finished && (() => {
          const last = g.log[g.log.length - 1];
          const kind = g.intervalNow ? 'interval' : g.betweenGames ? 'game' : '';
          const ts = kind ? Date.parse(String([...g.log].reverse().find((l) => l.event.kind === kind)?.event.timestamp ?? '')) : NaN;
          if (!kind || isNaN(ts)) return null;
          const left = (kind === 'interval' ? 60 : 120) - Math.floor((now - ts) / 1000);
          return left > 0 ? <View style={x.banner}><Icon name="clock" size={16} color="#fff" /><Text style={x.bannerText}>{kind === 'interval' ? last.text : `Between games · change ends`} · {mmss(left)}</Text></View> : null;
        })()}
        {breakLeft && <View style={x.banner}><Icon name="clock" size={16} color="#fff" /><Text style={x.bannerText}>{breakLeft.what} · {mmss(breakLeft.secs)}</Text><Text onPress={() => setBreakLeft(null)} style={[x.bannerText, { opacity: 0.8 }]}>Resume</Text></View>}

        <View style={x.seg}>
          {([['live', 'Live'], ['log', 'Rally history']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setView(k)} style={[x.segBtn, view === k && { backgroundColor: K.primary }]}><Text style={[x.segText, view === k && { color: '#fff' }]}>{l}</Text></Pressable>
          ))}
        </View>

        {view === 'live' && g.finished && (
          <Panel style={{ gap: 8 }}>
            <Muted>The match is over.</Muted>
            <Btn title="Match result" onPress={() => go({ name: 'summary', matchId: match.match_id })} />
            {canScore && <Btn title="Undo last rally" variant="secondary" onPress={undo} />}
            {canScore && !!g.rules.challenges && [...live.scores].reverse().find((e) => e.kind === 'rally' || e.kind === 'challenge')?.kind === 'rally' && String(match.finished) !== 'Yes' && <Btn title="Challenge the last rally" variant="secondary" onPress={() => { setForm({ team: String(match.team1_id), result: 'unsuccessful' }); setSheet('challenge'); }} />}
          </Panel>
        )}

        {view === 'live' && !g.finished && (
          <>
            <Text style={x.h}>On court</Text>
            <Panel>{court()}</Panel>

            {!canScore && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>Live feed</Text>
                {[...g.log].reverse().slice(0, 8).map((l, i) => <Text key={i} style={{ color: C.text, fontFamily: F.r }}>G{l.game} · {l.text}</Text>)}
                {g.log.length === 0 && <Muted>Waiting for the first rally.</Muted>}
                <Muted>Updates every few seconds.</Muted>
                {match.scorer_code_set && (
                  <>
                    <Field label="Scorer code" value={codeTry} onChangeText={setCodeTry} keyboardType="number-pad" secureTextEntry />
                    <Btn title="Unlock scoring" disabled={!codeTry.trim()} onPress={async () => {
                      const r = await api.scorerCheck('badminton', Number(match.match_id), codeTry.trim()).catch(() => ({ ok: false }));
                      if (!r.ok) return Alert.alert('Wrong code');
                      await rememberScorerCode(match.match_id, codeTry.trim()); setSavedCode(codeTry.trim());
                    }} />
                  </>
                )}
              </Panel>
            )}

            {canScore && needServers && (
              <Panel style={{ gap: 8 }}>
                <Text style={x.h}>Game {g.game}: who serves and receives first?</Text>
                <Select label={`Server (${tn(g.serverTeam)})`} value={form.sv ?? ''} onChange={(v) => setForm({ ...form, sv: v })} options={(g.lineups[String(g.serverTeam)] ?? []).map((id) => ({ value: id, label: pn(id) }))} />
                <Select label={`Receiver (${tn(g.recvTeam)})`} value={form.rc ?? ''} onChange={(v) => setForm({ ...form, rc: v })} options={(g.lineups[String(g.recvTeam)] ?? []).map((id) => ({ value: id, label: pn(id) }))} />
                <Btn title="Confirm" disabled={!form.sv || !form.rc} onPress={async () => { if (await record({ kind: 'servers', game: g.game, server: form.sv, receiver: form.rc })) { setForm({}); setFixServers(false); } }} />
                <Muted>The server starts from the right service court; the receiver stands diagonally opposite.</Muted>
              </Panel>
            )}

            {canScore && atStart && !needServers && <Text onPress={() => { setForm({}); setFixServers(true); }} style={{ color: K.primary, fontFamily: F.sb }}>Wrong server or receiver? Change them</Text>}
            {canScore && (
              <>
                <Text style={x.h}>Who won the rally?</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {[left, right].map((s) => (
                    <Pressable key={String(s.id)} disabled={saving || needServers} onPress={() => tapPoint(s.id)} style={({ pressed }) => [x.pointBtn, { backgroundColor: colorOf(s.id) }, (saving || needServers) && { opacity: 0.45 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`Point to ${tn(s.id)}`}>
                      <Text style={x.pointPlus}>+1</Text>
                      <Text style={x.pointName} numberOfLines={1}>{tn(s.id)}</Text>
                      <Text style={x.pointSub}>{same(s.id, g.serverTeam) ? 'serving' : 'receiving'}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Switch value={details} onValueChange={setDetails} trackColor={{ true: K.primary, false: C.line }} thumbColor="#fff" />
                  <Text style={{ color: C.text, fontFamily: F.m, flex: 1 }}>Record how each point was won (shot / error and player)</Text>
                </View>
                <View style={x.special}>
                  {([
                    ['Let', () => record({ kind: 'let' }), false],
                    ['Card', () => { setForm({ team: String(match.team1_id), color: 'yellow' }); setSheet('card'); }, false],
                    ['Interval', () => setBreakLeft({ secs: 60, what: 'Interval' }), false],
                    ...(g.rules.challenges ? [['Challenge', () => { setForm({ team: String(match.team1_id), result: 'unsuccessful' }); setSheet('challenge'); }, false] as [string, () => void, boolean]] : []),
                    ['Retire / end', () => setSheet('more'), false],
                  ] as [string, () => void, boolean][]).map(([l, on, dis]) => (
                    <Pressable key={l} onPress={on} disabled={dis || saving} style={({ pressed }) => [x.spBtn, (dis || saving) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}><Text style={x.spText}>{l}</Text></Pressable>
                  ))}
                </View>
                <Panel style={x.bottom}>
                  {([['rotate-ccw', 'Undo', undo, saving || !live.scores.length], ['clock', 'Rally history', () => setView('log'), false], ['file-text', 'Result', () => go({ name: 'summary', matchId: match.match_id }), false]] as [string, string, () => void, boolean][]).map(([ic, l, on, dis]) => (
                    <Pressable key={l} onPress={on} disabled={dis} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: dis ? 0.4 : 1 }}><Icon name={ic} size={17} color={K.primary} /><Text style={{ color: C.text, fontFamily: F.m }}>{l}</Text></Pressable>
                  ))}
                </Panel>
              </>
            )}
          </>
        )}

        {view === 'log' && (
          <Panel style={{ gap: 0 }}>
            {g.log.length === 0 && <Muted>Nothing yet.</Muted>}
            {[...g.log].reverse().map((l, i) => (
              <Pressable key={i} disabled={!canScore || !l.event.ball_uid} onPress={() => (l.event.kind === 'rally' ? (setPickEv(l.event), setSheet('rally')) : deleteEv(l.event))} style={[x.logRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Text style={x.logG}>G{l.game}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontFamily: l.event.kind === 'game' || l.event.kind === 'interval' ? F.b : F.r }}>{l.text}</Text>
                  {l.event.player ? <Muted>{pn(l.event.player)}</Muted> : null}
                </View>
              </Pressable>
            ))}
            {canScore && g.log.length > 0 && <Muted>Tap a rally to give the point to the other side or delete it; everything after it is worked out again.</Muted>}
          </Panel>
        )}
      </ScrollView>

      {/* point with details */}
      <Sheet visible={sheet === 'detail'} onClose={() => setSheet(null)} title={detailFor != null ? `Point to ${tn(detailFor)}` : ''}>
        {detailFor != null && (
          <>
            <Select label="Winning shot" value={WINNERS.includes(form.how as any) ? form.how : ''} onChange={(v) => setForm({ how: v, by: '' })} options={WINNERS.map((w) => ({ value: w, label: w }))} />
            {WINNERS.includes(form.how as any) && <Select label="Hit by" value={form.by ?? ''} onChange={(v) => setForm({ ...form, by: v })} options={(g.lineups[String(detailFor)] ?? []).map((id) => ({ value: id, label: pn(id) }))} />}
            <Select label="…or opponent's error" value={ERRORS.includes(form.how as any) ? form.how : ''} onChange={(v) => setForm({ how: v, by: '' })} options={ERRORS.map((w) => ({ value: w, label: w }))} />
            {ERRORS.includes(form.how as any) && <Select label="Error by" value={form.by ?? ''} onChange={(v) => setForm({ ...form, by: v })} options={(g.lineups[String(same(detailFor, match.team1_id) ? match.team2_id : match.team1_id)] ?? []).map((id) => ({ value: id, label: pn(id) }))} />}
            <Btn title="Save point" disabled={saving} onPress={async () => { if (await rally(detailFor, { how: form.how ?? '', player: form.by ?? '' })) setSheet(null); }} />
          </>
        )}
      </Sheet>

      {/* fix a rally */}
      <Sheet visible={sheet === 'rally'} onClose={() => setSheet(null)} title="Fix this rally">
        {pickEv && (
          <>
            <Muted>Point given to {tn(pickEv.winner)}{pickEv.how ? ` (${pickEv.how})` : ''}.</Muted>
            <Btn title={`Give the point to ${tn(same(pickEv.winner, match.team1_id) ? match.team2_id : match.team1_id)} instead`} onPress={async () => {
              try { await api.updateScore('badminton', Number(match.match_id), pickEv.ball_uid, { winner: Number(same(pickEv.winner, match.team1_id) ? match.team2_id : match.team1_id), how: '', player: '' }); setSheet(null); await live.refresh(); }
              catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); }
            }} />
            <Btn title="Delete this rally" variant="danger" onPress={() => { setSheet(null); deleteEv(pickEv); }} />
          </>
        )}
      </Sheet>

      {/* instant review */}
      <Sheet visible={sheet === 'challenge'} onClose={() => setSheet(null)} title="Challenge (instant review)">
        <Select label="Challenged by" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: `${tn(id)} (${g.challengesLeft[String(id)]} left)` }))} />
        <Select label="Review result" value={form.result ?? ''} onChange={(v) => v && setForm({ ...form, result: v })} options={[{ value: 'successful', label: 'Successful: call overturned' }, { value: 'unsuccessful', label: 'Unsuccessful: call stands' }]} />
        <Muted>A successful challenge gives the last rally to the challenger and keeps their challenge. Each side may lose {g.rules.challenges} challenges per game.</Muted>
        <Btn title="Record challenge" disabled={!form.team || g.challengesLeft[String(form.team)] <= 0 || saving} onPress={async () => {
          const last = [...live.scores].reverse().find((e) => e.kind === 'rally');
          if (form.result === 'successful' && last && !last.ball_uid) return Alert.alert('Older rally', 'Fix it in Rally history instead.');
          // the engine gives the named rally to the challenger; undoing this challenge restores the original call
          if (await record({ kind: 'challenge', team: Number(form.team), result: form.result, rally_uid: form.result === 'successful' ? last?.ball_uid ?? '' : '' })) setSheet(null);
        }} />
        {form.team && g.challengesLeft[String(form.team)] <= 0 ? <Text style={{ color: C.danger, fontFamily: F.r }}>No challenges left for {tn(form.team)} in this game.</Text> : null}
      </Sheet>

      {/* cards */}
      <Sheet visible={sheet === 'card'} onClose={() => setSheet(null)} title="Card (misconduct)">
        <Select label="Side" value={form.team ?? ''} onChange={(v) => setForm({ ...form, team: v, player: '' })} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: tn(id) }))} />
        <Select label="Player" value={form.player ?? ''} onChange={(v) => setForm({ ...form, player: v, color: v && live.scores.some((e) => e.kind === 'card' && e.color === 'yellow' && same(e.team, form.team)) ? 'red' : form.color })} options={(g.lineups[String(form.team)] ?? []).map((id) => ({ value: id, label: pn(id) }))} />
        {form.team && live.scores.some((e) => e.kind === 'card' && e.color === 'yellow' && same(e.team, form.team)) && (
          <Text style={{ color: C.danger, fontFamily: F.sb }}>{tn(form.team)} have already been warned: a further offence is a fault (red card, point to the opponent).</Text>
        )}
        <Select label="Card" value={form.color ?? 'yellow'} onChange={(v) => v && setForm({ ...form, color: v })} options={[{ value: 'yellow', label: 'Yellow (warning)' }, { value: 'red', label: 'Red (fault: point to opponent)' }, { value: 'black', label: 'Black (disqualified)' }]} />
        {form.color === 'black' && <Muted>A black card disqualifies the player from the match and from the rest of this tournament.</Muted>}
        <Btn title="Give card" disabled={!form.player || saving} onPress={async () => {
          const go2 = async () => { if (await record({ kind: 'card', team: Number(form.team), player: form.player, color: form.color || 'yellow' })) setSheet(null); };
          if (form.color === 'black') Alert.alert('Disqualify?', `${pn(form.player)} is disqualified and ${tn(same(form.team, match.team1_id) ? match.team2_id : match.team1_id)} win the match.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Disqualify', style: 'destructive', onPress: go2 }]);
          else go2();
        }} />
      </Sheet>

      {/* retire / end */}
      <Sheet visible={sheet === 'more'} onClose={() => setSheet(null)} title="Match control">
        <Text style={x.label}>Retirement (injury or illness)</Text>
        {[match.team1_id, match.team2_id].map((id) => (
          <Btn key={String(id)} title={`${tn(id)} retire`} variant="secondary" onPress={() => Alert.alert('Retire?', `${tn(id)} retire and ${tn(same(id, match.team1_id) ? match.team2_id : match.team1_id)} win.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Retire', style: 'destructive', onPress: async () => { if (await record({ kind: 'retire', team: Number(id) })) setSheet(null); } }])} />
        ))}
        <Btn title="Abandon match (no result)" variant="danger" onPress={() => Alert.alert('Abandon?', 'No result.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Abandon', style: 'destructive', onPress: async () => { setSheet(null); await patchMatch({ abandoned: 'Yes' }); } }])} />
        <Muted>Games end by themselves at {g.rules.points} ({g.rules.deuce ? `win by 2, max ${g.rules.cap}` : 'no setting'}); the match ends when a side wins {Math.ceil(g.rules.games / 2)} game{g.rules.games === 1 ? '' : 's'}.</Muted>
        <Muted>Score now: {scoreLine}</Muted>
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  page: { padding: 16, paddingTop: 4, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 820, alignSelf: 'center' },
  board: { backgroundColor: K.dark, borderRadius: 18, padding: 16 },
  cap: { color: K.darkSub, fontFamily: F.b, fontSize: 12, letterSpacing: 0.8 },
  livePill: { backgroundColor: 'rgba(239,68,68,0.25)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  livePillText: { color: '#FCA5A5', fontFamily: F.sb, fontSize: 12 },
  team: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  pl: { color: K.darkSub, fontFamily: F.r, fontSize: 12 },
  score: { color: '#fff', fontFamily: F.k, fontSize: 56, fontVariant: ['tabular-nums'] },
  games: { color: '#fff', fontFamily: F.xb, fontSize: 22 },
  gp: { color: '#FACC15', fontFamily: F.xb, fontSize: 11, letterSpacing: 1 },
  history: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 10 },
  histItem: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontFamily: F.sb, fontSize: 12 },
  result: { color: '#fff', fontFamily: F.b, fontSize: 16, textAlign: 'center', marginTop: 10 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1E293B', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  bannerText: { color: '#fff', fontFamily: F.sb, fontSize: 14, flexShrink: 1 },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: F.b, color: C.sub },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  label: { color: C.sub, fontFamily: F.sb, fontSize: 13 },
  courtWrap: { backgroundColor: '#2F7D4F', borderRadius: 12, padding: 10 },
  court: { flexDirection: 'row', height: 190, borderWidth: 3, borderColor: '#fff', backgroundColor: '#3E9B64' },
  half: { flex: 1 },
  box: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  net: { width: 4, backgroundColor: '#E2E8F0' },
  dot: { width: 38, height: 38, borderRadius: 19, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ini: { color: '#fff', fontFamily: F.b, fontSize: 14 },
  cName: { color: '#fff', fontFamily: F.sb, fontSize: 12 },
  cLbl: { fontFamily: F.sb, fontSize: 13 },
  pointBtn: { flex: 1, borderRadius: 16, paddingVertical: 22, alignItems: 'center', gap: 2 },
  pointPlus: { color: '#fff', fontFamily: F.k, fontSize: 30 },
  pointName: { color: '#fff', fontFamily: F.b, fontSize: 15, maxWidth: '90%' },
  pointSub: { color: 'rgba(255,255,255,0.8)', fontFamily: F.r, fontSize: 12 },
  special: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spBtn: { width: '48.5%', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  spText: { color: K.primary, fontFamily: F.sb, fontSize: 14 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 9 },
  logG: { width: 26, color: K.primary, fontFamily: F.b },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
});
