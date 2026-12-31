import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { LatLng } from '../lib/types';

export type Fix = LatLng & { accuracy: number; altitude: number | null };
export type Position =
  | { state: 'off' | 'waiting' | 'denied' | 'unavailable'; fix: null }
  | { state: 'ok'; fix: Fix };

/** Watches GPS only while the screen is in view, because it drains the battery. */
export function usePosition(on: boolean): Position {
  const [pos, setPos] = useState<Position>({ state: 'off', fix: null });
  const [front, setFront] = useState(true);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setFront(st === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!on || !front) return;
    let live = true;
    let sub: Location.LocationSubscription | undefined;
    const fail = () => live && setPos({ state: 'unavailable', fix: null });
    (async () => {
      // An old fix would show the wrong yardage, so start again from nothing.
      setPos({ state: 'waiting', fix: null });
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!live) return;
      if (!granted) return setPos({ state: 'denied', fix: null });
      const s = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 1, timeInterval: 1000 },
        ({ coords }) =>
          live &&
          setPos({
            state: 'ok',
            fix: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? 99, altitude: coords.altitude },
          }),
        fail,
      );
      if (live) sub = s;
      else s.remove();
    })().catch(fail);
    return () => {
      live = false;
      sub?.remove();
    };
  }, [on, front]);

  return on ? pos : { state: 'off', fix: null };
}

export async function positionOnce(): Promise<Fix> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('Location is turned off for this app. Turn it on in your phone settings.');
  try {
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
    return { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? 99, altitude: coords.altitude };
  } catch {
    throw new Error('No GPS position yet. Step into the open, then try again.');
  }
}
