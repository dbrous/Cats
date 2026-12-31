import { useState, type ReactNode } from 'react';
import {
  Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from './theme';

type Tone = 'body' | 'soft' | 'bold' | 'title' | 'heading' | 'num';

export function T({ tone = 'body', style, children, ...rest }: {
  tone?: Tone; style?: StyleProp<TextStyle>; children: ReactNode; numberOfLines?: number;
  accessibilityLabel?: string; accessibilityLiveRegion?: 'polite'; accessibilityRole?: 'header' | 'alert';
}) {
  return (
    <Text
      maxFontSizeMultiplier={1.5}
      accessibilityRole={tone === 'title' || tone === 'heading' ? 'header' : undefined}
      {...rest}
      style={[s[tone], style]}
    >
      {children}
    </Text>
  );
}

export function Button({ label, onPress, kind = 'main', disabled, style }: {
  label: string; onPress: () => void; kind?: 'main' | 'plain' | 'quiet' | 'danger';
  disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, s[`btn_${kind}`], (pressed || disabled) && { opacity: disabled ? 0.45 : 0.7 }, style]}
    >
      <Text maxFontSizeMultiplier={1.3} style={[s.btnText, kind === 'danger' && { color: C.flag }]}>{label}</Text>
    </Pressable>
  );
}

export function Choice<V extends string | number>({ label, options, value, onChange }: {
  label: string; options: { value: V; label: string }[]; value: V | undefined; onChange: (v: V) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <T tone="soft">{label}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.choice}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => onChange(o.value)}
              style={[s.chip, on && s.chipOn]}
            >
              <Text maxFontSizeMultiplier={1.3} style={[s.chipText, on && { color: C.paper }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      aria-checked={value}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={s.toggle}
    >
      <View style={{ flex: 1 }}>
        <T tone="bold">{label}</T>
        {hint ? <T tone="soft">{hint}</T> : null}
      </View>
      <View style={[s.track, value && { backgroundColor: C.rough, alignItems: 'flex-end' }]}>
        <View style={s.knob} />
      </View>
    </Pressable>
  );
}

export function Stepper({ label, value, onChange, min = 0, max = 99, step = 1, text }: {
  label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; text?: string;
}) {
  const go = (d: number) => onChange(Math.max(min, Math.min(max, value + d)));
  return (
    <View style={s.stepRow}>
      <T style={{ flex: 1 }}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, less`} onPress={() => go(-step)} style={s.stepBtn}>
        <Text style={s.stepSign}>−</Text>
      </Pressable>
      <T tone="num" style={{ fontSize: 24, minWidth: 64, textAlign: 'center' }}>{text ?? value}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, more`} onPress={() => go(step)} style={s.stepBtn}>
        <Text style={s.stepSign}>+</Text>
      </Pressable>
    </View>
  );
}

export function Field({ label, hint, style, ...rest }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      <T tone="soft">{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#7A8899" style={s.input} {...rest} />
      {hint ? <T tone="soft" style={{ fontSize: 14 }}>{hint}</T> : null}
    </View>
  );
}

/** Number box that saves only valid numbers and shows what was typed. */
export function NumberField({ label, hint, value, onChange, min, max, style }: {
  label: string; hint?: string; value: number | null; onChange: (n: number | null) => void;
  min: number; max: number; style?: StyleProp<ViewStyle>;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const parsed = Number(text.replace(',', '.'));
  const bad = text.trim() !== '' && !(Number.isFinite(parsed) && parsed >= min && parsed <= max);
  return (
    <Field
      label={label}
      hint={bad ? `Enter a number from ${min} to ${max}.` : hint}
      style={style as TextInputProps['style']}
      value={text}
      keyboardType={min < 0 ? 'numbers-and-punctuation' : 'decimal-pad'}
      onChangeText={(t) => {
        setText(t);
        const n = Number(t.replace(',', '.'));
        if (t.trim() === '') onChange(null);
        else if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
      }}
    />
  );
}

export function Screen({ children, title, right, top }: {
  children: ReactNode; title?: string; right?: ReactNode; top?: boolean;
}) {
  const inset = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.screen, { paddingTop: (top ? inset.top : 0) + 16, paddingBottom: inset.bottom + 32 }]}
    >
      {title ? (
        <View style={s.titleRow}>
          <T tone="title" style={{ flex: 1 }}>{title}</T>
          {right}
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <View style={s.notice}><T>{children}</T></View>;
}

export function confirmThen(title: string, detail: string, action: string, run: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${detail}`)) run();
    return;
  }
  Alert.alert(title, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: run },
  ]);
}

const s = StyleSheet.create({
  body: { fontFamily: F.body, fontSize: 16, lineHeight: 22, color: C.ink },
  soft: { fontFamily: F.body, fontSize: 15, lineHeight: 20, color: C.soft },
  bold: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink },
  title: { fontFamily: F.num, fontSize: 38, lineHeight: 42, color: C.ink },
  heading: { fontFamily: F.head, fontSize: 24, lineHeight: 28, color: C.ink },
  num: { fontFamily: F.num, fontSize: 28, color: C.ink, fontVariant: ['tabular-nums'] },
  btn: { minHeight: 52, borderRadius: 8, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btn_main: { backgroundColor: C.gorse },
  btn_plain: { backgroundColor: C.mist },
  btn_quiet: { minHeight: 44, paddingHorizontal: 8 },
  btn_danger: { minHeight: 44 },
  btnText: { fontFamily: F.bold, fontSize: 17, color: C.ink, textAlign: 'center' },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 8, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: C.ink },
  chipText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52 },
  track: { width: 52, height: 32, borderRadius: 16, backgroundColor: '#8797A8', padding: 4 },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.paper },
  stepRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  stepBtn: { width: 48, height: 48, borderRadius: 8, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontFamily: F.bold, fontSize: 24, color: C.ink },
  input: { minHeight: 50, borderWidth: 1.5, borderColor: '#8797A8', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontFamily: F.body, fontSize: 17, color: C.ink, backgroundColor: C.paper },
  screen: { paddingHorizontal: 20, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  notice: { backgroundColor: '#FFF3C4', borderRadius: 8, padding: 14 },
});
