import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { newId } from '../../lib/defaults';
import type { Games, Player } from '../../lib/types';
import { currentIndex, ME, useStore } from '../../store';
import { Button, confirmThen, Field, Notice, NumberField, Screen, T, Toggle } from '../../ui/kit';

export default function NewRound() {
  const { course: id } = useLocalSearchParams<{ course: string }>();
  const { data, update } = useStore();
  const course = data.courses.find((c) => c.id === id);
  const [players, setPlayers] = useState<Player[]>(() => [{ id: ME, name: data.settings.name, index: currentIndex(data) }]);
  const [games, setGames] = useState<Games>({ stableford: true, skins: false, nassau: false, net: true });
  const [competition, setCompetition] = useState(false);
  if (!course) return <Screen><T>This course is no longer saved.</T></Screen>;

  const patch = (pid: string, p: Partial<Player>) => setPlayers((l) => l.map((x) => (x.id === pid ? { ...x, ...p } : x)));
  const start = () => {
    const rid = newId();
    update((d) => ({
      ...d,
      activeId: rid,
      rounds: [
        ...d.rounds.filter((r) => r.finished),
        {
          id: rid, date: new Date().toISOString(), course, games,
          players: players.map((p, i) => ({ ...p, name: p.name.trim() || `Player ${i + 1}` })),
          scores: Object.fromEntries(players.map((p) => [p.id, course.holes.map(() => null)])),
          hole: 0, shots: [], balls: [], unnamed: null, slopeUp: course.holes.map(() => 0), demoPos: null, competition, finished: false,
        },
      ],
    }));
    router.dismissTo('/');
  };
  const group = players.length > 1;
  return (
    <Screen title={course.name}>
      {course.needsCheck ? <Notice>The map had gaps in par or stroke index. Check them against the scorecard before you play.</Notice> : null}
      {course.rating === null || course.slope === null ? (
        <T tone="soft">No rating or slope saved, so this round will not count towards your handicap estimate.</T>
      ) : null}
      {course.needsCheck || course.rating === null || course.slope === null ? (
        <Button kind="plain" label="Check course details" onPress={() => router.push(`/course/${course.id}`)} />
      ) : null}
      <T tone="heading">Players</T>
      {players.map((p, i) => (
        <View key={p.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label={i ? `Player ${i + 1}` : 'You'} value={p.name} onChangeText={(name) => patch(p.id, { name })} style={{ flex: 2 }} />
            <NumberField label="Handicap index" value={p.index} min={-10} max={54} onChange={(index) => patch(p.id, { index })} style={{ flex: 1.2 }} />
          </View>
          {i ? <Button kind="danger" label={`Remove ${p.name.trim() || `player ${i + 1}`}`} onPress={() => setPlayers((l) => l.filter((x) => x.id !== p.id))} /> : null}
        </View>
      ))}
      {players.length < 4 ? (
        <Button kind="plain" label="Add a player" onPress={() => setPlayers((l) => [...l, { id: newId(), name: '', index: null }])} />
      ) : null}
      <Toggle
        label="Competition round" hint="Shows plain distances only, with no wind, slope or club advice, which Rule 4.3 does not allow"
        value={competition} onChange={setCompetition}
      />
      <T tone="heading">Games</T>
      <Toggle label="Stableford" hint="2 points for par, 3 for a birdie" value={games.stableford} onChange={(stableford) => setGames({ ...games, stableford })} />
      {group ? (
        <>
          <Toggle label="Skins" hint="Win a hole outright. Ties carry over" value={games.skins} onChange={(skins) => setGames({ ...games, skins })} />
          <Toggle label="Nassau" hint="You against each player: front, back and overall" value={games.nassau} onChange={(nassau) => setGames({ ...games, nassau })} />
        </>
      ) : null}
      <Toggle label="Use handicap shots" hint="Applies to points, skins and Nassau" value={games.net} onChange={(net) => setGames({ ...games, net })} />
      <Button
        label="Start round"
        onPress={() =>
          data.activeId
            ? confirmThen('Replace the round in progress?', 'Its scores will be lost. To keep it, go to Score and finish it first.', 'Replace', start)
            : start()
        }
      />
    </Screen>
  );
}
