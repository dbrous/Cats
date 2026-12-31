import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { courseHandicap, formatToPar, matchText, nassau, skins, stableford, totals } from '../lib/scoring';
import type { Round } from '../lib/types';
import { T } from './kit';
import { C, F } from './theme';

/** Pencil marks from a paper card: circles under par, squares over. */
function Mark({ strokes, par }: { strokes: number | undefined; par: number }) {
  if (!strokes) return <Text style={s.cell}> </Text>;
  const d = strokes - par;
  const shape = d < 0 ? { borderRadius: 14 } : { borderRadius: 2 };
  return (
    <View style={s.cellBox}>
      <View style={[s.mark, d !== 0 && { borderWidth: 1.5, borderColor: d < 0 ? C.flag : C.ink }, shape]}>
        <View style={[s.inner, Math.abs(d) > 1 && { borderWidth: 1.5, borderColor: d < 0 ? C.flag : C.ink }, shape]}>
          <Text style={s.score}>{strokes}</Text>
        </View>
      </View>
    </View>
  );
}

export function Card({ round }: { round: Round }) {
  const { holes } = round.course;
  const halves = holes.length === 18 ? [holes.slice(0, 9), holes.slice(9)] : [holes];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ gap: 18 }}>
        {halves.map((half, k) => {
          const off = k * 9;
          return (
            <View key={k}>
              <View style={[s.row, s.top]}>
                <Text style={[s.name, s.headText]}>Hole</Text>
                {half.map((h) => <Text key={h.number} style={[s.cell, s.headText]}>{h.number}</Text>)}
                <Text style={[s.total, s.headText]}>{holes.length === 18 ? (k ? 'In' : 'Out') : 'Total'}</Text>
              </View>
              <View style={s.row}>
                <Text style={s.name}>Par</Text>
                {half.map((h) => <Text key={h.number} style={s.cell}>{h.par}</Text>)}
                <Text style={s.total}>{half.reduce((a, h) => a + h.par, 0)}</Text>
              </View>
              {round.players.map((p) => (
                <View key={p.id} style={s.row}>
                  <Text numberOfLines={1} style={s.name}>{p.name}</Text>
                  {half.map((h, i) => <Mark key={h.number} par={h.par} strokes={round.scores[p.id][off + i]?.strokes} />)}
                  <Text style={s.total}>
                    {half.reduce((a, _, i) => a + (round.scores[p.id][off + i]?.strokes ?? 0), 0) || ''}
                  </Text>
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function Standings({ round }: { round: Round }) {
  const { games, players } = round;
  const sk = games.skins && players.length > 1 ? skins(round) : null;
  const [me, ...others] = players;
  return (
    <View style={{ gap: 18 }}>
      <View>
        {players.map((p) => {
          const t = totals(round, p.id);
          const bits = [
            t.thru ? `${t.strokes} after ${t.thru}` : 'Not started',
            games.stableford ? `${stableford(round, p)} points` : '',
            sk ? `${sk.won[p.id]} ${sk.won[p.id] === 1 ? 'skin' : 'skins'}` : '',
          ].filter(Boolean);
          return (
            <View key={p.id} style={s.standing}>
              <View style={{ flex: 1 }}>
                <T tone="bold">{p.name}</T>
                <T tone="soft">
                  {bits.join(', ')}
                  {p.index !== null ? `. Course handicap ${courseHandicap(p.index, round.course)}` : ''}
                </T>
              </View>
              <T tone="num">{t.thru ? formatToPar(t.toPar) : ''}</T>
            </View>
          );
        })}
      </View>
      {sk && sk.carry > 0 ? (
        <T>
          {sk.next < round.course.holes.length
            ? `${sk.carry} ${sk.carry === 1 ? 'skin carries' : 'skins carry'} to hole ${sk.next + 1}.`
            : `${sk.carry} ${sk.carry === 1 ? 'skin was' : 'skins were'} not won.`}
        </T>
      ) : null}
      {games.nassau
        ? others.map((o) => (
            <View key={o.id} style={{ gap: 4 }}>
              <T tone="heading">Nassau, {me.name} against {o.name}</T>
              {nassau(round, me, o).map((m) => (
                <View key={m.label} style={{ flexDirection: 'row' }}>
                  <T style={{ width: 90 }}>{m.label}</T>
                  <T tone="bold" style={{ flex: 1 }}>{matchText(m, me.name, o.name)}</T>
                </View>
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 36, borderBottomWidth: 1, borderBottomColor: C.line },
  top: { backgroundColor: C.ink },
  headText: { color: C.paper },
  name: { width: 58, paddingLeft: 6, fontFamily: F.bold, fontSize: 15, color: C.ink },
  cell: { width: 27, textAlign: 'center', fontFamily: F.head, fontSize: 18, color: C.ink },
  cellBox: { width: 27, alignItems: 'center' },
  total: { width: 40, textAlign: 'center', fontFamily: F.num, fontSize: 19, color: C.ink },
  mark: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  inner: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: F.num, fontSize: 17, lineHeight: 20, color: C.ink },
  standing: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
});
