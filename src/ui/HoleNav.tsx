import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Round } from '../lib/types';
import { C, F } from './theme';

export function HoleNav({ round, onHole }: { round: Round; onHole: (i: number) => void }) {
  const n = round.course.holes.length;
  const h = round.course.holes[round.hole];
  const go = (d: number) => onHole((round.hole + d + n) % n);
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous hole" onPress={() => go(-1)} style={s.btn}>
        <Text style={s.arrow}>‹</Text>
      </Pressable>
      <View style={s.mid} accessibilityLiveRegion="polite">
        <Text maxFontSizeMultiplier={1.2} style={s.num}>Hole {h.number}</Text>
        <Text maxFontSizeMultiplier={1.2} style={s.sub}>Par {h.par}, stroke index {h.si}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Next hole" onPress={() => go(1)} style={s.btn}>
        <Text style={s.arrow}>›</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.paper, paddingHorizontal: 8, paddingBottom: 6 },
  btn: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  arrow: { fontFamily: F.bold, fontSize: 38, lineHeight: 42, color: C.ink },
  mid: { flex: 1, alignItems: 'center' },
  num: { fontFamily: F.num, fontSize: 28, lineHeight: 31, color: C.ink },
  sub: { fontFamily: F.body, fontSize: 15, color: C.soft },
});
