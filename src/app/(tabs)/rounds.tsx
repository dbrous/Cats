import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { differential, notCounted, stats } from '../../lib/handicap';
import { formatToPar, totals } from '../../lib/scoring';
import { estimatedIndex, ME, realRounds, useStore } from '../../store';
import { Screen, T } from '../../ui/kit';
import { indexText, niceDate } from '../../ui/format';
import { C } from '../../ui/theme';

const pct = (n: number | null) => (n === null ? null : `${Math.round(n * 100)}%`);
const dec = (n: number | null) => (n === null ? null : n.toFixed(1));
export default function Rounds() {
  const { data } = useStore();
  const done = data.rounds.filter((r) => r.finished).sort((a, b) => b.date.localeCompare(a.date));
  const real = realRounds(data);
  const est = estimatedIndex(data);
  const counted = real.filter((r) => !notCounted(r, ME)).length;
  const st = stats(real.slice(-20), ME);
  const lines: [string, string | null][] = [
    ['Average against par, per 18', st.avgToPar === null ? null : formatToPar(Number(st.avgToPar.toFixed(1)))],
    ...st.byPar.map((p): [string, string] => [`Average on par ${p.par}s`, p.avg.toFixed(1)]),
    ['Fairways hit', pct(st.fairways)],
    ['Greens in regulation', pct(st.greens)],
    ['Putts per hole', dec(st.puttsPerHole)],
    ['Penalty strokes per 18', dec(st.penaltiesPer18)],
  ];
  return (
    <Screen top title="Rounds">
      <View style={s.index}>
        <View style={{ flex: 1 }}>
          <T tone="heading">Handicap estimate</T>
          <T tone="soft">
            {est === null
              ? `Needs 3 full rounds on courses with a rating and slope. You have ${counted}.`
              : `From your last ${Math.min(20, counted)} counting rounds. Not an official Handicap Index.`}
          </T>
        </View>
        {est !== null ? <T tone="num" style={{ fontSize: 56 }}>{indexText(est)}</T> : null}
      </View>
      {real.length ? (
        <View>
          <T tone="heading">Last {Math.min(20, real.length)} rounds</T>
          {lines.filter(([, v]) => v !== null).map(([k, v]) => (
            <View key={k} style={s.line}>
              <T style={{ flex: 1 }}>{k}</T>
              <T tone="num" style={{ fontSize: 22 }}>{v}</T>
            </View>
          ))}
        </View>
      ) : null}
      <View>
        <T tone="heading">History</T>
        {done.length === 0 ? <T>Finished rounds appear here.</T> : null}
        {done.map((r) => {
          const t = totals(r, ME);
          const d = differential(r, ME);
          return (
            <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push(`/round/${r.id}`)} style={s.line}>
              <View style={{ flex: 1, paddingVertical: 8 }}>
                <T tone="bold">{r.course.name}</T>
                <T tone="soft">{niceDate(r.date)}. {d === null ? notCounted(r, ME) : `Differential ${d.toFixed(1)}`}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T tone="num">{t.strokes || ''}</T>
                <T tone="soft">{t.thru ? formatToPar(t.toPar) : 'No scores'}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  index: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderBottomWidth: 1, borderBottomColor: C.line },
});
