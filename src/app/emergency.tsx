import { Linking, StyleSheet, View } from 'react-native';
import { useActiveRound } from '../store';
import { Button, Screen, T } from '../ui/kit';
import { C } from '../ui/theme';
import { usePosition } from '../ui/usePosition';

export default function Emergency() {
  const round = useActiveRound();
  const pos = usePosition(true);
  const call = (n: string) => Linking.openURL(`tel:${n}`).catch(() => {});
  return (
    <Screen>
      <Button label="Call 999 (UK and Ireland)" style={s.call} onPress={() => call('999')} />
      <Button kind="plain" label="Call 112 (UK, Ireland and EU)" onPress={() => call('112')} />
      <View style={s.where}>
        <T tone="bold">Tell them where you are</T>
        {round ? <T>{round.course.name}, hole {round.hole + 1}</T> : null}
        <T tone="num" accessibilityLiveRegion="polite">
          {pos.state === 'ok'
            ? `${pos.fix.lat.toFixed(5)}, ${pos.fix.lng.toFixed(5)}`
            : pos.state === 'waiting' || pos.state === 'off' ? 'Finding your position' : 'Position not available'}
        </T>
        {pos.state === 'ok' ? <T tone="soft">Latitude, longitude. Good to {Math.round(pos.fix.accuracy)} metres.</T> : null}
      </View>
      <T tone="heading">If someone collapses and does not respond</T>
      <T>1. Call 999 straight away and put the phone on speaker.</T>
      <T>2. Send someone for the defibrillator.{round?.course.aed ? ` ${round.course.source === 'demo' ? 'Example location' : 'It is here'}: ${round.course.aed}.` : ' Ask the clubhouse where it is.'}</T>
      <T>3. If they are not breathing normally, push hard and fast in the centre of the chest: 5 to 6 cm deep, 100 to 120 times a minute.</T>
      <T>4. If you are trained, give 2 breaths after every 30 pushes. If not, keep pushing.</T>
      <T>5. Use the defibrillator as soon as it arrives and follow its voice prompts. Do not stop until help takes over.</T>
      <T tone="soft">Based on Resuscitation Council UK adult basic life support guidance, 2025. This is a reminder, not training.</T>
    </Screen>
  );
}

const s = StyleSheet.create({
  call: { minHeight: 72 },
  where: { backgroundColor: C.mist, borderRadius: 8, padding: 16, gap: 4 },
});
