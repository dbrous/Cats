import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { StoreProvider } from '../store';
import { Button, T } from '../ui/kit';
import { C, F } from '../ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  SplashScreen.hideAsync().catch(() => {});
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: C.paper }}>
      <T tone="heading">Something stopped working</T>
      <T>Your saved rounds and clubs have not been deleted. Try again, or close and reopen the app.</T>
      <T tone="soft">{error.message}</T>
      <Button label="Try again" onPress={retry} />
    </View>
  );
}

export default function Layout() {
  const [fonts, fontError] = useFonts({
    Barlow_500Medium, Barlow_700Bold, BarlowCondensed_600SemiBold, BarlowCondensed_700Bold,
  });
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => {
    setReady(true);
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  if (!fonts && !fontError) return null;
  return (
    <StoreProvider onReady={onReady}>
      {ready ? (
        <Stack
          screenOptions={{
            headerTitleStyle: { fontFamily: F.head, fontSize: 22 },
            headerTintColor: C.ink,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: C.paper },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Yardage Garage' }} />
          <Stack.Screen name="round/new" options={{ title: 'Start a round' }} />
          <Stack.Screen name="round/[id]" options={{ title: 'Round' }} />
          <Stack.Screen name="course/find" options={{ title: 'Add a course' }} />
          <Stack.Screen name="course/[id]" options={{ title: 'Course' }} />
          <Stack.Screen name="club/[id]" options={{ title: 'Club' }} />
          <Stack.Screen name="conditions" options={{ title: 'Wind and slope' }} />
          <Stack.Screen name="emergency" options={{ title: 'Emergency' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      ) : null}
    </StoreProvider>
  );
}
