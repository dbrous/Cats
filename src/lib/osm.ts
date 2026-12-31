import { centroid, contains, distance, distanceToPath, pathLength } from './geo';
import type { Course, Hazard, Hole, LatLng } from './types';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';

type Tags = Record<string, string>;
export type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: ({ lat: number; lon: number } | null)[];
};
export type Found = { type: 'way' | 'relation'; id: number; name: string; metres: number };

async function overpass(query: string): Promise<OsmElement[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 40000);
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
      signal: ctrl.signal,
    });
    if (res.status === 429 || res.status === 504) {
      throw new Error('The map server is busy. Wait a minute, then try again.');
    }
    if (!res.ok) throw new Error(`The map server returned an error (${res.status}).`);
    return ((await res.json()) as { elements: OsmElement[] }).elements;
  } catch (e) {
    if (e instanceof Error && /map server/.test(e.message)) throw e;
    throw new Error('Could not reach the map server. Check your signal, then try again.');
  } finally {
    clearTimeout(timer);
  }
}

export async function findCourses(at: LatLng, radius = 20000): Promise<Found[]> {
  const els = await overpass(
    `[out:json][timeout:30];wr["leisure"="golf_course"]["name"](around:${radius},${at.lat.toFixed(4)},${at.lng.toFixed(4)});out tags center 80;`,
  );
  return parseFound(els, at);
}

export function parseFound(els: OsmElement[], at: LatLng): Found[] {
  return els
    .filter((e) => e.type !== 'node' && e.center && e.tags?.name)
    .map((e) => ({
      type: e.type as Found['type'],
      id: e.id,
      name: e.tags!.name,
      metres: distance(at, { lat: e.center!.lat, lng: e.center!.lon }),
    }))
    .sort((a, b) => a.metres - b.metres);
}

export async function downloadCourse(f: Found): Promise<Course[]> {
  const sel = f.type === 'way' ? 'way' : 'rel';
  const els = await overpass(
    `[out:json][timeout:35];${sel}(${f.id});map_to_area->.a;(` +
      `way(area.a)["golf"~"^(hole|green|bunker|water_hazard|lateral_water_hazard)$"];` +
      `way(area.a)["natural"="water"];);out tags geom;`,
  );
  return parseCourses(els, f);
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
  for (const e of els) {
    const t = e.tags ?? {};
    if (t.golf === 'hole') {
      const ref = int(t.ref, 1, 36);
      const path = shape(e);
      if (ref && path.length > 1) {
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
