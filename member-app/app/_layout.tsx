import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PhoneFrame } from '../src/components/PhoneFrame';
import { CloudWelcome } from '../src/components/CloudWelcome';
import { ConsentGate } from '../src/components/ConsentGate';
import { LoadingScreen } from '../src/components/LoadingScreen';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { AuthProvider } from '../src/store/AuthContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { getItem } from '../src/services/storage';
import { caseHref } from '../src/lib/roles';
import { colors } from '../src/constants/theme';

SplashScreen.preventAutoHideAsync();

function useNotificationNavigation() {
  const router = useRouter();
  useEffect(() => {
    if (Platform.OS === 'web') return;

    // This hook sits outside AuthProvider, so read the role from the cached session.
    const openFromData = async (data: unknown) => {
      // Trusted contacts get their own SOS view; they can't open the case itself.
      const guardianAlertId = (data as { guardianAlertId?: string } | undefined)?.guardianAlertId;
      if (guardianAlertId) { router.push(`/guardian/alert/${guardianAlertId}` as any); return; }
      const memberId = (data as { memberId?: string } | undefined)?.memberId;
      if (memberId) { router.push(`/admin/member/${memberId}` as any); return; }
      const complaintId = (data as { complaintId?: string } | undefined)?.complaintId;
      if (!complaintId) return;
      const cached = await getItem('cachedSession').catch(() => null);
      const role = cached ? JSON.parse(cached)?.user?.role : null;
      router.push(caseHref(role, complaintId) as any);
    };
    Notifications.getLastNotificationResponseAsync().then((res) => {
      if (res) openFromData(res.notification.request.content.data);
    });
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      openFromData(res.notification.request.content.data);
    });
    return () => sub.remove();
  }, [router]);
}

export default function RootLayout() {
  useNotificationNavigation();

  const [loaded, error] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });

  useEffect(() => {
    if (!loaded && !error) return;
    // LoadingScreen takes the start picture away once its logo is drawn. This is in case it never gets there.
    const timer = setTimeout(() => { void SplashScreen.hideAsync(); }, 2000);
    return () => clearTimeout(timer);
  }, [loaded, error]);

  if (!loaded && !error) {
    return null;
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <StatusBar style="dark" />
        {/* Lets the SOS slider claim a finger before the page under it can scroll. */}
        <GestureHandlerRootView style={{ flex: 1 }}>
          <PhoneFrame>
            <ConsentGate>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="(auth)/intro" options={{ animation: 'fade' }} />
              <Stack.Screen name="(auth)/welcome" />
              <Stack.Screen name="(auth)/login" />
              <Stack.Screen name="(auth)/register" />
              <Stack.Screen name="(auth)/forgot-password" />
              <Stack.Screen name="(auth)/reset-password" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="(admin)" />
              <Stack.Screen name="join" />
              <Stack.Screen name="report/emergency" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
              <Stack.Screen name="report/new" />
              <Stack.Screen name="reports/[id]" />
              <Stack.Screen name="notifications" />
              <Stack.Screen name="chat/[id]" />
              <Stack.Screen name="help" />
            </Stack>
            </ConsentGate>
            <CloudWelcome />
            <LoadingScreen />
          </PhoneFrame>
        </GestureHandlerRootView>
      </AuthProvider>
    </ErrorBoundary>
  );
}
