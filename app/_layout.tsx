import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { useEffect } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { useAppTheme } from '@/hooks/use-theme';
import { requestPersistentStorage } from '@/utils/backup';
import { startWidgetSync } from '@/utils/widget-sync';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  // The app's own light/dark choice (home screen button), else the system
  const { isDark, ready } = useAppTheme();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !ready) return;
    const bg = isDark ? '#0b0f17' : '#f5f6f8';
    const root = document.documentElement;
    root.style.backgroundColor = bg;
    root.style.colorScheme = isDark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
    // The theme is applied: show the app (see app/+html.tsx)
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('hf-boot-dark')));
  }, [isDark, ready]);

  useEffect(() => {
    if (Platform.OS === 'web' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('SW registration failed:', err);
      });
    }
    // Ask the browser not to evict the local health data
    requestPersistentStorage();
    // Keep the home-screen widget's summary current (no-op until turned on in Goals)
    return startWidgetSync();
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="scan"
            options={{
              title: 'Scan',
              headerBackTitle: 'Cancel',
            }}
          />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });

