import { centroid, contains, distance, distanceToPath, fromXY, pathLength } from './geo';
import type { Course, Hazard, Hole, LatLng } from './types';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const USER_AGENT = 'YardageBook/1.0 (golf yardage app; com.yardagebook.app)';

type Tags = Record<string, string>;
type Bounds = { minlat: number; minlon: number; maxlat: number; maxlon: number };
export type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  bounds?: Bounds;
  members?: { type: string; role?: string; geometry?: ({ lat: number; lon: number } | null)[] }[];
  geometry?: ({ lat: number; lon: number } | null)[];
};
export type Found = { type: 'way' | 'relation'; id: number; name: string; metres: number; bounds: Bounds };

async function ask(endpoint: string, query: string): Promise<OsmElement[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 40000);
  let res: Response;
  let timedOut = false;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      // Public map servers refuse apps that do not say who they are (error 406).
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: 'data=' + encodeURIComponent(query),
      signal: ctrl.signal,
    });
    if (res.ok) {
      const body = (await res.json()) as { elements: OsmElement[]; remark?: string };
      // A search that ran out of time looks like success with missing results.
      if (!/error/i.test(body.remark ?? '')) return body.elements;
      timedOut = true;
    }
  } catch {
    throw new Error('Could not reach the map server. Check your signal, then try again.');
  } finally {
    clearTimeout(timer);
  }
  if (timedOut || res.status === 429 || res.status === 504) {
    throw new Error(BUSY);
  }
  throw new Error(`The map server refused the request (error ${res.status}). Try again later, or add the course by hand below.`);
}

const BUSY = 'The map servers are busy. Wait a minute, then try again.';

/** Tries each server, and goes round again after a pause if one was busy. */
async function overpass(query: string, pause = 5000): Promise<OsmElement[]> {
  let errors: Error[] = [];
  for (let round = 0; round < 4; round++) {
    errors = [];
    for (const endpoint of ENDPOINTS) {
      try {
        return await ask(endpoint, query);
      } catch (e) {
        errors.push(e as Error);
      }
    }
    if (!errors.some((e) => e.message === BUSY)) break;
    if (round < 3) await new Promise((r) => setTimeout(r, pause));
  }
  throw errors.find((e) => e.message === BUSY) ?? errors[0];
}

/** Searches by map rectangle, which is far lighter on the server than a circle. */
export async function findCourses(at: LatLng, radius = 20000): Promise<Found[]> {
  const a = fromXY(at, { x: -radius, y: -radius });
  const b = fromXY(at, { x: radius, y: radius });
  // Two decimals is about a kilometre, so the player's exact position is not sent.
  const box = [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(2)).join(',');
  const els = await overpass(`[out:json][timeout:25];wr["leisure"="golf_course"]["name"](${box});out tags bb;`);
  return parseFound(els, at);
}

export function parseFound(els: OsmElement[], at: LatLng): Found[] {
  return els
    .flatMap((e): Found[] => {
      if (e.type === 'node' || !e.bounds || !e.tags?.name) return [];
      const { minlat, minlon, maxlat, maxlon } = e.bounds;
      const middle = { lat: (minlat + maxlat) / 2, lng: (minlon + maxlon) / 2 };
      return [{ type: e.type, id: e.id, name: e.tags.name, metres: distance(at, middle), bounds: e.bounds }];
    })
    .sort((a, b) => a.metres - b.metres);
}

export async function downloadCourse(f: Found): Promise<Course[]> {
  const { minlat, minlon, maxlat, maxlon } = f.bounds;
  const box = `(${minlat},${minlon},${maxlat},${maxlon})`;
  const els = await overpass(
    `[out:json][timeout:25];${f.type === 'way' ? 'way' : 'rel'}(${f.id});out geom;(` +
      `way["golf"~"^(hole|green|bunker|water_hazard|lateral_water_hazard)$"]${box};` +
      `way["natural"="water"]${box};);out tags geom;`,
  );
  return parseCourses(els, f);
}

/**
 * Tests points against the course boundary by counting edges crossed. Works on
 * unordered pieces, so boundaries made of several lines need no joining up.
 */
function boundaryTest(e: OsmElement | undefined): (p: LatLng) => boolean {
  const lines = e?.type === 'relation' ? (e.members ?? []).map((m) => m.geometry) : [e?.geometry];
  const edges = lines.flatMap((g) => {
    const pts = (g ?? []).filter((p) => p !== null);
    return pts.slice(1).map((p, i) => [pts[i], p] as const);
  });
  if (edges.length < 3) return () => true;
  return (p) =>
    edges.filter(
      ([a, b]) =>
        a.lat > p.lat !== b.lat > p.lat &&
        p.lng < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon,
    ).length % 2 === 1;
}

/** Six decimals is about 10 cm and keeps saved courses small. */
const trim = (n: number) => Math.round(n * 1e6) / 1e6;

