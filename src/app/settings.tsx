import { useStore } from '../store';
import { Choice, Field, NumberField, Screen, T, Toggle } from '../ui/kit';
import type { Settings } from '../lib/types';

export default function SettingsScreen() {
  const { data, update } = useStore();
  const { settings: s } = data;
  const set = (p: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...p } }));
  return (
    <Screen>
      <Field label="Your name on scorecards" value={s.name} onChangeText={(name) => set({ name })} />
      <NumberField
        label="Official Handicap Index" hint="Leave empty to use the app's estimate. Enter a plus handicap with a minus sign."
        value={s.officialIndex} min={-10} max={54} onChange={(officialIndex) => set({ officialIndex })}
      />
      <Choice label="Distances" value={s.units} onChange={(units) => set({ units })} options={[{ value: 'yd', label: 'Yards' }, { value: 'm', label: 'Metres' }]} />
      <Toggle label="Satellite photos" hint="Behind the hole map. Needs signal, and uses mobile data" value={s.satellite} onChange={(satellite) => set({ satellite })} />
      <Toggle label="Keep the screen on" hint="While Yardage is open. Uses more battery" value={s.keepAwake} onChange={(keepAwake) => set({ keepAwake })} />
      <T tone="heading">Your data</T>
      <T>
        Rounds, clubs and tracked shots stay on this phone. There is no account and no tracking. Course searches send an approximate location to a public OpenStreetMap search server, and the weather button sends one to Open-Meteo. Satellite photos are requested from Esri for the hole you are looking at.
      </T>
      <T>If you delete the app, its data goes too.</T>
    </Screen>
  );
}
