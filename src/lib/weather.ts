import type { Conditions, LatLng } from './types';

export async function currentConditions(at: LatLng): Promise<Conditions> {
  // Two decimals is about a kilometre: enough for weather, vague about the player.
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${at.lat.toFixed(2)}&longitude=${at.lng.toFixed(2)}` +
    '&current=temperature_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=mph';
  let body: { current?: Record<string, unknown> };
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    body = await res.json();
  } catch {
    throw new Error('Could not get the weather. Set the wind by hand below.');
  }
  const t = body.current?.temperature_2m;
  const w = body.current?.wind_speed_10m;
  const d = body.current?.wind_direction_10m;
  if (typeof t !== 'number' || typeof w !== 'number' || typeof d !== 'number') {
    throw new Error('The weather service sent no wind reading. Set the wind by hand below.');
  }
  return { tempC: Math.round(t), windMph: Math.round(w), windFrom: Math.round(d) % 360 };
}
