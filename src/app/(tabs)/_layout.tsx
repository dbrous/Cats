import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { C, F } from '../../ui/theme';

const icon = (d: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return (
      <Svg width={26} height={26} viewBox="0 0 24 24">
        <Path d={d} stroke={color as string} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    );
  };

const flag = icon('M7 21V3l11 4.5L7 12M4 21h7');
const card = icon('M4 4h16v16H4zM4 9.5h16M9.5 4v16M15 4v16');
const bag = icon('M8 9h8l-1 12H9zM9 9V5M12 9V3M15 9V5M16 12c3 0 3 5-.4 5');
const chart = icon('M4 4v16h16M8 15l4-5 3 3 5-7');

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: '#6A7A8E',
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 12, lineHeight: 16 },
        tabBarStyle: { backgroundColor: C.paper, borderTopColor: C.line, height: 60 + bottom, paddingTop: 4 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Yardage', tabBarIcon: flag }} />
      <Tabs.Screen name="score" options={{ title: 'Score', tabBarIcon: card }} />
      <Tabs.Screen name="garage" options={{ title: 'Garage', tabBarIcon: bag }} />
      <Tabs.Screen name="rounds" options={{ title: 'Rounds', tabBarIcon: chart }} />
    </Tabs>
  );
}
