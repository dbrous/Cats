import type { Hole, LatLng } from './types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export type XY = { x: number; y: number };

export function distance(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a: LatLng, b: LatLng): number {
  const p = toXY(a, b);
  return (deg(Math.atan2(p.x, p.y)) + 360) % 360;
}

/** East and north offsets in metres. Accurate at golf hole scale. */
export function toXY(origin: LatLng, p: LatLng): XY {
  return {
    x: rad(p.lng - origin.lng) * R * Math.cos(rad(origin.lat)),
    y: rad(p.lat - origin.lat) * R,
  };
}

export function fromXY(origin: LatLng, p: XY): LatLng {
  return {
    lat: origin.lat + deg(p.y / R),
    lng: origin.lng + deg(p.x / (R * Math.cos(rad(origin.lat)))),
  };
}

export function centroid(poly: LatLng[]): LatLng {
  const o = poly[0];
  const pts = poly.map((p) => toXY(o, p));
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const k = p.x * q.y - q.x * p.y;
    area += k;
    cx += (p.x + q.x) * k;
    cy += (p.y + q.y) * k;
  }
  if (Math.abs(area) < 1e-6) {
    const n = pts.length;
    return fromXY(o, {
      x: pts.reduce((s, p) => s + p.x, 0) / n,
      y: pts.reduce((s, p) => s + p.y, 0) / n,
    });
  }
  return fromXY(o, { x: cx / (3 * area), y: cy / (3 * area) });
}

export function contains(poly: LatLng[], p: LatLng): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.lat > p.lat !== b.lat > p.lat &&
      p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Shortest distance from a point to a line made of several segments. */
export function distanceToPath(p: LatLng, path: LatLng[]): number {
  if (path.length === 1) return distance(p, path[0]);
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = toXY(p, path[i]);
    const b = toXY(p, path[i + 1]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len));
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}

export function pathLength(path: LatLng[]): number {
  let total = 0;
  for (let i = 0; i + 1 < path.length; i++) total += distance(path[i], path[i + 1]);
  return total;
}

export function greenMiddle(hole: Hole): LatLng | null {
  if (hole.green.length > 2) return centroid(hole.green);
  if (hole.middle) return hole.middle;
  if (hole.front && hole.back) {
    return {
      lat: (hole.front.lat + hole.back.lat) / 2,
      lng: (hole.front.lng + hole.back.lng) / 2,
    };
  }
  return hole.path.length > 1 ? hole.path[hole.path.length - 1] : null;
}

/** Photo shift that puts the tapped spot of the photo under the green marks. */
export function fitPhoto(shift: XY, tapped: LatLng, mid: LatLng): XY {
  const d = toXY(tapped, mid);
  return { x: shift.x + d.x, y: shift.y + d.y };
}

/** Turns a step on screen (right, up) into east and north, with the green at the top. */
export function screenStep(towardGreen: number, right: number, up: number): XY {
  const a = rad(towardGreen);
  return { x: right * Math.cos(a) + up * Math.sin(a), y: -right * Math.sin(a) + up * Math.cos(a) };
}

export type GreenDistances = { front: number | null; middle: number; back: number | null };

/**
 * Front and back are measured along the line from the player through the
 * middle of the green, so they change with the angle of approach.
 */
export function greenDistances(from: LatLng, hole: Hole): GreenDistances | null {
  const mid = greenMiddle(hole);
  if (!mid) return null;
  const middle = distance(from, mid);
  if (hole.green.length > 2) {
    if (contains(hole.green, from)) return { front: null, middle, back: null };
    const m = toXY(from, mid);
    const len = Math.hypot(m.x, m.y);
    const u = { x: m.x / len, y: m.y / len };
    const hits: number[] = [];
    const pts = hole.green.map((p) => toXY(from, p));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ca = a.x * u.y - a.y * u.x;
      const cb = b.x * u.y - b.y * u.x;
      if (ca > 0 === cb > 0) continue;
      const t = ca / (ca - cb);
      hits.push((a.x + t * (b.x - a.x)) * u.x + (a.y + t * (b.y - a.y)) * u.y);
    }
    const ahead = hits.filter((h) => h > 0);
    if (ahead.length >= 2) {
      return { front: Math.min(...ahead), middle, back: Math.max(...ahead) };
    }
  }
  return {
    front: hole.front ? distance(from, hole.front) : null,
    middle,
    back: hole.back ? distance(from, hole.back) : null,
  };
}

/** Distance to reach a hazard and to clear it. */
export function hazardDistances(from: LatLng, poly: LatLng[]): { reach: number; clear: number } {
  const d = poly.map((p) => distance(from, p));
  return { reach: Math.min(...d), clear: Math.max(...d) };
}
