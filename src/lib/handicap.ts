import type { Round } from './types';
import { coursePar, shotsFor } from './scoring';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Why a round does not count, or null when it does. */
export function notCounted(r: Round, playerId: string): string | null {
  const { course } = r;
  if (course.source === 'demo') return 'Demo course';
  if (course.holes.length !== 18) return '9 holes';
  if (course.rating === null || course.slope === null) return 'No course rating';
  if (!r.scores[playerId] || r.scores[playerId].some((s) => !s)) return 'Not all holes scored';
  return null;
}

/** (113 / slope) x (adjusted gross - rating). Each hole is capped first. */
export function differential(r: Round, playerId: string): number | null {
  if (notCounted(r, playerId)) return null;
  const { course } = r;
  const player = r.players.find((p) => p.id === playerId)!;
  const given = shotsFor(player, course);
  const gross = course.holes.reduce((sum, h, i) => {
    const cap = player.index === null ? h.par + 5 : h.par + 2 + given[i];
    return sum + Math.min(r.scores[playerId][i]!.strokes, cap);
  }, 0);
  return round1((113 / course.slope!) * (gross - course.rating!));
}

/** Scores held, how many of the lowest count, and the adjustment. */
const TABLE: [number, number, number][] = [
  [3, 1, -2],
  [4, 1, -1],
  [5, 1, 0],
  [6, 2, -1],
  [8, 2, 0],
  [11, 3, 0],
  [14, 4, 0],
  [16, 5, 0],
  [18, 6, 0],
  [19, 7, 0],
  [20, 8, 0],
];

/** `diffs` must be oldest first. Needs three; uses the latest twenty. */
export function handicapIndex(diffs: number[]): number | null {
  const recent = diffs.slice(-20);
  if (recent.length < 3) return null;
  const [, count, adjust] = TABLE.find(([max]) => recent.length <= max)!;
  const best = [...recent].sort((a, b) => a - b).slice(0, count);
  return Math.min(54, round1(best.reduce((s, d) => s + d, 0) / count + adjust));
}

export type Stats = {
  rounds: number;
  avgToPar: number | null;
  puttsPerHole: number | null;
  fairways: number | null;
  greens: number | null;
  penaltiesPer18: number | null;
  byPar: { par: number; avg: number }[];
};

/** Only holes where the detail was recorded are used for that figure. */
export function stats(rounds: Round[], playerId: string): Stats {
  let holes = 0, over = 0, putts = 0, puttHoles = 0, gir = 0;
  let fw = 0, fwHoles = 0, pen = 0, penHoles = 0;
  const par: Record<number, { n: number; total: number }> = {};
  for (const r of rounds) {
    r.scores[playerId]?.forEach((s, i) => {
      if (!s) return;
      const h = r.course.holes[i];
      holes += 1;
      over += s.strokes - h.par;
      const p = (par[h.par] ??= { n: 0, total: 0 });
      p.n += 1;
      p.total += s.strokes;
      if (s.putts !== undefined) {
        puttHoles += 1;
        putts += s.putts;
        if (s.strokes - s.putts <= h.par - 2) gir += 1;
      }
      if (h.par > 3 && s.fairway) {
        fwHoles += 1;
        if (s.fairway === 'hit') fw += 1;
      }
      if (s.penalties !== undefined) {
        penHoles += 1;
        pen += s.penalties;
      }
    });
  }
  return {
    rounds: rounds.length,
    avgToPar: holes ? (over / holes) * 18 : null,
    puttsPerHole: puttHoles ? putts / puttHoles : null,
    fairways: fwHoles ? fw / fwHoles : null,
    greens: puttHoles ? gir / puttHoles : null,
    penaltiesPer18: penHoles ? (pen / penHoles) * 18 : null,
    byPar: Object.entries(par).map(([k, v]) => ({ par: Number(k), avg: v.total / v.n })),
  };
}

export { coursePar };
