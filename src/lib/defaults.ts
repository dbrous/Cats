import { demoCourse } from './demo';
import type { Club, ClubKind, Data } from './types';

const YD = 0.9144;
/** Round starting figures so the club pick works on day one. Players replace them. */
const STARTER: [string, ClubKind, number | null, string][] = [
  ['Driver', 'wood', 215, '10.5'], ['3 wood', 'wood', 195, '15'], ['5 wood', 'wood', 180, '18'],
  ['4 hybrid', 'hybrid', 170, '22'], ['5 iron', 'iron', 160, '25'], ['6 iron', 'iron', 150, '28'],
  ['7 iron', 'iron', 140, '32'], ['8 iron', 'iron', 130, '36'], ['9 iron', 'iron', 118, '41'],
  ['PW', 'wedge', 106, '45'], ['GW', 'wedge', 92, '50'], ['SW', 'wedge', 78, '54'],
  ['LW', 'wedge', 62, '58'], ['Putter', 'putter', null, ''],
];

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const blankClub = (): Club => ({
  id: newId(), name: '', kind: 'iron', distance: null, shots: [], loft: '', shaft: '', notes: '',
  inBag: true, roundsSinceGrip: 0, regripEvery: 40,
});

export function initialData(): Data {
  return {
    version: 1,
    settings: { name: 'Me', units: 'yd', officialIndex: null, keepAwake: false },
    conditions: { windMph: 0, windFrom: 270, tempC: 15 },
    courses: [demoCourse()],
    clubs: STARTER.map(([name, kind, yd, loft]) => ({
      ...blankClub(), name, kind, loft, distance: yd === null ? null : yd * YD,
    })),
    rounds: [],
    activeId: null,
  };
}
