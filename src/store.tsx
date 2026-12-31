import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { initialData } from './lib/defaults';
import { differential, handicapIndex } from './lib/handicap';
import type { Club, Course, Data, Round } from './lib/types';

/**
 * Each course and round has its own key. Android limits the size of a single
 * stored value, and this way scoring a hole rewrites one round, not everything.
 */
const META = 'yg:meta';
const courseKey = (id: string) => `yg:course:${id}`;
const roundKey = (id: string) => `yg:round:${id}`;

type Meta = Omit<Data, 'courses' | 'rounds'> & { courseIds: string[]; roundIds: string[] };

function toMeta(d: Data): Meta {
  const { courses, rounds, ...rest } = d;
  return { ...rest, courseIds: courses.map((c) => c.id), roundIds: rounds.map((r) => r.id) };
}

async function load(): Promise<Data | null> {
  const raw = await AsyncStorage.getItem(META);
  if (!raw) return null;
  const { courseIds, roundIds, ...rest } = JSON.parse(raw) as Meta;
  const read = async <T,>(keys: string[]): Promise<T[]> => {
    if (keys.length === 0) return [];
    const rows = await AsyncStorage.multiGet(keys);
    return rows.flatMap(([, v]) => (v ? [JSON.parse(v) as T] : []));
  };
  const courses = await read<Course>(courseIds.map(courseKey));
  const rounds = (await read<Round>(roundIds.map(roundKey))).map((r) => ({ ...r, balls: r.balls ?? [], unnamed: r.unnamed ?? null }));
  const activeId = rounds.some((r) => r.id === rest.activeId) ? rest.activeId : null;
  // Settings added in later versions are missing from older saves.
  const settings = { ...initialData().settings, ...rest.settings };
  return { ...rest, settings, courses, rounds, activeId };
}

async function save(prev: Data | null, next: Data): Promise<void> {
  const writes: [string, string][] = [];
  const oldCourses = new Map(prev?.courses.map((c) => [c.id, c]));
  const oldRounds = new Map(prev?.rounds.map((r) => [r.id, r]));
  for (const c of next.courses) {
    if (oldCourses.get(c.id) !== c) writes.push([courseKey(c.id), JSON.stringify(c)]);
    oldCourses.delete(c.id);
  }
  for (const r of next.rounds) {
    if (oldRounds.get(r.id) !== r) writes.push([roundKey(r.id), JSON.stringify(r)]);
    oldRounds.delete(r.id);
  }
  writes.push([META, JSON.stringify(toMeta(next))]);
  await AsyncStorage.multiSet(writes);
  const gone = [...[...oldCourses.keys()].map(courseKey), ...[...oldRounds.keys()].map(roundKey)];
  if (gone.length) await AsyncStorage.multiRemove(gone);
}

type Store = {
  data: Data;
  update: (fn: (d: Data) => Data) => void;
  patchRound: (id: string, fn: (r: Round) => Round) => void;
  patchClub: (id: string, fn: (c: Club) => Club) => void;
  putCourse: (c: Course) => void;
  saveError: boolean;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children, onReady }: { children: ReactNode; onReady: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [saveError, setSaveError] = useState(false);
  const saved = useRef<Data | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    load().then(
      (d) => {
        saved.current = d;
        setData(d ?? initialData());
        onReady();
      },
      (e) => {
        setLoadError(e instanceof Error ? e : new Error(String(e)));
        onReady();
      },
    );
  }, [onReady]);

  useEffect(() => {
    if (!data || data === saved.current) return;
    queue.current = queue.current.then(async () => {
      if (data === saved.current) return;
      try {
        await save(saved.current, data);
        saved.current = data;
        setSaveError(false);
      } catch {
        setSaveError(true);
      }
    });
  }, [data]);

  const update = useCallback((fn: (d: Data) => Data) => setData((d) => (d ? fn(d) : d)), []);
  const store = useMemo<Store | null>(
    () =>
      data && {
        data,
        update,
        saveError,
        patchRound: (id, fn) =>
          update((d) => ({ ...d, rounds: d.rounds.map((r) => (r.id === id ? fn(r) : r)) })),
        patchClub: (id, fn) =>
          update((d) => ({ ...d, clubs: d.clubs.map((c) => (c.id === id ? fn(c) : c)) })),
        putCourse: (c) =>
          update((d) => ({
            ...d,
            courses: d.courses.some((x) => x.id === c.id)
              ? d.courses.map((x) => (x.id === c.id ? c : x))
              : [...d.courses, c],
          })),
      },
    [data, update, saveError],
  );

  // Never start fresh over data that failed to load: that would erase it.
  if (loadError) throw loadError;
  return store ? <Ctx.Provider value={store}>{children}</Ctx.Provider> : null;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore needs StoreProvider');
  return s;
}

export const ME = 'me';

export function useActiveRound(): Round | null {
  const { data } = useStore();
  return data.rounds.find((r) => r.id === data.activeId) ?? null;
}

/** Finished rounds on real courses, oldest first. */
export function realRounds(d: Data): Round[] {
  return d.rounds
    .filter((r) => r.finished && r.course.source !== 'demo')
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function estimatedIndex(d: Data): number | null {
  return handicapIndex(
    realRounds(d)
      .map((r) => differential(r, ME))
      .filter((x): x is number => x !== null),
  );
}

/** The official index when the player has one, otherwise the app's estimate. */
export const currentIndex = (d: Data) => d.settings.officialIndex ?? estimatedIndex(d);

export function finishRound(d: Data, id: string): Data {
  const round = d.rounds.find((r) => r.id === id);
  if (!round) return d;
  // The map is not needed once a round is over, so keep only the card.
  const holes = round.course.holes.map((h) => ({ ...h, path: [], green: [], hazards: [] }));
  return {
    ...d,
    activeId: d.activeId === id ? null : d.activeId,
    rounds: d.rounds.map((r) =>
      r.id === id ? { ...r, finished: true, balls: [], unnamed: null, course: { ...r.course, holes } } : r,
    ),
  };
}
