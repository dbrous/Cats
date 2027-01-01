import { afterEach, describe, expect, it, vi } from 'vitest';
import { bagGaps, clubDistance, pickClub, playsLike } from '../src/lib/clubs';
import { demoCourse } from '../src/lib/demo';
import { bearing, centroid, contains, distance, fitPhoto, fromXY, greenDistances, screenStep } from '../src/lib/geo';
import { differential, handicapIndex, notCounted, stats } from '../src/lib/handicap';
import { findCourses, parseCourses, parseFound, type OsmElement } from '../src/lib/osm';
import { allocate, courseHandicap, matchText, nassau, skins, stableford, totals } from '../src/lib/scoring';
import { tileCorner, tilesFor, tileUrl } from '../src/lib/tiles';
import type { Club, Course, Hole, Round } from '../src/lib/types';

const O = { lat: 52.6, lng: 1.3 };
const at = (x: number, y: number) => fromXY(O, { x, y });
const box = (x: number, y: number, w: number, h: number) => [
  at(x - w, y - h), at(x + w, y - h), at(x + w, y + h), at(x - w, y + h),
];

describe('distance', () => {
  it('matches a degree of latitude', () => {
    expect(distance({ lat: 52, lng: 1 }, { lat: 53, lng: 1 })).toBeCloseTo(111195, -1);
  });
  it('gives compass bearings', () => {
    expect(bearing(O, at(0, 100))).toBeCloseTo(0, 1);
    expect(bearing(O, at(100, 0))).toBeCloseTo(90, 1);
    expect(bearing(O, at(-100, 0))).toBeCloseTo(270, 1);
  });
  const hole: Hole = { number: 1, par: 4, si: 1, path: [O, at(0, 200)], green: box(0, 200, 10, 15), hazards: [] };
  it('measures front, middle and back along the approach', () => {
    const d = greenDistances(O, hole)!;
    expect(d.front).toBeCloseTo(185, 0);
    expect(d.middle).toBeCloseTo(200, 0);
    expect(d.back).toBeCloseTo(215, 0);
  });
  it('changes front and back when approaching from the side', () => {
    const d = greenDistances(at(-150, 200), hole)!;
    expect(d.front).toBeCloseTo(140, 0);
    expect(d.back).toBeCloseTo(160, 0);
  });
  it('drops front and back once on the green, and copes with standing on the middle', () => {
    expect(greenDistances(at(0, 195), hole)).toMatchObject({ front: null, back: null });
    expect(greenDistances(centroid(hole.green), hole)!.middle).toBeCloseTo(0, 3);
  });
  it('uses walked points without an outline, and null with nothing', () => {
    expect(greenDistances(O, { ...hole, green: [], path: [], middle: at(0, 90) })).toMatchObject({ front: null, back: null });
    expect(greenDistances(O, { ...hole, green: [], path: [] })).toBeNull();
  });
});

describe('plays like', () => {
  const calm = { windMph: 0, windFrom: 0, tempC: (70 - 32) / 1.8 };
  it('is unchanged in neutral conditions', () => expect(playsLike(150, 0, calm, 0)).toBeCloseTo(150));
  it('adds 1% per mph into the wind and takes off half that downwind', () => {
    expect(playsLike(150, 0, { ...calm, windMph: 10 }, 0)).toBeCloseTo(165);
    expect(playsLike(150, 180, { ...calm, windMph: 10 }, 0)).toBeCloseTo(142.5);
    expect(playsLike(150, 90, { ...calm, windMph: 10 }, 0)).toBeCloseTo(150);
  });
  it('plays longer uphill and in the cold', () => {
    expect(playsLike(150, 0, calm, 5)).toBeCloseTo(155);
    expect(playsLike(150, 0, { ...calm, tempC: 5 }, 0)).toBeGreaterThan(153);
  });
});

const club = (name: string, d: number | null, extra: Partial<Club> = {}): Club => ({
  id: name, name, kind: d === null ? 'putter' : 'iron', distance: d, shots: [], inBag: true, ...extra,
});

