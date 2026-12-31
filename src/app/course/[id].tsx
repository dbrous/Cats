import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Course, Hole } from '../../lib/types';
import { coursePar } from '../../lib/scoring';
import { greenMiddle } from '../../lib/geo';
import { useActiveRound, useStore } from '../../store';
import { Button, confirmThen, Field, Notice, NumberField, Screen, Stepper, T } from '../../ui/kit';
import { C, toUnits, unitName } from '../../ui/theme';
import { positionOnce } from '../../ui/usePosition';

export default function EditCourse() {
  const { id, hole } = useLocalSearchParams<{ id: string; hole?: string }>();
  const { data, update } = useStore();
  const active = useActiveRound();
  const [open, setOpen] = useState<number | null>(hole === undefined ? null : Number(hole));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const c = data.courses.find((x) => x.id === id);
  if (!c) return <Screen><T>This course is no longer saved.</T></Screen>;
  const demo = c.source === 'demo';

  // A round in progress on this course gets the same change straight away.
  const edit = (fn: (x: Course) => Course) =>
    update((d) => ({
      ...d,
      courses: d.courses.map((x) => (x.id === c.id ? fn(x) : x)),
      rounds: active?.course.id === c.id ? d.rounds.map((r) => (r.id === active.id ? { ...r, course: fn(r.course) } : r)) : d.rounds,
    }));
  const editHole = (i: number, p: Partial<Hole>) =>
    edit((x) => ({ ...x, holes: x.holes.map((h, k) => (k === i ? { ...h, ...p } : h)) }));
  /** Swapping keeps every stroke index used exactly once. */
  const setSi = (i: number, si: number) =>
    edit((x) => ({
      ...x,
      holes: x.holes.map((h, k) => (k === i ? { ...h, si } : h.si === si ? { ...h, si: x.holes[i].si } : h)),
    }));
  const pin = async (i: number, spot: 'front' | 'middle' | 'back' | 'tee') => {
    setBusy(true);
    setMessage('Getting your position');
    try {
      const { lat, lng, accuracy } = await positionOnce();
      if (accuracy > 15) throw new Error('GPS is too weak to save this spot. Wait a few seconds, then try again.');
      const h = c.holes[i];
      if (spot === 'tee') editHole(i, { path: [{ lat, lng }, ...h.path.slice(1)] });
      else editHole(i, { [spot]: { lat, lng }, green: [] });
      setMessage(`Saved the ${spot === 'tee' ? 'tee' : `${spot} of the green`} on hole ${i + 1}, good to ${toUnits(accuracy, data.settings.units)} ${unitName(data.settings.units)}.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not get your position.');
    } finally {
      setBusy(false);
    }
  };
  const maxSi = Math.max(18, ...c.holes.map((h) => h.si));

  return (
    <Screen title={c.name}>
      <T tone="soft">{c.holes.length} holes, par {coursePar(c)}</T>
      {demo ? <T>This invented course is here so you can try the app. Its details are fixed.</T> : null}
      {c.needsCheck ? (
        <>
          <Notice>Some pars or stroke indexes are guesses. Check each hole against the scorecard.</Notice>
          <Button kind="plain" label="I have checked the holes" onPress={() => edit((x) => ({ ...x, needsCheck: false }))} />
        </>
      ) : null}
      {!demo ? (
        <>
          <Field label="Name" value={c.name} onChangeText={(name) => edit((x) => ({ ...x, name }))} />
          <T tone="heading">From the scorecard</T>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Tees" value={c.tee} onChangeText={(tee) => edit((x) => ({ ...x, tee }))} placeholder="Yellow" style={{ flex: 1 }} />
            <NumberField label="Course rating" value={c.rating} min={20} max={90} onChange={(rating) => edit((x) => ({ ...x, rating }))} style={{ flex: 1 }} />
            <NumberField label="Slope" value={c.slope} min={55} max={155} onChange={(slope) => edit((x) => ({ ...x, slope }))} style={{ flex: 1 }} />
          </View>
          <Field label="Where the defibrillator is" hint="Ask in the pro shop. It shows on the Emergency screen." value={c.aed} onChangeText={(aed) => edit((x) => ({ ...x, aed }))} />
        </>
      ) : null}
      <T tone="heading">Holes</T>
      <View>
        {c.holes.map((h, i) => (
          <View key={h.number} style={s.hole}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === i }} disabled={demo} onPress={() => { setOpen(open === i ? null : i); setMessage(''); }} style={s.head}>
              <T tone="num" style={{ width: 40 }}>{h.number}</T>
              <T style={{ flex: 1 }}>Par {h.par}, stroke index {h.si}</T>
              <T tone="soft">{greenMiddle(h) ? '' : 'No green yet'}</T>
            </Pressable>
            {open === i && !demo ? (
              <View style={{ gap: 10, paddingBottom: 14 }}>
                <Stepper label="Par" value={h.par} min={3} max={6} onChange={(par) => editHole(i, { par })} />
                <Stepper label="Stroke index" value={h.si} min={1} max={maxSi} onChange={(si) => setSi(i, si)} />
                <T tone="soft">Stand on the spot and tap to save it.{h.green.length ? ' This replaces the green outline from the map.' : ''}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {(['tee', 'front', 'middle', 'back'] as const).map((spot) => (
                    <Button key={spot} kind="plain" disabled={busy} label={spot === 'tee' ? 'Tee' : `${spot[0].toUpperCase()}${spot.slice(1)} of green`} onPress={() => pin(i, spot)} />
                  ))}
                </View>
                {message ? <T accessibilityLiveRegion="polite">{message}</T> : null}
              </View>
            ) : null}
          </View>
        ))}
      </View>
      <Button
        kind="danger" label="Remove course"
        onPress={() =>
          confirmThen(`Remove ${c.name}?`, 'Finished rounds here stay in your history.', 'Remove', () => {
            router.dismissTo('/');
            update((d) => ({ ...d, courses: d.courses.filter((x) => x.id !== c.id) }));
          })
        }
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  hole: { borderBottomWidth: 1, borderBottomColor: C.line },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
