import { fromXY, type XY } from './geo';
import type { Course, Hazard, Hole, LatLng } from './types';

/** An invented course placed in the North Sea, so nobody mistakes it for a real one. */
const ORIGIN: LatLng = { lat: 53.5, lng: 2.2 };

const CARD: [par: number, si: number, yards: number, bend: number][] = [
  [4, 7, 382, 25], [3, 17, 158, 0], [5, 3, 521, -45], [4, 11, 356, -20], [4, 1, 438, 30],
  [3, 15, 181, 0], [4, 9, 371, -30], [5, 5, 508, 40], [4, 13, 344, 15], [4, 8, 390, -25],
  [4, 2, 447, 20], [3, 18, 142, 0], [4, 10, 365, 35], [5, 4, 533, -40], [4, 12, 351, 18],
  [3, 16, 172, 0], [4, 6, 409, -28], [4, 14, 377, 22],
];

const blob = (c: XY, rx: number, ry: number, turn: number): XY[] =>
  Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * 2 * Math.PI;
    const wob = 1 + 0.1 * Math.sin(3 * a + turn);
    const x = Math.cos(a) * rx * wob;
    const y = Math.sin(a) * ry * wob;
    return { x: c.x + x * Math.cos(turn) - y * Math.sin(turn), y: c.y + x * Math.sin(turn) + y * Math.cos(turn) };
  });

export function demoCourse(): Course {
  const holes = CARD.map(([par, si, yards, bend], i): Hole => {
    const len = yards * 0.9144;
    const up = i % 2 === 0;
    const x0 = i * 130;
    const at = (x: number, y: number): XY => ({ x: x0 + x, y: up ? y : 480 - y });
    const geo = (p: XY) => fromXY(ORIGIN, p);
    const hz = (kind: Hazard['kind'], c: XY, rx: number, ry: number): Hazard => ({
      kind,
      poly: blob(c, rx, ry, i * 0.7).map(geo),
    });
    const path = par === 3 ? [at(0, 0), at(0, len)] : [at(0, 0), at(bend, len * 0.55), at(0, len)];
    const hazards = [
      hz('bunker', at(-20, len - 12), 6, 8),
      hz('bunker', at(19, len + 4), 5, 9),
    ];
    if (par > 3) hazards.push(hz('bunker', at(bend + (bend > 0 ? 24 : -24), 215), 7, 10));
    if (i % 4 === 2) hazards.push(hz('water', at(bend > 0 ? -28 : 30, len * 0.72), 15, 26));
    return {
      number: i + 1,
      par,
      si,
      path: path.map(geo),
      green: blob(at(0, len), 11 + (i % 3) * 2, 14 + (i % 4) * 2, i * 0.4).map(geo),
      hazards,
    };
  });
  return {
    id: 'demo', name: 'Demo Links', holes, tee: 'Yellow', rating: 70.1, slope: 124,
    aed: 'Clubhouse porch, left of the door (example)', source: 'demo', needsCheck: false,
  };
}