describe('clubs', () => {
  const bag = [club('D', 210), club('7', 140), club('8', 130), club('P', null), club('spare', 135, { inBag: false })];
  it('picks the closest club in the bag', () => {
    expect(pickClub(134, bag)!.club.name).toBe('8');
    expect(pickClub(300, bag)!.club.name).toBe('D');
    expect(pickClub(60, bag)).toMatchObject({ partial: true });
    expect(pickClub(100, [])).toBeNull();
  });
  it('trusts measured shots after three', () => {
    expect(clubDistance(club('7', 140, { shots: [120, 121] }))).toBe(140);
    expect(clubDistance(club('7', 140, { shots: [120, 60, 124] }))).toBe(120);
  });
  it('flags big gaps', () => expect(bagGaps(bag).map((g) => g.shorter.name)).toEqual(['7']));
});

const course = (over: Partial<Course> = {}): Course => ({
  id: 'c', name: 'C', tee: 'W', rating: 72, slope: 113, aed: '', source: 'manual', needsCheck: false,
  holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, si: i + 1, path: [], green: [], hazards: [] })),
  ...over,
});
const round = (rows: number[][], idx: (number | null)[] = [0, 0], c = course(), net = true): Round => ({
  id: 'r', date: '2026-01-01', course: c, games: { stableford: true, skins: true, nassau: true, net }, hole: 0,
  players: rows.map((_, i) => ({ id: `p${i}`, name: 'AB'[i], index: idx[i] })),
  scores: Object.fromEntries(rows.map((row, i) => [`p${i}`, c.holes.map((_, h) => (row[h] ? { strokes: row[h] } : null))])),
  shots: [], balls: [], unnamed: null, slopeUp: [], demoPos: null, competition: false, finished: false,
});
const fours = Array(18).fill(4);

describe('handicap', () => {
  it('works out the course handicap', () => {
    expect(courseHandicap(10, course({ slope: 130, rating: 71 }))).toBe(-0 + Math.round((10 * 130) / 113 + 71 - 72));
    expect(courseHandicap(null, course())).toBe(0);
  });
  it('gives shots in stroke index order, and takes them back for plus players', () => {
    const h = course().holes;
    expect(allocate(20, h).slice(0, 3)).toEqual([2, 2, 1]);
    expect(allocate(-1, h)[17]).toBe(-1);
    expect(allocate(5, h).reduce((a, b) => a + b)).toBe(5);
  });
  it('caps a blow up hole at net double bogey', () => {
    expect(differential(round([[12, ...fours.slice(1)]], [0]), 'p0')).toBe(2);
    expect(differential(round([[12, ...fours.slice(1)]], [null]), 'p0')).toBe(5);
  });
  it('says why a round is left out', () => {
    expect(notCounted(round([[4, 4]]), 'p0')).toBe('Not all holes scored');
    expect(notCounted(round([fours], [0], course({ rating: null })), 'p0')).toBe('No course rating');
    expect(notCounted(round([fours], [0], demoCourse()), 'p0')).toBe('Demo course');
  });
  it('follows the table for short records', () => {
    expect(handicapIndex([10, 12])).toBeNull();
    expect(handicapIndex([10, 12, 14])).toBe(8);
    expect(handicapIndex([10, 12, 14, 16])).toBe(9);
    expect(handicapIndex([10, 12, 14, 16, 18])).toBe(10);
    expect(handicapIndex([10, 12, 14, 16, 18, 20])).toBe(10);
    expect(handicapIndex([10, 12, 14, 16, 18, 20, 22])).toBe(11);
    const n = (k: number) => Array.from({ length: k }, (_, i) => i + 1);
    expect([9, 12, 15, 17, 19, 20].map((k) => handicapIndex(n(k)))).toEqual([2, 2.5, 3, 3.5, 4, 4.5]);
  });
  it('uses only the latest twenty and stops at 54', () => {
    expect(handicapIndex([0, ...Array(20).fill(20)])).toBe(20);
    expect(handicapIndex([90, 90, 90])).toBe(54);
  });
});