const shape = (e: OsmElement): LatLng[] =>
  (e.geometry ?? []).filter((p) => p !== null).map((p) => ({ lat: trim(p.lat), lng: trim(p.lon) }));

/** Outlines repeat the first point at the end; drop it. */
const outline = (e: OsmElement): LatLng[] => {
  const s = shape(e);
  const a = s[0];
  const b = s[s.length - 1];
  return s.length > 1 && a.lat === b.lat && a.lng === b.lng ? s.slice(0, -1) : s;
};

const int = (v: string | undefined, lo: number, hi: number): number | null => {
  const n = Number(v);
  return v && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

const guessPar = (metres: number) => (metres < 230 ? 3 : metres < 430 ? 4 : 5);

type Raw = { ref: number; par: number | null; si: number | null; path: LatLng[]; group: string };

/**
 * Turns map data into playable courses. Clubs with more than one course have
 * several holes with the same number, so each first hole starts a course and
 * the next hole is the one that begins nearest the last green.
 */
export function parseCourses(els: OsmElement[], f: Pick<Found, 'type' | 'id' | 'name'>): Course[] {
  const raw: Raw[] = [];
  const greens: LatLng[][] = [];
  const hazards: Hazard[] = [];
  // The rectangle can include holes from the course next door.
  const inside = boundaryTest(els.find((e) => e.type === f.type && e.id === f.id));
  for (const e of els) {
    const t = e.tags ?? {};
    if (t.golf === 'hole') {
      const ref = int(t.ref, 1, 36);
      const path = shape(e);
      if (ref && path.length > 1 && (inside(path[0]) || inside(path[path.length - 1]))) {
        raw.push({
          ref,
          par: int(t.par, 3, 6),
          si: int(t.handicap, 1, 18),
          path,
          group: t['golf:course:name'] ?? '',
        });
      }
      continue;
    }
    const poly = outline(e);
    if (poly.length < 3) continue;
    if (t.golf === 'green') greens.push(poly);
    else if (t.golf === 'bunker') hazards.push({ kind: 'bunker', poly });
    else if (t.golf || t.natural === 'water') hazards.push({ kind: 'water', poly });
  }

  const loops: { label: string; holes: Raw[] }[] = [];
  for (const group of new Set(raw.map((r) => r.group))) {
    const pool = raw.filter((r) => r.group === group);
    const starts = pool.filter((r) => r.ref === 1);
    const used = new Set<Raw>(starts);
    const chains = starts.map((s) => [s]);
    for (let ref = 2; ref <= 18; ref++) {
      // Nearest pairs are matched first so two courses cannot swap holes.
      const pairs = chains
        .filter((c) => c[c.length - 1].ref === ref - 1)
        .flatMap((c) => {
          const last = c[c.length - 1].path;
          return pool
            .filter((r) => r.ref === ref)
            .map((r) => ({ c, r, d: distance(last[last.length - 1], r.path[0]) }));
        })
        .sort((a, b) => a.d - b.d);
      for (const { c, r } of pairs) {
        if (used.has(r) || c[c.length - 1].ref !== ref - 1) continue;
        c.push(r);
        used.add(r);
      }
    }
    chains.forEach((holes) => loops.push({ label: group, holes }));
  }

  const usable = loops
    .filter((l) => l.holes.length >= 9)
    .map((l) => ({ ...l, holes: l.holes.slice(0, l.holes.length === 18 ? 18 : 9) }));

  return usable.map((l, k) => {
    let needsCheck = l.holes.some((h) => h.par === null);
    const sis = l.holes.map((h) => h.si);
    const siOk = sis.every((s) => s !== null) && new Set(sis).size === sis.length;
    if (!siOk) needsCheck = true;
    const holes: Hole[] = l.holes.map((h, i) => {
      const end = h.path[h.path.length - 1];
      const near = greens
        .map((g) => ({ g, d: contains(g, end) ? 0 : distance(end, centroid(g)) }))
        .sort((a, b) => a.d - b.d)[0];
      return {
        number: i + 1,
        par: h.par ?? guessPar(pathLength(h.path)),
        si: siOk ? h.si! : i + 1,
        path: h.path,
        green: near && near.d < 50 ? near.g : [],
        hazards: [],
      };
    });
    for (const z of hazards) {
      const c = centroid(z.poly);
      const best = holes
        .map((h) => ({
          h,
          d: Math.min(distanceToPath(c, h.path), ...z.poly.map((p) => distanceToPath(p, h.path))),
        }))
        .sort((a, b) => a.d - b.d)[0];
      if (best && best.d < 55) best.h.hazards.push(z);
    }
    const suffix = l.label || (usable.length > 1 ? `course ${k + 1}` : '');
    return {
      id: `osm-${f.type}-${f.id}-${k}`,
      name: suffix && suffix !== f.name ? `${f.name}, ${suffix}` : f.name,
      holes,
      tee: '',
      rating: null,
      slope: null,
      aed: '',
      source: 'osm',
      needsCheck,
    };
  });
}
