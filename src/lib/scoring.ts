import type { Course, Hole, Player, Round } from './types';

const round1 = (n: number) => Math.round(n * 10) / 10;

export const coursePar = (c: Course) => c.holes.reduce((s, h) => s + h.par, 0);

/** Index x slope / 113 + (rating - par), using half the index over nine holes. */
export function courseHandicap(index: number | null, c: Course): number {
  if (index === null) return 0;
  const idx = c.holes.length === 9 ? round1(index / 2) : index;
  const par = coursePar(c);
  return Math.round((idx * (c.slope ?? 113)) / 113 + ((c.rating ?? par) - par));
}

/** Shots received on each hole, given out in stroke index order. */
export function allocate(shots: number, holes: Hole[]): number[] {
  const n = holes.length;
  const order = holes.map((_, i) => i).sort((a, b) => holes[a].si - holes[b].si);
  if (shots < 0) order.reverse();
  const out = holes.map(() => 0);
  const step = Math.sign(shots);
  for (let k = 0; k < Math.abs(shots); k++) out[order[k % n]] += step;
  return out;
}

export function shotsFor(p: Player, c: Course): number[] {
  return allocate(courseHandicap(p.index, c), c.holes);
}

export type Totals = { strokes: number; toPar: number; thru: number };

export function totals(r: Round, playerId: string): Totals {
  const t = { strokes: 0, toPar: 0, thru: 0 };
  r.scores[playerId]?.forEach((s, i) => {
    if (!s) return;
    t.strokes += s.strokes;
    t.toPar += s.strokes - r.course.holes[i].par;
    t.thru += 1;
  });
  return t;
}

export const formatToPar = (n: number) => (n === 0 ? 'Level' : n > 0 ? `+${n}` : `${n}`);

export function stableford(r: Round, p: Player): number {
  const given = r.games.net ? shotsFor(p, r.course) : r.course.holes.map(() => 0);
  return (r.scores[p.id] ?? []).reduce(
    (sum, s, i) => sum + (s ? Math.max(0, 2 + r.course.holes[i].par + given[i] - s.strokes) : 0),
    0,
  );
}

/** Scores after shots for a match, where everyone plays off the lowest handicap. */
function matchScores(r: Round, players: Player[]): (number | null)[][] {
  const hcp = players.map((p) => (r.games.net ? courseHandicap(p.index, r.course) : 0));
  const low = Math.min(...hcp);
  return players.map((p, k) => {
    const given = allocate(hcp[k] - low, r.course.holes);
    return r.course.holes.map((_, i) => {
      const s = r.scores[p.id]?.[i];
      return s ? s.strokes - given[i] : null;
    });
  });
}

export type Skins = { won: Record<string, number>; carry: number; next: number };

/** Lowest score alone wins the hole. Ties carry to the next hole. */
export function skins(r: Round): Skins {
  const net = matchScores(r, r.players);
  const won: Record<string, number> = Object.fromEntries(r.players.map((p) => [p.id, 0]));
  let pot = 1;
  let i = 0;
  for (; i < r.course.holes.length; i++) {
    const row = net.map((n) => n[i]);
    if (row.some((v) => v === null)) break;
    const low = Math.min(...(row as number[]));
    const winners = row.filter((v) => v === low).length;
    if (winners === 1) {
      won[r.players[row.indexOf(low)].id] += pot;
      pot = 1;
    } else {
      pot += 1;
    }
  }
  return { won, carry: pot - 1, next: i };
}

/** Holes up for the first player. `left` is how many are still to play. */
export type Match = { label: string; up: number; left: number };

/** Three matches in one: front nine, back nine and the whole round. */
export function nassau(r: Round, a: Player, b: Player): Match[] {
  const [x, y] = matchScores(r, [a, b]);
  const n = r.course.holes.length;
  const run = (label: string, from: number, to: number): Match => {
    let up = 0;
    let left = 0;
    for (let i = from; i < to; i++) {
      const p = x[i];
      const q = y[i];
      if (p === null || q === null) {
        left += 1;
        continue;
      }
      // The match is over once a side is up by more than the holes remaining.
      if (Math.abs(up) > to - i) {
        left = to - i;
        return { label, up, left };
      }
      up += Math.sign(q - p);
    }
    return { label, up, left };
  };
  if (n < 18) return [run('Match', 0, n)];
  return [run('Front 9', 0, 9), run('Back 9', 9, 18), run('Overall', 0, 18)];
}

export function matchText(m: Match, a: string, b: string): string {
  if (m.up === 0) return m.left === 0 ? 'Halved' : 'All square';
  const leader = m.up > 0 ? a : b;
  const by = Math.abs(m.up);
  if (by > m.left) return m.left === 0 ? `${leader} won ${by} up` : `${leader} won ${by}&${m.left}`;
  return `${leader} ${by} up`;
}