describe('games', () => {
  it('scores stableford with shots', () => {
    expect(stableford(round([fours]), round([fours]).players[0])).toBe(36);
    const r = round([fours], [18]);
    expect(stableford(r, r.players[0])).toBe(54);
  });
  it('carries skins after ties and stops at an unfinished hole', () => {
    const s = skins(round([[4, 4, 3, 4], [4, 4, 4, 0]]));
    expect(s).toEqual({ won: { p0: 3, p1: 0 }, carry: 0, next: 3 });
  });
  it('gives match shots off the lower handicap', () => {
    const s = skins(round([[4], [4]], [5, 6]));
    expect(s.won).toEqual({ p0: 0, p1: 1 });
  });
  it('ends a match once it cannot be caught', () => {
    const r = round([[3, 3, 3, 3, 3, 4, 4, 4, 4], [4, 4, 4, 4, 4, 3, 3, 3, 3]]);
    const [front, back, all] = nassau(r, r.players[0], r.players[1]);
    expect(matchText(front, 'A', 'B')).toBe('A won 5&4');
    expect(matchText(back, 'A', 'B')).toBe('All square');
    expect(matchText(all, 'A', 'B')).toBe('A 1 up');
  });
  it('totals only played holes', () => expect(totals(round([[5, 3]]), 'p0')).toEqual({ strokes: 8, toPar: 0, thru: 2 }));
});

describe('stats', () => {
  it('ignores holes with no detail', () => {
    const r = round([[4, 5]]);
    r.scores.p0[0] = { strokes: 4, putts: 2, fairway: 'hit' };
    expect(stats([r], 'p0')).toMatchObject({ greens: 1, fairways: 1, puttsPerHole: 2, penaltiesPer18: null, avgToPar: 9 });
  });
});

describe('course download', () => {
  const geom = (pts: { lat: number; lng: number }[]) => pts.map((p) => ({ lat: p.lat, lon: p.lng }));
  let id = 0;
  const hole = (ref: number, x: number, tags = {}): OsmElement[] => {
    const up = ref % 2 === 1;
    const a = at(x + ref * 80, up ? 0 : 300);
    const b = at(x + ref * 80, up ? 300 : 0);
    const g = box(x + ref * 80, up ? 300 : 0, 10, 12);
    return [
      { type: 'way', id: ++id, tags: { golf: 'hole', ref: `${ref}`, ...tags }, geometry: geom([a, b]) },
      { type: 'way', id: ++id, tags: { golf: 'green' }, geometry: geom([...g, g[0]]) },
    ];
  };
  const nine = (x: number, tags = {}) => Array.from({ length: 9 }, (_, i) => hole(i + 1, x, { ...tags, handicap: `${i * 2 + 1}` })).flat();
  const f = { type: 'way' as const, id: 70000, name: 'Test GC' };

  it('builds holes with greens and nearby hazards', () => {
    const bunker = box(80, 280, 3, 3);
    const far = box(-900, 280, 3, 3);
    const els = [...nine(0, { par: '4' }),
      { type: 'way', id: 999, tags: { golf: 'bunker' }, geometry: geom([...bunker, bunker[0]]) },
      { type: 'way', id: 998, tags: { golf: 'bunker' }, geometry: geom([...far, far[0]]) }] as OsmElement[];
    const [c, ...rest] = parseCourses(els, f);
    expect(rest).toHaveLength(0);
    expect(c).toMatchObject({ name: 'Test GC', needsCheck: false, rating: null });
    expect(c.holes).toHaveLength(9);
    expect(c.holes.every((h) => contains(h.green, h.path[1]))).toBe(true);
    expect(c.holes[0].hazards).toHaveLength(1);
    expect(c.holes.reduce((n, h) => n + h.hazards.length, 0)).toBe(1);
  });
  it('separates two courses at one club', () => {
    const cs = parseCourses([...nine(0), ...nine(3000)], f);
    expect(cs.map((c) => c.name)).toEqual(['Test GC, course 1', 'Test GC, course 2']);
    for (const c of cs) {
      for (let i = 1; i < 9; i++) expect(distance(c.holes[i - 1].path[1], c.holes[i].path[0])).toBeLessThan(120);
    }
  });
  it('leaves out holes from the course next door', () => {
    const edge = box(450, 150, 500, 400);
    const line = geom([...edge, edge[0]]);
    const way = { type: 'way', id: 70000, tags: {}, geometry: line } as OsmElement;
    expect(parseCourses([way, ...nine(0), ...nine(3000)], f)).toHaveLength(1);
    const rel: OsmElement = {
      type: 'relation', id: 70000,
      members: [{ type: 'way', geometry: line.slice(2) }, { type: 'way', geometry: line.slice(0, 3) }],
    };
    expect(parseCourses([rel, ...nine(0), ...nine(3000)], { ...f, type: 'relation' })).toHaveLength(1);
  });
  it('guesses missing par and asks for a check', () => {
    const [c] = parseCourses(nine(0), f);
    expect(c.needsCheck).toBe(true);
    expect(c.holes[0].par).toBe(4);
  });
  it('returns nothing when holes are not mapped', () => expect(parseCourses(hole(1, 0), f)).toEqual([]));
  it('sorts found courses by distance', () => {
    const c = (n: string, y: number) => ({ type: 'way' as const, id: y, tags: { name: n }, bounds: { minlat: at(0, y).lat, maxlat: at(0, y).lat, minlon: O.lng, maxlon: O.lng } });
    expect(parseFound([c('far', 900), c('near', 100)], O).map((x) => x.name)).toEqual(['near', 'far']);
  });
});

