import { useEffect } from 'react';
// Ağırlıklar tek tek içe aktarılır; paketin kökü 7 ağırlığın hepsini uygulamaya katar.
import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { OfflineStatus } from '@/components/offline-status';
import { Colors } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth';
import { useColorScheme } from '@/hooks/use-color-scheme';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 300 });

// Navigasyon arka planı ve başlık renkleri de uygulama paletinden gelsin.
const LightNavTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.light.primary,
    background: Colors.light.background,
    card: Colors.light.background,
    text: Colors.light.text,
    border: Colors.light.border,
  },
};

const DarkNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.dark.primary,
    background: Colors.dark.background,
    card: Colors.dark.background,
    text: Colors.dark.text,
    border: Colors.dark.border,
  },
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <AuthProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkNavTheme : LightNavTheme}>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        <RootNavigator />
      </ThemeProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { user, initializing } = useAuth();
  const [fontsLoaded, fontError] = useFonts({
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  // Yazı tipi yüklenemezse sistem yazısıyla devam edilir.
  const ready = !initializing && (fontsLoaded || !!fontError);

  // Oturum durumu ve yazı tipleri hazır olana kadar splash ekranı açık kalır.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="leaderboard" />
          <Stack.Screen name="location/[id]" />
          <Stack.Screen name="user/[id]" />
          <Stack.Screen name="search" />
          <Stack.Screen name="follows" />
          <Stack.Screen name="calendar" />
          <Stack.Screen name="plan-trip" />
          <Stack.Screen name="events" />
          <Stack.Screen name="scan" />
          <Stack.Screen name="surprise" />
          <Stack.Screen name="wrapped" />
          <Stack.Screen name="suggestions" />
          <Stack.Screen name="suggest-location" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="check-in/[id]" />
          <Stack.Screen name="recommendations" />
          <Stack.Screen name="stats" />
          <Stack.Screen name="trip/[id]" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="settings/edit-profile" />
          <Stack.Screen name="settings/account" />
          <Stack.Screen name="settings/security" />
          <Stack.Screen name="settings/privacy" />
          <Stack.Screen name="settings/blocked" />
          <Stack.Screen name="settings/close-friends" />
        </Stack.Protected>

        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
      <OfflineStatus />
    </>
  );
}
