import { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '../src/store/AuthContext';
import { homeFor, isOperator } from '../src/lib/roles';
import { markIntroSeen } from '../src/lib/intro';

export default function Index() {
  const { isLoading, isAuthenticated, profileIncomplete, user } = useAuth();

  // People who already use the app should not get the first-install intro after they sign out.
  useEffect(() => { if (isAuthenticated) void markIntroSeen(); }, [isAuthenticated]);

  if (isLoading) return null;
  if (!isAuthenticated) return <Redirect href={'/(auth)/welcome' as any} />;
  if (profileIncomplete && !isOperator(user?.role)) return <Redirect href="/(auth)/complete-profile" />;

  return <Redirect href={homeFor(user?.role) as any} />;
}
