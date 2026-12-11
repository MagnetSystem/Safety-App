import { Tabs } from 'expo-router';
import { TabBar } from '../../src/components/TabBar';
import { useAuth } from '../../src/store/AuthContext';
import { canManage } from '../../src/lib/roles';

/** Organization side of the app: Owners, Admins and Staff. Staff only work cases, so People is hidden for them. */
export default function AdminTabsLayout() {
  const { user } = useAuth();
  return (
    <Tabs tabBar={(props: any) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="cases" options={{ title: 'Cases' }} />
      <Tabs.Screen name="people" options={{ title: 'People', href: canManage(user?.role) ? undefined : null }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
    </Tabs>
  );
}
