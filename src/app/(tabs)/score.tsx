import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shotsFor } from '../../lib/scoring';
import type { HoleScore, Player, Round } from '../../lib/types';
import { finishRound, ME, useActiveRound, useStore } from '../../store';
import { Card, Standings } from '../../ui/Card';
import { HoleNav } from '../../ui/HoleNav';
import { Button, Choice, confirmThen, Screen, Stepper, T } from '../../ui/kit';
import { C, F } from '../../ui/theme';

export default function Score() {
  const round = useActiveRound();
  if (round) return <Entry round={round} />;
  return (
    <Screen top title="Score">
      <T>No round on the go. Start one to open a scorecard.</T>
      <Button label="Choose a course" onPress={() => router.navigate('/')} />
    </Screen>
  );
}

function Entry({ round }: { round: Round }) {
  const inset = useSafeAreaInsets();
  const { patchRound, update } = useStore();
  const i = round.hole;
  const hole = round.course.holes[i];
  const last = i === round.course.holes.length - 1;

  const setScore = (id: string, next: HoleScore | null) =>
    patchRound(round.id, (r) => ({
      ...r,
      scores: { ...r.scores, [id]: r.scores[id].map((x, k) => (k === i ? next : x)) },
    }));
  const goTo = (k: number) => patchRound(round.id, (r) => ({ ...r, hole: k, demoPos: null, pending: null }));
  const mine = round.scores[ME][i];
  const missing = round.scores[ME].filter((x) => !x).length;

  const finish = () =>
    confirmThen(
      'Finish this round?',
      missing ? `${missing} holes have no score for you, so it will not count towards your handicap estimate.` : 'It moves to Rounds. You can still delete it there.',
      'Finish round',
      () => {
        update((d) => finishRound(d, round.id));
        router.navigate('/rounds');
        router.push(`/round/${round.id}`);
      },
    );

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: inset.top }}>
      <HoleNav round={round} onHole={goTo} />
      <ScrollView contentContainerStyle={s.body}>
        {round.players.map((p) => (
          <PlayerScore key={p.id} round={round} player={p} score={round.scores[p.id][i]} onScore={(x) => setScore(p.id, x)} />
        ))}
        {mine ? (
          <View style={{ gap: 8 }}>
            <Stepper
              label="Putts" value={mine.putts ?? 0} text={mine.putts === undefined ? 'Set' : undefined}
              max={mine.strokes} onChange={(n) => setScore(ME, { ...mine, putts: mine.putts === undefined ? Math.min(2, mine.strokes) : n })}
            />
            <Stepper
              label="Penalty strokes" value={mine.penalties ?? 0} text={mine.penalties === undefined ? 'Set' : undefined}
              max={mine.strokes} onChange={(n) => setScore(ME, { ...mine, penalties: mine.penalties === undefined ? 0 : n })}
            />
            {hole.par > 3 ? (
              <Choice
                label="Tee shot" value={mine.fairway} onChange={(fairway) => setScore(ME, { ...mine, fairway })}
                options={[{ value: 'left', label: 'Missed left' }, { value: 'hit', label: 'Fairway' }, { value: 'right', label: 'Missed right' }]}
              />
            ) : null}
          </View>
        ) : null}
        {last ? (
          <Button label="Finish round" onPress={finish} />
        ) : (
          <Button label={`Go to hole ${i + 2}`} onPress={() => { goTo(i + 1); router.navigate('/'); }} />
        )}
        <Standings round={round} />
        <Card round={round} />
        {!last ? <Button kind="plain" label="Finish round" onPress={finish} /> : null}
        <Button kind="plain" label="Settings" onPress={() => router.push('/settings')} />
        <Button
          kind="danger" label="Delete this round"
          onPress={() =>
            confirmThen('Delete this round?', 'All scores in it will be lost.', 'Delete', () =>
              update((d) => ({ ...d, activeId: null, rounds: d.rounds.filter((r) => r.id !== round.id) })))
          }
        />
      </ScrollView>
    </View>
  );
}

function PlayerScore({ round, player, score, onScore }: {
  round: Round; player: Player; score: HoleScore | null; onScore: (s: HoleScore | null) => void;
}) {
  const hole = round.course.holes[round.hole];
  const given = round.games.net ? shotsFor(player, round.course)[round.hole] : 0;
  const first = hole.par - 2;
  const quick = Array.from({ length: 6 }, (_, k) => first + k);
  const max = quick[5];
  const set = (n: number) => {
    Haptics.selectionAsync().catch(() => {});
    if (score?.strokes === n) return onScore(null);
    onScore({ ...score, strokes: n, putts: score?.putts === undefined ? undefined : Math.min(score.putts, n) });
  };
  const above = score && score.strokes > max;
  return (
    <View style={{ gap: 8 }}>
      <T tone="bold">
        {player.name}
        {given > 0 ? `, gets ${given} ${given === 1 ? 'shot' : 'shots'}` : given < 0 ? ', gives 1 shot' : ''}
      </T>
      <View style={s.keys}>
        {quick.map((n) => {
          const on = score?.strokes === n;
          return (
            <Pressable
              key={n} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${player.name} ${n}${n === hole.par ? ', par' : ''}`}
              onPress={() => set(n)} style={[s.key, n === hole.par && s.par, on && s.keyOn]}
            >
              <Text maxFontSizeMultiplier={1.2} style={[s.keyText, on && { color: C.paper }]}>{n}</Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button" accessibilityLabel={`${player.name}, one more`}
          onPress={() => set(Math.min(20, Math.max(max, score?.strokes ?? 0) + 1))} style={[s.key, above && s.keyOn]}
        >
          <Text maxFontSizeMultiplier={1.2} style={[s.keyText, above && { color: C.paper }]}>{above ? score.strokes : '+'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  body: { padding: 20, gap: 24, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  keys: { flexDirection: 'row', gap: 6 },
  key: { flex: 1, height: 56, borderRadius: 8, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center' },
  par: { borderWidth: 2, borderColor: C.ink },
  keyOn: { backgroundColor: C.ink },
  keyText: { fontFamily: F.num, fontSize: 26, color: C.ink },
});
