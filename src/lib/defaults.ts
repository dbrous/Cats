import { demoCourse } from './demo';
import type { Club, ClubKind, Data } from './types';

const YD = 0.9144;
/** Round starting figures so the club pick works on day one. Players replace them. */
const STARTER: [string, ClubKind, number | null][] = [
  ['Driver', 'wood', 215], ['3 wood', 'wood', 195], ['5 wood', 'wood', 180],
  ['4 hybrid', 'hybrid', 170], ['5 iron', 'iron', 160], ['6 iron', 'iron', 150],
  ['7 iron', 'iron', 140], ['8 iron', 'iron', 130], ['9 iron', 'iron', 118],
  ['PW', 'wedge', 106], ['GW', 'wedge', 92], ['SW', 'wedge', 78],
  ['LW', 'wedge', 62], ['Putter', 'putter', null],
];

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const blankClub = (): Club => ({
  id: newId(), name: '', kind: 'iron', distance: null, shots: [], inBag: true,
});

export function initialData(): Data {
  return {
    version: 1,
    settings: { name: 'Me', units: 'yd', officialIndex: null, keepAwake: false, satellite: true },
    conditions: { windMph: 0, windFrom: 270, tempC: 15 },
    courses: [demoCourse()],
    clubs: STARTER.map(([name, kind, yd]) => ({
      ...blankClub(), name, kind, distance: yd === null ? null : yd * YD,
    })),
    rounds: [],
    activeId: null,
  };
}