it('demo course is a valid 18', () => {
  const c = demoCourse();
  expect(new Set(c.holes.map((h) => h.si)).size).toBe(18);
  expect(c.holes.reduce((s, h) => s + h.par, 0)).toBe(71);
  expect(c.holes.every((h) => greenDistances(h.path[0], h)!.front! > 100)).toBe(true);
});

describe('satellite tiles', () => {
  const area = [at(0, 0), at(200, 0), at(0, 400), at(200, 400)];
  it('covers every corner of the area', () => {
    const tiles = tilesFor(area, 2);
    for (const c of area) {
      expect(tiles.some(({ z, x, y }) => {
        const a = tileCorner(z, x, y);
        const b = tileCorner(z, x + 1, y + 1);
        return c.lng >= a.lng && c.lng <= b.lng && c.lat <= a.lat && c.lat >= b.lat;
      })).toBe(true);
    }
  });
  it('limits zoom and tile count', () => {
    expect(tilesFor(area, 50)[0].z).toBe(18);
    expect(tilesFor([at(0, 0), at(9000, 9000)], 50).length).toBeLessThanOrEqual(40);
  });
  it('puts row before column', () => expect(tileUrl(18, 5, 7)).toMatch(/18\/7\/5$/));
});

describe('map server', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number) => new Response(JSON.stringify({ elements: [] }), { status });
  it('names the app and falls back to a second server', async () => {
    const f = vi.fn().mockResolvedValueOnce(reply(406)).mockResolvedValueOnce(reply(200));
    vi.stubGlobal('fetch', f);
    expect(await findCourses(O)).toEqual([]);
    expect(f.mock.calls[0][1].headers['User-Agent']).toMatch(/^YardageBook/);
    expect(f.mock.calls[1][0]).not.toBe(f.mock.calls[0][0]);
  });
  it('tries again after a pause when a server is busy', async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(reply(504)).mockResolvedValue(reply(200));
    vi.stubGlobal('fetch', f);
    const p = findCourses(O);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await p).toEqual([]);
    expect(f).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
  it('does not mistake a timed out search for no courses', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' }))));
    const p = expect(findCourses(O)).rejects.toThrow(/busy/);
    await vi.advanceTimersByTimeAsync(20000);
    await p;
    vi.useRealTimers();
  });
  it('does not keep asking a server that refuses', async () => {
    const f = vi.fn().mockImplementation(async () => reply(406));
    vi.stubGlobal('fetch', f);
    await expect(findCourses(O)).rejects.toThrow(/406/);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('photo fit', () => {
  it('brings the tapped spot onto the green, also after an earlier fit', () => {
    const mid = at(0, 200);
    const first = fitPhoto({ x: 0, y: 0 }, at(4, 190), mid);
    expect(first.x).toBeCloseTo(-4, 1);
    expect(first.y).toBeCloseTo(10, 1);
    // Tapping the middle again should change nothing.
    expect(fitPhoto(first, mid, mid)).toEqual(first);
  });
  it('moves by screen direction whichever way the hole runs', () => {
    expect(screenStep(0, 1, 0).x).toBeCloseTo(1);
    expect(screenStep(90, 0, 1).x).toBeCloseTo(1);
    expect(screenStep(90, 1, 0).y).toBeCloseTo(-1);
  });
});
