import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { newId } from '../../lib/defaults';
import { downloadCourse, findCourses, type Found } from '../../lib/osm';
import type { Course, LatLng } from '../../lib/types';
import { useStore } from '../../store';
import { Button, Field, Notice, Screen, T } from '../../ui/kit';
import { C } from '../../ui/theme';
import { positionOnce } from '../../ui/usePosition';

function blankCourse(name: string, count: 9 | 18): Course {
  return {
    id: newId(), name, tee: '', rating: null, slope: null, aed: '', source: 'manual', needsCheck: true,
    holes: Array.from({ length: count }, (_, i) => ({ number: i + 1, par: 4, si: i + 1, path: [], green: [], hazards: [] })),
  };
}

export default function FindCourse() {
  const { update } = useStore();
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [name, setName] = useState('');

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    } finally {
      setBusy('');
    }
  };
  const search = (where: () => Promise<LatLng>) =>
    run('Looking for courses', async () => {
      setFound(null);
      setFound(await findCourses(await where()));
    });
  const byPlace = async (): Promise<LatLng> => {
    // Android needs location permission before it will look up a place name.
    if (Platform.OS === 'android') await Location.requestForegroundPermissionsAsync();
    const hits = await Location.geocodeAsync(place.trim()).catch(() => []);
    if (!hits[0]) throw new Error('No match for that place. Try a nearby town or a postcode.');
    return { lat: hits[0].latitude, lng: hits[0].longitude };
  };
  const add = (courses: Course[]) => {
    update((d) => {
      // Keep what the player typed in when they download the same course again.
      const merged = courses.map((c) => {
        const old = d.courses.find((x) => x.id === c.id);
        return old ? { ...c, tee: old.tee, rating: old.rating, slope: old.slope, aed: old.aed } : c;
      });
      return { ...d, courses: [...d.courses.filter((x) => !merged.some((c) => c.id === x.id)), ...merged] };
    });
    if (courses.length === 1) router.replace(`/course/${courses[0].id}`);
    else router.dismissTo('/');
  };
  const pick = (f: Found) =>
    run(`Downloading ${f.name}`, async () => {
      const courses = await downloadCourse(f);
      if (courses.length === 0) {
        setName(f.name);
        throw new Error(`${f.name} is on the map, but its holes have not been drawn yet. You can add it by hand below.`);
      }
      add(courses);
    });

  return (
    <Screen>
      <T>Courses come from OpenStreetMap and are saved on your phone, so they work with no signal. Add them before you leave home.</T>
      <Button label="Find courses near me" disabled={!!busy} onPress={() => search(positionOnce)} />
      {Platform.OS !== 'web' ? (
        <View style={{ gap: 10 }}>
          <Field label="Or near a town or postcode" value={place} onChangeText={setPlace} placeholder="Cromer" returnKeyType="search" onSubmitEditing={() => place.trim() && search(byPlace)} />
          <Button kind="plain" label="Search this place" disabled={!!busy || !place.trim()} onPress={() => search(byPlace)} />
        </View>
      ) : null}
      {busy ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <ActivityIndicator color={C.rough} />
          <T accessibilityLiveRegion="polite">{busy}</T>
        </View>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {found ? (
        <View>
          <T tone="heading">{found.length ? 'Choose a course to download' : 'No courses found within 12 miles'}</T>
          {found.map((f) => (
            <Pressable key={`${f.type}${f.id}`} accessibilityRole="button" disabled={!!busy} onPress={() => pick(f)} style={s.row}>
              <T tone="bold" style={{ flex: 1 }}>{f.name}</T>
              <T tone="soft">{(f.metres / 1609.344).toFixed(1)} miles</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <T tone="heading">Add by hand</T>
      <T>Type in the scorecard, then save each green by standing on it the first time you play.</T>
      <Field label="Course name" value={name} onChangeText={setName} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([18, 9] as const).map((n) => (
          <Button key={n} kind="plain" style={{ flex: 1 }} label={`Add ${n} holes`} disabled={!name.trim()} onPress={() => add([blankCourse(name.trim(), n)])} />
        ))}
      </View>
      <T tone="soft">Map data from OpenStreetMap contributors, under the Open Database Licence.</T>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: C.line },
});
