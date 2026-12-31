import { greenMiddle, distance } from '../lib/geo';
import type { LatLng, Round, Settings } from '../lib/types';
import { toUnits, unitName } from './theme';
import type { Position } from './usePosition';

export type Origin = { from: LatLng | null; live: boolean; note: string; accuracy: number };

/** Where distances are measured from, and how to tell the player. */
export function origin(round: Round, pos: Position, units: Settings['units']): Origin {
  const hole = round.course.holes[round.hole];
  const tee = hole.path[0] ?? null;
  if (round.course.source === 'demo') {
    return { from: round.demoPos ?? tee, live: true, accuracy: 3, note: 'Demo: tap the map, then Move here' };
  }
  const off = (why: string): Origin => ({
    from: tee, live: false, accuracy: 99, note: tee ? `${why}. Measured from the tee` : why,
  });
  if (pos.state === 'denied') return off('Location is turned off for this app');
  if (pos.state === 'unavailable') return off('No GPS on this device right now');
  if (pos.state !== 'ok') return off('Finding you');
  const ref = greenMiddle(hole) ?? tee;
  if (ref && distance(pos.fix, ref) > 1500) return off('You are not on this hole');
  const acc = `${toUnits(pos.fix.accuracy, units)} ${unitName(units)}`;
  return {
    from: pos.fix, live: true, accuracy: pos.fix.accuracy,
    note: pos.fix.accuracy > 15 ? `Weak GPS, could be ${acc} out` : `GPS good to ${acc}`,
  };
}
