import type { Settings } from '../lib/types';

export const C = {
  ink: '#10233F',
  soft: '#51617A',
  paper: '#FFFFFF',
  mist: '#E9EFF2',
  line: '#C7D2DA',
  gorse: '#FFC81E',
  flag: '#C8202F',
  rough: '#1F5640',
  fairway: '#5FA562',
  green: '#C4EBA0',
  sand: '#F3DFA2',
  water: '#4C93C8',
};

export const F = {
  num: 'BarlowCondensed_700Bold',
  head: 'BarlowCondensed_600SemiBold',
  body: 'Barlow_500Medium',
  bold: 'Barlow_700Bold',
};

type Units = Settings['units'];
const M_PER_YD = 0.9144;
export const toUnits = (metres: number, u: Units) => Math.round(u === 'yd' ? metres / M_PER_YD : metres);
export const fromUnits = (n: number, u: Units) => (u === 'yd' ? n * M_PER_YD : n);
export const unitName = (u: Units) => (u === 'yd' ? 'yards' : 'metres');
