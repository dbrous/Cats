import { router, useLocalSearchParams } from 'expo-router';
import { Share, View } from 'react-native';
import { formatToPar, totals } from '../../lib/scoring';
import { useStore } from '../../store';
import { Card, Standings } from '../../ui/Card';
import { Button, confirmThen, Screen, T } from '../../ui/kit';
import { toUnits, unitName } from '../../ui/theme';
import { niceDate } from '../../ui/format';

export default function RoundDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, update } = useStore();
  const { units } = data.settings;
  const r = data.rounds.find((x) => x.id === id);
  if (!r) return <Screen><T>This round has been deleted.</T></Screen>;
  const share = () =>
    Share.share({
      message: [
        `${r.course.name}, ${niceDate(r.date)}`,
        ...r.players.map((p) => {
          const t = totals(r, p.id);
          return `${p.name}: ${t.strokes} (${formatToPar(t.toPar)}) after ${t.thru} holes`;
        }),
      ].join('\n'),
    }).catch(() => {});
  return (
    <Screen title={r.course.name}>
      <T tone="soft">{niceDate(r.date)}</T>
      <Standings round={r} />
      <Card round={r} />
      {r.shots.length ? (
        <View>
          <T tone="heading">Tracked shots</T>
          {r.shots.map((x, i) => (
            <T key={i}>
              Hole {x.hole + 1}: {data.clubs.find((c) => c.id === x.clubId)?.name ?? 'Removed club'}, {toUnits(x.metres, units)} {unitName(units)}
            </T>
          ))}
        </View>
      ) : null}
      <Button label="Share result" onPress={share} />
      <Button
        kind="danger" label="Delete round"
        onPress={() =>
          confirmThen('Delete this round?', 'It will be removed from your history and handicap estimate.', 'Delete', () => {
            router.back();
            update((d) => ({ ...d, rounds: d.rounds.filter((x) => x.id !== r.id) }));
          })
        }
      />
    </Screen>
  );
}
