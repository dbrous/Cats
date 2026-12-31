import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clubDistance, pickClub, playsLike } from '../../lib/clubs';
import { bearing, distance, greenDistances, greenMiddle, hazardDistances } from '../../lib/geo';
import type { LatLng, Round } from '../../lib/types';
import { useActiveRound, useStore } from '../../store';
import { HoleMap } from '../../ui/HoleMap';
import { HoleNav } from '../../ui/HoleNav';
import { Button, Screen, T } from '../../ui/kit';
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
    <Screen top title="Yardage Garage" right={<Button kind="quiet" label="Settings" onPress={() => router.push('/settings')} />}>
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
  const { data, patchRound, patchClub, saveError } = useStore();
  const { units, keepAwake } = data.settings;
  const demo = round.course.source === 'demo';
  const pos = usePosition(focused && !demo);
  const [target, setTarget] = useState<LatLng | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [message, setMessage] = useState('');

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
  const pending = round.pending;
  const pendingClub = pending && data.clubs.find((c) => c.id === pending.clubId);

  const start = (clubId: string) => {
    if (!from) return;
    setChoosing(false);
    setMessage('');
    patchRound(round.id, (r) => ({ ...r, pending: { hole: r.hole, clubId, from: { lat: from.lat, lng: from.lng } } }));
  };
  const land = () => {
    if (!pending || !from) return;
    const metres = distance(pending.from, from);
    const to = { lat: from.lat, lng: from.lng };
    patchRound(round.id, (r) => ({ ...r, pending: null, shots: [...r.shots, { ...pending, to, metres }] }));
    if (!demo) patchClub(pending.clubId, (c) => ({ ...c, shots: [...c.shots, metres].slice(-30) }));
    setMessage(`${pendingClub?.name ?? 'Shot'}: ${n(metres)} ${unitName(units)}${demo ? ' (demo, not saved to your garage)' : ', saved to your garage'}`);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: inset.top }}>
      {keepAwake && focused ? <Awake /> : null}
      <HoleNav round={round} onHole={(i) => patchRound(round.id, (r) => ({ ...r, hole: i, demoPos: null, pending: null }))} />
      <View style={s.field}>
        <View style={s.numbers}>
          {green ? (
            <View
              accessible
              accessibilityLabel={`${green.back === null ? '' : `Back ${n(green.back)}, `}middle ${n(green.middle)}${green.front === null ? '' : `, front ${n(green.front)}`} ${unitName(units)}`}
            >
              {green.back !== null ? <Row label="Back" value={n(green.back)} /> : null}
              <Text maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1} style={s.big}>{n(green.middle)}</Text>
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
          {hazards.length && !target ? (
            <View style={{ gap: 2 }}>
              {hazards.map((h, i) => (
                <Text key={i} maxFontSizeMultiplier={1.2} style={s.hazard}>
                  {h.kind === 'water' ? 'Water' : 'Bunker'} {n(h.reach)}, clear {n(h.clear)}
                </Text>
              ))}
            </View>
          ) : null}
          {green && !target ? <Text maxFontSizeMultiplier={1.2} style={s.note}>{note}</Text> : null}
        </View>
        <HoleMap hole={hole} from={from} target={target} onTarget={setTarget} label={n} />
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
            ) : null}
            <Button kind="plain" label="Clear point" onPress={() => setTarget(null)} />
          </View>
        ) : null}
      </View>

      <View style={s.panel}>
        {saveError ? <T style={{ color: C.flag }}>Your phone could not save the last change. Free up some storage.</T> : null}
        {choosing ? (
          <>
            <T tone="bold">Which club are you hitting?</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[...data.clubs]
                .filter((c) => c.inBag && c.kind !== 'putter')
                .sort((a, b) => Number(b.id === pick?.club.id) - Number(a.id === pick?.club.id) || (clubDistance(b) ?? 0) - (clubDistance(a) ?? 0))
                .map((c) => (
                  <Button key={c.id} kind={c.id === pick?.club.id ? 'main' : 'plain'} label={c.name} onPress={() => start(c.id)} />
                ))}
            </ScrollView>
            <Button kind="quiet" label="Cancel" onPress={() => setChoosing(false)} />
          </>
        ) : pending ? (
          <>
            <T tone="bold">
              {pendingClub?.name ?? 'Shot'}: {from && live ? `${n(distance(pending.from, from))} ${unitName(units)} so far` : 'waiting for GPS'}
            </T>
            <View style={s.actions}>
              <Button style={{ flex: 1 }} kind="plain" label="Discard" onPress={() => patchRound(round.id, (r) => ({ ...r, pending: null }))} />
              <Button style={{ flex: 2 }} label="I am at my ball" disabled={!canTrack} onPress={land} />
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
              <Button style={{ flex: 1 }} kind="plain" label="Track shot" disabled={!canTrack} onPress={() => setChoosing(true)} />
              <Button style={{ flex: 1 }} label="Enter score" onPress={() => router.navigate('/score')} />
            </View>
          </>
        )}
      </View>
    </View>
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
  sosText: { fontFamily: F.num, fontSize: 18, color: C.flag },
  panel: { padding: 16, gap: 12, backgroundColor: C.paper },
  plays: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  actions: { flexDirection: 'row', gap: 10 },
});
