import { Stack, useRouter, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import * as Notifications from 'expo-notifications';
import { PhoneFrame } from '../src/components/PhoneFrame';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { AuthProvider } from '../src/store/AuthContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { getItem } from '../src/services/storage';
import { caseHref } from '../src/lib/roles';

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
  const pathname = usePathname();
  const isEmergency = pathname.includes('/emergency');
  useNotificationNavigation();

  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    BricolageGrotesque_600SemiBold,
  });

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!loaded && !error) {
    return null;
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <StatusBar style={isEmergency ? "light" : "dark"} />
        <PhoneFrame isEmergency={isEmergency}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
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
        </PhoneFrame>
      </AuthProvider>
    </ErrorBoundary>
  );
}
