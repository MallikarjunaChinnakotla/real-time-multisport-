import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { api, same } from '../../api';
import { usePerms } from '../../auth';
import { bResultText, bSummary, rubbersOf, TIE_FORMATS, type BData } from '../../badminton';
import { Btn, C, F, Muted, Select, Sheet, TEAL as K, TIGHT } from '../../ui';
import { Icon, Panel } from '../cricket/parts';
import type { BRoute } from './BadmintonHub';

/** A team tie (several rubbers between two teams): tie score, each rubber with its status, walkover. */
export default function TieView({ match, data, go, reload }: { match: any; data: BData; go: (r: BRoute) => void; reload: () => void }) {
  const perms = usePerms(data as any);
  const [walk, setWalk] = useState(false);
  const [absent, setAbsent] = useState('');
  const s = bSummary(data, match);
  const rubbers = rubbersOf(data, match).map((r) => bSummary(data, r));
  const tour = data.tournaments.find((t) => same(t.tournament_id, match.tournament_id));
  const owner = perms.matchOwner(match);
  const pn = (id: any) => data.players.find((p) => same(p.player_id, id))?.player_name ?? '';
  return (
    <View style={{ gap: 12 }}>
      <View style={x.hero}>
        <Text style={x.meta} numberOfLines={1}>{[tour?.tournament_name, match.ko_name || (match.group ? `Group ${match.group}` : ''), 'Team tie', TIE_FORMATS[match.tie_format]?.label.split(' (')[0]].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
          {[s.first, s.second].map((t, i) => (
            <React.Fragment key={String(t.id)}>
              {i === 1 && <Text style={x.vs}>VS</Text>}
              <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Icon name="users" size={26} color={i === 0 ? '#fff' : '#FED7AA'} />
                <Text style={[x.team, same(s.winnerId, t.id) && { color: '#FDE68A' }]} numberOfLines={1}>{t.name}</Text>
                <Text maxFontSizeMultiplier={TIGHT} style={x.score}>{t.score}</Text>
              </View>
            </React.Fragment>
          ))}
        </View>
        <Text style={x.result}>{s.status === 'finished' ? bResultText(data, s) : s.status === 'live' ? `In progress · first to ${Math.floor(rubbers.length / 2) + 1} rubbers` : 'Not started'}</Text>
      </View>
      <Text style={x.h}>Rubbers</Text>
      {rubbers.map((r, i) => (
        <Panel key={r.match.match_id} onPress={() => go(r.status === 'finished' ? { name: 'summary', matchId: r.match.match_id } : { name: 'live', matchId: r.match.match_id })} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[x.rub, { flex: 1 }]}>Rubber {i + 1} · {r.match.match_type === 'doubles' ? 'Doubles' : 'Singles'}</Text>
            <Text style={{ color: r.status === 'live' ? C.danger : r.status === 'finished' ? C.success : C.sub, fontFamily: F.sb }}>{r.status === 'live' ? '● Live' : r.status === 'finished' ? 'Done' : s.status === 'finished' ? 'Not needed' : 'To play'}</Text>
          </View>
          <Muted>{[r.state.lineups[String(r.first.id)]?.map(pn).join(' / ') || 'players not picked', 'v', r.state.lineups[String(r.second.id)]?.map(pn).join(' / ') || 'players not picked'].join(' ')}</Muted>
          {r.status !== 'upcoming' && <Text style={{ color: C.text, fontFamily: F.sb }}>{r.state.gameText}{r.status === 'finished' ? ` · ${bResultText(data, r)}` : ''}</Text>}
        </Panel>
      ))}
      {rubbers.length === 0 && <Panel><Muted>This tie has no rubbers.</Muted></Panel>}
      <Muted>A tie is won by the team that wins most rubbers. Each rubber is a normal match: pick the players when it starts. Players may play one singles and one doubles rubber.</Muted>
      {owner && s.status !== 'finished' && <Btn title="Walkover (a team didn't turn up)" variant="secondary" onPress={() => setWalk(true)} />}
      <Sheet visible={walk} onClose={() => setWalk(false)} title="Walkover">
        <Select label="Which team didn't turn up?" value={absent} onChange={setAbsent} options={[match.team1_id, match.team2_id].map((id) => ({ value: String(id), label: id === match.team1_id ? s.first.name : s.second.name }))} />
        <Btn title="Record walkover" disabled={!absent} onPress={async () => {
          try { await api.update('badminton', 'matches', Number(match.match_id), { walkover: 'Yes', walkover_winner: Number(same(absent, match.team1_id) ? match.team2_id : match.team1_id) }); setWalk(false); reload(); }
          catch (e: any) { Alert.alert('Could not save', e?.message ?? String(e)); }
        }} />
      </Sheet>
    </View>
  );
}

const x = StyleSheet.create({
  hero: { backgroundColor: K.dark, borderRadius: 18, padding: 16 },
  meta: { color: K.darkSub, fontFamily: F.r, fontSize: 13, textAlign: 'center' },
  vs: { color: K.darkSub, fontFamily: F.m, paddingHorizontal: 8 },
  team: { color: '#fff', fontFamily: F.b, fontSize: 15 },
  score: { color: '#fff', fontFamily: F.b, fontSize: 48, fontVariant: ['tabular-nums'] },
  result: { color: '#fff', fontFamily: F.b, fontSize: 15, textAlign: 'center', marginTop: 8 },
  h: { color: C.text, fontFamily: F.b, fontSize: 17 },
  rub: { color: C.text, fontFamily: F.b, fontSize: 15 },
});
