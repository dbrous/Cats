import { useState } from 'react';
import { useActiveRound, useStore } from '../store';
import { currentConditions } from '../lib/weather';
import { Button, Choice, Notice, Screen, Stepper, T } from '../ui/kit';
import { fromUnits, toUnits, unitName } from '../ui/theme';
import { positionOnce } from '../ui/usePosition';

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export default function ConditionsScreen() {
  const { data, update, patchRound } = useStore();
  const round = useActiveRound();
  const { conditions: c, settings } = data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<typeof c>) => update((d) => ({ ...d, conditions: { ...d.conditions, ...p } }));
  const fetchNow = async () => {
    setBusy(true);
    setError('');
    try {
      const at = round?.course.source === 'demo' ? round.course.holes[0].path[0] : await positionOnce();
      set(await currentConditions(at));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the weather.');
    } finally {
      setBusy(false);
    }
  };
  const up = round ? (round.slopeUp[round.hole] ?? 0) : 0;
  const upN = toUnits(up, settings.units);
  return (
    <Screen>
      <Button label={busy ? 'Getting the weather' : 'Use current weather'} disabled={busy} onPress={fetchNow} />
      {error ? <Notice>{error}</Notice> : null}
      <Stepper label="Wind in mph" value={c.windMph} max={60} onChange={(windMph) => set({ windMph })} />
      <Choice
        label="Wind blows from" value={Math.round(c.windFrom / 45) % 8} onChange={(k) => set({ windFrom: k * 45 })}
        options={POINTS.map((label, value) => ({ label, value }))}
      />
      <Stepper label="Temperature in °C" value={c.tempC} min={-10} max={45} onChange={(tempC) => set({ tempC })} />
      {round ? (
        <>
          <T tone="heading">Hole {round.hole + 1}, height of the green</T>
          <Stepper
            label={upN === 0 ? 'Level with you' : `${unitName(settings.units)} ${upN > 0 ? 'above' : 'below'} you`} value={upN} text={String(Math.abs(upN))} min={-60} max={60}
            onChange={(n) => patchRound(round.id, (r) => ({ ...r, slopeUp: r.course.holes.map((_, i) => (i === r.hole ? fromUnits(n, settings.units) : (r.slopeUp[i] ?? 0))) }))}
          />
        </>
      ) : null}
      <T tone="soft">
        Wind into you adds 1% per mph and wind behind takes off 0.5%. Cold air adds a little. Each yard of climb adds a yard. These are rules of thumb, so trust your eye on the day.
      </T>
      <T tone="soft">The Rules of Golf do not allow adjusted distances or club advice from a device. Turn on Competition round when you start a round that counts.</T>
      <T tone="soft">Weather data by Open-Meteo.com.</T>
    </Screen>
  );
}
