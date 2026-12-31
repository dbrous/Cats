import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { clubDistance } from '../../lib/clubs';
import { blankClub } from '../../lib/defaults';
import type { Club, ClubKind } from '../../lib/types';
import { useStore } from '../../store';
import { Button, Choice, confirmThen, Field, NumberField, Screen, T, Toggle } from '../../ui/kit';
import { fromUnits, toUnits, unitName } from '../../ui/theme';

const KINDS: { value: ClubKind; label: string }[] = [
  { value: 'wood', label: 'Wood' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'iron', label: 'Iron' },
  { value: 'wedge', label: 'Wedge' }, { value: 'putter', label: 'Putter' },
];

export default function EditClub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, update, patchClub } = useStore();
  const { units } = data.settings;
  const saved = data.clubs.find((c) => c.id === id);
  const isNew = id === 'new';
  const [c, setC] = useState<Club>(() => saved ?? blankClub());
  if (!saved && !isNew) return <Screen><T>This club has been deleted.</T></Screen>;
  const set = (p: Partial<Club>) => setC((x) => ({ ...x, ...p }));
  const usual = clubDistance(c);
  const save = () => {
    const club = { ...c, name: c.name.trim() };
    if (isNew) update((d) => ({ ...d, clubs: [...d.clubs, club] }));
    else patchClub(club.id, () => club);
    router.back();
  };
  return (
    <Screen title={isNew ? 'New club' : saved!.name}>
      <Field label="Name" value={c.name} onChangeText={(name) => set({ name })} placeholder="7 iron" />
      <Choice label="Type" options={KINDS} value={c.kind} onChange={(kind) => set({ kind })} />
      {c.kind !== 'putter' ? (
        <NumberField
          label={`Usual distance in ${unitName(units)}`}
          hint={c.shots.length >= 3 ? 'Your measured shots are used instead of this.' : 'After 3 tracked shots, your real distance takes over.'}
          value={c.distance === null ? null : toUnits(c.distance, units)} min={1} max={400}
          onChange={(n) => set({ distance: n === null ? null : fromUnits(n, units) })}
        />
      ) : null}
      {c.shots.length ? (
        <View style={{ gap: 6 }}>
          <T>
            {c.shots.length} tracked, middle distance {usual === null ? '' : toUnits(usual, units)} {unitName(units)}. Latest:{' '}
            {c.shots.slice(-5).reverse().map((m) => toUnits(m, units)).join(', ')}.
          </T>
          <Button kind="plain" label="Remove latest tracked shot" onPress={() => set({ shots: c.shots.slice(0, -1) })} />
        </View>
      ) : null}
      <Toggle label="In the bag" value={c.inBag} onChange={(inBag) => set({ inBag })} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Field label="Loft in degrees" value={c.loft} onChangeText={(loft) => set({ loft })} keyboardType="decimal-pad" style={{ flex: 1 }} />
        <Field label="Shaft" value={c.shaft} onChangeText={(shaft) => set({ shaft })} placeholder="Steel, regular" style={{ flex: 2 }} />
      </View>
      <Field label="Notes" value={c.notes} onChangeText={(notes) => set({ notes })} placeholder="Make, model, serial number, date bought" multiline />
      <T tone="heading">Grip</T>
      <T>{c.roundsSinceGrip} {c.roundsSinceGrip === 1 ? 'round' : 'rounds'} on this grip.</T>
      <NumberField label="Remind me to regrip after this many rounds" value={c.regripEvery} min={1} max={500} onChange={(n) => n && set({ regripEvery: Math.round(n) })} />
      {c.roundsSinceGrip > 0 ? <Button kind="plain" label="I fitted a new grip" onPress={() => set({ roundsSinceGrip: 0 })} /> : null}
      <Button label="Save club" disabled={!c.name.trim()} onPress={save} />
      {!isNew ? (
        <Button
          kind="danger" label="Delete club"
          onPress={() =>
            confirmThen(`Delete ${saved!.name}?`, 'Its tracked shots will be lost. To keep it, take it out of the bag instead.', 'Delete', () => {
              router.back();
              update((d) => ({
                ...d,
                clubs: d.clubs.filter((x) => x.id !== c.id),
                rounds: d.rounds.map((r) => (r.pending?.clubId === c.id ? { ...r, pending: null } : r)),
              }));
            })
          }
        />
      ) : null}
    </Screen>
  );
}
