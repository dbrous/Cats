import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { bagGaps, clubDistance } from '../../lib/clubs';
import type { Club } from '../../lib/types';
import { useStore } from '../../store';
import { Button, Notice, Screen, T } from '../../ui/kit';
import { C, toUnits, unitName } from '../../ui/theme';

export default function Garage() {
  const { data } = useStore();
  const { units } = data.settings;
  const by = (a: Club, b: Club) => (clubDistance(b) ?? -1) - (clubDistance(a) ?? -1);
  const bag = data.clubs.filter((c) => c.inBag).sort(by);
  const spare = data.clubs.filter((c) => !c.inBag).sort(by);
  const longest = Math.max(1, ...bag.map((c) => clubDistance(c) ?? 0));
  const gaps = bagGaps(data.clubs);
  const regrip = data.clubs.filter((c) => c.inBag && c.kind !== 'putter' && c.roundsSinceGrip >= c.regripEvery);

  const row = (c: Club) => {
    const d = clubDistance(c);
    const gap = gaps.find((g) => g.longer.id === c.id);
    return (
      <View key={c.id}>
        <Pressable accessibilityRole="button" onPress={() => router.push(`/club/${c.id}`)} style={s.row}>
          <T tone="bold" style={{ width: 88 }} numberOfLines={1}>{c.name}</T>
          <View style={s.rail}>
            {d !== null ? <View style={[s.bar, { width: `${Math.min(100, (d / longest) * 100)}%` }]} /> : null}
          </View>
          <T tone="num" style={s.dist}>{d === null ? '' : toUnits(d, units)}</T>
        </Pressable>
        {gap && c.inBag ? (
          <T tone="soft" style={s.gap}>{toUnits(gap.metres, units)} {unitName(units)} gap to your {gap.shorter.name}</T>
        ) : null}
      </View>
    );
  };

  return (
    <Screen top title="Garage" right={<Button kind="quiet" label="Add club" onPress={() => router.push('/club/new')} />}>
      <T tone="soft">
        {bag.length} clubs in the bag, distances in {unitName(units)}. Tap a club to change it.
      </T>
      {bag.length > 14 ? <Notice>You have {bag.length} clubs in the bag. The limit for a round is 14.</Notice> : null}
      {regrip.length ? <Notice>Time for new grips: {regrip.map((c) => c.name).join(', ')}.</Notice> : null}
      <View>{bag.map(row)}</View>
      {spare.length ? (
        <View style={{ gap: 6 }}>
          <T tone="heading">Not in the bag</T>
          <View>{spare.map(row)}</View>
        </View>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  rail: { flex: 1, height: 12, justifyContent: 'center' },
  bar: { height: 12, backgroundColor: C.rough, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  dist: { width: 52, textAlign: 'right' },
  gap: { marginLeft: 98, color: C.flag, fontSize: 14 },
});
