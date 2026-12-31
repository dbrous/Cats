import type { Club, Conditions } from './types';

/**
 * Rule of thumb adjustments. They give a playing distance, not a simulation.
 * Wind: 1% per mph into the wind, 0.5% per mph downwind.
 * Temperature: 1% per 10 F away from 70 F.
 * Slope: one for one with the height change.
 */
export function playsLike(metres: number, shotBearing: number, c: Conditions, up: number): number {
  const head = c.windMph * Math.cos(((c.windFrom - shotBearing) * Math.PI) / 180);
  const wind = head > 0 ? head * 0.01 : head * 0.005;
  const tempF = (c.tempC * 9) / 5 + 32;
  const temp = (70 - tempF) * 0.001;
  return Math.max(0, metres * (1 + wind + temp) + up);
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Measured shots take over from the entered distance after three of them. */
export function clubDistance(c: Club): number | null {
  if (c.kind === 'putter') return null;
  return c.shots.length >= 3 ? median(c.shots.slice(-15)) : c.distance;
}

export type Pick = { club: Club; distance: number; diff: number; partial: boolean };

/** The bag club whose usual distance is closest to the target. */
export function pickClub(target: number, clubs: Club[]): Pick | null {
  let best: Pick | null = null;
  let shortest = Infinity;
  for (const club of clubs) {
    const d = club.inBag ? clubDistance(club) : null;
    if (d === null) continue;
    shortest = Math.min(shortest, d);
    if (!best || Math.abs(d - target) < Math.abs(best.diff)) {
      best = { club, distance: d, diff: d - target, partial: false };
    }
  }
  if (best && target < shortest * 0.9) best.partial = true;
  return best;
}

export type Gap = { longer: Club; shorter: Club; metres: number };

/** Neighbouring bag clubs more than about 20 yards apart. */
export function bagGaps(clubs: Club[], limit = 18.5): Gap[] {
  const s = clubs
    .filter((c) => c.inBag)
    .map((club) => ({ club, d: clubDistance(club) }))
    .filter((e): e is { club: Club; d: number } => e.d !== null)
    .sort((a, b) => b.d - a.d);
  const out: Gap[] = [];
  for (let i = 0; i + 1 < s.length; i++) {
    const metres = s[i].d - s[i + 1].d;
    if (metres > limit) out.push({ longer: s[i].club, shorter: s[i + 1].club, metres });
  }
  return out;
}
