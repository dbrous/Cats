import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clubDistance, pickClub, playsLike } from '../../lib/clubs';
import { bearing, distance, fitPhoto, greenDistances, greenMiddle, hazardDistances, screenStep, type XY } from '../../lib/geo';
import type { Course, Hole, LatLng, Round } from '../../lib/types';
import { useActiveRound, useStore } from '../../store';
import { HoleMap } from '../../ui/HoleMap';
import { HoleNav } from '../../ui/HoleNav';
import { Button, confirmThen, Screen, T } from '../../ui/kit';
import { C, F, toUnits, unitName } from '../../ui/theme';
import { usePosition } from '../../ui/usePosition';
import { origin } from '../../ui/yardage';

export default function Yardage() {
  const round = useActiveRound();
  return round ? <Live key={`${round.id}-${round.hole}`} round={round} /> : <Home />;
}

function Home() {
  const { data } = useStore();
  return (
    <Screen top title="Yardage Book" right={<Button kind="quiet" label="Settings" onPress={() => router.push('/settings')} />}>
      <T>Pick a course to see distances to the green, get a club from your bag and keep score.</T>
      {data.courses.map((c) => (
        <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/round/new?course=${c.id}`)} style={s.course}>
          <View style={{ flex: 1 }}>
            <T tone="heading">{c.name}</T>
            <T tone="soft">
              {c.source === 'demo' ? 'Invented course for trying the app at home' : `${c.holes.length} holes, saved for offline use`}
            </T>
          </View>
          <Button kind="quiet" label="Edit" onPress={() => router.push(`/course/${c.id}`)} />
        </Pressable>
      ))}
      <Button label="Add a course" onPress={() => router.push('/course/find')} />
      <Button kind="plain" label="Emergency help" onPress={() => router.push('/emergency')} />
    </Screen>
  );
}

function Awake() {
  useKeepAwake();
  return null;
}

function Live({ round }: { round: Round }) {
  const inset = useSafeAreaInsets();
  const focused = useIsFocused();
  const { data, update, patchRound, patchClub, saveError } = useStore();
  const { units, keepAwake, satellite } = data.settings;
  const demo = round.course.source === 'demo';
  const pos = usePosition(focused && !demo);
  const [target, setTarget] = useState<LatLng | null>(null);
  const [message, setMessage] = useState('');
  const [fitting, setFitting] = useState(false);

  const hole = round.course.holes[round.hole];
  const { from, live, note, accuracy } = origin(round, pos, units);
  const mid = greenMiddle(hole);
  const green = from ? greenDistances(from, hole) : null;
  const n = (m: number | null | undefined) => (m === null || m === undefined ? '' : String(toUnits(m, units)));

  // Slope is entered for the shot to the green, so it is left out of layups.
  const aim = target ?? mid;
  const raw = from && aim ? distance(from, aim) : null;
  const up = target ? 0 : (round.slopeUp[round.hole] ?? 0);
  const plays = !round.competition && from && aim && raw !== null ? playsLike(raw, bearing(from, aim), data.conditions, up) : null;
  const pick = plays !== null ? pickClub(plays, data.clubs) : null;
  const wind = data.conditions.windMph;

  const hazards = from
    ? hole.hazards
        .map((h) => ({ kind: h.kind, ...hazardDistances(from, h.poly) }))
        .filter((h) => raw !== null && green && h.reach < green.middle + 25 && h.reach > 10)
        .sort((a, b) => a.reach - b.reach)
        .slice(0, 3)
    : [];

  const canTrack = live && accuracy <= 20;
  const unnamed = round.unnamed;
  const balls = round.balls.filter((b) => b.hole === round.hole).map((b) => b.at);

  const markBall = () => {
    if (!from || !canTrack) {
      setMessage(live ? 'GPS is too weak to mark your ball. Wait a few seconds, then try again.' : `Cannot mark your ball. ${note}.`);
      return;
    }
    const at = { lat: from.lat, lng: from.lng };
    const last = balls[balls.length - 1];
    const metres = last ? distance(last, at) : 0;
    // A second tap on the same spot corrects the mark, it is not a new shot.
    const same = !!last && metres < 3;
    patchRound(round.id, (r) => ({
      ...r,
      balls: [...(same ? r.balls.slice(0, -1) : r.balls), { hole: r.hole, at }],
      unnamed: last && !same ? { hole: r.hole, from: last, to: at, metres } : null,
    }));
    setMessage(last && !same ? '' : 'Ball marked. Mark it again after your shot to see how far it went.');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };
  const nameShot = (clubId: string, name: string) => {
    if (!unnamed) return;
    const { metres } = unnamed;
    patchRound(round.id, (r) => ({ ...r, unnamed: null, shots: [...r.shots, { ...unnamed, clubId }] }));
    if (!demo) patchClub(clubId, (c) => ({ ...c, shots: [...c.shots, metres].slice(-30) }));
    setMessage(`${name}: ${n(metres)} ${unitName(units)}${demo ? ' (demo, not saved to your clubs)' : ', saved to your clubs'}`);
  };
  const undoBall = () => {
    patchRound(round.id, (r) => ({ ...r, balls: r.balls.slice(0, -1), unnamed: null }));
    setMessage('');
  };
  const editHole = (p: Partial<Hole>, all: Partial<Course> = {}) => {
    const fix = (c: Course): Course => ({ ...c, ...all, holes: c.holes.map((h, i) => (i === round.hole ? { ...h, ...p } : h)) });
    update((d) => ({
      ...d,
      courses: d.courses.map((c) => (c.id === round.course.id ? fix(c) : c)),
      rounds: d.rounds.map((r) => (r.id === round.id ? { ...r, course: fix(r.course) } : r)),
    }));
  };
  const shift = hole.photo ?? round.course.photo ?? { x: 0, y: 0 };
  const setShift = (photo: XY) => editHole({ photo }, { photo });
  const nudge = (right: number, up: number) => {
    const tee = hole.path[0] ?? from;
    if (!tee || !mid) return;
    const d = screenStep(bearing(tee, mid), right, up);
    setShift({ x: shift.x + d.x, y: shift.y + d.y });
  };
  const moveGreen = (to: LatLng) =>
    confirmThen(`Move the green on hole ${hole.number}?`, 'The middle of the green goes to the point you tapped, and the old outline is removed.', 'Move green', () => {
      editHole({ middle: to, green: [], front: undefined, back: undefined });
      setTarget(null);
    });

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: inset.top }}>
      {keepAwake && focused ? <Awake /> : null}
      <HoleNav round={round} onHole={(i) => patchRound(round.id, (r) => ({ ...r, hole: i, demoPos: null, unnamed: null }))} />
      <View style={s.field}>
        <View style={s.numbers}>
          {fitting ? (
            <View style={{ gap: 10 }}>
              <Text style={s.unit}>Tap the middle of the green in the photo. The photo moves to fit the marks.</Text>
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Nudge label="Move photo up" sign="↑" onPress={() => nudge(0, 1)} />
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Nudge label="Move photo left" sign="←" onPress={() => nudge(-1, 0)} />
                  <Nudge label="Move photo down" sign="↓" onPress={() => nudge(0, -1)} />
                  <Nudge label="Move photo right" sign="→" onPress={() => nudge(1, 0)} />
                </View>
              </View>
              <Text style={s.note}>This changes the picture only. Your yardages stay the same.</Text>
              <Button label="Done" onPress={() => setFitting(false)} />
              <Button kind="plain" label="Reset photo" onPress={() => setShift({ x: 0, y: 0 })} />
            </View>
          ) : green ? (
            <View
              accessible
              accessibilityLabel={`${green.back === null ? '' : `Back ${n(green.back)}, `}middle ${n(green.middle)}${green.front === null ? '' : `, front ${n(green.front)}`} ${unitName(units)}`}
            >
              {green.back !== null ? <Row label="Back" value={n(green.back)} /> : null}
              <Text maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1} style={[s.big, n(green.middle).length > 3 && { fontSize: 76 }]}>{n(green.middle)}</Text>
              <Text maxFontSizeMultiplier={1.2} style={s.unit}>{unitName(units)} to the middle</Text>
              {green.front !== null ? <Row label="Front" value={n(green.front)} /> : null}
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <Text style={s.unit}>
                {mid ? note : 'This green has no position yet. Stand on it and save it once, and it is there for every round.'}
              </Text>
              {!mid ? <Button label="Set this green" onPress={() => router.push(`/course/${round.course.id}?hole=${round.hole}`)} /> : null}
            </View>
          )}
          {hazards.length && !target && !fitting ? (
            <View style={{ gap: 2 }}>
              {hazards.map((h, i) => (
                <Text key={i} maxFontSizeMultiplier={1.2} style={s.hazard}>
                  {h.kind === 'water' ? 'Water' : 'Bunker'} {n(h.reach)}, clear {n(h.clear)}
                </Text>
              ))}
            </View>
          ) : null}
          {green && !target && !fitting ? <Text maxFontSizeMultiplier={1.2} style={s.note}>{note}</Text> : null}
        </View>
        <HoleMap hole={hole} from={from} target={target} onTarget={(p) => (fitting && mid ? setShift(fitPhoto(shift, p, mid)) : setTarget(p))} label={n} satellite={satellite && !demo} balls={balls} shift={shift} />
        {!demo ? (
          <Pressable
            accessibilityRole="switch" accessibilityLabel="Satellite photo" accessibilityState={{ checked: satellite }} aria-checked={satellite}
            onPress={() => update((d) => ({ ...d, settings: { ...d.settings, satellite: !satellite } }))}
            style={[s.sos, { top: 66 }]}
          >
            <Text maxFontSizeMultiplier={1.2} style={[s.sosText, { color: C.ink, fontSize: 15 }]}>{satellite ? 'Draw' : 'Photo'}</Text>
          </Pressable>
        ) : null}
        {!demo && satellite && mid && !fitting ? (
          <Pressable
            accessibilityRole="button" accessibilityLabel="Fit the photo to the course marks"
            onPress={() => { setTarget(null); setFitting(true); }} style={[s.sos, { top: 122 }]}
          >
            <Text maxFontSizeMultiplier={1.2} style={[s.sosText, { color: C.ink, fontSize: 15 }]}>Fit</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Emergency help" onPress={() => router.push('/emergency')} style={s.sos}>
          <Text maxFontSizeMultiplier={1.2} style={s.sosText}>SOS</Text>
        </Pressable>
        {target ? (
          <View style={s.mapBtns}>
            {demo ? (
              <Button
                label="Move here"
                onPress={() => {
                  patchRound(round.id, (r) => ({ ...r, demoPos: target }));
                  setTarget(null);
                }}
              />
            ) : (
              <Button label="Green is here" onPress={() => moveGreen(target)} />
            )}
            <Button kind="plain" label="Clear point" onPress={() => setTarget(null)} />
          </View>
        ) : null}
      </View>

      <View style={s.panel}>
        {saveError ? <T style={{ color: C.flag }}>Your phone could not save the last change. Free up some storage.</T> : null}
        {unnamed ? (
          <>
            <T tone="heading" accessibilityLiveRegion="polite">That shot went {n(unnamed.metres)} {unitName(units)}</T>
            <T>Which club was it?</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {data.clubs
                .filter((c) => c.inBag && c.kind !== 'putter')
                .sort((a, b) => Math.abs((clubDistance(a) ?? 0) - unnamed.metres) - Math.abs((clubDistance(b) ?? 0) - unnamed.metres))
                .map((c) => <Button key={c.id} kind="plain" label={c.name} onPress={() => nameShot(c.id, c.name)} />)}
            </ScrollView>
            <View style={s.actions}>
              <Button style={{ flex: 1 }} kind="quiet" label="Undo mark" onPress={undoBall} />
              <Button style={{ flex: 1 }} kind="quiet" label="Do not save" onPress={() => patchRound(round.id, (r) => ({ ...r, unnamed: null }))} />
            </View>
          </>
        ) : (
          <>
            {round.competition ? (
              <View>
                <T tone="heading">Competition round</T>
                <T tone="soft">Plain distances only, no wind, slope or club advice.</T>
              </View>
            ) : (
            <Pressable accessibilityRole="button" accessibilityHint="Change wind and slope" onPress={() => router.push('/conditions')} style={s.plays}>
              <View style={{ flex: 1 }}>
                <T tone="heading">
                  {plays === null
                    ? 'No distance yet'
                    : `${target ? 'Point plays' : 'Plays'} ${n(plays)}${pick ? `, ${pick.partial ? 'part ' : ''}${pick.club.name}` : ''}`}
                </T>
                <T tone="soft">
                  {pick ? `Your ${pick.club.name} goes ${n(pick.distance)}. ` : ''}
                  {wind ? `Wind ${wind} mph` : 'No wind set'}
                </T>
              </View>
              <T tone="bold">Adjust</T>
            </Pressable>
            )}
            {message ? <T accessibilityLiveRegion="polite">{message}</T> : null}
            <View style={s.actions}>
              <Button style={{ flex: 1 }} kind="plain" label="Ball is here" onPress={markBall} />
              <Button style={{ flex: 1 }} label="Enter score" onPress={() => router.navigate('/score')} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Nudge({ label, sign, onPress }: { label: string; sign: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.nudge}>
      <Text style={{ fontSize: 22, color: C.ink }}>{sign}</Text>
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.fb}>
      <Text maxFontSizeMultiplier={1.1} style={s.fbNum}>{value}</Text>
      <Text maxFontSizeMultiplier={1.2} style={s.unit}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  course: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 12, minHeight: 64 },
  field: { flex: 1, flexDirection: 'row', backgroundColor: C.rough },
  numbers: { width: '44%', paddingLeft: 18, paddingVertical: 14, justifyContent: 'space-between', gap: 8 },
  big: { fontFamily: F.num, fontSize: 104, lineHeight: 104, color: C.paper, letterSpacing: -2, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: F.body, fontSize: 16, color: C.paper },
  fb: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginVertical: 6 },
  fbNum: { fontFamily: F.num, fontSize: 40, lineHeight: 44, color: C.gorse, fontVariant: ['tabular-nums'] },
  hazard: { fontFamily: F.bold, fontSize: 15, lineHeight: 21, color: C.sand },
  note: { fontFamily: F.body, fontSize: 14, lineHeight: 18, color: '#D5E5DB' },
  mapBtns: { position: 'absolute', left: 18, bottom: 12, gap: 8 },
  sos: { position: 'absolute', right: 10, top: 10, width: 48, height: 48, borderRadius: 24, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' },
  nudge: { width: 44, height: 44, borderRadius: 8, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' },
  sosText: { fontFamily: F.num, fontSize: 18, color: C.flag },
  panel: { padding: 16, gap: 12, backgroundColor: C.paper },
  plays: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  actions: { flexDirection: 'row', gap: 10 },
});
